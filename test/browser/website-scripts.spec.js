import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {workDirectory} from '../../scripts/work-directory.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {readWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {navigate,preferences,openDefaultWebsite} from './preferences-helper.js';
import {publishPanel} from './website-site-menu-helper.js';

// Website scripts: the owner turns the optional module on in Settings, then turns Scripts on for
// one website beside its page, lists an address scripts may come from and adds a script file; the
// publish panel names the scripts that will run.
const page=title=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main><h1>'+title+'</h1><p>Readings.</p></main></body></html>';

test('the owner turns on Website scripts, then Scripts for a website, and sees them named before publishing',async({page:browser})=>{
 test.setTimeout(180000);browser.setDefaultTimeout(15000);await browser.setViewportSize({width:1366,height:720});
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'observanda-website-scripts-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Weather'));
  await new WebsiteFileStore(fixture.workspace).importFiles(randomUUID(),{name:'Weather station',files:new Map([['index.html',page('Weather station')],['style.css','body{margin:0;font:16px/1.5 sans-serif}main{padding:24px}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0,headless:true});
  const errors=[];browser.on('pageerror',e=>errors.push(e.message));
  await browser.goto(app.url);await expect(browser.getByRole('button',{name:'Preferences',exact:true})).toBeVisible({timeout:60000});
  // The module is off by default; the website editor offers no Scripts section until it is on.
  await navigate(browser,'Preferences');await preferences(browser,'Modules');
  const module=browser.locator('main').getByRole('switch',{name:'Enable Website scripts',exact:true});
  await expect(module).not.toBeChecked();
  await module.check();
  await expect.poll(async()=>(await readWorkspaceDashboard(fixture.workspace)).settings.enabledModules,{timeout:30000}).toContain('website-scripts');
  await navigate(browser,'Website editor');expect(await openDefaultWebsite(browser)).toBeTruthy();
  const files=browser.locator('[data-website-files-app]'),panel=browser.locator('.website-scripts');
  await files.locator('.website-sidebar-panel').getByRole('button',{name:'Scripts',exact:true}).click();
  await expect(panel.getByRole('heading',{name:'Scripts',exact:true})).toBeVisible();
  await expect(panel.getByText('Scripts are off for this website: its pages run no scripts of their own.',{exact:true})).toBeVisible();
  // Turned on with one address, written with a path: only the site's address is accepted.
  await panel.getByRole('switch',{name:'Run scripts on this website',exact:true}).check();
  const origins=panel.getByLabel('Addresses scripts may come from',{exact:true});
  await origins.fill('https://cdn.example.org/lib/chart.js');
  await panel.getByRole('button',{name:'Save scripts settings',exact:true}).click();
  await expect(panel.getByRole('alert').filter({hasText:'These are not addresses scripts may come from: https://cdn.example.org/lib/chart.js.'})).toBeVisible();
  await panel.getByLabel('Addresses scripts may come from',{exact:true}).fill('https://cdn.example.org');
  await panel.getByRole('button',{name:'Save scripts settings',exact:true}).click();
  await expect(panel.getByRole('status')).toHaveText('Scripts settings saved.');
  // A script file of the website's own.
  await panel.getByLabel('Script file to add',{exact:true}).setInputFiles({name:'station.js',mimeType:'text/javascript',buffer:Buffer.from('document.documentElement.dataset.station="ready";\n')});
  await expect(panel.getByLabel('Name in the website',{exact:true})).toHaveValue('station.js');
  await panel.getByRole('button',{name:'Add script file',exact:true}).click();
  await expect(panel.getByRole('status')).toHaveText('Script file station.js added.');
  await expect(panel.getByText('No page loads it.',{exact:true})).toBeVisible();
  await browser.screenshot({path:test.info().outputPath('1-scripts.png')});
  expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  // The publish panel names what will run.
  const publish=await publishPanel(browser),named=publish.locator('[data-website-publish-scripts]');
  await expect(named.getByRole('heading',{name:'Scripts that will run',exact:true})).toBeVisible();
  await expect(named.getByText('Script files: station.js',{exact:true})).toBeVisible();
  await expect(named.getByText('Scripts from: https://cdn.example.org',{exact:true})).toBeVisible();
  // A website made before page security publishes as it did; its author turns it on beside the scripts.
  const security=publish.locator('[data-website-page-security-group]');
  await expect(security.getByRole('heading',{name:'Page security',exact:true})).toBeVisible();
  await expect(security.getByRole('switch',{name:'Let published pages load only what they use',exact:true})).not.toBeChecked();
  await expect(security.getByText(/^Published pages carry no such limit/)).toBeVisible();
  await security.getByRole('switch',{name:'Let published pages load only what they use',exact:true}).check();
  await expect(publish.locator('[data-website-page-security-status]')).toHaveText('Page security is on.');
  const turned=publish.locator('[data-website-page-security-group]');
  await expect(turned.getByRole('switch',{name:'Let published pages load only what they use',exact:true})).toBeChecked();
  await expect(turned.getByRole('switch',{name:'Let published pages load only what they use',exact:true})).toBeFocused();
  await expect(turned.getByText(/^Each published page tells visitors' browsers/)).toBeVisible();
  await browser.screenshot({path:test.info().outputPath('2-publish.png')});
  expect(await publish.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  // The confirmation fits beside the editor's actions: Publish stays on the bar's one row.
  const bar=await browser.getByRole('button',{name:'Publish',exact:true}).boundingBox(),visual=await browser.locator('[data-action="website-files-new-page"]').boundingBox();
  expect(Math.abs(bar.y-visual.y)).toBeLessThan(8);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
