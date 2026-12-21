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

const html='<!doctype html><html lang="en"><head><title>Station</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Field station</h1><section class="hours"><p>Open every day from nine.</p></section><div class="cards"><div class="card"><p>Bees</p></div></div></main></body></html>';
const css='.highlight{outline:3px solid rgb(200, 40, 40)}';

test('a part is given a name for screen readers where one is read, and its style classes are edited without losing its own look',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-part-names-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Names'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Station',files:new Map([['index.html',html],['style.css',css]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push('failed '+r.url()));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),tools=page.locator('[data-website-element-tools]'),content=()=>page.getByRole('tab',{name:'Content',exact:true}).click();
  const hours=canvas.locator('section.hours'),card=canvas.locator('.card');
  await expect(hours).toBeVisible();
  // A section without a heading is named for screen readers.
  // Its text is chosen by a click on it, and the section by one step up in the breadcrumb.
  const outer=()=>page.locator('[data-layer-trail] button').last().click();
  await hours.getByText('Open every day from nine.').click();await outer();await content();
  await tools.getByLabel('Name read aloud',{exact:true}).fill('Opening hours');await page.keyboard.press('Tab');
  await expect(hours).toHaveAttribute('aria-label','Opening hours');
  await page.screenshot({path:test.info().outputPath('spoken-name.png')});
  // A plain box has no name of its own, so none is offered; its classes are.
  await card.getByText('Bees').click();await outer();await content();
  await expect(tools.getByLabel('Name read aloud',{exact:true})).toHaveCount(0);
  // The breadcrumb shows the chosen box, inside the box that holds it.
  await expect(page.locator('[data-layer-trail] [aria-current="location"]')).toHaveText('Bees');
  // Its own look from the Style tab goes to the card, not to its text, and is kept when its classes change.
  await page.getByRole('tab',{name:'Style',exact:true}).click();
  await page.locator('[data-website-visual-inspector] [data-visual-property="background-color"]').fill('#eef4f8');await page.keyboard.press('Tab');
  await expect(card).toHaveCSS('background-color','rgb(238, 244, 248)');
  await content();const classes=tools.getByLabel('Classes',{exact:true});
  await expect(classes).toHaveValue('card');
  await classes.fill('card highlight');await page.keyboard.press('Tab');
  await expect(card).toHaveCSS('outline-color','rgb(200, 40, 40)');await expect(card).toHaveCSS('background-color','rgb(238, 244, 248)');
  // A class the stylesheet cannot use is refused with a reason.
  await classes.fill('card 9lives');await page.keyboard.press('Tab');
  expect(await classes.evaluate(input=>input.validationMessage)).toBe('A class starts with a letter and holds letters, digits, - and _.');
  await expect(card).toHaveClass(/(^| )highlight( |$)/);
  await classes.fill('card highlight');await page.keyboard.press('Tab');
  await page.screenshot({path:test.info().outputPath('classes.png')});
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(id);
  expect(saved.html).toContain('<section class="hours" aria-label="Opening hours">');
  expect(saved.html).toMatch(/<div class="card highlight ow-visual-[a-f0-9-]{36}">/);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
