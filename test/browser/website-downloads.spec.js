import {test,expect} from '@playwright/test';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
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

const html='<!doctype html><html lang="en"><head><title>Files</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Files</h1><p>Our reports.</p></main></body></html>';

test('a download file no page links to is removed, and the page saves straight after without a conflict',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-downloads-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Downloads'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID(),report=path.join(directory,'report.txt');await writeFile(report,'Field report');
  await store.importFiles(id,{name:'Files',files:new Map([['index.html',html],['style.css','main{padding:1rem}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[],loads=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',request=>{if(request.url().includes('?canvas=1'))loads.push(request.url());});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),status=page.locator('[data-website-files-status]');
  await expect(canvas.getByText('Our reports.',{exact:true})).toBeVisible();
  const addDownload=async()=>{const card=page.locator('.element-card[data-block="download"]');if(!await card.isVisible())await page.locator('.website-sidebar').getByRole('button',{name:'Elements',exact:true}).click();await card.click();return page.locator('dialog.website-download-dialog');};
  // A file is uploaded with a link to it, then the link is taken out of the page again.
  let dialog=await addDownload();await dialog.getByLabel('File',{exact:true}).setInputFiles(report);await dialog.getByRole('button',{name:'Insert download link',exact:true}).click();
  await expect(canvas.getByRole('link',{name:'report',exact:true})).toBeVisible();await expect(status).toHaveText('Website saved.');
  // Removing a part is made in the page shown in the canvas: the page is not loaded into it again.
  const before=loads.length;
  await page.locator('.website-sidebar').getByRole('button',{name:'Layers',exact:true}).click();
  await page.locator('.website-layer-label').filter({hasText:'report'}).last().click();await page.locator('li[aria-current="true"]').getByRole('button',{name:'Remove',exact:true}).click();await expect(canvas.getByRole('link',{name:'report',exact:true})).toHaveCount(0);expect(loads.length).toBe(before);
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(status).toHaveText('Website saved.');
  // The file no page uses is removed; the page is then changed and saved at once.
  dialog=await addDownload();await dialog.getByRole('button',{name:'Remove file',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'The file was removed from the website.'})).toBeVisible();
  await canvas.getByText('Our reports.',{exact:true}).click();await page.keyboard.press('End');await page.keyboard.type(' All of them.');
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(status).toHaveText('Website saved.');
  const saved=await store.open(id);expect(saved.html).toContain('Our reports. All of them.');expect((await store.export(id)).files.has('downloads/report.txt')).toBe(false);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
