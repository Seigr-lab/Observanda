import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {beekeepingFixture,beekeepingLabBook} from '../beekeeping-fixture.js';
import {labBookRoute} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {readProgressStream} from '../../src/web/progress-stream.js';
import {navigate,preferences} from './preferences-helper.js';
import {revealInEditor} from './record-editor-helper.js';
import {newRecordOpened,setNewRecordTitle,openTemplateValue} from './record-editing-helper.js';

for(const templated of [false,true])test(`create ${templated?'a template inspection':'an ordinary linked record'} from a large source without loading its body`,async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(10000);const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-linked-creation-')),lab=await beekeepingLabBook(directory),{book,notebook,hive,other}=beekeepingFixture({book:lab.content});if(!templated)hive.template=null;
 hive.sections=Array.from({length:templated?257:67},(_,i)=>({id:randomUUID(),title:'Retained observation '+i,body:'Unchanged source evidence '.repeat(100)}));
 const f=await lab.keep(book),app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const original=ResearchCatalogue.prototype.record,loaded=[],requests=[],errors=[],applyCommands=[];let created,plan,acknowledgement,interrupted=false,finished=false;
 ResearchCatalogue.prototype.record=function(id,...args){if(book.entries.some(r=>r.id===id))throw Error('Linked creation loaded an existing body');loaded.push(id);return original.call(this,id,...args);};
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const route=labBookRoute(new URL(request.url()).pathname);if(/\/api\/workspace\/read\/(selection|page)$/.test(route)||route==='/api/research/records/save')requests.push({path:route,body:request.postDataJSON()});if(route==='/api/research/drafts/review/apply')applyCommands.push(request.postDataJSON());});
 // Linked records are added from the record editor's activity and history area.
 const dialog=page.getByRole('dialog',{name:'Add linked record',exact:true}),reader=page.locator('.record-reader');
 try{
  await page.goto(app.url);
  if(templated){await navigate(page,'Preferences');await preferences(page,'Templates');const enabled=page.waitForResponse(r=>r.url().endsWith('/api/dashboard/pending')&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='save'&&r.ok());await page.getByRole('switch',{name:'Enable Beekeeping',exact:true}).check();await enabled;}
  await page.goto(app.origin+'/'+f.addressOf(hive.id)+'/read');await expect(reader).toContainText(hive.title);
  await (await revealInEditor(page,page.getByRole('button',{name:'Add linked record',exact:true}),'Activity and history')).click();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect(reader).toContainText(hive.title);expect(requests).toEqual([]);
  await (await revealInEditor(page,page.getByRole('button',{name:'Add linked record',exact:true}),'Activity and history')).click();await page.evaluate(hash=>location.hash=hash,f.addressOf(other.id)+'/read');await expect(dialog).not.toBeVisible();await expect(reader).toContainText(other.title);
  await page.goto(app.origin+'/'+f.addressOf(hive.id)+'/read');
  // Both open the new record on the record page as a draft; its title and fields are edited in their own dialogs.
  if(templated){
   await (await revealInEditor(page,page.getByRole('button',{name:'New inspection',exact:true}),'Activity and history')).click();await newRecordOpened(page);
   // The new inspection's own fields start empty.
   const queen=await openTemplateValue(page,'queen',notebook.configuration.sections.find(s=>s.key==='inspection').fields.findIndex(field=>field.key==='queen')+1);
   await expect(queen.locator('[data-custom-choice-selected]')).toHaveValue('');await queen.getByRole('button',{name:'Close',exact:true}).click();await expect(queen).not.toBeVisible();
  }
  else{await (await revealInEditor(page,page.getByRole('button',{name:'Add linked record',exact:true}),'Activity and history')).click();await dialog.getByRole('button',{name:'Create free-form note',exact:true}).click();await newRecordOpened(page);}
  await setNewRecordTitle(page,'New linked observation');expect(requests).toEqual([]);created=/\/records\/([^/]+)/.exec(new URL(page.url()).hash)?.[1];expect(created).toBeTruthy();expect(book.entries.some(record=>record.id===created)).toBe(false);
  // Initial Save commits the durable checkpoint through a retained review plan.
  // Interrupt its apply request, then prove retry keeps that exact identity.
  await page.context().route('**/lab-books/*/research/drafts/review/prepare',async route=>{const response=await route.fetch();plan=await readProgressStream(new Response(await response.body()),()=>{});await route.fulfill({response});});
  await page.context().route('**/lab-books/*/research/drafts/review/apply',async route=>{if(!interrupted){interrupted=true;return route.fulfill({status:503,json:{code:'IO',message:'Synthetic interrupted creation'}});}const response=await route.fetch();acknowledgement=await readProgressStream(new Response(await response.body()),()=>{});await route.fulfill({response});});
  const prepared=page.waitForResponse(r=>r.url().endsWith('/research/drafts/review/prepare')&&r.ok());await page.getByRole('button',{name:'Save record',exact:true}).click();await prepared;expect(plan).toMatchObject({recordId:created,newRecord:true,count:0,storageRevision:null});await expect(page.locator('main [role=alert]').first()).toContainText('Synthetic interrupted creation');await expect(page.locator('main h1').first()).toHaveText('New linked observation');
  expect(await f.workspace.catalogue(async store=>store.member(await store.snapshot(),created))).toBe(null);
  const saved=page.waitForResponse(r=>r.url().endsWith('/research/drafts/review/apply')&&r.ok());await page.getByRole('button',{name:'Save record',exact:true}).click();await saved;expect(acknowledgement).toMatchObject({recordDraftRecovered:true,recordId:created});expect(acknowledgement.book).toBeUndefined();await expect(page.locator('.record-editing h1')).toHaveText('New linked observation');
  expect(applyCommands).toHaveLength(2);expect(applyCommands[0]).toEqual({id:plan.id,workspaceId:book.id,expectedRevision:plan.revision});expect(applyCommands[1]).toEqual(applyCommands[0]);expect(loaded).toEqual([]);expect(requests).toEqual([]);
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await expect(page.locator('#entry-results')).toBeVisible();
  // A lab book address changes only the hash: reload so the source opens afresh, as a new visit would.
  await page.goto(app.origin+'/'+f.addressOf(hive.id)+'/read');await page.reload();await expect(reader.locator('h1')).toHaveText(hive.title);if(!templated)await page.getByRole('button',{name:'Show linked records',exact:true}).click();await page.getByRole('region',{name:templated?'Hive history':'Linked records',exact:true}).getByRole('link',{name:'New linked observation',exact:true}).click();await expect(reader.locator('h1')).toHaveText('New linked observation');expect(errors).toEqual([]);
  // The stored records are checked while the app is open: closing it clears the keys it was handed.
  ResearchCatalogue.prototype.record=original;
  {const saved=(await f.workspace.read()).book;expect(saved.entries.find(r=>r.id===hive.id)).toEqual(hive);expect(saved.entries.find(r=>r.id===other.id)).toEqual(other);
  const record=saved.entries.find(r=>r.id===created);expect(record.relations).toEqual([expect.objectContaining({type:'Documents',target:{workspaceId:book.id,kind:'record',id:hive.id}})]);expect(record.sections.length).toBeLessThan(10);expect(Boolean(record.template)).toBe(templated);expect(record.share).toBe(false);}
  finished=true;
 }finally{ResearchCatalogue.prototype.record=original;await app.close();if(!finished){await lab.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}}
 try{}finally{await lab.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
