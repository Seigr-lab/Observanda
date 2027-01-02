import {test,expect} from '@playwright/test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {surfaceJSON} from '../surface-figure-fixture.js';
import {RetainedFigureDocuments} from '../../src/retained-figure-document.js';
import {RecordValues} from '../../src/record-values.js';
import {testServer} from '../device-fixture.js';
import {revealInEditor} from './record-editor-helper.js';
// A person builds a 3D figure from pasted tables in a real record, and readers meet it.
test.use({launchOptions:{args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}});
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','run','work');
const morning='Depth (m),Day (d),Warmth (°C)\n0,1,14\n5,1,11\n10,1,7\n0,2,15\n5,2,12\n10,2,\n',evening=',0,5,10\n1,16,12,8\n2,17,13,9\n';

test('a 3D figure is made from pasted tables, superposed, saved, read, turned and opened again',async({page})=>{
 test.setTimeout(240000);page.setDefaultTimeout(20000);await mkdir(work,{recursive:true});const directory=await mkdtemp(path.join(work,'surface-editor-'));let fixture,app;
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  fixture=await labBookWorkspace(directory,{records:id=>sampleRecords(id).slice(0,1).map(entry=>({...entry,figures:[]}))});const record=fixture.records[0],storage=fixture.book.storage;
  app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  const dialog=page.getByRole('dialog',{name:/^(Add|Edit) figure$/}),recordURL=app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/records/'+record.id,field=name=>dialog.locator('[data-key="'+name+'"]'),importer=dialog.locator('[data-se-import]');
  const addFigure=async()=>(await revealInEditor(page,page.getByRole('button',{name:'Add 3D figure',exact:true}),'Evidence and results')).click();
  const stored=async()=>{const {book}=await storage.read(),{id}=book.entries.find(entry=>entry.id===record.id).figures[0],figure=(await new RecordValues(storage).read({workspaceId:fixture.book.workspaceId,recordId:record.id,field:'figure:'+id})).value.value;return {figure,logical:await surfaceJSON(await new RetainedFigureDocuments(storage,{readOnly:true}).open(figure))};};
  await page.goto(app.url);await page.goto(recordURL+'/read');await page.getByRole('button',{name:'Edit record',exact:true}).click();

  // Opening and closing keeps nothing.
  await addFigure();await expect(field('title')).toHaveValue('3D figure');await expect(dialog.locator('[data-writing="save"]')).toBeDisabled();await expect(dialog.locator('[data-writing="close"]')).toHaveText('Close');await dialog.locator('[data-writing="close"]').click();await expect(dialog).not.toBeVisible();
  await addFigure();await field('title').fill('Warmth of a pond');await field('description').fill('The pond is warmest at the surface in the evening.');

  // A refused table names the place; nothing is added.
  await dialog.getByRole('button',{name:'Import surfaces',exact:true}).click();const paste=importer.getByLabel('Paste the table here'),read=importer.getByRole('button',{name:'Read the table',exact:true});
  await paste.fill('x,y,height\n0,1,2\n0,1,3\n');await read.click();await expect(importer).toContainText('Line 3 gives x 0, y 1 again, already given on line 2.');await expect(dialog.locator('[data-se="choose"]')).toHaveCount(1);
  await paste.fill(morning);await read.click();await expect(importer).toContainText('3 x values and 2 y values.');await expect(importer).toContainText('1 place has no height and stays open.');
  await importer.getByLabel('Name',{exact:true}).fill('Morning');await importer.getByRole('button',{name:'Add as a new surface',exact:true}).click();await expect(dialog.locator('[data-se="choose"]')).toHaveCount(1);await expect(field('name')).toHaveValue('Morning');await expect(field('x-unit')).toHaveValue('m');
  await paste.fill(evening);await read.click();await expect(importer.getByLabel('How the table is laid out')).toHaveValue('matrix');await importer.getByLabel('Name',{exact:true}).fill('Evening');await importer.getByRole('button',{name:'Add as a new surface',exact:true}).click();await expect(dialog.locator('[data-se="choose"]')).toHaveCount(2);

  // One value by keyboard, then undone and done again.
  const cell=dialog.locator('[data-cell="0,0"]');await cell.fill('16.5');await cell.press('ArrowRight');await expect(dialog.locator('[data-cell="0,1"]')).toBeFocused();
  await dialog.getByRole('button',{name:'Undo',exact:true}).click();await expect(cell).toHaveValue('16');await dialog.getByRole('button',{name:'Redo',exact:true}).click();await expect(cell).toHaveValue('16.5');

  // What is missing is named beside its field, and saving waits for it.
  await field('name').fill('');await dialog.locator('[data-writing="save"]').click();await expect(dialog).toBeVisible();await expect(dialog.locator('#se-problem-name')).not.toBeEmpty();await expect(field('name')).toBeFocused();await field('name').fill('Evening');

  // The live view is how readers will first see it: both surfaces together.
  const live=dialog.locator('[data-se-live]');await expect(live.getByRole('application')).toBeVisible();await live.getByRole('checkbox',{name:'Show Morning',exact:true}).check();await expect(live.getByRole('checkbox',{name:'Show Evening',exact:true})).toBeChecked();
  await live.scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('surface-editor-wide.png')});await page.setViewportSize({width:360,height:740});expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);await page.screenshot({path:test.info().outputPath('surface-editor-narrow.png')});await page.setViewportSize({width:1280,height:900});
  await dialog.locator('[data-writing="save"]').click();await expect(dialog).not.toBeVisible({timeout:60000});
  const {figure,logical}=await stored();expect(figure.document.format).toBe('surface-document');expect(logical.title).toBe('Warmth of a pond');expect(logical.surfaces.map(surface=>surface.name)).toEqual(['Morning','Evening']);expect(logical.surfaces[0].heights).toEqual([[14,11,7],[15,12,null]]);expect(logical.surfaces[1].heights).toEqual([[16.5,12,8],[17,13,9]]);
  expect(logical.view.arrangement).toBe('overlay');expect([...logical.view.shown].sort()).toEqual(logical.surfaces.map(surface=>surface.id).sort());

  // Readers get the picture first, and the surfaces only when they ask to turn it.
  const operations=[];page.on('request',request=>{if(request.url().includes('/retained-figure')&&request.method()==='POST')operations.push(request.postDataJSON().operation);});
  await page.goto(recordURL+'/read');await page.reload();const reading=page.locator('[data-surface-figure]');await reading.scrollIntoViewIfNeeded();await expect(reading.getByRole('img',{name:logical.description,exact:true})).toBeVisible();expect(operations).not.toContain('surface');
  await expect(reading.getByRole('link',{name:'Values (CSV)',exact:true})).toBeVisible();await reading.getByRole('button',{name:'Open in 3D',exact:true}).click();await expect(reading.getByRole('application')).toBeVisible();await expect.poll(()=>operations.filter(operation=>operation==='surface').length).toBe(2);expect(operations).not.toContain('sources');
  await expect(reading.getByRole('img',{name:logical.description,exact:true})).toBeHidden();
  await reading.getByRole('button',{name:'Close the 3D view',exact:true}).click();await expect(reading.getByRole('application')).toHaveCount(0);await expect(reading.getByRole('img',{name:logical.description,exact:true})).toBeVisible();

  // The editor opens the saved figure as it is, and closing it changes nothing.
  await page.getByRole('button',{name:'Edit record',exact:true}).click();await (await revealInEditor(page,page.getByRole('button',{name:'Edit figure Warmth of a pond',exact:true}),'Evidence and results')).click();await expect(dialog.locator('[data-se="choose"]')).toHaveCount(2);await expect(field('description')).toHaveValue(logical.description);
  await dialog.locator('[data-se="choose"]').nth(1).click();await expect(dialog.locator('[data-cell="0,0"]')).toHaveValue('16.5');await dialog.locator('[data-writing="close"]').click();await expect(dialog).not.toBeVisible();expect((await stored()).figure).toEqual(figure);
  expect(errors).toEqual([]);
 }finally{await app?.close();await fixture?.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});}
});
