import {test,expect} from '@playwright/test';
import {figurePoints} from './figure-authoring-controls.js';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {startServer} from '../../src/server.js';
import {openEvidence} from './record-editor-helper.js';
import {saveRecordValue} from './record-editing-helper.js';
const column=(name,representation)=>({name,representation,radix:10,unit:'',missing:[{value:'',meaning:'Not acquired'}],time:{kind:'none',reference:'',resolution:'',uncertainty:''}});

test('native figure authoring retains the exact difference of large counters and exposes its pinned source',async({page})=>{
 test.setTimeout(90000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-exact-figure-ui-')),f=await labBookWorkspace(directory),m=new ResearchMaterials(f.book.storage),recordId=f.records[0].id;
 const bytes=Buffer.from('Take,Delta\nA,9007199254740993\nA,-9007199254740992\n');
 const upload=await m.startImport({recordId,name:'counter-deltas.csv',size:bytes.length});await m.appendImport(upload.id,0,[bytes]);const artifact=await m.finishImport(upload.id);
 await m.dataset({recordId,title:'Exact counter deltas',artifact,columns:[column('Take','text'),column('Delta','integer')]});
 const app=await startServer({root:f.root,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(app.url);await page.evaluate(([project,book,id])=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id,[f.project.id,f.book.id,recordId]);await openEvidence(page);
  const dialog=page.locator('#dialog');await dialog.locator('.material-list li').filter({hasText:'Exact counter deltas'}).getByRole('button',{name:'Inspect',exact:true}).click();
  await dialog.getByRole('button',{name:'Create reproducible figure'}).click();await dialog.getByLabel('Title',{exact:true}).fill('Exact total delta');
  await dialog.getByLabel('Transformation').selectOption('sum');await dialog.getByLabel('Chart type').selectOption('bar');await dialog.locator('[data-material-value="1"]').check();
  await dialog.getByRole('button',{name:'Calculate & retain figure'}).click();await expect(dialog.locator('svg')).toBeVisible({timeout:30000});
  await expect(dialog).toContainText('Groups and summaries are calculated with exact rational values. Only the final coordinates are converted for plotting.');
  // The figure is retained as its own document; its single bar is the exact sum, 1.
  const retained=(await m.heads()).find(h=>h.kind==='analysis'),doc=await m.read(retained),panels=await figurePoints(f.book.storage,doc.content.figure);expect(panels[0][0][0].y).toBe(1);
  await dialog.getByText('Calculation coverage',{exact:true}).click();await dialog.getByRole('button',{name:'Inspect source rows & exclusions'}).click();
  await expect(dialog.getByRole('region',{name:'Dataset values'})).toContainText('9007199254740993');
  await dialog.getByRole('button',{name:'Back to evidence'}).click();await dialog.locator('.material-list li').filter({hasText:'Exact total delta'}).getByRole('button',{name:'Inspect',exact:true}).click();
  await dialog.getByRole('button',{name:'Add retained figure to record'}).click();await saveRecordValue(page.locator('dialog.record-writing[open]'));
  await page.reload();await openEvidence(page);await dialog.locator('.material-list li').filter({hasText:'Exact total delta'}).getByRole('button',{name:'Inspect',exact:true}).click();
  await expect(dialog).toContainText('Groups and summaries are calculated with exact rational values.');
  const placed=(await f.book.storage.read()).book.entries.find(r=>r.id===recordId).figures.find(v=>v.id===doc.content.figure.id);expect((await figurePoints(f.book.storage,placed))[0][0][0].y).toBe(1);expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true});}
});
