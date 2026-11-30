import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {defaultColumn} from '../../src/web/dataset-schema.js';
import {startServer} from '../../src/server.js';
import {RetainedFigureDocuments} from '../../src/retained-figure-document.js';
import {openEvidence} from './record-editor-helper.js';
test('create a retained heatmap, edit, add and remove its threshold bands in the figure dialog and inspect its saved matrix',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-heatmap-ui-')),f=await labBookWorkspace(directory),record=f.records[0],m=new ResearchMaterials(f.book.storage),bytes=Buffer.from('Trial,Reference,Gap\n'+Array.from({length:6},(_,r)=>Array.from({length:5},(_,c)=>['Trial '+c,'Reference '+r,r*5+c].join(',')).join('\n')).join('\n'));
 const upload=await m.startImport({recordId:record.id,name:'matrix.csv',size:bytes.length});await m.appendImport(upload.id,0,[bytes]);const artifact=await m.finishImport(upload.id);await m.dataset({recordId:record.id,title:'Reference gaps',artifact,columns:['Trial','Reference','Gap'].map((label,i)=>({...defaultColumn({label}),representation:i===2?'integer':'text'}))});
 const app=await startServer({root:f.root,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')}),errors=[];page.on('pageerror',e=>errors.push(e.message));const dialog=page.locator('#dialog');
 try{
  await page.goto(app.url);await page.evaluate(([project,book,id])=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id,[f.project.id,f.book.id,record.id]);await openEvidence(page);await dialog.locator('.material-list li').filter({hasText:'Reference gaps'}).getByRole('button',{name:'Inspect',exact:true}).click();await dialog.getByRole('button',{name:'Create reproducible figure'}).click();await dialog.getByLabel('Chart type').selectOption('heatmap');await dialog.getByLabel('Split series by').selectOption('1');await dialog.getByLabel('Gap · Exact integer (base 10)',{exact:true}).check();
  await dialog.getByLabel('Measured quantity / unit').fill('Gap (µs)');await dialog.locator('[data-heatmap-band="1"]').getByLabel('Inclusive upper threshold').fill('12');await dialog.locator('[data-heatmap-band="1"]').getByLabel('Band label').fill('Accepted');await dialog.getByRole('button',{name:'Calculate & retain figure'}).click();await expect(dialog.locator('.figure-heatmap-cell')).toHaveCount(5);await expect(dialog.getByRole('spinbutton',{name:'Series',exact:true})).toHaveAttribute('max','6');await expect(dialog.locator('svg')).toContainText('Accepted');await dialog.getByRole('button',{name:'Add retained figure to record'}).click();
  // The retained figure opens in the figure dialog. Its Heatmap thresholds area edits a band, adds bands between their neighbours and removes a bounded band.
  const added=page.getByRole('dialog',{name:/^(Add|Edit) figure$/}),editor=added.locator('[data-source-presentation]'),idle=()=>expect(editor).toHaveAttribute('aria-busy','false');
  const property=async(name,value)=>{await editor.locator('[data-fe-property]').selectOption(name);await idle();await editor.locator('[data-fe-value]').fill(value);await editor.locator('[data-fe="apply"]').click();await idle();await expect(editor.locator('[data-fe-value]')).toHaveValue(value);};
  await expect(added).toBeVisible();await expect(editor.locator('[data-fe-part]')).toBeEnabled();await editor.locator('[data-fe-part]').selectOption('thresholds');await idle();await expect(editor).toContainText('1 of 3');
  await editor.getByRole('spinbutton',{name:'Item position',exact:true}).fill('2');await editor.locator('[data-fe="position"]').click();await idle();await expect(editor).toContainText('2 of 3');await property('max','15');
  await editor.getByRole('button',{name:'Add threshold band',exact:true}).click();await idle();await expect(editor).toContainText('3 of 4');await property('label','Review band');await property('max','25');
  await editor.getByRole('button',{name:'Add threshold band',exact:true}).click();await idle();await expect(editor).toContainText('4 of 5');
  await editor.getByRole('button',{name:'Remove threshold band',exact:true}).click();await editor.getByRole('button',{name:'Confirm removal',exact:true}).click();await idle();await expect(editor).toContainText('4 of 4');await expect(editor.getByRole('button',{name:'Remove threshold band',exact:true})).toBeDisabled();
  await added.locator('[data-writing="save"]').click();await expect(added).toBeHidden({timeout:30000});
  const stored=(await f.book.storage.read()).book.entries.find(r=>r.id===record.id).figures.at(-1),bands=(await (await new RetainedFigureDocuments(f.book.storage).open(stored)).header()).header.heatmap.thresholds;
  expect(stored).toMatchObject({kind:'retained',source:{kind:'analysis'}});expect(bands.map(b=>b.max)).toEqual([0,15,25,null]);expect(bands.map(b=>b.label)).toEqual(['Low','Accepted','Review band','High']);
  // The reader's bounded figure view draws the whole saved matrix with the new band in its key.
  await page.reload();await page.getByRole('button',{name:'Read record',exact:true}).click();await page.locator('.record-reader [data-action="material-retained-figure"][data-figure-id="'+stored.id+'"]').click();
  await expect(dialog.locator('.figure-heatmap-cell')).toHaveCount(5);await expect(dialog.locator('svg')).toContainText('Review band');expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true});}
});
