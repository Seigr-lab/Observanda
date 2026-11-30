import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {queryLabBooks} from '../record-query-fixture.js';
import {ResearchRecords} from '../../src/research.js';
import {RecordViews} from '../../src/record-views.js';
import {testServer} from '../device-fixture.js';
// Saved views are kept by the owner whose records page saves them (src/record-views.js): the
// project on its records page, a lab book on its own page.

test('save, reopen, edit, discard and remove a private record view without copying records',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-view-ui-')),f=await queryLabBooks(root),stores=[f.workspace,f.book.storage,f.session.storage],etags=async()=>Promise.all(stores.map(async s=>(await s.outline()).etag));
 const views=new RecordViews(f.project.storage),projectStoreId=(await f.project.storage.outline()).metadata.id;
 const before=await etags(),app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,headless:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const projectRecords=()=>page.evaluate(id=>location.hash='#/owners/'+id+'/projects/'+id+'/records',f.project.id);
 try{
  await page.goto(app.url);await projectRecords();
  await page.getByText('Filters',{exact:true}).click();
  await page.getByLabel('Tags',{exact:true}).fill('sound, summer');
  await page.getByLabel('From date',{exact:true}).fill('2026-06-01');await page.getByLabel('Through date',{exact:true}).fill('2026-06-30');
  await page.getByLabel('Sort records',{exact:true}).selectOption('date-asc');
  const rows=page.locator('.records-table tbody tr'),dialog=page.locator('#dialog');
  await expect(rows).toHaveCount(2);
  await page.getByRole('button',{name:'Saved views',exact:true}).click();
  await dialog.getByRole('button',{name:'Save current view',exact:true}).click();
  await page.getByLabel('View name',{exact:true}).fill('Summer sessions');
  expect((await views.list({workspaceId:projectStoreId})).views).toHaveLength(0);
  await dialog.getByRole('button',{name:'Save view',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Summer sessions',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  // Another lab book keeps its own views; the project's view opens again on the project's records.
  await page.evaluate(([p,b])=>location.hash='#/owners/'+p+'/books/'+b+'/notebooks/'+b,[f.outside.id,f.other.id]);await expect(rows).toHaveCount(1);
  await page.getByRole('button',{name:'Saved views',exact:true}).click();await expect(dialog).toContainText('No saved views yet.');await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await projectRecords();await page.getByRole('button',{name:'Saved views',exact:true}).click();await dialog.getByRole('button',{name:'Open',exact:true}).click();
  await expect(rows).toHaveCount(2);await expect(page.getByLabel('Tags',{exact:true})).toHaveValue('sound, summer');
  // Each result row links to the record by its research address.
  await page.locator('.records-table').getByText('Summer take 2',{exact:true}).click();
  await expect(page.locator('.record-reader')).toContainText('Recorder stopped early');
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await expect(rows).toHaveCount(2);await page.reload();await expect(rows).toHaveCount(2);
  await page.getByRole('button',{name:'Saved views',exact:true}).click();await dialog.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('View name',{exact:true}).fill('Accidental change');await dialog.getByRole('button',{name:'Back to saved views',exact:true}).click();
  await page.locator('#leave-dialog').getByRole('button',{name:'Stay here'}).click();await expect(page.getByLabel('View name')).toHaveValue('Accidental change');
  await dialog.getByRole('button',{name:'Back to saved views',exact:true}).click();await page.locator('#leave-dialog').getByRole('button',{name:'Discard changes'}).click();
  await expect(dialog.getByRole('heading',{name:'Summer sessions',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('View name').fill('Session comparison');
  await page.context().route('**/research/views/save',route=>route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'IO',message:'Synthetic unavailable drive'})}));
  await dialog.getByRole('button',{name:'Save view',exact:true}).click();
  await expect(page.getByLabel('View name')).toHaveValue('Session comparison');await expect(page.locator('#notice')).toContainText('Synthetic unavailable drive');
  await page.context().unroute('**/research/views/save');await dialog.getByRole('button',{name:'Save view',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Session comparison',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();expect(await etags()).toEqual(before);
  // The saved definition finds new matching content, without materializing duplicates.
  const take=(await f.session.storage.read()).book.entries.find(e=>e.id===f.records[0].id),added={...take,id:randomUUID(),title:'Summer take 3',occurredOn:'2026-06-29'};
  await new ResearchRecords(f.session.storage,{}).save({workspaceId:f.session.workspaceId,changes:[{id:added.id,expectedRevision:null,record:added}]});
  await page.reload();await expect(rows).toHaveCount(3);await page.getByRole('button',{name:'Saved views',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Session comparison',exact:true})).toBeVisible();

  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.setProperty('--app-font-size','24px'));
  await dialog.getByRole('button',{name:'Edit',exact:true}).click();
  await expect(page.getByLabel('View name')).toBeFocused();await page.keyboard.press('Tab');await expect(page.getByRole('checkbox',{name:'Use current filters and scope'})).toBeFocused();
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await dialog.getByRole('button',{name:'Back to saved views',exact:true}).click();
  await dialog.getByRole('button',{name:'Remove',exact:true}).click();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Session comparison',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Remove',exact:true}).click();await dialog.getByRole('button',{name:'Remove view',exact:true}).click();
  await expect(dialog).toContainText('No saved views yet.');await dialog.getByRole('button',{name:'Close',exact:true}).click();
  expect(await Promise.all([f.book,f.session,f.other].map(async b=>(await b.storage.read()).book.entries.length))).toEqual([2,4,1]);expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(root,{recursive:true,force:true});}
});

// A view names only its owner's own scope: a lab book's views live in that lab book's store and are
// deleted with it, and a project's store lists no lab books (src/record-views.js:35,
// src/web/record-view-model.js:24), so no saved view can be left naming a removed lab book.
test('concurrent view edits keep the unsaved form',async({page})=>{
 test.setTimeout(90000);
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-view-scope-')),f=await queryLabBooks(root);
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,headless:true}),store=new RecordViews(f.other.storage),dialog=page.locator('#dialog');
 try{
  await page.goto(app.url);await page.evaluate(([p,b])=>location.hash='#/owners/'+p+'/books/'+b+'/notebooks/'+b,[f.outside.id,f.other.id]);
  await page.getByRole('button',{name:'Saved views',exact:true}).click();await dialog.getByRole('button',{name:'Save current view',exact:true}).click();await page.getByLabel('View name').fill('Other team');await dialog.getByRole('button',{name:'Save view',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Open',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('View name').fill('My rename');
  const [saved]= (await store.list({workspaceId:f.other.workspaceId})).views;const {revision,...value}=saved;
  await store.save({workspaceId:f.other.workspaceId,expectedRevision:revision,view:{...value,name:'Other window rename'}});
  await dialog.getByRole('button',{name:'Save view',exact:true}).click();
  await expect(page.locator('#notice')).toContainText('changed in another window');await expect(page.getByLabel('View name')).toHaveValue('My rename');
  await dialog.getByRole('button',{name:'Back to saved views',exact:true}).click();await page.locator('#leave-dialog').getByRole('button',{name:'Discard changes'}).click();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('button',{name:'Saved views',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Other window rename',exact:true})).toBeVisible();
 }finally{await app.close();await f.close();await rm(root,{recursive:true,force:true});}
});
