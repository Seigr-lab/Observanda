import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createNotebook} from '../../src/model.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {saveWebsiteFeed} from '../../src/website-dynamic-feeds.js';
import {clearVault} from '../../src/encryption.js';
import {testServer} from '../device-fixture.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {pagePanel} from './website-page-panel-helper.js';

test.use({screenshot:'off',trace:'off',video:'off'});
// An author puts "N records" on a page from the Add panel; the preview shows the current number.
test('an author adds the number of records of a list, and the preview keeps it current',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-count-'));
 const database=process.env.OBSERVANDA_DATABASE_URL;let app,fixture;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Drying trials'));
  const store=new WebsiteFileStore(fixture.workspace),notebookId=randomUUID();
  const share=async title=>{
   const provenance={workspaceId:fixture.workspace.vault.id,notebookId,recordId:randomUUID()},sourceId=websiteSourceId(provenance);
   const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>run</span><time datetime="2026-05-02">2026-05-02</time><span>completed</span></div></article>';
   await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  };
  await share('Run 1');await share('Run 2');
  const created=await store.create({name:'Drying atlas'}),siteId=created.site.id;
  await saveWebsiteFeed(store,siteId,{expectedRevision:created.site.revision,path:'index.html',heading:'All runs',template:'card'});
  process.env.OBSERVANDA_DATABASE_URL='postgresql://unavailable:unavailable@127.0.0.1:1/unavailable';
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.setViewportSize({width:1366,height:720});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);await page.locator('[data-website-file-site]').selectOption(siteId);
  const canvas=page.frameLocator('#website-files-canvas'),dialog=page.locator('dialog[data-record-count-dialog]');
  await pagePanel(page,'Elements');await page.getByRole('button',{name:/^Number of records/}).click();await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Count the records of')).toBeFocused();
  await expect(dialog.getByLabel('Count the records of').locator('option')).toHaveText(['All runs · index.html']);
  await expect(dialog.getByLabel('Words after the number')).toHaveValue('records');
  await dialog.getByLabel('Words after the number').fill('runs logged');
  await page.screenshot({path:test.info().outputPath('record-count-dialog.png')});
  await dialog.getByRole('button',{name:'Insert number',exact:true}).click();await expect(dialog).not.toBeVisible();
  const count=canvas.locator('p.website-record-count');
  await expect(count).toHaveText('2 runs logged');
  const save=page.locator('[data-action="website-files-save"]');await save.click();await expect(save).toBeDisabled();
  // A run shared after the page was saved is counted in the preview.
  await share('Run 3');
  await page.getByRole('button',{name:'Preview saved website',exact:true}).click();
  await expect(page.frameLocator('#website-files-preview').locator('p.website-record-count')).toHaveText('3 runs logged');
 }finally{
  try{await app?.close();if(fixture)await clearVault(fixture.vault);}finally{if(database===undefined)delete process.env.OBSERVANDA_DATABASE_URL;else process.env.OBSERVANDA_DATABASE_URL=database;}
  if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-record-count-'))throw Error('Unexpected fixture directory');
  await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});
 }
});
