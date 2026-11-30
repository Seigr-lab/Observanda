import {test,expect} from '@playwright/test';
import {newRecordOpened,setNewRecordTitle,saveNewRecord} from './record-editing-helper.js';
import {workDirectory} from '../../scripts/work-directory.js';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {RetainedFigureDocuments} from '../../src/retained-figure-document.js';
import {testServer} from '../device-fixture.js';
import {revealInEditor} from './record-editor-helper.js';
const cars='Year,Make,Model,Description,Price\n1997,Ford,E350,"ac, abs, moon",3000.00\n1999,Chevy,"Venture ""Extended Edition""",,4900.00\n1999,Chevy,"Venture ""Extended Edition, Very Large""",,5000.00\n1996,Jeep,Grand Cherokee,"MUST SELL!\nair, moon roof, loaded",4799.00';
// A figure on a new record imports mixed-source data from a file: Add figure sends the person to Evidence,
// where the file is reviewed, mapped and grouped into series, and the made figure returns to the figure dialog.
test('mixed source data can be reviewed, mapped, grouped and saved without replacing the figure during preview',async({page})=>{
 test.setTimeout(240000);page.setDefaultTimeout(20000);
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'figure-import-')),errors=[],title='Imported vehicle prices';
 const f=await labBookWorkspace(directory),app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const dialog=page.getByRole('dialog',{name:/^(Add|Edit) figure$/}),evidence=page.locator('#dialog'),editor=dialog.locator('[data-authored-editor]');
 const noSidewaysScroll=async()=>{expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);};
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(app.url);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
  await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book,{project:f.project.id,book:f.book.id});
  await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create observation',exact:true}).click();
  const recordId=await newRecordOpened(page);await setNewRecordTitle(page,title);await saveNewRecord(page);
  await (await revealInEditor(page,page.getByRole('button',{name:'Add figure',exact:true}),'Evidence and results')).click();
  await expect(editor).toHaveAttribute('aria-busy','false');
  await dialog.getByRole('button',{name:'Import data from a file',exact:true}).click();await expect(dialog).toHaveCount(0);

  // The original file keeps quoted commas, doubled quotes and a line break inside a quoted field.
  await evidence.getByLabel('Original file',{exact:true}).setInputFiles({name:'cars.csv',mimeType:'text/csv',buffer:Buffer.from(cars)});
  await evidence.getByRole('button',{name:'Import original',exact:true}).click();
  await expect(evidence.locator('.material-list li').filter({hasText:'cars.csv'})).toBeVisible({timeout:30000});
  await evidence.getByRole('button',{name:'Create dataset',exact:true}).click();await evidence.getByLabel('Title',{exact:true}).fill('Vehicle prices');
  await evidence.getByRole('button',{name:'Preview mapping',exact:true}).click();const mapping=evidence.getByRole('region',{name:'Mapping preview'});
  await expect(mapping).toContainText('Venture "Extended Edition, Very Large"');await expect(mapping).toContainText('MUST SELL!');
  await page.setViewportSize({width:800,height:600});await mapping.scrollIntoViewIfNeeded();await noSidewaysScroll();await page.setViewportSize({width:1440,height:1000});
  await evidence.getByRole('button',{name:'Create dataset',exact:true}).click();await expect(evidence.getByRole('region',{name:'Dataset values'})).toContainText('4900',{timeout:30000});
  await evidence.getByRole('button',{name:'Edit schema & exclusions',exact:true}).click();
  for(const index of [0,4]){const column=evidence.locator('[data-material-column="'+index+'"]');if(index)await column.locator('..').locator('summary').first().click();await column.locator('[data-schema="representation"]').selectOption('decimal');}
  await evidence.getByRole('button',{name:'Save dataset revision',exact:true}).click();await expect(evidence.getByRole('region',{name:'Dataset values'})).toBeVisible({timeout:30000});

  // The figure maps Year to the coordinate and Price to the value, as a scatter plot with one series per make.
  await evidence.getByRole('button',{name:'Create reproducible figure',exact:true}).click();await evidence.getByLabel('Title',{exact:true}).fill(title);
  await evidence.getByLabel('Chart type',{exact:true}).selectOption('scatter');
  await evidence.getByLabel('Horizontal column',{exact:true}).selectOption('0');await evidence.getByLabel('Horizontal representation',{exact:true}).selectOption('number');
  for(const value of await evidence.locator('[data-material-value]').all())if(await value.isChecked())await value.uncheck();
  await evidence.locator('[data-material-value="4"]').check();await evidence.getByLabel('Split series by',{exact:true}).selectOption('1');
  await evidence.getByRole('button',{name:'Calculate & retain figure',exact:true}).click();
  await expect(dialog).toBeVisible({timeout:60000});await expect(dialog.locator('[data-authored-status]')).toHaveText('The retained plot is in this recovery checkpoint.',{timeout:30000});
  await expect(editor).toHaveAttribute('aria-busy','false');
  await editor.locator('[data-fe-part]').selectOption('series');await expect(editor).toHaveAttribute('aria-busy','false');await expect(editor).toContainText('1 of 3');

  // Choosing a plot to append stays a choice until Import plot is used; the figure keeps its three series.
  await dialog.locator('[data-authored-import] summary').click();const sources=dialog.locator('[data-authored-source] [data-choices] select');await expect(sources).toBeEnabled();await expect(sources).toContainText(title);
  await dialog.locator('[data-authored-mode]').selectOption('append');await expect(dialog.getByRole('button',{name:'Import plot',exact:true})).toBeEnabled();await expect(editor).toContainText('1 of 3');
  await noSidewaysScroll();await page.setViewportSize({width:800,height:600});expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await noSidewaysScroll();await page.setViewportSize({width:1440,height:1000});

  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).toHaveCount(0);
  const record=(await f.book.storage.read()).book.entries.find(entry=>entry.id===recordId);expect(record.title).toBe(title);expect(record.figures).toHaveLength(1);expect(record.figures[0].kind).toBe('retained');
  const reader=await new RetainedFigureDocuments(f.book.storage).open(record.figures[0]),plotId=(await reader.window({collection:'panels',offset:0,limit:1})).items[0].plotId,header=(await reader.header({plotId})).header,series=[];
  for await(const item of reader.items({collection:'series',plotId})){const points=[];for await(const point of reader.items({collection:'points',plotId,seriesId:item.id}))points.push(point.value.y);series.push([item.value.name,points]);}
  expect(header.kind).toBe('scatter');expect(series).toEqual([['Ford',[3000]],['Chevy',[4900,5000]],['Jeep',[4799]]]);
  await page.reload();await expect(page.locator('main')).toContainText(title,{timeout:20000});
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
