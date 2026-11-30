import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {workDirectory} from '../../scripts/work-directory.js';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {RetainedFigureDocuments} from '../../src/retained-figure-document.js';
import {revealInEditor} from './record-editor-helper.js';
import {newRecordOpened,setNewRecordTitle,saveNewRecord} from './record-editing-helper.js';

// Numbers typed in the figure dialog are kept exactly or refused: a value the plotted binary number
// cannot represent stays as typed, is marked invalid and blocks Save changes instead of being rounded.
test('figure dialog numeric fields refuse silent rounding while preserving the typed input',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(20000);
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'figure-input-')),title='Precision input checks';
 const f=await labBookWorkspace(directory),app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const dialog=page.getByRole('dialog',{name:/^(Add|Edit) figure$/}),editor=dialog.locator('[data-authored-editor]'),value=editor.locator('[data-fe-value]');
 const idle=()=>expect(editor).toHaveAttribute('aria-busy','false');
 const area=async name=>{await expect(editor.locator('[data-fe-part]')).toBeEnabled();await editor.locator('[data-fe-part]').selectOption(name);await idle();};
 const apply=async()=>{await editor.getByRole('button',{name:'Apply to draft',exact:true}).click();await idle();};
 const property=async(name,typed)=>{await editor.locator('[data-fe-property]').selectOption(name);await idle();await value.fill(typed);await apply();await expect(value).toHaveValue(typed);await expect(value).not.toHaveAttribute('aria-invalid','true');};
 const refused=async(field,typed)=>{await field.fill(typed);await expect(field).toHaveAttribute('aria-invalid','true');await apply();await expect(editor).toContainText('loses precision');await expect(field).toHaveValue(typed);};
 const add=async()=>{await editor.locator('[data-fe="add"]').click();await idle();};
 try{
  await page.goto(app.url);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
  await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});
  await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create observation',exact:true}).click();
  const recordId=await newRecordOpened(page);await setNewRecordTitle(page,title);await saveNewRecord(page);
  const stored=async()=>(await f.book.storage.read()).book.entries.find(entry=>entry.id===recordId);
  await (await revealInEditor(page,page.getByRole('button',{name:'Add figure',exact:true}),'Evidence and results')).click();await idle();

  // Observations: the first series gets an exact value after a refused one; Save changes is blocked meanwhile.
  await area('points');await add();await property('x','0');await editor.locator('[data-fe-property]').selectOption('y');await idle();
  await refused(value,'9007199254740993.0');
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).toBeVisible();await expect(value).toHaveValue('9007199254740993.0');expect((await stored()).figures??[]).toHaveLength(0);
  await value.fill('1.0000000000000002');await expect(value).not.toHaveAttribute('aria-invalid','true');await apply();await expect(value).toHaveValue('1.0000000000000002');

  // A second series keeps its own observation; returning to the first shows its exact value.
  await area('series');await add();await expect(editor).toContainText('2 of 2');
  await area('points');await editor.getByRole('spinbutton',{name:'Series position',exact:true}).fill('2');await editor.locator('[data-fe="series"]').click();await idle();await add();await property('x','0');await property('y','2');
  await editor.getByRole('spinbutton',{name:'Series position',exact:true}).fill('1');await editor.locator('[data-fe="series"]').click();await idle();await expect(value).toHaveValue('1.0000000000000002');

  // A boundary annotation refuses an inexact position and keeps the exact one.
  await area('annotations');await add();await editor.getByLabel('Annotation label',{exact:true}).fill('Decision boundary');
  const start=editor.getByLabel('Position / interval start',{exact:true});await refused(start,'0.10000000000000000001');
  await start.fill('0.25');await expect(start).not.toHaveAttribute('aria-invalid','true');await apply();await expect(editor.locator('[data-fe-create]')).toHaveCount(0);await expect(editor).toContainText('1 of 1');

  // An axis bound below the smallest binary number is refused; clearing it keeps automatic bounds.
  await area('figure');await editor.locator('[data-fe-property]').selectOption('y.min');await idle();await refused(value,'1e-999');
  await value.fill('');await expect(value).not.toHaveAttribute('aria-invalid','true');await apply();

  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).toHaveCount(0,{timeout:30000});
  const figure=(await stored()).figures[0],reader=await new RetainedFigureDocuments(f.book.storage).open(figure),plotId=(await reader.window({collection:'panels',offset:0,limit:1})).items[0].plotId,values=[],annotations=[];
  for await(const series of reader.items({collection:'series',plotId}))for await(const point of reader.items({collection:'points',plotId,seriesId:series.id}))values.push(point.value.y);
  for await(const item of reader.items({collection:'annotations',plotId}))annotations.push(item.value);
  expect(values).toEqual([1.0000000000000002,2]);expect(annotations.map(({kind,start,label})=>({kind,start,label}))).toEqual([{kind:'boundary',start:.25,label:'Decision boundary'}]);expect((await reader.header({plotId})).header.y.min??null).toBe(null);
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
