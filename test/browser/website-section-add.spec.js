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
import {sectionCSS} from '../../src/web/website-section-templates.js';

// A site like many: paragraphs are kept to a readable width, and the ready-made sections' shared
// styles are already in its stylesheet (from an earlier section) while the button styles are not.
const html='<!doctype html><html lang="en"><head><title>Instruments</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Instruments</h1><p>Built as circuits.</p></main></body></html>';
const css='body{margin:0}main{max-width:70rem;margin:auto}p{max-width:38rem}'+sectionCSS;

test('a ready-made section is added chosen and ready to write in, centred, with a real button',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-section-add-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Sections'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Station',files:new Map([['index.html',html],['style.css',css]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas');
  await canvas.getByText('Built as circuits.').click();
  await page.locator('.element-card[data-block="ctaSection"]').click();
  const band=canvas.locator('section.ow-cta');await expect(band).toHaveCount(1);
  // The new section is chosen, and its heading is ready to be written.
  await expect(page.locator('[data-layer-trail] [aria-current="location"]')).toHaveText('Ready to take part?');
  await expect(page.locator('.website-content-fields').getByLabel('Heading',{exact:true})).toBeFocused();
  // Its text is centred in the band, even where paragraphs are kept narrow, and its link is a button.
  const sides=await band.locator('p').first().evaluate(p=>{const r=p.getBoundingClientRect(),s=p.closest('section').getBoundingClientRect();return Math.abs((r.left-s.left)-(s.right-r.right));});
  expect(sides).toBeLessThan(2);
  await expect(band.locator('a.website-button')).toHaveCSS('border-top-style','solid');await expect(band.locator('a.website-button')).toHaveCSS('text-decoration-line','none');
  await page.screenshot({path:test.info().outputPath('section-added.png')});
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  expect((await store.open(id)).css).toContain('.website-button{display:inline-flex');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
