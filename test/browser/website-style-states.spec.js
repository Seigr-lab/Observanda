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

const html='<!doctype html><html lang="en"><head><title>Station</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Field station</h1><section class="card"><h2>Visits</h2><p>Open every day.</p></section></main></body></html>';

test('a part gets its own look when pointed at, and its spacing, height and sticky place per screen size, applied as they are chosen',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-style-states-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('States'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Station',files:new Map([['index.html',html],['style.css','main{padding:1rem}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),card=canvas.locator('section.card'),inspector=page.locator('[data-website-visual-inspector]');
  await expect(card).toBeVisible();await card.getByRole('heading',{name:'Visits'}).click();
  // The heading is what was clicked; the card around it is chosen from the path below the page.
  await page.locator('[data-layer-trail] button').last().click();
  // Its usual look applies as it is chosen, with no Apply button.
  await page.getByRole('tab',{name:'Style',exact:true}).click();await expect(inspector.getByRole('button',{name:'Apply styles',exact:true})).toBeHidden();
  await inspector.locator('[data-visual-property="background-color"]').fill('#eef4f8');await expect(card).toHaveCSS('background-color','rgb(238, 244, 248)');
  // When a visitor points at it, it looks different.
  await inspector.getByLabel('Look',{exact:true}).selectOption({label:'When a visitor points at it'});
  await inspector.locator('[data-visual-property="background-color"]').fill('#203040');await page.keyboard.press('Tab');
  await card.hover();await expect(card).toHaveCSS('background-color','rgb(32, 48, 64)');
  await page.mouse.move(5,5);await expect(card).toHaveCSS('background-color','rgb(238, 244, 248)');
  await page.screenshot({path:test.info().outputPath('style-states.png')});
  // Spacing around it, its height, what happens to content that does not fit and a sticky place come from the Layout tab.
  await page.getByRole('tab',{name:'Layout',exact:true}).click();const layout=page.locator('[data-layout-property]');
  await page.locator('[data-layout-property="margin"]').fill('24px 0px');await page.keyboard.press('Tab');
  await page.locator('[data-layout-property="min-height"]').fill('200px');await page.keyboard.press('Tab');
  await page.locator('[data-layout-property="overflow"]').selectOption({label:'Is cut off'});
  await page.locator('[data-layout-property="position"]').selectOption({label:'Stays in view while scrolling'});
  await page.locator('[data-layout-property="top"]').fill('0px');await page.keyboard.press('Tab');
  await expect(card).toHaveCSS('margin-top','24px');await expect(card).toHaveCSS('min-height','200px');await expect(card).toHaveCSS('overflow','hidden');await expect(card).toHaveCSS('position','sticky');
  expect(await layout.count()).toBeGreaterThan(20);await expect(page.getByRole('button',{name:'Apply layout',exact:true})).toBeHidden();
  await page.screenshot({path:test.info().outputPath('layout.png')});
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(id);expect(saved.css).toMatch(/\.ow-visual-[a-f0-9-]{36}:hover \{background-color: rgb\(32, 48, 64\);/);expect(saved.css).toContain('{margin: 24px 0px; min-height: 200px; overflow: hidden; position: sticky; top: 0px;}');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
