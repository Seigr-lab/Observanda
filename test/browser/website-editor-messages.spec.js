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

const html='<!doctype html><html lang="en"><head><title>Notes</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Field notes</h1><p>First observation</p></main></body></html>';

test('the editor keeps its messages in one place beside Save: saved state, recovery copy, notes and errors',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-editor-messages-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Editor messages'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Notes',files:new Map([['index.html',html],['style.css','main{padding:1rem}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),slot=page.locator('.website-status-slot'),toast=page.locator('.notice');
  await expect(canvas.getByText('First observation',{exact:true})).toBeVisible();
  // An edit: the unsaved state and the recovery copy show together, beside Save.
  await canvas.getByText('First observation',{exact:true}).click();await page.keyboard.press('End');await page.keyboard.type(' and second');
  await expect(slot.locator('[data-website-files-status]')).toHaveText('Unsaved website changes');
  await expect(slot.locator('[data-website-recovery-status]')).toHaveText(/Recovery copy saved at/,{timeout:20000});
  await expect(page.locator('[data-website-recovery]')).toBeHidden();
  // A refused save says so in the same place; nothing appears elsewhere.
  await page.route('**/api/website-files/save',route=>route.fulfill({status:422,contentType:'application/json',body:JSON.stringify({code:'UNSAFE',message:'A protected file location is unsafe. No files were changed.',details:[]})}),{times:1});
  await page.getByRole('button',{name:'Save website',exact:true}).click();
  const status=slot.locator('[data-website-files-status]');
  await expect(status).toContainText('A protected file location is unsafe.');await expect(status).toHaveAttribute('role','alert');
  await expect(toast.filter({hasText:'protected file location'})).toHaveCount(0);
  await page.screenshot({path:test.info().outputPath('messages-error.png')});
  // A recovery copy that cannot be kept says so beside Save too, with its retry.
  await page.route('**/api/website-files/recovery/save',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'IO',message:'The recovery copy could not be written.',details:[]})}));
  await canvas.getByText(/First observation/).click();await page.keyboard.press('End');await page.keyboard.type(' and third');
  const recovery=slot.locator('[data-website-recovery-status]');
  await expect(recovery).toContainText('The recovery copy could not be written.',{timeout:20000});await expect(recovery.getByRole('button',{name:'Retry recovery copy',exact:true})).toBeVisible();
  await page.unroute('**/api/website-files/recovery/save');await recovery.getByRole('button',{name:'Retry recovery copy',exact:true}).click();
  await expect(recovery).toHaveText(/Recovery copy saved at/,{timeout:20000});
  // A recovery copy whose reply was lost is unconfirmed, not refused: the retry sends the same copy again.
  const sent=[];page.on('request',request=>{if(request.url().endsWith('/api/website-files/recovery/save'))sent.push(request.postDataJSON()?.operationId);});
  await page.route('**/api/website-files/recovery/save',route=>route.abort('connectionfailed'),{times:1});
  await canvas.getByText(/First observation/).click();await page.keyboard.press('End');await page.keyboard.type(' and fourth');
  await expect(recovery).toContainText('Recovery copy has not been confirmed.',{timeout:20000});await expect(recovery).not.toContainText("service did not answer");
  await recovery.getByRole('button',{name:'Retry recovery copy',exact:true}).click();
  await expect(recovery).toHaveText(/Recovery copy saved at/,{timeout:20000});
  expect(sent.length).toBeGreaterThanOrEqual(2);expect(sent.at(-1)).toBe(sent[0]);
  // A request the service never answers is said in plain words, not the browser's own.
  await page.route('**/api/website-files/save',route=>route.abort('connectionfailed'),{times:1});
  await page.getByRole('button',{name:'Save website',exact:true}).click();
  await expect(slot.locator('[data-website-files-status]')).toContainText("Observanda's service did not answer.");await expect(page.getByText('Failed to fetch')).toHaveCount(0);
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(slot.locator('[data-website-files-status]')).toHaveText('Website saved.');
  expect((await store.open(id)).html).toContain('First observation and second and third and fourth');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('the editor opens in a workspace with no websites yet and offers to create one',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-editor-empty-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('No websites'));
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // The recovery copy's status has a place beside Save only once a website is open.
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  await expect(page.getByText('There are no websites in this workspace.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'New website',exact:true}).first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Retry',exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
