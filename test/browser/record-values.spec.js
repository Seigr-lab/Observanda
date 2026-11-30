import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {RecordValues} from '../../src/record-values.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {ResearchDrafts} from '../../src/research-drafts.js';
import {revealInEditor} from './record-editor-helper.js';

test('reader details save and recover independently, preserve exact custom values and resolve same-field conflicts',async({page},info)=>{
 test.setTimeout(180000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-values-ui-')),sections=Array.from({length:70},(_,i)=>({id:randomUUID(),title:'Section '+(i+1),body:'Retained observation '+i}));
 const template={id:randomUUID(),profileId:null,label:'Measurement',description:'',fields:[{key:'count',label:'Exact counter',type:'number',unit:'',required:false,choices:[]}],values:{count:'9007199254740993'}};
 // The lab book defines the record type the record uses.
 const {values:_values,...type}=template,f=await labBookWorkspace(directory,{configuration:{profiles:[],sections:[{...structuredClone(type),key:'measurement',enabled:true}]},records:id=>[{...sampleRecords(id)[2],sections,template}]}),record=f.records[0],app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const read=ResearchCatalogue.prototype.record,errors=[],requests=[];ResearchCatalogue.prototype.record=()=>{throw Error('Detail editing reconstructed a whole record');};
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/'))requests.push(new URL(r.url()).pathname);});
 const service=new RecordValues(f.book.storage),target=field=>({workspaceId:f.book.workspaceId,recordId:record.id,field});
 const open=async field=>{await (await revealInEditor(page,page.locator('main [data-action=record-value-edit][data-value-field="'+field+'"]').first(),'Record details')).click();};
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id+'/read');await page.getByRole('button',{name:'Edit record',exact:true}).click();
  await expect(page.locator('main [data-action=record-value-edit][data-value-field="type"]')).toHaveCount(0);
  await open('title');let dialog=page.getByRole('dialog',{name:'Edit record title',exact:true});
  await page.context().route('**/research/drafts/values/write',async route=>{await route.fetch();await route.abort('failed');},{times:1});
  await dialog.getByLabel('Record title',{exact:true}).fill('Earlier value with lost acknowledgement');await expect(dialog.locator('[data-writing-error]')).not.toBeEmpty();
  // Closing must retry the ambiguous write and then persist the later edit.
  await dialog.getByLabel('Record title',{exact:true}).fill('Recovered title');
  await dialog.getByRole('button',{name:'Keep recovery checkpoint and close',exact:true}).click();await expect(dialog).not.toBeVisible();await page.reload();
  // Drafts retained in a lab book are reviewed on that lab book's page.
  await page.evaluate(([project,book])=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,[f.project.id,f.book.id]);await page.getByRole('button',{name:'Review drafts',exact:true}).click();await page.getByRole('dialog',{name:'Recoverable record drafts',exact:true}).getByRole('button',{name:'Review draft',exact:true}).click();
  await expect(dialog.getByLabel('Record title',{exact:true})).toHaveValue('Recovered title');await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  // The draft was reviewed on the lab book page; return to the record.
  await page.evaluate(address=>location.hash=address,'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id+'/read');
  await expect(page.locator('.record-reader h1')).toHaveText('Recovered title');await page.getByRole('button',{name:'Edit record',exact:true}).click();
  await open('outcome');dialog=page.getByRole('dialog',{name:'Edit outcome',exact:true});await dialog.getByLabel('Outcome',{exact:true}).fill('My result');
  const base=await service.read(target('outcome'));await service.save({...target('outcome'),expectedRevision:base.revision,value:{value:'Other result'}});
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog.locator('.record-writing-conflict')).toContainText('Other result');
  await dialog.getByRole('button',{name:'Keep my edit after review',exact:true}).click();await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  expect((await service.read(target('outcome'))).value.value).toBe('My result');
  await open('template:count');dialog=page.getByRole('dialog',{name:'Edit Exact counter',exact:true});await expect(dialog.getByLabel('Exact counter',{exact:true})).toHaveValue('9007199254740993');
  await dialog.getByLabel('Exact counter',{exact:true}).fill('9007199254740995');
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await page.screenshot({path:info.outputPath('record-value-narrow.png')});
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();expect((await service.read(target('template:count'))).value.value).toBe('9007199254740995');
  await page.setViewportSize({width:1280,height:900});await page.evaluate(()=>document.documentElement.style.fontSize='');
  await open('occurredOn');dialog=page.getByRole('dialog',{name:'Edit record date',exact:true});await dialog.getByLabel('Date precision',{exact:true}).selectOption('range');
  await dialog.getByLabel('Start date',{exact:true}).fill('2025-05-01');await dialog.getByLabel('End date',{exact:true}).fill('2025-04-01');
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog.locator('[data-record-date-error]')).toContainText('start date must be on or before');
  await dialog.getByLabel('End date',{exact:true}).fill('2025-06-01');await dialog.getByLabel('Estimated date range',{exact:true}).check();
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();expect((await service.read(target('occurredOn'))).value.value).toEqual({kind:'range',from:'2025-05-01',to:'2025-06-01',estimated:true});
  await expect.poll(async()=>(await new ResearchDrafts(f.book.storage).list({workspaceId:f.book.workspaceId})).drafts.length).toBe(0);
  expect(requests.filter(route=>/^\/api\/workspace\/read\/(selection|page)$/.test(route)||route.endsWith('/research/records/save'))).toEqual([]);expect(errors).toEqual([]);
 }finally{ResearchCatalogue.prototype.record=read;await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
