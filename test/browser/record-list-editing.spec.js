import {test,expect} from '@playwright/test';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {templateFrom} from '../../src/web/notebook-schema.js';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {revealInEditor} from './record-editor-helper.js';

const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});

// A release's tracks are edited on its record page: an existing recording is added from the lab
// book, a new one is made in place with its length, the order is changed, and Save keeps it all.
test('a list of records is filled, ordered and saved from its record page',async({page},testInfo)=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);
 const parent=await realpath(os.tmpdir()),directory=await mkdtemp(path.join(parent,'observanda-record-list-page-'));
 const release={id:randomUUID(),profileId:null,key:'release',label:'Label release',description:'',enabled:true,fields:[field('artist','Artist','text'),field('tracks','Tracks','records',{recordType:'recording'})]};
 const recording={id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[field('length','Length','text',{format:'duration'}),field('isrc','ISRC','text',{format:'isrc'})]};
 const fixture=await labBookWorkspace(directory,{configuration:{profiles:[],sections:[release,recording]},records:id=>{
  const [first,second,third]=sampleRecords(id);
  return [{...first,type:'note',title:'Girth',template:{...templateFrom(release),values:{artist:'Tombwave'}}},{...second,type:'note',title:'Opening',template:{...templateFrom(recording),values:{length:'4:00'}}},third];
 }});
 const app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')});
 const storage=fixture.book.storage,stored=async()=>(await storage.read()).book,[girth,opening]=fixture.records,errors=[];
 page.on('pageerror',failure=>errors.push(failure.message));
 try{
  await page.setViewportSize({width:1904,height:960});
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/records/'+girth.id);
  const control=page.locator('main [data-action=record-value-edit][data-value-field="template:tracks"]').first();
  await (await revealInEditor(page,control,'Record details')).click();
  const dialog=page.locator('dialog.record-writing[open]'),list=dialog.locator('[data-record-list]'),rows=list.locator('[data-record-list-rows] > li');
  await expect(list.getByText('No records in this list yet.',{exact:true})).toBeVisible();
  // Added from the lab book: the search keeps to recordings until asked for every type.
  await list.getByRole('button',{name:'Add an existing record',exact:true}).click();
  await expect(list.getByLabel('Only Recording records',{exact:true})).toBeChecked();
  const choices=list.locator('[data-action="research-target-choose"]');
  await expect(choices).toHaveCount(1);await expect(choices.first()).toContainText('Opening');
  await list.getByLabel('Only Recording records',{exact:true}).uncheck();await expect(choices).toHaveCount(2);
  await choices.filter({hasText:'Opening'}).click();
  await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText('Opening — Recording · 4:00');
  // A listed record that is not shared to websites is left out there, and the list says so.
  const unshared=list.locator('[data-record-list-unshared]');await expect(unshared).toBeHidden();
  // Made in place: a new recording with its length joins the list.
  await list.getByRole('button',{name:'New record: Recording',exact:true}).click();
  await list.getByLabel('Title',{exact:true}).fill('Closing');
  await list.getByLabel('Length · Duration (m:ss or h:mm:ss)',{exact:true}).fill('5:12');
  await list.getByRole('button',{name:'Add to the list',exact:true}).click();
  await expect(rows).toHaveCount(2);await expect(rows.nth(1)).toContainText('Closing — Recording · 5:12');
  await expect(list.locator('[data-record-list-summary]')).toHaveText('2 records · Total length 9:12');
  // A record made here starts private, like any new record.
  await expect(unshared).toHaveText('One of these records is not shared to websites, so websites leave it out of this list.');
  // Ordered: the new recording moves first; a record already listed is not listed twice.
  await list.getByRole('button',{name:'Move Closing up',exact:true}).click();
  await expect(rows.nth(0)).toContainText('Closing');await expect(list.getByRole('button',{name:'Move Closing up',exact:true})).toBeDisabled();
  // Clicking a listed record's title presses none of its controls.
  await rows.nth(1).locator('.record-list-entry').click();await expect(rows.nth(0)).toContainText('Closing');await expect(rows).toHaveCount(2);
  await list.getByRole('button',{name:'Add an existing record',exact:true}).click();await list.getByLabel('Only Recording records',{exact:true}).uncheck();
  await choices.filter({hasText:'Opening'}).click();await expect(list.getByText('Opening is already in this list.',{exact:true})).toBeVisible();await expect(rows).toHaveCount(2);
  await list.getByRole('button',{name:'Cancel',exact:true}).click();
  await testInfo.attach('list-editor-1904',{body:await dialog.screenshot(),contentType:'image/png'});
  await page.setViewportSize({width:1366,height:720});
  await testInfo.attach('list-editor-1366',{body:await dialog.screenshot(),contentType:'image/png'});
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  const book=await stored(),closing=book.entries.find(entry=>entry.title==='Closing');
  expect(closing.template).toMatchObject({id:recording.id,values:{length:'5:12'}});expect(closing.notebookId).toBe(girth.notebookId);
  expect(book.entries.find(entry=>entry.id===girth.id).template.values.tracks).toEqual([{workspaceId:book.id,kind:'record',id:closing.id},{workspaceId:book.id,kind:'record',id:opening.id}]);
  // Removing the last entries leaves the field empty, not an empty list.
  await (await revealInEditor(page,control,'Record details')).click();
  await expect(rows).toHaveCount(2);await expect(rows.nth(0)).toContainText('Closing — Recording · 5:12');
  for(const title of ['Closing','Opening'])await list.getByRole('button',{name:'Remove '+title+' from the list',exact:true}).click();
  await expect(list.getByText('No records in this list yet.',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  expect(Object.hasOwn((await stored()).entries.find(entry=>entry.id===girth.id).template.values,'tracks')).toBe(false);
  expect(errors).toEqual([]);
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
