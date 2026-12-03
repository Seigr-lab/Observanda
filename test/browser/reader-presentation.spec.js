import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {researchReference} from '../../src/web/research-reference.js';
import {testServer} from '../device-fixture.js';
import {attemptFixture} from '../fixtures/attempts.js';

const edits='[data-action="writing-edit"],[data-action^="record-value-"],[data-action^="stored-section-"],[data-action^="stored-figure-"],[data-action^="stored-media-"],[data-action="record-activity-create"],[data-action="workflow-new-run"],[data-action="record-removal-open"],[data-action="record-location-open"],[data-action="material-repeat"],[contenteditable=true]';
test('reading is distinct from editing and preserves readable tables and retained sources through book navigation',async({page},info)=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-reading-presentation-')),f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id),[first,second]=list;first.title='Measured observation';second.title='Related method';first.figures=[];first.attachments=[];first.sections=[{id:randomUUID(),title:'Detailed observation',body:'Readable preserved writing.'}];return [first,second];}});
 const stored=(await f.book.storage.read()).book.entries,record=stored.find(entry=>entry.id===f.records[0].id),related=stored.find(entry=>entry.id===f.records[1].id);
 const columns=Array.from({length:16},(_,i)=>'Measurement '+(i+1)),table={type:'book_table',attrs:{version:1,id:randomUUID(),title:'Complete measurement table',headers:columns,rows:[columns.map((_,i)=>'Exact retained value '+(i+1))]}};
 const bodyDocument={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Follow the related method',marks:[{type:'link',attrs:{href:researchReference({workspaceId:f.book.workspaceId,kind:'record',id:related.id}),title:'Related method',target:'_self',nofollow:false}}]}]},table]};
 const materials=new ResearchMaterials(f.book.storage),bytes=Buffer.from('Original synthetic observation');
 const upload=await materials.startImport({recordId:record.id,name:'observations.txt',size:bytes.length,provenance:'Synthetic reader qualification'});await materials.appendImport(upload.id,0,[bytes]);const artifact=await materials.finishImport(upload.id);
 const analysis=await materials.analysis({recordId:record.id,title:'Retained method analysis',inputs:[artifact],tool:'Synthetic reader',version:'1',parameters:'Exact retained method',outputs:[]});
 // Record text may name one evidence file; reading the link opens that file.
 bodyDocument.content.push({type:'paragraph',content:[{type:'text',text:'Read the original observations',marks:[{type:'link',attrs:{href:researchReference({workspaceId:f.book.workspaceId,kind:'record',id:record.id,selector:{version:1,kind:'evidence',id:artifact.id}}),title:'',target:'_self',nofollow:false}}]}]});
 const next={...record,body:bodyDocument,attempt:attemptFixture(),results:{version:1,statements:[{id:randomUUID(),kind:'number',title:'Retained reading result',text:'Exact recorded outcome',basis:'retained',source:{...analysis,workspaceId:f.book.workspaceId,label:'Retained method analysis'},limitations:'Synthetic observations'}]}};
 await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:record.id,expectedRevision:recordRevision(record),record:next}]},{receipt:true});
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[],wholeReads=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/\/api\/workspace\/read\/(selection|page)$/.test(new URL(r.url()).pathname))wholeReads.push(r.url());});
 const reader=page.locator('.record-reader'),dialog=page.locator('#dialog');
 const checkTable=async(surface)=>{
  const viewport=surface.getByRole('region',{name:'Complete measurement table',exact:true});await expect(viewport).toBeVisible();
  const dimensions=await viewport.evaluate(node=>{node.scrollLeft=node.scrollWidth;const table=node.querySelector('table'),last=table.querySelector('tr').lastElementChild;return {scrollable:node.scrollWidth>node.clientWidth,scrolled:node.scrollLeft>0,lastVisible:last.getBoundingClientRect().right<=node.getBoundingClientRect().right+2,contained:document.documentElement.scrollWidth<=innerWidth+1};});
  expect(dimensions).toEqual({scrollable:true,scrolled:true,lastVisible:true,contained:true});
  await expect(viewport.locator('xpath=preceding-sibling::*[1]')).toHaveText('Scroll sideways to see all columns. You can also focus the table and use the arrow keys.');
  const heading=viewport.locator('th').first();expect(await heading.evaluate(node=>getComputedStyle(node).overflowWrap)).toBe('normal');
  await viewport.evaluate(node=>{node.scrollLeft=0;node.scrollIntoView({block:'center'});});
 };
 try{
  await page.setViewportSize({width:1920,height:1032});await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id+'/read');await expect(reader.getByRole('heading',{name:record.title,exact:true})).toBeVisible();const before=(await f.book.storage.outline()).etag;
  await expect(reader.locator(edits)).toHaveCount(0);await expect(page.locator('.record-toolbar [data-action="record-edit"]')).toBeVisible();
  // Reading is not squeezed: the text column reaches its readable maximum, or the whole area when that is narrower.
  expect(await reader.evaluate(node=>node.getBoundingClientRect().width>=Math.min(node.parentElement.getBoundingClientRect().width,parseFloat(getComputedStyle(node).maxWidth))-1)).toBe(true);
  await checkTable(reader);await page.screenshot({path:info.outputPath('record-reader-wide-table.png')});
  await reader.getByRole('button',{name:'Open evidence & analysis',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Evidence & analysis',exact:true})).toBeVisible();await expect(dialog.getByRole('button',{name:/Create dataset|Record external analysis|Import file set/})).toHaveCount(0);
  await dialog.locator('.material-list li').filter({hasText:'Retained method analysis'}).getByRole('button',{name:'Inspect',exact:true}).click();await expect(dialog).toContainText('Exact retained method');await expect(dialog.locator('[data-action="material-attach"]')).toHaveCount(0);await dialog.getByRole('button',{name:'Back to evidence',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Evidence & analysis',exact:true})).toBeVisible();await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(reader.locator(edits)).toHaveCount(0);
  // Each file's actions stay on one line beside its long hash, and a file can be linked from the record text.
  await reader.getByRole('button',{name:'Open evidence & analysis',exact:true}).click();const file=dialog.locator('.material-list li').filter({hasText:'observations.txt'});
  for(const name of ['Inspect','Copy link']){const control=file.getByRole('button',{name,exact:true});await expect(control).toBeVisible();expect(await control.evaluate(node=>node.scrollWidth<=node.clientWidth&&node.getClientRects().length===1&&getComputedStyle(node).whiteSpace==='nowrap')).toBe(true);}
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await reader.getByRole('link',{name:'Read the original observations',exact:true}).click();await expect(dialog).toContainText('Synthetic reader qualification');await expect(dialog.locator('[data-action="material-attach"]')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Back to evidence',exact:true}).click();await expect(dialog.locator('.material-list li').filter({hasText:'observations.txt'})).toBeVisible();await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(reader.locator(edits)).toHaveCount(0);
  await page.getByRole('button',{name:'Edit record',exact:true}).click();await expect(page.locator('.record-editing [data-action="writing-edit"]').first()).toBeVisible();await page.getByRole('button',{name:'Read record',exact:true}).click();await expect(reader.locator(edits)).toHaveCount(0);
  await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/notebooks/'+f.book.id+'/read');const card=page.locator('[data-reading-record="'+record.id+'"]');await expect(card).toBeVisible();await expect(card.locator(edits)).toHaveCount(0);await expect(card).not.toContainText('Supporting analysis is retained privately');
  await card.getByRole('button',{name:/Retained method analysis/}).click();await expect(dialog).toContainText('Exact retained method');await expect(dialog.locator('[data-action="material-attach"]')).toHaveCount(0);await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(card).toBeVisible();await checkTable(card);
  await page.setViewportSize({width:800,height:600});await checkTable(card);await page.screenshot({path:info.outputPath('lab-book-reader-narrow.png')});await page.setViewportSize({width:1440,height:1000});
  await card.getByRole('link',{name:'Follow the related method',exact:true}).first().click();await expect(reader.getByRole('heading',{name:related.title,exact:true})).toBeVisible();await expect(reader.locator(edits)).toHaveCount(0);await expect(page).toHaveURL(/\/read$/);
  await page.getByRole('button',{name:'Back to records',exact:true}).click();await expect(card).toBeVisible();await expect(page).toHaveURL(new RegExp('/notebooks/'+record.notebookId+'/read$'));
  expect((await f.book.storage.outline()).etag).toBe(before);expect(wholeReads).toEqual([]);expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
