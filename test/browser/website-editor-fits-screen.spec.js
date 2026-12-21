import {test,expect} from '@playwright/test';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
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

const html='<!doctype html><html lang="en"><head><title>Instruments</title><link rel="stylesheet" href="style.css"></head><body><header><nav aria-label="Main"><a href="index.html">Home</a></nav></header><main><h1>Instruments</h1><section class="lineup"><h2>Effects</h2><ul class="products"><li class="product-card"><img class="picture" src="pictures/a.png" alt="Pedal"><span>Kråka</span></li><li class="product-card"><span>Kua</span></li></ul></section><section><h2>About</h2><p>Hand-built in a <a href="about.html">small workshop</a>.</p></section></main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:60rem;margin:auto;padding:24px}.products{display:grid;grid-template-columns:repeat(2,1fr);gap:1rem;list-style:none;padding:0}.product-card img{display:block;inline-size:100%}';

// The editor at a large and a laptop screen: its bar is one row, the inspector's tabs are in view,
// and its panels and dialogs fit, with nothing out of reach.
for(const [width,height] of [[1904,960],[1366,720]])test('the editor fits a '+width+' by '+height+' window',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);await page.setViewportSize({width,height});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-fits-screen-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Screen'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Instruments',files:new Map([['index.html',html],['style.css',css],['pictures/a.png',await readFile('src/preview-assets/image.png')],['about.html',html.replace('<h1>Instruments</h1>','<h1>About</h1>')]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),shot=name=>page.screenshot({path:test.info().outputPath(width+'-'+name+'.png')});
  await expect(canvas.locator('.product-card').first()).toBeVisible();await shot('1-open');
  // With nothing chosen, the properties panel shows no empty tool areas.
  await page.getByRole('tab',{name:'Content',exact:true}).click();await expect(page.locator('.website-files-inspection').locator('.website-element-tools:visible,.website-outgoing-tools:visible')).toHaveCount(0);
  // One bar row: the first and the last control share a line.
  await expect(page.locator('.website-publication-status')).not.toHaveText('');
  const top=async locator=>(await locator.boundingBox()).y;
  expect(Math.abs(await top(page.getByRole('button',{name:'Publish',exact:true}))-await top(page.locator('[data-action="website-files-new-page"]')))).toBeLessThan(8);
  // Editing keeps the bar on that row and at that height, also once the recovery copy is kept, so the page stays still.
  const bar=page.locator('.website-editor-bar'),height0=(await bar.boundingBox()).height;
  await canvas.getByRole('heading',{name:'About'}).click();await page.keyboard.press('End');await page.keyboard.type(' us');
  await expect(page.locator('[data-website-recovery-status]')).toHaveText(/Recovery copy saved at/,{timeout:20000});await shot('2-edited');
  expect(Math.abs(await top(page.getByRole('button',{name:'Publish',exact:true}))-await top(page.locator('[data-action="website-files-new-page"]')))).toBeLessThan(8);
  expect(Math.abs((await bar.boundingBox()).height-height0)).toBeLessThan(2);
  await canvas.locator('.product-card').first().locator('img').click();await page.getByRole('tab',{name:'Content',exact:true}).click();await shot('2-content');
  // The inspector's tabs are in view with a part chosen and the cursor in its text.
  for(const name of ['Content','Style','Layout'])await expect(page.getByRole('tab',{name,exact:true})).toBeInViewport();
  // The properties panel scrolls only down, for a picture and for a link with its new-tab choice.
  const sideways=()=>page.locator('.website-files-inspection').evaluate(panel=>panel.scrollWidth-panel.clientWidth);
  expect(await sideways()).toBe(0);
  await canvas.getByRole('link',{name:'small workshop'}).click();await expect(page.locator('.website-files-inspection .website-element-action .website-link-tab').first()).toBeVisible();expect(await sideways()).toBe(0);
  // A click chooses the picture itself; its card is one step up in the breadcrumb.
  await canvas.locator('.product-card').first().locator('img').click();await page.locator('[data-layer-trail] button').last().click();
  // The breadcrumb names the list by its items, and the chosen card by its own text.
  await expect(page.locator('[data-layer-trail]')).toContainText('Effects');await expect(page.locator('[data-layer-trail] button').last()).toHaveText('Kråka, Kua');
  await page.getByRole('tab',{name:'Style',exact:true}).click();await shot('4-style');
  await page.getByRole('tab',{name:'Layout',exact:true}).click();await shot('5-layout');
  await page.getByRole('tab',{name:'Content',exact:true}).click();await page.getByRole('button',{name:'Replace picture',exact:true}).click();const chooser=page.getByRole('dialog',{name:'Pictures in this website'});await expect(chooser.getByRole('radio')).toHaveCount(1);await shot('6-chooser');
  for(const name of ['Use this picture','Cancel'])await expect(chooser.getByRole('button',{name,exact:true})).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  await page.getByRole('button',{name:'Website pages',exact:true}).click();await expect(page.getByRole('region',{name:'Addresses'})).toBeAttached();await shot('7-pages');
  const add=page.getByRole('button',{name:'Add a page for missing addresses',exact:true});await add.scrollIntoViewIfNeeded();await expect(add).toBeInViewport();await shot('8-addresses');
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
