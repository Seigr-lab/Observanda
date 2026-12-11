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

test.use({screenshot:'off',trace:'off',video:'off'});
// An author places an experiment with its runs from the content library; the runs follow it on the
// page, in run order.
test('an author inserts an experiment with its runs',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-experiment-runs-'));
 const database=process.env.OBSERVANDA_DATABASE_URL;let app,fixture;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Drying trials'));
  const store=new WebsiteFileStore(fixture.workspace),notebookId=randomUUID(),workspaceId=fixture.workspace.vault.id,ids=new Map();
  const key=title=>{if(!ids.has(title))ids.set(title,randomUUID());return ids.get(title);};
  const share=async(title,type,runs=[])=>{
   const provenance={workspaceId,notebookId,recordId:key(title)},sourceId=websiteSourceId(provenance);
   const listed=runs.length?'<section class="record-related" data-observanda-part="relations"><h2>Runs</h2><ol>'+runs.map(run=>'<li><a href="#observanda-record-'+workspaceId+'_'+key(run)+'">'+run+'</a></li>').join('')+'</ol></section>':'';
   const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span></div><div class="prose rich-document" data-observanda-part="body"><p>About '+title+'.</p></div>'+listed+'</article>';
   await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  };
  await share('Run 1','run');await share('Run 2','run');await share('Drying experiment','experiment',['Run 1','Run 2']);
  const siteId=(await store.create({name:'Drying atlas'})).site.id;
  process.env.OBSERVANDA_DATABASE_URL='postgresql://unavailable:unavailable@127.0.0.1:1/unavailable';
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.setViewportSize({width:1366,height:720});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);await page.locator('[data-website-file-site]').selectOption(siteId);
  await pagePanel(page,'Lab book content');await page.getByRole('button',{name:'Browse available content',exact:true}).click();
  const picker=page.getByRole('dialog'),withRuns=picker.getByRole('button',{name:'Insert with its runs',exact:true});
  await picker.locator('.website-picker-results li').filter({hasText:'Run 1'}).locator('[data-action="website-files-picker-select"]').click();
  await expect(picker.getByRole('button',{name:'Insert selected content',exact:true})).toBeEnabled();await expect(withRuns).toHaveCount(0);
  await picker.locator('.website-picker-results li').filter({hasText:'Drying experiment'}).locator('[data-action="website-files-picker-select"]').click();
  await expect(withRuns).toBeVisible();
  await page.screenshot({path:test.info().outputPath('experiment-with-runs.png')});
  await withRuns.click();await expect(picker.getByRole('status')).toHaveText('Inserted 1 record into the saved page.');
  await page.keyboard.press('Escape');await expect(picker).toHaveCount(0);
  await expect(page.frameLocator('#website-files-canvas').locator('[data-observanda-source] h2')).toHaveText(['Drying experiment','Runs','Run 1','Run 2']);
 }finally{
  try{await app?.close();if(fixture)await clearVault(fixture.vault);}finally{if(database===undefined)delete process.env.OBSERVANDA_DATABASE_URL;else process.env.OBSERVANDA_DATABASE_URL=database;}
  if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-experiment-runs-'))throw Error('Unexpected fixture directory');
  await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});
 }
});
