import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {openRecordWriting} from './record-editing-helper.js';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {researchReference} from '../../src/web/research-reference.js';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {createFigure} from '../../src/web/figure-model.js';
import {RecordWriting} from '../../src/record-writing.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';

async function fixture(page,{figures=false,large=false}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-book-reader-')),sectionId=randomUUID();let sections=[{id:sectionId,title:'Notes in this record',body:'Preserved section content.'}];
 if(large)sections=Array.from({length:36},(_,i)=>({id:i===35?sectionId:randomUUID(),title:'Observation '+(i+1),body:i<34?'Saved '+i+' '+('x'.repeat(59980)):'Saved late writing '+i}));
 // The workspace folder is named workspace; a matching title means opening it changes nothing.
 const f=await labBookWorkspace(directory,{workspaceTitle:'workspace',records:id=>{
  const base=sampleRecords(id)[2],list=Array.from({length:7},(_,i)=>({...structuredClone(base),id:randomUUID(),title:'Reading '+i,body:'Complete observation '+i,sections:[],figures:[],attachments:[],relations:[],tags:['reading'],occurredOn:'2026-10-0'+(i+1)}));
  if(figures){
   const plot=createFigure();plot.x.min=0;plot.x.max=10;plot.y.min=0;plot.y.max=10;
   plot.series[0].points=[{x:-10,y:-10,error:null},{x:5,y:5,error:2},{x:20,y:20,error:null}];
   for(const record of list)record.figures=[structuredClone(plot)];
  }
  list[6].sections=sections;
  return list;
 }});
 const record=f.records[6],href=researchReference({workspaceId:f.book.workspaceId,kind:'record',id:f.records[0].id});
 {
  const stored=(await f.book.storage.read()).book.entries.find(entry=>entry.id===record.id);
  const body={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Complete observation 6. '},{type:'text',text:'Earlier observation',marks:[{type:'link',attrs:{href,title:'Earlier observation',target:'_self',nofollow:false}}]},{type:'text',text:' External method',marks:[{type:'link',attrs:{href:'https://example.org/method',title:'Method',target:'_blank',nofollow:false}}]}]}]};
  body.content[0].content.push({type:'text',text:' Jump to notes',marks:[{type:'link',attrs:{href:'#record-section-'+sectionId,title:'Notes',target:'_self',nofollow:false}}]});
  await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:record.id,expectedRevision:recordRevision(stored),record:{...stored,body}}]});
 }
 if(large){
  const writing=new RecordWriting(f.book.storage);
  for(const section of sections.slice(-2)){const command={workspaceId:f.book.workspaceId,recordId:record.id,sectionId:section.id},value=await writing.read(command);section.body='Exact late writing '+section.title+' '+('x'.repeat(59940));await writing.save({...command,expectedRevision:value.revision,value:{title:section.title,body:section.body}});}
  expect(await f.book.storage.catalogue(async store=>{const snapshot=await store.snapshot();return (await store.member(snapshot,record.id)).bytes;})).toBeGreaterThan(2*1024*1024);
 }
 const before=await f.book.storage.outline(),app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[],selections=[],windows=[],fullReads=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{const url=new URL(r.url()).pathname;if(url.endsWith('/workspace/read/selection'))selections.push(r.postDataJSON());if(url.endsWith('/workspace/read/record-content'))windows.push(r.postDataJSON());if(['/notebook','/workspace/read/page'].some(route=>url.endsWith(route)))fullReads.push(url);if(url.endsWith('/research/records/save'))writes.push(url);});
 await page.goto(app.url);await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});await expect(page.locator('.records-table tbody tr')).toHaveCount(7);
 return {...f,app,record:{id:record.id,sections},before,href,errors,selections,windows,fullReads,writes,close:async()=>{await app.close();await f.close();await rm(directory,{recursive:true,force:true});}};
}

