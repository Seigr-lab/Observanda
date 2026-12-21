import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';

const html='<!doctype html><html lang="en"><head><title>Station</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Field station</h1><section class="card"><h2>Visits</h2><p>Open every day.</p><img src="pictures/hive.png" alt="Hive"></section></main></body></html>';

test('undo and redo change the page in place, without loading it or its pictures again, and editing goes on',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-undo-in-place-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Undo'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID(),{readFile}=await import('node:fs/promises');
  await store.importFiles(id,{name:'Station',files:new Map([['index.html',html],['style.css','main{padding:1rem}'],['pictures/hive.png',await readFile('src/preview-assets/image.png')]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[],loads=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push('failed '+r.url()));
  page.on('request',r=>{const url=r.url();if(url.includes('?canvas=1')||url.includes('/pictures/')||url.endsWith('style.css'))loads.push(url);});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),button=name=>page.getByRole('button',{name,exact:true});
  await expect(canvas.getByRole('img',{name:'Hive'})).toBeVisible();await expect.poll(()=>canvas.getByRole('img',{name:'Hive'}).evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await canvas.getByRole('heading',{name:'Visits'}).click();await page.keyboard.press('End');await page.keyboard.type(' today');
  await expect(canvas.getByRole('heading',{name:'Visits today'})).toBeVisible();
  loads.length=0;
  // Undo and redo show the earlier and later page at once, in the page already shown.
  await button('Undo').click();await expect(canvas.getByRole('heading',{name:'Visits',exact:true})).toBeVisible();
  await button('Redo').click();await expect(canvas.getByRole('heading',{name:'Visits today'})).toBeVisible();
  await button('Undo').click();await expect(canvas.getByRole('heading',{name:'Visits',exact:true})).toBeVisible();
  await expect.poll(()=>canvas.getByRole('img',{name:'Hive'}).evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  expect(loads).toEqual([]);
  // The page is still edited as before: text, and a look from the Style tab.
  await canvas.getByRole('heading',{name:'Visits',exact:true}).click();await page.keyboard.press('End');await page.keyboard.type(' daily');
  // The section around the heading is one step up in the breadcrumb.
  await page.locator('[data-layer-trail] button').last().click();await page.getByRole('tab',{name:'Style',exact:true}).click();
  await page.locator('[data-website-visual-inspector] [data-visual-property="background-color"]').fill('#eef4f8');await page.keyboard.press('Tab');
  await expect(canvas.locator('section.card')).toHaveCSS('background-color','rgb(238, 244, 248)');
  // Saving a style change does not load the page view again: it already shows what was saved.
  loads.length=0;
  await button('Save website').click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  await page.waitForTimeout(500);expect(loads).toEqual([]);
  // The kept page view goes on loading the site's files: a picture placed after the save is shown.
  await canvas.getByRole('img',{name:'Hive'}).click();await page.getByRole('tab',{name:'Content',exact:true}).click();
  await page.locator('[data-website-element-tools]').getByRole('button',{name:'Replace picture',exact:true}).click();
  const chooser=page.getByRole('dialog',{name:'Pictures in this website'});await chooser.getByRole('radio').first().check();await chooser.getByRole('button',{name:'Use this picture'}).click();
  await expect.poll(()=>canvas.getByRole('img',{name:'Hive'}).evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await button('Save website').click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  expect(loads.filter(url=>url.includes('?canvas=1'))).toEqual([]);
  const saved=await store.open(id);expect(saved.html).toContain('Visits daily');expect(saved.html).not.toContain('today');expect(saved.css).toContain('background-color: rgb(238, 244, 248)');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
