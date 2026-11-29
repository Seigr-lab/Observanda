import {test,expect} from '@playwright/test';
import {RecordWriting} from '../../src/record-writing.js';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {revealInEditor} from './record-editor-helper.js';
import {completeRunCreation} from './run-creation-controls.js';
import {randomUUID} from 'node:crypto';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';
import {routeRecordCopy} from './record-copy-page.js';
test('investigation and creative take journeys retain methods, separate outcomes and stable links',async({page,browser})=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-run-navigation-')),f=await labBookWorkspace(directory,{records:id=>{const [a,b,c]=sampleRecords(id);return [{...a,type:'experiment',title:'Pigment stability',figures:[],body:'Question: does the colour fade?',sections:[{id:randomUUID(),title:'Rationale',body:'Compare two papers under the same light.'},{id:randomUUID(),title:'Limitations',body:'Two runs are not a reliability study.'}]},{...b,type:'protocol',title:'Colour comparison method',body:'Keep the lamp at one metre.',share:false},{...c,title:'Acoustic sessions',type:'note'}];}}),[experiment,method,series]=f.records;
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const dialog=page.locator('#dialog'),current=async title=>(await f.book.storage.read()).book.entries.find(e=>e.title===title);
 const activity=name=>revealInEditor(page,page.getByRole('button',{name,exact:true}),'Activity and history');
 const value=async(field,dialogName,fill)=>{
  await (await revealInEditor(page,page.locator('main [data-action=record-value-edit][data-value-field="'+field+'"]').first(),'Record details')).click();
  const form=page.getByRole('dialog',{name:dialogName,exact:true});await fill(form);await form.getByRole('button',{name:'Save changes',exact:true}).click();await expect(form).not.toBeVisible();
 };
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+experiment.id);
  // The method link opens as a saved research link with its purpose chosen and an exact version.
  await (await activity('Link exact method')).click();
  const link=page.getByRole('dialog',{name:'Add research link',exact:true});
  await expect(link.getByLabel('Relationship purpose',{exact:true})).toHaveValue('uses-method');
  await expect(link.getByLabel('Version to choose',{exact:true})).toBeDisabled();await expect(link.getByLabel('Version to choose',{exact:true})).toHaveValue('exact');
  await link.getByRole('button',{name:'Choose target',exact:true}).click();await link.getByRole('button',{name:/Colour comparison method/}).click();
  await link.getByRole('button',{name:'Save changes',exact:true}).click();await expect(link).not.toBeVisible();
  await expect.poll(async()=>(await current('Pigment stability')).relations.some(l=>l.role==='uses-method')).toBe(true);
  await (await activity('Add run or take')).click();await completeRunCreation(page,'Pigment run one');
  await value('status','Edit progress',form=>form.getByLabel('Progress',{exact:true}).selectOption('completed'));
  await value('outcome','Edit outcome',form=>form.getByLabel('Outcome',{exact:true}).fill('Negative result'));
  let first=await current('Pigment run one');const methodRevision=first.relations.find(l=>l.role==='uses-method').target.revision;
  expect(first.relations.find(l=>l.role==='run-of').target.id).toBe(experiment.id);expect(first.status).toBe('completed');expect(first.outcome).toBe('Negative result');
  await (await revealInEditor(page,page.getByRole('button',{name:'Create another run or take',exact:true}),'Evidence and results')).click();await completeRunCreation(page,'Pigment run two');
  const second=await current('Pigment run two');expect(second.outcome).toBe('');expect(second.share).toBe(false);
  expect(second.relations.find(l=>l.role==='uses-method').target.revision).toBe(methodRevision);
  // The run keeps the method revision it was created with after the method changes.
  {const writing=new RecordWriting(f.book.storage),current=await writing.read({workspaceId:f.book.workspaceId,recordId:method.id,sectionId:null});await writing.save({workspaceId:f.book.workspaceId,recordId:method.id,sectionId:null,expectedRevision:current.revision,value:{body:'New method with a different lamp.'}});}
  await page.getByRole('button',{name:'Read record',exact:true}).click();
  await page.locator('.record-reader').getByRole('button',{name:'Colour comparison method',exact:true}).first().click();
  await expect(dialog).toContainText('Keep the lamp at one metre.');await expect(dialog).not.toContainText('New method with a different lamp.');
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('.record-reader').getByRole('link',{name:'Pigment stability',exact:true}).first().click();
  const runs=page.locator('[data-run-pages]');
  await expect(runs).toContainText('Pigment run one');await expect(runs).toContainText('Pigment run two');await expect(runs).toContainText('Negative result');
  await runs.getByRole('button',{name:'Compare conditions and changes',exact:true}).click();
  await expect(runs.getByRole('region',{name:'Run comparison'})).toContainText(methodRevision.slice(0,12));
  await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+experiment.id+'/read');
  await page.reload();await expect(page.locator('.record-reader h1')).toHaveText('Pigment stability');
  await page.setViewportSize({width:800,height:600});
  await page.evaluate(()=>document.documentElement.style.setProperty('--app-font-size','24px'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.emulateMedia({media:'print'});await expect(page.locator('.record-toolbar')).toBeHidden();await page.emulateMedia({media:'screen'});
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.style.removeProperty('--app-font-size'));
  // A creative series organizes takes the same way.
  await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+series.id);
  await (await revealInEditor(page,page.getByText('Organize runs or takes',{exact:true}),'Activity and history')).click();await page.getByRole('button',{name:'Add run or take',exact:true}).click();await completeRunCreation(page,'Curtains closed take');
  await value('outcome','Edit outcome',form=>form.getByLabel('Outcome',{exact:true}).fill('Warm, intimate sound'));
  await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+series.id+'/read');
  const takes=page.locator('.record-reader [data-run-pages]');await page.locator('.record-reader').getByText('Organize runs or takes',{exact:true}).click();await takes.getByText('View runs and comparisons',{exact:true}).click();
  await expect(takes).toContainText('Curtains closed take');await expect(takes).toContainText('Warm, intimate sound');
  const saved=(await f.book.storage.read()).book,copy=id=>convertPublicationRecord(f.book.storage,saved,{...saved.entries.find(e=>e.id===id),share:true});first=saved.entries.find(e=>e.title==='Pigment run one');
  const context=await browser.newContext({javaScriptEnabled:false}),publicPage=await context.newPage();
  await publicPage.goto(await routeRecordCopy(context,'https://run.invalid',await copy(first.id)));
  await expect(publicPage.locator('.record-page')).toContainText('Negative result');
  await publicPage.goto(await routeRecordCopy(context,'https://experiment.invalid',await copy(experiment.id)));
  await expect(publicPage.locator('body')).not.toContainText('Pigment run two');
  await expect(publicPage.locator('body')).not.toContainText('Colour comparison method');
  await context.close();expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
