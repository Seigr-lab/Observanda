import {test,expect} from '@playwright/test';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {ConfigurationCommands} from '../../src/configuration-commands.js';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';

// A lab book's settings make a field a list of records and name the record type it holds, chosen
// from every record type of the lab book, including types on a later page.
test('a record type field becomes a list of records of a chosen record type',async({page},testInfo)=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);
 const parent=await realpath(os.tmpdir()),directory=await mkdtemp(path.join(parent,'observanda-record-list-editor-'));
 const sections=Array.from({length:24},(_,i)=>({id:randomUUID(),profileId:null,key:'kind-'+i,label:'Observation type '+i,description:'',enabled:true,fields:[]}));
 const release={id:randomUUID(),profileId:null,key:'release',label:'Label release',description:'',enabled:true,fields:[{key:'artist',label:'Artist',type:'text',unit:'',required:false,choices:[]}]};
 sections.unshift(release);sections.push({id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[]});
 const fixture=await labBookWorkspace(directory,{configuration:{profiles:[],sections}}),notebook={id:fixture.book.id,projectId:fixture.project.id,title:fixture.book.title};
 const app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')});
 const commands=new ConfigurationCommands(fixture.book.storage),owner={workspaceId:fixture.book.workspaceId,projectId:notebook.projectId,notebookId:notebook.id,slot:'configuration'},errors=[];
 page.on('pageerror',failure=>errors.push(failure.message));
 const dialog=page.locator('#dialog'),editor=dialog.locator('[data-configuration-editor]'),picker=editor.getByLabel('Records of type',{exact:true});
 async function openRelease(){
  await page.evaluate(id=>location.hash='#/owners/'+id+'/projects/'+id,notebook.projectId);
  await page.locator('.project-notebook').filter({hasText:notebook.title}).getByRole('button',{name:'Lab book settings',exact:true}).click();
  await editor.getByRole('button',{name:'Label release',exact:true}).click();await expect(editor.getByLabel('Record type name',{exact:true})).toHaveValue('Label release');
 }
 async function stored(){const pin=(await commands.open({...owner,saved:true})).configurationPin;return (await commands.window({...owner,configurationPin:pin,collection:'fields',sectionId:release.id,offset:0,limit:10})).rows.map(row=>row.value);}
 try{
  await page.setViewportSize({width:1904,height:960});
  await page.goto(app.url);await expect(page.locator('.brand[data-action=workspace-refresh]')).toBeVisible();await openRelease();
  await editor.getByRole('button',{name:'Add field',exact:true}).click();
  await editor.getByLabel('Field label',{exact:true}).fill('Tracks');
  await editor.getByLabel('Value type',{exact:true}).selectOption({label:'List of records'});
  // Only a list names a record type; the list starts as any record type.
  await expect(editor.locator('fieldset')).not.toHaveAttribute('aria-busy','true');
  await expect(picker).toHaveValue('');await expect(editor.getByLabel('Unit (optional)',{exact:true})).toHaveCount(0);
  await expect(picker.locator('option',{hasText:'Recording'})).toHaveCount(0);
  await editor.locator('[data-command=page][data-collection=recordTypes][data-offset="20"]').click();
  await picker.selectOption({label:'Recording'});await expect(picker).toHaveValue('recording');
  // The field list shows the label as typed.
  await expect(editor.getByRole('button',{name:'Tracks',exact:true})).toBeVisible();
  await picker.scrollIntoViewIfNeeded();await testInfo.attach('type-editor-1904',{body:await dialog.screenshot(),contentType:'image/png'});
  await page.setViewportSize({width:1366,height:720});
  await picker.scrollIntoViewIfNeeded();await testInfo.attach('type-editor-1366',{body:await dialog.screenshot(),contentType:'image/png'});
  await dialog.getByRole('button',{name:'Save lab book',exact:true}).click();
  await expect.poll(async()=>(await stored()).find(value=>value.label==='Tracks')).toMatchObject({type:'records',unit:'',recordType:'recording'});
  // Reopened, the picker opens on the page that holds the chosen type.
  await page.reload();await expect(page.locator('.brand[data-action=workspace-refresh]')).toBeVisible();await openRelease();
  await editor.getByRole('button',{name:'Tracks',exact:true}).click();await expect(picker).toHaveValue('recording');
  // Changing the list back to text removes its record type.
  await editor.getByLabel('Value type',{exact:true}).selectOption({label:'Text'});await expect(picker).toHaveCount(0);
  await dialog.getByRole('button',{name:'Save lab book',exact:true}).click();
  await expect.poll(async()=>(await stored()).find(value=>value.label==='Tracks')).toEqual({key:expect.any(String),label:'Tracks',type:'text',unit:'',required:false});
  expect(errors).toEqual([]);
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
