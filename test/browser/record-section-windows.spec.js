import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {ResearchDrafts} from '../../src/research-drafts.js';
import {RecordContent} from '../../src/record-content.js';
import {RecordWriting} from '../../src/record-writing.js';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';

test('long records page their sections in windows for reading, editing, finding and anchored links',async({page},info)=>{
 test.setTimeout(180000);const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-section-windows-')),f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].sections=Array.from({length:257},(_,i)=>({id:randomUUID(),title:'Observation '+(i+1),body:'Exact retained notes '+(i+1)+'. '+('Detail from this acquisition. '.repeat(10))}));return list;}}),e=f.records[0];
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 const content=new RecordContent(f.book.storage),target={workspaceId:f.book.workspaceId,recordId:e.id},writing=new RecordWriting(f.book.storage);
 const shown=page.locator('.record-sections>section[id]'),range=page.locator('.record-section-navigation [role=status]'),section=i=>page.locator('#record-section-'+e.sections[i].id);
 const go=async n=>{await page.getByLabel('Go to section number',{exact:true}).fill(String(n));await page.getByRole('button',{name:'Go',exact:true}).click();await expect(section(n-1)).toBeVisible();};
 const write=async(i,text)=>{await section(i).getByRole('button',{name:'Edit section',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Edit writing section',exact:true});await dialog.locator('.ProseMirror').fill(text);await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();await expect(section(i)).toContainText(text);};
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+e.id+'/read');
  // Reading shows one window of twelve sections with its position.
  await expect(shown).toHaveCount(12);await expect(range).toHaveText('Sections 1–12 of 257');await expect(page.getByRole('button',{name:'Previous sections',exact:true})).toBeDisabled();
  // Fields with a label above them share one line with the buttons beside them: every control in a row ends level.
  const nav=page.locator('.record-section-navigation'),bottoms=async list=>new Set(await Promise.all(list.map(item=>item.evaluate(node=>Math.round(node.getBoundingClientRect().bottom)))));
  expect(await bottoms([nav.getByRole('button',{name:'Previous sections',exact:true}),nav.getByRole('button',{name:'Next sections',exact:true}),nav.getByLabel('Go to section number',{exact:true}),nav.getByRole('button',{name:'Go',exact:true})])).toHaveProperty('size',1);
  expect(await bottoms([nav.getByLabel('Find section heading',{exact:true}),nav.getByRole('button',{name:'Find next',exact:true})])).toHaveProperty('size',1);
  await page.getByRole('button',{name:'Next sections',exact:true}).click();await expect(range).toHaveText('Sections 13–24 of 257');await expect(section(12)).toBeVisible();
  await page.getByRole('button',{name:'Previous sections',exact:true}).click();await expect(range).toHaveText('Sections 1–12 of 257');
  await page.getByLabel('Find section heading',{exact:true}).fill('Observation 257');await page.getByRole('button',{name:'Find next',exact:true}).click();await expect(section(256)).toBeVisible();await expect(range).toHaveText('Sections 257–257 of 257');
  await page.getByLabel('Find section heading',{exact:true}).fill('Absent heading');await page.getByRole('button',{name:'Find next',exact:true}).click();await expect(page.getByRole('alert')).toContainText('No section heading matches.');
  // Editing works in any window and keeps every other section.
  await page.getByRole('button',{name:'Edit record',exact:true}).click();await expect(page.getByRole('navigation',{name:'Record editing areas',exact:true})).toBeVisible();
  await go(1);await write(0,'Revised first observation');await go(131);await write(130,'Revised late observation');
  await go(134);await section(133).getByRole('button',{name:'Move down',exact:true}).click();
  await expect.poll(async()=>(await content.read({...target,offset:133})).sections.values.map(s=>s.id).slice(0,2)).toEqual([e.sections[134].id,e.sections[133].id]);
  await go(257);await page.getByRole('button',{name:'Add writing section',exact:true}).click();const added=page.getByRole('dialog',{name:'Edit writing section',exact:true});
  await added.getByLabel('Section heading',{exact:true}).fill('Final observations');await added.locator('.ProseMirror').fill('Closing notes.');await added.getByRole('button',{name:'Save changes',exact:true}).click();await expect(added).not.toBeVisible();
  await expect(page.getByRole('heading',{name:'Final observations',exact:true})).toBeVisible();
  const last=await content.read({...target,offset:257});expect(last.sections.total).toBe(258);expect(last.sections.values[0].title).toBe('Final observations');
  expect(JSON.stringify((await writing.read({...target,sectionId:e.sections[0].id})).value.body)).toContain('Revised first observation');
  expect(JSON.stringify((await writing.read({...target,sectionId:e.sections[130].id})).value.body)).toContain('Revised late observation');
  // An anchored link opens the window that holds its section, and paging moves focus with the window.
  await page.evaluate(({prefix,id,section})=>location.hash=prefix+id+'/read/'+section,{prefix:'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/',id:e.id,section:e.sections[211].id});
  await expect(section(211)).toBeFocused();await expect(shown).toHaveCount(12);await expect(page.locator('.record-sections')).toContainText('Exact retained notes 212.');
  await page.getByRole('button',{name:'Next sections',exact:true}).click();await expect(shown.first()).toBeFocused();
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:info.outputPath('section-windows-narrow.png')});
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('draft review names section changes, keeps choices when closed and saves the recovered record',async({page})=>{
 test.setTimeout(120000);const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-conflict-windows-')),f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].sections=Array.from({length:45},(_,i)=>({id:randomUUID(),title:'Section '+(i+1),body:'Original '+(i+1)}));return list;}}),base=(await f.book.storage.read()).book.entries.find(entry=>entry.id===f.records[0].id),mine=structuredClone(base),remote=structuredClone(base);
 for(let i=0;i<17;i++){mine.sections[i].body='My observation '+(i+1);remote.sections[i].body='Other observation '+(i+1);}
 const drafts=new ResearchDrafts(f.book.storage),id=randomUUID();await drafts.write({id,workspaceId:f.book.workspaceId,expectedRevision:null,changes:[{base,record:mine,expectedRevision:recordRevision(base)}]});await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:base.id,expectedRevision:recordRevision(base),record:remote}]});
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  try{
  // Drafts retained in a lab book are reviewed on that lab book's page.
  await page.goto(app.url);await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});
  const dialog=page.locator('dialog.record-draft-review'),status=dialog.getByText(/overlapping changes reviewed$/),position=dialog.getByText(/^Change \d+ of 17$/);
  const open=async()=>{const listing=page.getByRole('dialog',{name:'Recoverable record drafts',exact:true});if(!await listing.isVisible())await page.getByRole('button',{name:'Review drafts',exact:true}).click();await listing.getByRole('button',{name:'Review draft',exact:true}).click();await page.getByRole('button',{name:'Recover this draft',exact:true}).click();await expect(status).toBeVisible();};
  const keep=async version=>{await dialog.locator('.record-conflict-versions section',{hasText:version}).getByRole('button',{name:'Keep this version',exact:true}).click();};
  await open();await expect(status).toHaveText('0 of 17 overlapping changes reviewed');await expect(position).toHaveText('Change 1 of 17');
  // The change is named by its section, never by an internal id.
  await expect(dialog.locator('h3')).toHaveText('Sections / Section 1 / Section text');
  await dialog.getByRole('button',{name:'Close review',exact:true}).click();await expect(dialog).not.toBeVisible();expect((await drafts.read(id)).draft.changes[0].record).toEqual(mine);
  // Choices are kept when the review is closed and reopened.
  await open();await keep('Your draft');await expect(status).toHaveText('1 of 17 overlapping changes reviewed');
  await dialog.getByRole('button',{name:'Next change',exact:true}).click();await expect(position).toHaveText('Change 2 of 17');await keep('Current saved version');await expect(status).toHaveText('2 of 17 overlapping changes reviewed');
  await dialog.getByRole('button',{name:'Close review',exact:true}).click();await open();await expect(status).toHaveText('2 of 17 overlapping changes reviewed');
  await expect(dialog.getByRole('button',{name:'Save recovered record',exact:true})).toBeDisabled();await expect(position).toHaveText('Change 1 of 17');await dialog.getByRole('button',{name:'Next change',exact:true}).click();await expect(position).toHaveText('Change 2 of 17');
  for(let i=2;i<17;i++){await dialog.getByRole('button',{name:'Next change',exact:true}).click();await expect(position).toHaveText('Change '+(i+1)+' of 17');await keep('Your draft');await expect(status).toHaveText((i+1)+' of 17 overlapping changes reviewed');}
  await dialog.getByRole('button',{name:'Save recovered record',exact:true}).click();await expect(dialog).not.toBeVisible();
  const writing=new RecordWriting(f.book.storage),body=async i=>JSON.stringify((await writing.read({workspaceId:f.book.workspaceId,recordId:base.id,sectionId:base.sections[i].id})).value.body);
  expect(await body(0)).toContain('My observation 1');expect(await body(1)).toContain('Other observation 2');
  for(let i=2;i<17;i++)expect(await body(i)).toContain('My observation '+(i+1));expect(await body(17)).toContain('Original 18');
  await expect.poll(async()=>(await drafts.list({workspaceId:f.book.workspaceId})).drafts.length).toBe(0);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true});}
});