test('read full lab-book pages, follow visible links, return to the book and explicitly enter editing',async({page},info)=>{
 test.setTimeout(120000);
 const f=await fixture(page),entries=page.locator('[data-reading-record]');
 try{
  await page.getByRole('button',{name:'Read lab book',exact:true}).click();await expect(entries).toHaveCount(5);await expect(page).toHaveURL(/\/read$/);
  await expect(entries.first()).toContainText('Complete observation 6');await expect(entries.last()).toContainText('Complete observation 2');await expect(page.locator('[contenteditable=true]')).toHaveCount(0);
  expect(f.selections).toEqual([]);expect(f.windows).toHaveLength(5);expect(f.windows.every(command=>command.snapshotId===f.before.etag&&command.pagedHeader===true)).toBe(true);
  const readingURL=page.url();await entries.first().locator('.prose').getByRole('link',{name:'Jump to notes',exact:true}).click();await expect(page).toHaveURL(readingURL);await expect(entries.first().locator('section').filter({has:page.getByRole('heading',{name:'Notes in this record',exact:true})})).toBeFocused();
  const link=entries.first().locator('.prose').getByRole('link',{name:'Earlier observation',exact:true});
  expect(await link.evaluate(a=>{const s=getComputedStyle(a);return s.color!==getComputedStyle(a.parentElement).color&&s.textDecorationLine.includes('underline');})).toBe(true);
  await entries.first().getByText('Links in this record',{exact:true}).click();await expect(entries.first().locator('.record-link-listing')).toContainText(f.href);
  await link.click();await expect(page.locator('.record-reader h1')).toHaveText('Reading 0');await expect(page.locator('[contenteditable=true]')).toHaveCount(0);
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await expect(entries).toHaveCount(5);await expect(page.getByRole('button',{name:'Read lab book',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Next records',exact:true}).click();await expect(entries).toHaveCount(2);await expect(entries.first()).toContainText('Complete observation 1');
  await entries.first().getByRole('button',{name:'Evidence and record details',exact:true}).click();await expect(page.locator('.record-reader h1')).toHaveText('Reading 1');
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await expect(entries).toHaveCount(2);
  await page.getByRole('button',{name:'Previous records',exact:true}).click();await expect(entries).toHaveCount(5);
  await page.reload();await expect(entries).toHaveCount(5);
  await page.screenshot({path:info.outputPath('lab-book-reading-desktop.png')});await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.setProperty('--app-font-size','32px'));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await entries.first().scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('lab-book-reading-narrow.png')});
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.style.removeProperty('--app-font-size'));
  await entries.first().getByRole('button',{name:'Edit record',exact:true}).click();await expect(page.locator('.record-editing h1')).toHaveText('Reading 6');await openRecordWriting(page);
  const field=page.locator('.document-field').first(),editorLink=field.getByRole('link',{name:'Earlier observation',exact:true});
  await editorLink.click();const inspector=field.getByRole('group',{name:'Link destination',exact:true});await expect(inspector).toBeVisible();await expect(inspector).toContainText(f.href);
  const bounds=await inspector.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,content:el.closest('.document-field').querySelector('.document-content').getBoundingClientRect().top}));expect(bounds.bottom).toBeLessThanOrEqual(bounds.content);
  await inspector.getByRole('button',{name:'Open link',exact:true}).click();await expect(page.locator('.record-reader h1')).toHaveText('Reading 0');
  expect((await f.book.storage.read()).etag).toBe(f.before.etag);expect(f.writes).toEqual([]);expect(f.fullReads).toEqual([]);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('book reading keeps copied figures clipped to their own axes after pagination and refresh',async({page},info)=>{
 test.setTimeout(120000);
 const f=await fixture(page,{figures:true}),entries=page.locator('[data-reading-record]');
 const check=async()=>{
  const plots=await entries.locator('.figure-series-graphic').evaluateAll(nodes=>nodes.map(node=>{
   const reference=node.getAttribute('clip-path'),id=reference.match(/^url\(#(.+)\)$/)?.[1],target=id&&document.getElementById(id);
   return {reference,resolved:target?.tagName==='clipPath',local:node.closest('[data-reading-record]')===target?.closest('[data-reading-record]'),unique:id?[...document.querySelectorAll('[id]')].filter(el=>el.id===id).length:0};
  }));
  expect(plots.length).toBeGreaterThan(0);for(const plot of plots){expect(plot.resolved).toBe(true);expect(plot.local).toBe(true);expect(plot.unique).toBe(1);}
 };
 try{
  await page.getByRole('button',{name:'Read lab book',exact:true}).click();await expect(entries).toHaveCount(5);await check();
  await entries.first().locator('svg').screenshot({path:info.outputPath('book-figure-clipping.png')});
  await page.getByRole('button',{name:'Next records',exact:true}).click();await expect(entries).toHaveCount(2);await check();
  await page.reload();await expect(entries).toHaveCount(5);await check();
  await page.getByRole('button',{name:'Refresh records',exact:true}).click();await expect(entries).toHaveCount(5);await check();
  expect((await f.book.storage.read()).etag).toBe(f.before.etag);expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('a failed reading page can retry and switching view discards a late content response',async({page})=>{
 const f=await fixture(page);let release;
 try{
  await page.context().route('**/workspace/read/record-content',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'IO',message:'Synthetic page interruption'})}));
  await page.getByRole('button',{name:'Read lab book',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Synthetic page interruption');await expect(page.locator('[data-reading-record]')).toHaveCount(0);
  await page.context().unroute('**/workspace/read/record-content');await page.getByRole('button',{name:'Refresh records',exact:true}).click();await expect(page.locator('[data-reading-record]')).toHaveCount(5);
  let entered;const ready=new Promise(resolve=>entered=resolve),waiting=new Promise(resolve=>release=resolve);
  await page.context().route('**/workspace/read/record-content',async route=>{const response=await route.fetch();entered();await waiting;await route.fulfill({response});});
  await page.getByRole('button',{name:'Next records',exact:true}).click();await ready;
  await page.getByRole('button',{name:'Record list',exact:true}).click();await expect(page.locator('.records-table tbody tr')).toHaveCount(7);release();
  await page.unrouteAll({behavior:'wait'});await expect(page.locator('[data-reading-record]')).toHaveCount(0);await expect(page.getByRole('button',{name:'Record list',exact:true})).toHaveAttribute('aria-pressed','true');
  expect((await f.book.storage.read()).etag).toBe(f.before.etag);expect(f.errors).toEqual([]);
 }finally{release?.();await f.close();}
});


test('lab-book reading pages a large saved record and late siblings without whole-record hydration',async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,{large:true}),original=ResearchCatalogue.prototype.record,entries=page.locator('[data-reading-record]'),record=f.record,heavy=page.locator('[data-reading-record="'+record.id+'"]');
 ResearchCatalogue.prototype.record=()=>{throw Error('Book reading reconstructed an original record');};
 try{
  const queryResponse=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/research/records/query')&&response.request().postDataJSON()?.limit===5);
  await page.getByRole('button',{name:'Read lab book',exact:true}).click();await expect(entries).toHaveCount(5);await expect(heavy.locator('.prose section[id]')).toHaveCount(4);
  const pinnedSnapshot=(await (await queryResponse).json()).snapshotId;expect([...new Set(f.windows.filter(command=>command.recordId===record.id).map(command=>command.snapshotId))]).toEqual([pinnedSnapshot]);
  await entries.nth(1).evaluate(node=>window.retainedSiblingCard=node);
  await heavy.getByLabel('Go to section number',{exact:true}).fill('33');await heavy.getByRole('button',{name:'Go',exact:true}).click();await expect(heavy.getByRole('heading',{name:'Observation 36',exact:true})).toBeVisible();
  expect(await entries.nth(1).evaluate(node=>node===window.retainedSiblingCard)).toBe(true);await expect(heavy.locator('.prose section[id]')).toHaveCount(4);
  // A failed independent window keeps the last successfully displayed content.
  let failed=false;await page.context().route('**/workspace/read/record-content',async route=>{const command=route.request().postDataJSON();if(!failed&&command.recordId===record.id&&command.offset===28){failed=true;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'IO',message:'Synthetic selected reading interruption'})});}else await route.continue();});
  await heavy.getByRole('button',{name:'Previous sections',exact:true}).click();await expect(heavy.getByRole('alert')).toContainText('Synthetic selected reading interruption');await expect(heavy.getByRole('heading',{name:'Observation 36',exact:true})).toBeVisible();
  await heavy.getByRole('button',{name:'Try again',exact:true}).click();await expect(heavy.getByRole('heading',{name:'Observation 29',exact:true})).toBeVisible();await page.context().unroute('**/workspace/read/record-content');
  // An unloaded in-record anchor resolves within this card, not another record.
  await heavy.locator('.prose').getByRole('link',{name:'Jump to notes',exact:true}).click();await expect(heavy.locator('[id="reading-'+record.id+'-record-section-'+record.sections[35].id+'"]')).toBeFocused();
  // Update the saved head without permitting this open book page to drift.
  const writer=new RecordWriting(f.book.storage),target={workspaceId:f.book.workspaceId,recordId:record.id,sectionId:record.sections[0].id},selected=await writer.read(target);await writer.save({...target,expectedRevision:selected.revision,value:{title:'Later saved heading',body:'Later saved content '+selected.value.body.slice(20)}});
  // A completed background poll must preserve the pinned page, including during Next.
  await page.evaluate(()=>{document.activeElement?.blur();window.dispatchEvent(new Event('focus'));});await expect(page.locator('[data-workspace-refresh-status]')).toContainText('New saved changes are available.');
  await heavy.getByLabel('Go to section number',{exact:true}).fill('1');await heavy.getByRole('button',{name:'Go',exact:true}).click();await expect(heavy.getByRole('heading',{name:'Observation 1',exact:true})).toBeVisible();await expect(heavy).not.toContainText('Later saved heading');
  expect([...new Set(f.windows.filter(command=>command.recordId===record.id).map(command=>command.snapshotId))]).toEqual([pinnedSnapshot]);
  await page.getByRole('button',{name:'Next records',exact:true}).click();await expect(entries).toHaveCount(2);await expect(entries.first()).toContainText('Complete observation 1');
  await entries.first().getByRole('button',{name:'Evidence and record details',exact:true}).click();await expect(page.locator('.record-reader h1')).toHaveText('Reading 1');await expect(page.getByRole('button',{name:'History',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await expect(entries).toHaveCount(2);
  await page.getByRole('button',{name:'Refresh records',exact:true}).click();await expect(entries).toHaveCount(5);await expect(heavy.getByRole('heading',{name:'Later saved heading',exact:true})).toBeVisible();
  expect(f.selections).toEqual([]);expect(f.fullReads).toEqual([]);expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
 }finally{ResearchCatalogue.prototype.record=original;await f.close();}
});
