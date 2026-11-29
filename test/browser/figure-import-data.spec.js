import {test,expect} from '@playwright/test';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {workDirectory} from '../../scripts/work-directory.js';
import {testServer} from '../device-fixture.js';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {RetainedFigureDocuments} from '../../src/retained-figure-document.js';
import {revealInEditor} from './record-editor-helper.js';

// A new figure on a record starts from a data file: the person adds the original file, maps its
// columns in Evidence, makes the reproducible figure, and the figure returns to the same figure value.
test('a new record figure imports data from a file through Evidence and returns with its retained source',async({page})=>{
 test.setTimeout(240000);page.setDefaultTimeout(20000);
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'figure-import-data-')),f=await labBookWorkspace(directory),record=f.records[0];
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const dialog=page.getByRole('dialog',{name:/^(Add|Edit) figure$/}),evidence=page.locator('#dialog');
 const noSidewaysScroll=async()=>{expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);};
 try{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id);
  await (await revealInEditor(page,page.getByRole('button',{name:'Add figure',exact:true}),'Evidence and results')).click();
  await expect(dialog.locator('[data-authored-editor]')).toHaveAttribute('aria-busy','false');
  await dialog.getByRole('button',{name:'Import data from a file',exact:true}).click();
  await expect(dialog).toHaveCount(0);

  // Evidence opens at adding an original file and says the figure is waiting for it.
  await expect(evidence.getByLabel('Original file',{exact:true})).toBeVisible();
  await expect(evidence.locator('[data-material-figure-target]')).toContainText('Making a figure for this record.');
  await evidence.getByLabel('Original file',{exact:true}).setInputFiles({name:'growth.csv',mimeType:'text/csv',buffer:Buffer.from('day,height\n1,10\n2,20\n3,30')});
  await evidence.getByRole('button',{name:'Import original',exact:true}).click();
  await expect(evidence.locator('.material-list li').filter({hasText:'growth.csv'})).toBeVisible({timeout:30000});
  await expect(evidence.locator('[data-material-figure-target]')).toBeVisible();

  await evidence.getByRole('button',{name:'Create dataset',exact:true}).click();await evidence.getByLabel('Title',{exact:true}).fill('Seedling growth');
  await evidence.getByRole('button',{name:'Preview mapping',exact:true}).click();await expect(evidence.getByRole('region',{name:'Mapping preview'})).toContainText('30');
  await evidence.getByRole('button',{name:'Create dataset',exact:true}).click();await expect(evidence.getByRole('region',{name:'Dataset values'})).toContainText('30',{timeout:30000});
  await evidence.getByRole('button',{name:'Edit schema & exclusions',exact:true}).click();
  for(const index of [0,1]){const column=evidence.locator('[data-material-column="'+index+'"]');if(index)await column.locator('..').locator('summary').first().click();await column.locator('[data-schema="representation"]').selectOption('decimal');}
  await evidence.getByRole('button',{name:'Save dataset revision',exact:true}).click();await expect(evidence.getByRole('region',{name:'Dataset values'})).toBeVisible({timeout:30000});

  await evidence.getByRole('button',{name:'Create reproducible figure',exact:true}).click();await evidence.getByLabel('Title',{exact:true}).fill('Seedling height');
  await evidence.getByLabel('Horizontal column',{exact:true}).selectOption('0');await evidence.getByLabel('Horizontal representation',{exact:true}).selectOption('number');
  await evidence.locator('[data-material-value="0"]').uncheck();await evidence.locator('[data-material-value="1"]').check();
  await evidence.getByRole('button',{name:'Calculate & retain figure',exact:true}).click();

  // The made figure comes back into the same figure value, imported into its kept draft.
  await expect(dialog).toBeVisible({timeout:60000});await expect(evidence).not.toBeVisible();
  await expect(dialog.locator('[data-authored-status]')).toHaveText('The retained plot is in this recovery checkpoint.',{timeout:30000});
  await expect(dialog.locator('[data-authored-editor]')).toHaveAttribute('aria-busy','false');
  await noSidewaysScroll();
  await page.setViewportSize({width:800,height:600});
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await noSidewaysScroll();
  await page.setViewportSize({width:1440,height:1000});

  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).toHaveCount(0);
  const analysis=(await new ResearchMaterials(f.book.storage).list({recordId:record.id,kind:'analysis'})).items.find(item=>item.title==='Seedling height');expect(analysis).toBeTruthy();
  const saved=(await f.book.storage.read()).book.entries.find(entry=>entry.id===record.id).figures.at(-1);expect(saved.kind).toBe('retained');
  const reader=await new RetainedFigureDocuments(f.book.storage).open(saved),plotId=(await reader.window({collection:'panels',offset:0,limit:1})).items[0].plotId,series=(await reader.window({collection:'series',plotId,offset:0,limit:1})).items[0];
  const point=(await reader.window({collection:'points',plotId,seriesId:series.id,offset:0,limit:1})).items[0];
  expect(point.value.source.origin.ref).toEqual(expect.objectContaining({kind:'analysis',id:analysis.id,revision:analysis.revision}));
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
