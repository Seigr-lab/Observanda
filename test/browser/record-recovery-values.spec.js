import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createFigure} from '../../src/web/figure-model.js';
import {ResearchDrafts} from '../../src/research-drafts.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {proseText} from '../../src/web/prose-model.js';

// Opens the only listed draft in the review that saves it: list, preview, then review.
async function openReview(page){
 await page.getByRole('button',{name:'Review drafts',exact:true}).click();
 await page.getByRole('dialog',{name:'Recoverable record drafts',exact:true}).getByRole('button',{name:'Review draft',exact:true}).click();
 await page.locator('.record-draft-preview [data-preview-recover]').click();
}
// One retained version in the review, found by its heading.
const versionIn=(page,dialog)=>name=>dialog.locator('.record-conflict-versions>section').filter({has:page.getByRole('heading',{name,exact:true})});

test('draft conflict review displays numerical figure settings and preserves the selected values',async({page})=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-conflict-values-')),figure=createFigure();
 figure.series[0].points=[{x:3,y:4,error:null}];figure.x.min=1;
 const f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].figures=[figure];return list;}}),before=(await f.book.storage.read()).book.entries,base=before.find(entry=>entry.id===f.records[0].id),mine=structuredClone(base),remote=structuredClone(base);
 mine.figures[0].x.min=0;remote.figures[0].x.min=-2;
 await new ResearchDrafts(f.book.storage).write({id:randomUUID(),workspaceId:f.book.workspaceId,expectedRevision:null,changes:[{base,record:mine,expectedRevision:recordRevision(base)}]});
 await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:base.id,expectedRevision:recordRevision(base),record:remote}]});
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(app.url);await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});await openReview(page);
  const dialog=page.locator('.record-draft-review'),version=versionIn(page,dialog);
  await expect(dialog.locator('[role=status]').first()).toContainText('0 of 1');
  await expect(version('Your draft').locator('pre')).toContainText('"min": 0');
  await expect(version('Current saved version').locator('pre')).toContainText('"min": -2');
  await expect(version('Version you started from').locator('pre')).toContainText('"min": 1');
  // Saving waits for a version to be chosen for each overlapping change.
  await expect(dialog.getByRole('button',{name:'Save recovered record',exact:true})).toBeDisabled();
  await dialog.locator('[data-review=choose-mine]').click();await expect(dialog.locator('[role=status]').first()).toContainText('1 of 1');
  await expect(dialog.locator('[data-review=choose-mine]')).toHaveText('Selected version');
  await dialog.getByRole('button',{name:'Save recovered record',exact:true}).click();await expect(dialog).toHaveCount(0,{timeout:30000});
  await expect(page.locator('.record-reader h1')).toHaveText(base.title);
  const saved=(await f.book.storage.read()).book;expect(saved.entries[0].figures[0].x.min).toBe(0);expect(saved.entries.slice(1)).toEqual(before.slice(1));expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true});}
});

test('long conflict values page independently and choosing a version restores its complete evidence',async({page},info)=>{
 test.setTimeout(90000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-conflict-parts-')),figure=createFigure();
 figure.series[0].points=Array.from({length:800},(_,i)=>({x:i,y:1,error:null}));
 const f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].figures=[figure];list[0].body='Original interpretation';return list;}}),base=(await f.book.storage.read()).book.entries.find(entry=>entry.id===f.records[0].id),mine=structuredClone(base),remote=structuredClone(base);
 mine.body='Local exact 9007199254740993 / 3 <authored> 😀 '.repeat(800)+'LOCAL END';remote.body='Saved interpretation '.repeat(1600)+'REMOTE END';
 for(const p of mine.figures[0].series[0].points)p.y=2;for(const p of remote.figures[0].series[0].points)p.y=3;
 const drafts=new ResearchDrafts(f.book.storage),id=randomUUID();await drafts.write({id,workspaceId:f.book.workspaceId,expectedRevision:null,changes:[{base,record:mine,expectedRevision:recordRevision(base)}]});
 await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:base.id,expectedRevision:recordRevision(base),record:remote}]});
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(app.url);await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});await openReview(page);
  const dialog=page.locator('.record-draft-review'),version=versionIn(page,dialog),local=version('Your draft'),saved=version('Current saved version');
  const idle=()=>expect(dialog.getByRole('button',{name:'Close review',exact:true})).toBeEnabled();
  await expect(dialog.locator('[role=status]').first()).toContainText('0 of 2');
  await expect(local.locator('pre')).toContainText('Local exact');await expect(local.locator('pre')).not.toContainText('LOCAL END');
  // Each version pages on its own: moving through your draft leaves the saved version where it was.
  const savedFirst=await saved.locator('pre').textContent();
  await local.locator('[data-review=value-mine-next]').click();await idle();
  await expect(saved.locator('pre')).toHaveText(savedFirst);await expect(saved.locator('[data-review=value-stored-previous]')).toBeDisabled();
  await expect(local.locator('[data-review=value-mine-previous]')).toBeEnabled();await local.locator('[data-review=value-mine-previous]').click();await idle();
  const parts=[];for(;;){const value=await local.locator('pre').textContent();expect(value.length).toBeLessThanOrEqual(4096);parts.push(value);const next=local.locator('[data-review=value-mine-next]');if(!await next.isEnabled())break;await next.click();await idle();}
  expect(proseText(JSON.parse(parts.join('')))).toBe(mine.body);await expect(local.locator('pre')).toContainText('LOCAL END');await expect(dialog.locator('authored')).toHaveCount(0);
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='150%');expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);await local.locator('.inline-actions').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('conflict-value-parts-narrow.png')});
  await dialog.getByRole('button',{name:'Close review',exact:true}).click();await expect(dialog).toHaveCount(0);expect((await drafts.read(id)).draft.changes[0].record).toEqual(mine);
  await page.getByRole('button',{name:'Review drafts',exact:true}).click();const listing=page.getByRole('dialog',{name:'Recoverable record drafts',exact:true});
  await listing.getByRole('button',{name:'Review draft',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('draft-list-large-text-narrow.png')});await listing.getByRole('button',{name:'Review draft',exact:true}).click();
  await page.locator('.record-draft-preview [data-preview-recover]').click();
  await expect(local.locator('pre')).toContainText('Local exact');await dialog.locator('[data-review=choose-mine]').click();await expect(dialog.locator('[role=status]').first()).toContainText('1 of 2');
  await dialog.getByRole('button',{name:'Next change',exact:true}).click();await idle();
  await expect(local.locator('pre')).toContainText('"y": 2');await expect(saved.locator('pre')).toContainText('"y": 3');
  while(await saved.locator('[data-review=value-stored-next]').isEnabled()){await saved.locator('[data-review=value-stored-next]').click();await idle();}
  await expect(saved.locator('pre')).toContainText('"x": 799');await dialog.locator('[data-review=choose-stored]').click();await expect(dialog.locator('[role=status]').first()).toContainText('2 of 2');
  await dialog.getByRole('button',{name:'Save recovered record',exact:true}).click();await expect(dialog).toHaveCount(0,{timeout:30000});
  await expect(page.locator('.record-reader h1')).toHaveText(base.title);expect(await drafts.read(id)).toBe(null);
  const result=(await f.book.storage.read()).book.entries[0];expect(proseText(result.body)).toBe(mine.body);expect(result.figures).toEqual(remote.figures);expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true});}
});
