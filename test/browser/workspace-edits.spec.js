import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {WorkspaceEdits} from '../../src/workspace-edits.js';
import {workspaceSaveRequest} from '../../src/web/workspace-edits.js';
import {preferences} from './preferences-helper.js';
import {setRecordTitle,newRecordOpened,setNewRecordTitle} from './record-editing-helper.js';
import {readProgressStream} from '../../src/web/progress-stream.js';
import {Workspace} from '../../src/storage.js';
import {workspaceCreationPath} from '../../src/workspace-names.js';

const click=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
// The workspace keeps only its own details; the project and its lab book with three records live in their own stores.
async function fixture(page){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-authoring-ui-')),f=await labBookWorkspace(directory),ws=f.workspace;
 const app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/workspace/save'))requests.push({url:r.url(),data:r.postDataJSON()});});
 await page.goto(app.url);
 // The workspace name is its folder name: saving a new name renames the folder.
 const renamed=name=>new Workspace(workspaceCreationPath(path.dirname(ws.root),name),f.vault);
 const openBook=async()=>{
  await page.locator('#workspace-navigation [data-action=open-project][data-id="'+f.project.id+'"]').click();await expect(page.locator('main h1')).toHaveText(f.project.title);
  await page.locator('#workspace-navigation [data-action=filter-notebook][data-id="'+f.book.id+'"]').click();await expect(page.locator('main h1')).toHaveText(f.book.title,{timeout:15000});
 };
 return {f,ws,app,errors,requests,renamed,openBook,async close(){await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}};
}
async function appLayout(page){
 await preferences(page,'App appearance');const layout=page.locator('details[data-disclosure="app-layout"]');
 if(!await layout.evaluate(node=>node.open))await layout.locator(':scope > summary').click();
}
// Record operations answer with a progress stream that ends with the result. A service
// worker carries API requests, so the page's own response has no readable body; the
// result is read from the service worker's fetch at the context, then passed on unchanged.
async function acknowledgement(page,path){
 let settle,fail;const result=new Promise((resolve,reject)=>{settle=resolve;fail=reject;});
 await page.context().route('**'+path,async route=>{
  const response=await route.fetch(),body=await response.body();
  try{settle(await readProgressStream(new Response(body),()=>{}));}catch(error){fail(error);}
  await route.fulfill({response,body});
 },{times:1});
 return {result};
}
async function save(page,name){
 const waiting=page.waitForResponse(r=>r.url().endsWith('/api/workspace/save')&&r.request().method()==='POST');
 await click(page,name);const response=await waiting;expect(response.ok()).toBe(true);
 const data=await response.json();if(response.request().postDataJSON().response==='outline'){expect(data.outline).toBe(true);expect(data.book.entries).toEqual([]);expect(data.recordRevisions).toEqual({});expect(data.recordPatch).toBeUndefined();}else{expect(data.book).toBeUndefined();expect(data.recordPatch.order).toBeNull();}return data;
}
test('encrypted general and appearance forms persist without resending records',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page);
 try{
  await preferences(page,'General');const form=page.locator('#workspace-name-form');
  await form.getByLabel('Workspace name',{exact:true}).fill('Creative research studio');
  await form.getByLabel('Workspace introduction',{exact:true}).fill('A place for field notes and sound');
  // A new name renames the workspace folder and reopens the workspace there.
  const renaming=page.waitForResponse(r=>r.url().endsWith('/api/storage/rename')&&r.request().method()==='POST');
  await save(page,'Save workspace');expect((await renaming).ok()).toBe(true);
  await expect(page.locator('.workspace-name')).toHaveText('Creative research studio',{timeout:30000});await expect(page.locator('#workspace-name-form')).toBeVisible();
  await appLayout(page);await page.getByLabel('Header alignment').selectOption('right');
  await page.getByLabel('Logo and title order').selectOption('title-first');
  const interfaceSave=page.waitForResponse(r=>r.url().endsWith('/api/interface')&&r.request().method()==='POST');await click(page,'Save app settings');expect((await interfaceSave).ok()).toBe(true);
  await page.reload();await appLayout(page);await expect(page.getByLabel('Header alignment')).toHaveValue('right');
  const stored=(await f.renamed('Creative research studio').read()).book;
  expect(stored.title).toBe('Creative research studio');expect(stored.entries).toEqual([]);
  expect(f.requests).toHaveLength(1);for(const r of f.requests){expect(r.url).toContain('/api/workspace/save');expect(Object.keys(r.data).filter(key=>key!=='response').sort()).toEqual(['baseEtag','metadata','workspaceId']);}
  expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
test('stale preferences retain the draft',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page);
 try{
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='150%');
  await preferences(page,'General');await page.getByLabel('Workspace name',{exact:true}).fill('My pending title');await page.getByLabel('Workspace introduction',{exact:true}).fill('My pending introduction');
  const base=await f.ws.read(),draft=structuredClone(base.book);draft.description='Concurrent saved introduction';
  await new WorkspaceEdits(f.ws).save({...workspaceSaveRequest(base.book,draft),baseEtag:base.etag});
  const waiting=page.waitForResponse(r=>r.url().endsWith('/api/workspace/save'));await click(page,'Save workspace');
  expect((await waiting).status()).toBe(409);await expect(page.getByLabel('Workspace name',{exact:true})).toHaveValue('My pending title');
  expect((await f.ws.read()).book.description).toBe('Concurrent saved introduction');
  await page.reload();await expect(page.getByLabel('Workspace name',{exact:true})).toHaveValue(path.basename(f.ws.root));
  await expect(page.getByLabel('Workspace introduction',{exact:true})).toHaveValue('Concurrent saved introduction');
  expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('creating and reopening a record retains a bounded selection across record-only saves',async({page})=>{
 test.setTimeout(60000);const f=await fixture(page);
 try{
  await f.openBook();
  await click(page,'New record');const choices=page.locator('#dialog'),general=choices.locator('details').filter({hasText:'General record types'});
  if(!await general.evaluate(element=>element.open))await choices.getByText('General record types',{exact:true}).click();await click(choices,'Create observation');
  await newRecordOpened(page);await setNewRecordTitle(page,'A first field observation');
  const waiting=page.waitForResponse(r=>r.url().endsWith('/research/drafts/review/apply')),applied=await acknowledgement(page,'/research/drafts/review/apply');
  await click(page,'Save record');const response=await waiting;expect(response.ok()).toBe(true);
  const data=await applied.result;expect(data.recordPatch).toBeUndefined();expect(data.book).toBeUndefined();expect(data.recordId).toBeTruthy();
  await expect(page.locator('main').getByRole('heading',{level:1,name:'A first field observation',exact:true})).toBeVisible();
  expect((await f.f.book.storage.read()).book.entries).toHaveLength(f.f.records.length+1);
  await page.reload();await expect(page.locator('main').getByRole('heading',{level:1,name:'A first field observation',exact:true})).toBeVisible();
  const edit=page.locator('main').getByRole('button',{name:'Edit record',exact:true});if(await edit.isVisible())await edit.click();
  const again=await acknowledgement(page,'/research/records/values/save');await setRecordTitle(page,'Reviewed field observation');
  const revised=await again.result;expect(revised.book).toBeUndefined();expect(revised.recordPatch).toBeUndefined();
  expect((await f.f.book.storage.read()).book.entries.at(-1).title).toBe('Reviewed field observation');
  expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
