import {test,expect} from '@playwright/test';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {RetainedFigureDocuments} from '../../src/retained-figure-document.js';
import {revealInEditor} from './record-editor-helper.js';

test('copy a calculated plot into panels and inspect its exact source chain while reading the lab book',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-figure-reading-'));
 const f=await labBookWorkspace(directory,{records:id=>{const [seed]=sampleRecords(id);Object.assign(seed,{figures:[],sections:[],attachments:[],relations:[]});delete seed.results;return [seed];}}),record=f.records[0],materials=new ResearchMaterials(f.book.storage),bytes=Buffer.from('Counter,Value\n18446744073709551615,2\n18446744073709551616,3');
 const session=await materials.startImport({recordId:record.id,name:'PRIVATE-returned.csv',size:bytes.length});await materials.appendImport(session.id,0,[bytes]);const artifact=await materials.finishImport(session.id);
 const columns=[['Counter','integer'],['Value','decimal']].map(([name,representation])=>({name,representation,radix:10,unit:'',missing:[],time:{kind:'none',reference:'',resolution:'',uncertainty:''}}));
 const dataset=await materials.dataset({recordId:record.id,title:'Exact returned observations',artifact,columns}),mapping={x:0,xKind:'category',values:[{column:1,error:null}],group:null,operation:'raw',kind:'line',order:'source',mode:'replace',decimal:'.'};
 const calculation=await materials.plot({recordId:record.id,title:'Calculated response',dataset,mapping});
 const current=(await f.book.storage.read()).book.entries.find(e=>e.id===record.id);await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:record.id,expectedRevision:recordRevision(current),record:{...current,figures:[calculation.figure]}}]});
 const app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences')}),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const dialog=page.locator('#dialog'),editor=page.getByRole('dialog',{name:/^(Add|Edit) figure$/}),picker=page.getByRole('dialog',{name:'Copy saved plot',exact:true});page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/research/records/values/save'))writes.push(r);});
 try{
  await page.goto(app.url);await page.evaluate(({project,book,id})=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id,{project:f.project.id,book:f.book.id,id:record.id});
  await (await revealInEditor(page,page.getByRole('button',{name:'Add multi-panel figure',exact:true}),'Evidence and results')).click();const area=async value=>{await expect(editor.locator('[data-fe-part]')).toBeEnabled();await editor.locator('[data-fe-part]').selectOption(value);await expect(editor.locator('[data-authored-editor]')).toHaveAttribute('aria-busy','false');};
  // The multi-panel figure is edited in the retained property editor: the figure title is its first property,
  // and each saved plot copied into it becomes a panel whose observations keep their calculation source.
  await expect(editor.locator('[data-fe-value]')).toHaveValue('Data figure');await editor.locator('[data-fe-value]').fill('Linked source panels');await expect(editor.locator('[data-writing-status]')).toHaveText('Recovery checkpoint saved.');
  for(let i=0;i<2;i++){await editor.getByRole('button',{name:'Copy saved plot',exact:true}).click();await picker.getByRole('button',{name:calculation.figure.title,exact:true}).click();await expect(picker).not.toBeVisible();await expect(editor.locator('[data-fe-panel]')).toHaveAttribute('max',String(i+1));await editor.locator('[data-fe-panel]').fill(String(i+1));await editor.locator('[data-fe="panel"]').click();await area('points');await expect(editor.getByRole('button',{name:'Inspect original calculation',exact:true})).toHaveCount(1);await area('figure');}
  await editor.getByRole('button',{name:'Save changes',exact:true}).click();await expect(editor).not.toBeVisible({timeout:60000});
  const saved=await f.book.storage.read(),stored=saved.book.entries[0];const composed=await new RetainedFigureDocuments(f.book.storage).open(stored.figures[1]),panels=(await composed.window({collection:'panels',offset:0,limit:4})).items;expect(panels).toHaveLength(2);
  for(const panel of panels){const series=(await composed.window({collection:'series',plotId:panel.plotId,offset:0,limit:1})).items[0],point=(await composed.window({collection:'points',plotId:panel.plotId,seriesId:series.id,offset:0,limit:1})).items[0];expect(point.value.source.origin.ref).toEqual(calculation.ref);}expect(stored.results).toBeUndefined();
  await page.reload();await expect(page.locator('.record-reader h1')).toHaveText(record.title);
  await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});await page.getByRole('button',{name:'Read lab book',exact:true}).click();
  const reader=page.locator('[data-reading-record]');await expect(reader).toHaveCount(1);await expect(page.locator('[contenteditable=true]')).toHaveCount(0);
  // The reader draws each retained figure inline and lists the composed figure's calculation source.
  const drawings=reader.locator('[data-retained-figure-drawing] img'),composedDrawing=drawings.last();await expect(drawings).toHaveCount(2);await expect(composedDrawing).toHaveAttribute('alt','Linked source panels');
  await composedDrawing.scrollIntoViewIfNeeded();await expect.poll(()=>composedDrawing.evaluate(image=>image.complete&&image.naturalWidth>0)).toBe(true);
  const sourceList=reader.locator('[data-retained-figure-sources]').last();await expect(sourceList).not.toHaveAttribute('aria-busy','true');await expect(sourceList.getByRole('button',{name:'Inspect calculation',exact:true})).toHaveCount(1);await expect(sourceList).toContainText(calculation.ref.revision.slice(0,12));
  await sourceList.getByRole('button',{name:'Inspect calculation',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Calculated response',exact:true})).toBeVisible();await expect(dialog).toContainText(calculation.ref.revision);await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();
  // The lab book reader opens the multi-panel figure in its bounded retained-figure reader; each observation leads to its exact calculation source.
  await reader.locator('[data-action="material-retained-figure"]').last().click();await expect(dialog.getByRole('heading',{name:'Retained figure',exact:true})).toBeVisible();await expect(dialog.locator('[data-rf-position="panel"]')).toHaveAttribute('max','2');
  await dialog.getByRole('button',{name:'Inspect observation',exact:true}).first().click();await dialog.getByRole('button',{name:'Inspect source measurements',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Plot point',exact:true})).toBeVisible();
  await expect(dialog).toContainText('Page 1, row 1');await expect(dialog.getByRole('button',{name:'Add retained figure to record',exact:true})).toHaveCount(0);
  await dialog.getByRole('button',{name:'Horizontal coordinates - column 1',exact:true}).click();await expect(dialog.locator('[data-measurement-inspection]')).toContainText('18446744073709551615');
  await expect(dialog.locator('[data-action="material-measurement-retain"]')).toHaveCount(0);
  await dialog.locator('[data-action="material-measurement-inspect"]').filter({hasText:'Inspect original'}).click();
  const download=page.waitForEvent('download');await dialog.locator('[data-action="material-measurement-download"]').click();expect(await readFile(await (await download).path())).toEqual(bytes);
  await dialog.locator('[data-action="material-measurement-back-source"]').click();await expect(dialog.locator('[data-measurement-inspection]')).toContainText('Exact integer (base 10)');await expect(dialog.locator('[data-measurement-inspection]')).toContainText('18446744073709551615');
  await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(reader).toHaveCount(1);expect(writes).toHaveLength(1);expect(await f.book.storage.read()).toEqual(saved);expect(errors).toEqual([]);
  await page.setViewportSize({width:800,height:600});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await reader.locator('[data-action="material-retained-figure"]').last().scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('figure-source-reading-narrow.png')});
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
