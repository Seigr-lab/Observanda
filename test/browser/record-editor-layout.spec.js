import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {test,expect} from '@playwright/test';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';

test('the record editor keeps the writing in the centre and its properties beside it, stacked in a narrow window',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1440,height:900});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-layout-')),f=await labBookWorkspace(directory),record=f.records[0],app=await startServer({root:f.root,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
 try{
  await page.goto(app.url);await page.evaluate(([project,book,id])=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id,[f.project.id,f.book.id,record.id]);
  const properties=page.getByRole('complementary',{name:'Record properties',exact:true}),writing=page.locator('.record-writing-surface');
  await expect(properties.locator('[data-record-publication]')).toBeVisible();
  await expect(properties.getByRole('button',{name:'Edit record date',exact:true})).toBeVisible();
  // Wide screens: the writing starts in the first screen and the properties sit to its right.
  const [work,side]=[await writing.boundingBox(),await properties.boundingBox()];
  expect(side.x).toBeGreaterThan(work.x+work.width-1);expect(work.y).toBeLessThan(900);
  // The record page is a work page: in a large window it uses the full width, with no empty band beside the properties.
  await page.setViewportSize({width:1904,height:960});await expect(page.locator('.page-frame')).toHaveAttribute('data-page-width','wide');
  await expect.poll(async()=>page.evaluate(()=>document.querySelector('.page-frame').getBoundingClientRect().right-document.querySelector('.record-editor-properties').getBoundingClientRect().right)).toBeLessThan(64);
  // A single value opens in a form dialog as wide as every other form dialog, not in the wide writing dialog.
  await properties.getByRole('button',{name:'Edit record date',exact:true}).click();const dialog=page.locator('dialog[open]');await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(720.5);const close=dialog.getByRole('button',{name:'Close',exact:true});await expect(close).toBeEnabled();await close.click();await expect(dialog).toHaveCount(0);
  // A narrow window stacks the properties under the work, with no sideways scrolling.
  await page.setViewportSize({width:800,height:600});
  await expect.poll(async()=>(await properties.boundingBox()).y).toBeGreaterThan((await writing.boundingBox()).y);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('the title, date and progress are edited where they are shown, in one place each',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-values-')),f=await labBookWorkspace(directory),record=f.records[0],app=await startServer({root:f.root,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
 try{
  await page.goto(app.url);await page.evaluate(([project,book,id])=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id,[f.project.id,f.book.id,record.id]);
  const main=page.locator('main'),heading=main.locator('.record-title-row h1');
  await expect(heading).toBeVisible();
  // The heading keeps the record's title as its name; the pencil beside it names what it edits.
  await expect(page.getByRole('heading',{level:1,name:record.title,exact:true})).toBeVisible();
  for(const name of ['Edit record title','Edit record date','Edit progress'])await expect(main.getByRole('button',{name,exact:true})).toHaveCount(1);
  // No row of identical "Edit" words beside the title, date and progress.
  await expect(main.locator('.record-title-row,.record-quick-details').getByRole('button',{name:'Edit',exact:true})).toHaveCount(0);
  const opens=async(control,dialogName)=>{await control.click();const dialog=page.getByRole('dialog',{name:dialogName,exact:true});await expect(dialog).toBeVisible();const close=dialog.getByRole('button',{name:'Close',exact:true});await expect(close).toBeEnabled();await close.click();await expect(dialog).toHaveCount(0);};
  await opens(heading,'Edit record title');
  await opens(main.locator('.record-quick-details [data-click-edit][data-value-field="occurredOn"]'),'Edit record date');
  await opens(main.locator('.record-quick-details [data-click-edit][data-value-field="status"]'),'Edit progress');
  // Selecting the title's text to copy it does not open the editor.
  const box=await heading.boundingBox();await page.mouse.move(box.x+4,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+Math.min(box.width-4,120),box.y+box.height/2,{steps:5});await page.mouse.up();
  expect(await page.evaluate(()=>getSelection().toString().length)).toBeGreaterThan(0);await expect(page.locator('dialog[open]')).toHaveCount(0);
  // Record details lists the date and progress without a second way to edit them.
  await main.locator('details[data-disclosure="record-details"]>summary').click();
  const details=main.locator('[data-record-edit-area="details"] .record-edit-details');await expect(details).toBeVisible();
  await expect(details.locator('[data-value-field="status"],[data-value-field="occurredOn"]')).toHaveCount(0);
  await expect(details.getByRole('button',{name:'Edit outcome',exact:true})).toBeVisible();
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
