import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {builtAssets} from './built-assets-helper.js';
import {newRecordOpened,setNewRecordTitle,saveNewRecord} from './record-editing-helper.js';

async function fixture(run){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-task-ui-')),f=await labBookWorkspace(directory);
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json'),browserAssets:await builtAssets(directory)});
 try{await run(app,f);}finally{await app.close();await f.close();if(path.dirname(path.resolve(directory))!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-task-ui-'))throw Error('Unexpected cleanup directory');await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
}
test('discover and pin a disabled tool, then return to the filtered record list',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await fixture(async app=>{
  await page.goto(app.url);await page.goto(app.origin+'/#/records');await page.getByRole('searchbox',{name:'Search records',exact:true}).fill('observation');
  await page.locator('.task-guidance [data-action=tools]').click();await page.getByRole('searchbox',{name:'Search tools',exact:true}).fill('calculator');
  const card=page.locator('[data-tool-card=scientific-calculator]');await expect(card).toContainText('Available to enable');await card.getByRole('button',{name:'Enable tool',exact:true}).click();
  await expect(page).toHaveURL(/#\/tools$/);await expect(page.getByRole('searchbox',{name:'Search tools',exact:true})).toHaveValue('calculator');await card.getByRole('button',{name:'Pin tool',exact:true}).click();
  await expect(page.locator('.pinned-tools')).toContainText('Scientific calculator');await card.getByRole('button',{name:'Open',exact:true}).click();
  await expect(page).toHaveURL(/#\/modules\/scientific-calculator$/);await page.getByRole('button',{name:'Back to All records',exact:true}).click();
  await expect(page.getByRole('searchbox',{name:'Search records',exact:true})).toHaveValue('observation');
  // The way back is forgotten once the person goes somewhere else: a tool reached later from the Dashboard offers none.
  await page.locator('.task-guidance [data-action=tools]').click();await expect(page.locator('.task-return')).toHaveText('Back to All records');
  await page.evaluate(()=>{location.hash='#/workspace';});await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
  await page.evaluate(()=>{location.hash='#/modules/scientific-calculator';});await expect(page).toHaveURL(/#\/modules\/scientific-calculator$/);await expect(page.locator('main h1').first()).toBeVisible();await expect(page.locator('.task-return')).toHaveCount(0);
  await page.reload();await expect(page.locator('.pinned-tools')).toContainText('Scientific calculator');
  expect(errors).toEqual([]);
 });
});
test('contextual help keeps an unfinished record mounted and restores focus',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 await fixture(async(app,f)=>{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/notebooks/'+f.book.id);
  // Help with this task is one control in the title bar, in the same place on every page.
  const help=page.getByRole('button',{name:'Help with this task',exact:true});await expect(help).toHaveCount(1);const place=await help.boundingBox();
  await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create free-form note',exact:true}).click();
  // The new record is written on the record page and stays a draft, open, while help is read.
  await newRecordOpened(page);await setNewRecordTitle(page,'An unfinished observation');const title=page.locator('main h1').first();await expect(help).toHaveCount(1);expect(await help.boundingBox()).toEqual(place);await help.click();
  const dialog=page.getByRole('dialog',{name:'Help with this task',exact:true});await expect(dialog.locator('article')).toBeVisible();await expect(title).toHaveText('An unfinished observation');await expect(page.locator('#leave-dialog')).not.toBeVisible();
  await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(help).toBeFocused();await expect(title).toHaveText('An unfinished observation');await expect(page.getByRole('button',{name:'Save record',exact:true})).toBeVisible();
  await saveNewRecord(page);await expect(page.locator('.record-editing h1')).toHaveText('An unfinished observation');
  for(const width of [1440,390,320]){await page.setViewportSize({width,height:1000});await page.screenshot({path:test.info().outputPath('record-'+width+'.png'),fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 });
});
test('spreadsheet keyboard movement preserves cell text and saved values',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 await fixture(async app=>{
  await page.goto(app.url);await page.goto(app.origin+'/#/tools');const card=page.locator('[data-tool-card=spreadsheet]');await card.getByRole('button',{name:'Enable tool',exact:true}).click();await card.getByRole('button',{name:'Open',exact:true}).click();await page.getByRole('button',{name:'New spreadsheet',exact:true}).click();
  await page.getByLabel('Name',{exact:true}).fill('Keyboard observations');await page.getByLabel('Cell A1',{exact:true}).fill('9007199254740993');await page.keyboard.press('Shift+Enter');await expect(page.getByLabel('Cell A1',{exact:true})).toBeFocused();await expect(page.getByRole('button',{name:'Save spreadsheet',exact:true})).toBeVisible();await page.keyboard.press('Enter');await expect(page.getByLabel('Cell A2',{exact:true})).toBeFocused();await page.keyboard.press('Alt+ArrowRight');await expect(page.getByLabel('Cell B2',{exact:true})).toBeFocused();await page.keyboard.press('Shift+Enter');await expect(page.getByLabel('Cell B1',{exact:true})).toBeFocused();await page.getByLabel('Cell B1',{exact:true}).fill('=A1+1');await page.keyboard.press('Tab');await expect(page.getByLabel('Cell C1',{exact:true})).toBeFocused();
  await expect(page.getByLabel('Cell A1',{exact:true})).toHaveValue('9007199254740993');await expect(page.locator('[data-cell-result="0:1"]')).toHaveText('9.007199254740994e+15');await page.getByRole('button',{name:'Save spreadsheet',exact:true}).click();await expect(page.locator('[data-module-status]')).toHaveText('Saved');await page.reload();await expect(page.getByLabel('Cell B1',{exact:true})).toHaveValue('=A1+1');
 });
});
