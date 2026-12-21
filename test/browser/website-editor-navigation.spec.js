import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {publishPanel} from './website-site-menu-helper.js';

test('the website editor keeps the app navigation and Back returns one screen at a time',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1440,height:900});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-website-navigation-'));
 // A workspace with one project and an empty lab book; the website is made in the editor's own files.
 const fixture=await labBookWorkspace(directory,{records:()=>[]}),project=fixture.project.title;
 const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
 await store.importFiles(id,{name:'Field atlas',files:new Map([['index.html','<!doctype html><html lang="en"><head><title>Field atlas</title></head><body><main><h1>Field atlas</h1></main></body></html>']])});
 const app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
 try{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(app.url);await expect(page.locator('#main-navigation')).toBeVisible();
  const back=page.getByRole('button',{name:'Back',exact:true}),menuButton=page.getByRole('button',{name:'Menu',exact:true}),editor=page.locator('[data-website-files-app]');
  const canvas=page.frameLocator('#website-files-canvas').getByRole('heading',{name:'Field atlas'});
  await expect(back).toBeDisabled();
  await page.evaluate(hash=>location.hash=hash,'#/websites/'+id+'/editor');
  await expect(canvas).toBeVisible();
  // The editor is a page of the app: the same navigation, closed while editing and opened by the same button.
  await expect(page.locator('#main-navigation')).toBeHidden();
  await menuButton.click();await expect(page.locator('#main-navigation')).toBeVisible();await expect(page.locator('#main-navigation').getByRole('button',{name:'Open project '+project,exact:true})).toBeVisible();
  // In this window the menu opens over the editor, so the editor keeps its tools, with Save and Publish, on one row.
  const top=async name=>(await editor.locator('.website-editor-bar').getByRole('button',{name,exact:true}).boundingBox()).y;
  await expect(page.locator('html')).toHaveAttribute('data-context-navigation','drawer');expect(Math.abs(await top('Publish')-await top('Visual editor'))).toBeLessThan(8);
  await menuButton.click();await expect(page.locator('#main-navigation')).toBeHidden();
  // A large window has room for both: the menu sits beside the editor, still with one row of tools.
  await page.setViewportSize({width:1904,height:960});await menuButton.click();await expect(page.locator('html')).toHaveAttribute('data-context-navigation','open');
  expect(Math.abs(await top('Publish')-await top('Visual editor'))).toBeLessThan(8);
  await menuButton.click();await expect(page.locator('#main-navigation')).toBeHidden();await page.setViewportSize({width:1440,height:900});
  // A tool docked beside the page is not a history step: opening and closing it leaves history as it was.
  const task=editor.locator('.website-workspace-identity>.website-task-label'),entries=()=>page.evaluate(()=>history.length);
  const before=await entries();
  await publishPanel(page);await expect(task).toHaveText('Publish');
  await editor.locator('.website-files-dock-head').getByRole('button',{name:'Back to the page',exact:true}).click();await expect(task).toHaveText('Website editor');
  expect(await entries()).toBe(before);
  // A publishing step replaces the page and is one history step, drawn as an ordinary page of the app:
  // the navigation beside it and the page column of every other page.
  await (await publishPanel(page)).getByRole('button',{name:'Publish update',exact:true}).click();await expect(task).toHaveText('Publish update');
  await page.getByRole('button',{name:'Publishing destination',exact:true}).click();await expect(task).toHaveText('Publishing destination');
  await expect(page.locator('#main-navigation')).toBeVisible();await expect(editor.locator('.page-frame[data-page-width="column"] [data-website-page]')).toBeVisible();
  // Back passes the step that needs a choice made on another screen and returns straight to the editor.
  await back.click();await expect(task).toHaveText('Website editor');await expect(canvas).toBeVisible();await expect(page.locator('#main-navigation')).toBeHidden();
  // A place chosen in the navigation leaves the editor in one step; Back returns to the editor.
  await menuButton.click();await page.locator('#main-navigation').getByRole('button',{name:'Open project '+project,exact:true}).click();
  await expect(editor).toHaveCount(0);await expect(page.getByRole('heading',{level:1,name:project})).toBeVisible();
  await back.click();await expect(canvas).toBeVisible();await expect(task).toHaveText('Website editor');
  await back.click();await expect(editor).toHaveCount(0);await expect(back).toBeDisabled();
  expect(errors).toEqual([]);
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});}
});
