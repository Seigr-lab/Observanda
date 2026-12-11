import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createNotebook} from '../../src/model.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {clearVault} from '../../src/encryption.js';
import {testServer} from '../device-fixture.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {pagePanel} from './website-page-panel-helper.js';
import {saveWebsiteFeed} from '../../src/website-dynamic-feeds.js';

test.use({screenshot:'off',trace:'off',video:'off'});
// An author gives a record a short summary for the website's lists from the content library; the
// list's cards show it in place of the start of the record's summary.
test('an author writes a record\'s summary for the website\'s lists',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-listing-summary-'));
 const database=process.env.OBSERVANDA_DATABASE_URL;let app,fixture;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Drying trials'));
  const store=new WebsiteFileStore(fixture.workspace),notebookId=randomUUID(),workspaceId=fixture.workspace.vault.id;
  const share=async(title,text)=>{
   const provenance={workspaceId,notebookId,recordId:randomUUID()},sourceId=websiteSourceId(provenance);
   const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>run</span></div><div class="prose rich-document" data-observanda-part="body"><p>'+text+'</p></div></article>';
   await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  };
  await share('Run 1','Batch A-17 / B-3 prepared at 14:02, then dried.');await share('Run 2','Dried in one day.');
  const created=await store.create({name:'Drying atlas'}),siteId=created.site.id;
  await saveWebsiteFeed(store,siteId,{expectedRevision:created.site.revision,path:'index.html',heading:'Runs',template:'card',cardFields:['excerpt'],criteria:{sort:'title-asc'}});
  process.env.OBSERVANDA_DATABASE_URL='postgresql://unavailable:unavailable@127.0.0.1:1/unavailable';
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.setViewportSize({width:1366,height:720});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);await page.locator('[data-website-file-site]').selectOption(siteId);
  const excerpts=page.frameLocator('#website-files-canvas').locator('.website-feed-card-excerpt');
  await expect(excerpts).toHaveText(['Batch A-17 / B-3 prepared at 14:02, then dried.','Dried in one day.']);
  await pagePanel(page,'Lab book content');await page.getByRole('button',{name:'Browse available content',exact:true}).click();
  const picker=page.getByRole('dialog');
  await picker.locator('.website-picker-results li').filter({hasText:'Run 1'}).locator('[data-action="website-files-picker-select"]').click();
  const summary=picker.getByRole('textbox',{name:'Summary in this website’s lists',exact:true});
  await expect(summary).toHaveValue('');await summary.fill('Criterion met after two days.');
  await page.screenshot({path:test.info().outputPath('listing-summary.png')});
  await picker.getByRole('button',{name:'Save summary',exact:true}).click();
  await expect(picker.getByRole('status')).toHaveText('Summary saved. The lists that show this record are updated.');
  await expect(summary).toHaveValue('Criterion met after two days.');
  await page.keyboard.press('Escape');await expect(picker).toHaveCount(0);
  await expect(excerpts).toHaveText(['Criterion met after two days.','Dried in one day.']);
 }finally{
  try{await app?.close();if(fixture)await clearVault(fixture.vault);}finally{if(database===undefined)delete process.env.OBSERVANDA_DATABASE_URL;else process.env.OBSERVANDA_DATABASE_URL=database;}
  if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-listing-summary-'))throw Error('Unexpected fixture directory');
  await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});
 }
});
