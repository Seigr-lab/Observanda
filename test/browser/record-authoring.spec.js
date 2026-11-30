import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {ResearchDrafts} from '../../src/research-drafts.js';
import {testServer} from '../device-fixture.js';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {answerConfirmation} from './confirm-helper.js';
import {newRecordOpened,setNewRecordTitle,saveNewRecord,discardNewRecord} from './record-editing-helper.js';

async function fixture(page,count=42){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-authoring-ui-'));
 const f=await labBookWorkspace(directory,{records:id=>{const seed=sampleRecords(id)[2];return Array.from({length:count},(_,i)=>({...structuredClone(seed),id:randomUUID(),title:'Earlier observation '+i,body:'Unrelated original '+i,sections:[],relations:[],figures:[],attachments:[]}));}}),stored=(await f.book.storage.read()).book.entries,app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const errors=[],fullReads=[],writes=[],loaded=[],read=ResearchCatalogue.prototype.record;
 ResearchCatalogue.prototype.record=function(id,...args){loaded.push(id);return read.call(this,id,...args);};
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{
  if(request.url().endsWith('/api/notebook')||request.url().endsWith('/workspace/read/page'))fullReads.push(request.url());
  if(/\/research\/(records\/(save|remove)|drafts\/review\/apply)$/.test(request.url()))writes.push({url:new URL(request.url()).pathname,...request.postDataJSON()});
 });
 return {...f,stored,app,errors,fullReads,writes,loaded,stopTracking:()=>{ResearchCatalogue.prototype.record=read;},close:async()=>{ResearchCatalogue.prototype.record=read;await app.close();await f.close();await rm(directory,{recursive:true,force:true});}};
}
async function create(page,f){
 await page.goto(f.app.url);await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});
 await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create free-form note',exact:true}).click();
 const id=await newRecordOpened(page);await expect(page.locator('main h1').first()).toHaveText('Untitled free-form note');return id;
}
// Record removal lives in the collapsed "Record actions" group of the reader and of a draft.
async function openRecordActions(page){const actions=page.locator('details.record-actions').first();await expect(actions).toBeVisible();if(!await actions.evaluate(node=>node.open))await actions.locator('summary').click();}
async function remove(page,accept=true){
 if(await page.locator('.record-reader').count()){
  await openRecordActions(page);await page.getByRole('button',{name:'Remove record',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Remove record',exact:true});await dialog.getByRole('button',{name:accept?'Remove record':'Cancel',exact:true}).click();return;
 }
 await openRecordActions(page);await page.getByRole('button',{name:'Remove record',exact:true}).click();await answerConfirmation(page,'Remove',accept);
}

for(const count of [42,420])test('new records and removal stay scoped with '+count+' existing records',async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,count);
 try{
  const id=await create(page,f);expect(f.loaded).toEqual([]);
  await setNewRecordTitle(page,'New apiary field notes');await saveNewRecord(page);
  // A new record commits through its reviewed draft, never through a workspace-wide save.
  expect(f.writes[0]).toMatchObject({url:'/api/projects/'+f.project.id+'/lab-books/'+f.book.id+'/research/drafts/review/apply',workspaceId:f.book.workspaceId});expect(f.writes.some(write=>write.url.endsWith('/research/records/save'))).toBe(false);
  expect(f.loaded.every(value=>value===id)).toBe(true);
  await page.reload();await expect(page.locator('.record-editing h1')).toHaveText('New apiary field notes');
  await remove(page,false);await expect(page.locator('.record-editing h1')).toHaveText('New apiary field notes');
  await remove(page);await expect(page.locator('#entry-results')).toBeVisible();
  expect(f.writes.at(-1)).toMatchObject({workspaceId:f.book.workspaceId,recordId:id});expect(f.fullReads).toEqual([]);expect(f.loaded.every(value=>value===id)).toBe(true);
  f.stopTracking();expect((await f.book.storage.read()).book.entries).toEqual(f.stored);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('failed creation retains the draft, reload recovers it and a discarded new record never exists',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page);
 try{
  const id=await create(page,f);await setNewRecordTitle(page,'Recover my new observation');
  await page.context().route('**/research/drafts/review/apply',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'Synthetic save interruption'})}));
  await page.getByRole('button',{name:'Save record',exact:true}).click();await expect(page.locator('main [role=alert]').first()).toContainText('Synthetic save interruption');
  await expect(page.locator('main h1').first()).toHaveText('Recover my new observation');
  await page.context().unroute('**/research/drafts/review/apply');await page.reload();
  // Drafts retained in a lab book are reviewed on that lab book's page.
  await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});
  await page.getByRole('button',{name:'Review drafts',exact:true}).click();await page.getByRole('button',{name:'Review draft',exact:true}).click();
  await page.getByRole('button',{name:'Recover this draft',exact:true}).click();await page.getByRole('button',{name:'Save recovered record',exact:true}).click();
  await expect(page.locator('.record-reader h1')).toHaveText('Recover my new observation');expect((await f.book.storage.read()).book.entries.find(record=>record.id===id).title).toBe('Recover my new observation');
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create free-form note',exact:true}).click();
  await newRecordOpened(page);await setNewRecordTitle(page,'Discard this unsaved draft');
  const writes=f.writes.length;await discardNewRecord(page);await expect(page.locator('#entry-results')).toBeVisible();expect(f.writes).toHaveLength(writes);
  expect((await new ResearchDrafts(f.book.storage).list()).drafts).toEqual([]);expect(f.fullReads).toEqual([]);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('removal preserves concurrent edits and a lost reply can be retried without another write',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page),selected=f.stored[0],records=new ResearchRecords(f.book.storage,{});
 try{
  await page.goto(f.app.url);await page.evaluate(({project,book,id})=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id,{project:f.project.id,book:f.book.id,id:selected.id});await expect(page.locator('.record-editing h1')).toHaveText(selected.title);
  await openRecordActions(page);await page.getByRole('button',{name:'Remove record',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Remove record',exact:true});
  await records.save({workspaceId:f.book.workspaceId,changes:[{id:selected.id,expectedRevision:recordRevision(selected),record:{...selected,title:'Concurrent field notes'}}]},{recordIds:[selected.id]});
  await dialog.getByRole('button',{name:'Remove record',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('changed in another window');
  await dialog.getByRole('button',{name:'Refresh record',exact:true}).click();await expect(page.locator('.record-editing h1')).toHaveText('Concurrent field notes');
  await page.context().route('**/research/records/remove',async route=>{const response=await route.fetch();expect(response.ok()).toBe(true);await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'Synthetic lost reply'})});});
  await remove(page);await expect(dialog.getByRole('alert')).toContainText('Synthetic lost reply');
  const committed=(await f.book.storage.outline()).etag;
  await page.context().unroute('**/research/records/remove');await dialog.getByRole('button',{name:'Retry this removal',exact:true}).click();await expect(page.locator('#entry-results')).toBeVisible();expect((await f.book.storage.outline()).etag).toBe(committed);
  expect(f.fullReads).toEqual([]);expect(new Set(f.loaded)).toEqual(new Set([selected.id]));expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
