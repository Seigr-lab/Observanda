import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {clearVault} from '../../src/encryption.js';
import {createNotebook} from '../../src/model.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';

const html=(title,body)=>'<!doctype html><html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main>'+body+'</main></body></html>';

test('a page for missing addresses is added from the page list, and a moved page\'s old address is listed and can stop forwarding',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-page-addresses-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Addresses'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Station atlas',files:new Map([['index.html',html('Station atlas','<h1>Stations</h1><a href="field.html">Field report</a>')],['field.html',html('Field report','<h1 id="observations">Station observations</h1>')],['style.css','h1{color:navy}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push('failed '+r.url()));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const button=name=>page.getByRole('button',{name,exact:true}),canvas=page.frameLocator('#website-files-canvas'),field=k=>page.locator('[data-lifecycle-field="'+k+'"]');
  const addresses=page.getByRole('region',{name:'Addresses'});
  await expect(canvas.getByRole('heading',{name:'Stations'})).toBeVisible();
  // The page list shows what happens at addresses that do not exist, and that no page has moved.
  await button('Website pages').click();
  await expect(addresses.getByText('No old address leads to a page yet.',{exact:true})).toBeVisible();
  await page.screenshot({path:test.info().outputPath('addresses-empty.png')});
  // The page for missing addresses is made in one step, ready to edit, with the way home.
  await addresses.getByRole('button',{name:'Add a page for missing addresses',exact:true}).click();
  await expect(canvas.getByRole('heading',{name:'Page not found',level:1})).toBeVisible();
  await expect(canvas.getByRole('link',{name:'Go to the home page'})).toHaveAttribute('href','index.html');
  await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  await page.screenshot({path:test.info().outputPath('not-found-page.png')});
  let saved=await store.open(id,{path:'404.html'});expect(saved.html).toContain('There is no page at this address.');
  expect(saved.site.pages.find(row=>row.path==='404.html').draft).toBeUndefined();
  // The page list now opens it, and says that the public address makes its links work everywhere.
  await button('Website pages').click();
  await expect(addresses.getByRole('button',{name:'Open the page for missing addresses',exact:true})).toBeVisible();
  await expect(addresses.getByText('Set the public address in Search and sharing so its links work at every address.',{exact:true})).toBeVisible();
  // A page moved from its own row leaves its old address forwarding to it, as the review says.
  await page.locator('[data-action="website-files-pages-life"][data-life-choice="move"][data-saved-page="field.html"]').click();
  await field('destination').fill('studies/field.html');await page.locator('[data-action="website-files-life-review"]').click();
  await expect(page.locator('.website-page-form')).toContainText('The old address sends visitors on to the new one');
  await page.locator('[data-action="website-files-life-apply"]').click();
  await expect(canvas.getByRole('heading',{name:'Station observations'})).toBeVisible();
  await button('Website pages').click();
  const row=addresses.getByRole('listitem').filter({hasText:'field.html'});
  await expect(row).toContainText('Field report');await expect(row).toContainText('studies/field.html');
  await page.screenshot({path:test.info().outputPath('addresses-forward.png')});
  let edition=await store.export(id);expect(edition.files.has('field.html')).toBe(true);
  // Forwarding stops on request; the page list says so without opening anything again.
  await addresses.getByRole('button',{name:'Stop forwarding field.html',exact:true}).click();
  await expect(addresses.getByText('No old address leads to a page yet.',{exact:true})).toBeVisible();
  await expect(page.locator('#website-page-addresses-title')).toBeFocused();
  edition=await store.export(id);expect(edition.files.has('field.html')).toBe(false);
  // Any old address can lead to the page open here, such as that of a page merged into it.
  // It can lead to a part of the page, such as a heading.
  await addresses.getByLabel('Old address that leads to this page',{exact:true}).fill('reports/field-report.html');
  const part=addresses.getByRole('combobox',{name:'Part of this page',exact:true});await expect(part).toBeVisible();
  await expect(part.locator('option')).toHaveText(['Top of the page','Station observations']);await part.selectOption({label:'Station observations'});
  await addresses.getByRole('button',{name:'Add forward',exact:true}).click();
  const added=addresses.getByRole('listitem').filter({hasText:'reports/field-report.html'});
  await expect(added).toContainText('studies/field.html');await expect(added).toContainText('Station observations');await expect(addresses.getByLabel('Old address that leads to this page',{exact:true})).toBeFocused();
  await page.screenshot({path:test.info().outputPath('addresses-author-forward.png')});
  edition=await store.export(id);expect(edition.files.get('reports/field-report.html').toString()).toContain('url=../studies/field.html#observations"');
  // The editor keeps the new revision: a later save does not conflict.
  await page.locator('[data-action="website-files-pages-close"]').click();
  await canvas.getByRole('heading',{name:'Station observations'}).click();await page.keyboard.press('End');await page.keyboard.type(' today');
  await button('Save website').click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  saved=await store.open(id,{path:'studies/field.html'});expect(saved.html).toContain('Station observations today');
  // A new page made from a page layout is drawn with its sections, and saved; its first
  // drawing is not cancelled and begun again (a cancelled load fails the request check below).
  await page.locator('[data-action="website-files-new-page"]').click();
  await page.getByLabel('Page title',{exact:true}).fill('Visits');await page.getByRole('radio',{name:/^Landing page/}).check();
  await page.locator('[data-website-files-form] button[type="submit"]').click();
  await expect(canvas.locator('.ow-hero')).toHaveCount(1);await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  expect((await store.open(id,{path:'visits.html'})).html).toContain('ow-hero');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
