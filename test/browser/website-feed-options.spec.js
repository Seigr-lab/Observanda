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
// An author lists experiments and notes together, leaves out the runs their experiment already
// shows, and has each card show the status, outcome and number of runs.
test('a list holds chosen record types, leaves out runs shown with their experiment and shows status, outcome and runs',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-feed-options-'));
 const database=process.env.OBSERVANDA_DATABASE_URL;let app,fixture;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Drying trials'));
  const store=new WebsiteFileStore(fixture.workspace),workspaceId=fixture.workspace.vault.id,notebookId=randomUUID(),ids=new Map();
  const key=title=>{if(!ids.has(title))ids.set(title,randomUUID());return ids.get(title);};
  const share=async(title,type,{status='completed',outcome=null,runs=[]}={})=>{
   const provenance={workspaceId,notebookId,recordId:key(title)},sourceId=websiteSourceId(provenance);
   const listed=runs.length?'<section class="record-related" data-observanda-part="relations"><h2>Runs</h2><ol>'+runs.map(run=>'<li><a href="#observanda-record-'+workspaceId+'_'+key(run)+'">'+run+'</a></li>').join('')+'</ol></section>':'';
   const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span><time datetime="2026-05-02">2026-05-02</time><span>'+status+'</span></div>'+
    (outcome?'<p data-observanda-part="outcome"><strong data-observanda-label="websiteRecordText:outcome">Outcome</strong>: '+outcome+'</p>':'')+'<div class="prose rich-document" data-observanda-part="body"><p>About '+title+'.</p></div>'+listed+'</article>';
   await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  };
  await share('Run 1','run',{outcome:'Criterion met'});await share('Run 2','run',{status:'failed',outcome:'Criterion not met'});
  await share('Drying experiment','experiment',{status:'in progress',runs:['Run 1','Run 2']});
  await share('Field note','note');await share('Kiln protocol','protocol');
  const created=await store.create({name:'Drying atlas'}),siteId=created.site.id;
  process.env.OBSERVANDA_DATABASE_URL='postgresql://unavailable:unavailable@127.0.0.1:1/unavailable';
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.setViewportSize({width:1366,height:720});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);await page.locator('[data-website-file-site]').selectOption(siteId);
  const canvas=page.frameLocator('#website-files-canvas'),feed=canvas.locator('section[data-website-feed]'),dialog=page.locator('dialog[data-website-feed-dialog]');
  await pagePanel(page,'Elements');await page.getByRole('button',{name:/^Lab book records/}).click();await expect(dialog).toBeVisible();
  await dialog.locator('[data-feed-heading]').fill('Trials');
  const types=dialog.getByRole('group',{name:'Record types'});
  // The chosen types show only when the list holds some of them.
  await expect(types.getByRole('checkbox',{name:'Experiment',exact:true})).toBeHidden();
  await types.getByRole('radio',{name:'Every type but the chosen ones',exact:true}).check();
  await types.getByRole('checkbox',{name:'Protocol',exact:true}).check();
  await types.getByRole('checkbox',{name:'Leave out runs shown with their experiment',exact:true}).check();
  await dialog.getByRole('radio',{name:'Compact card',exact:true}).check();
  for(const name of ['Status','Outcome','Number of runs'])await dialog.getByRole('checkbox',{name,exact:true}).check();
  await dialog.locator('[data-feed-apply]').click();await expect(dialog).not.toBeVisible({timeout:30000});
  // Records of one day keep the list's default order among themselves, so the titles are compared as a set.
  // Applying the settings draws the page again; a reading taken while it is redrawn is read again.
  const titles=feed.locator('h3'),listed=()=>titles.allTextContents().then(names=>names.sort(),()=>null);
  await expect.poll(listed).toEqual(['Drying experiment','Field note']);
  const experiment=feed.locator('article',{has:page.locator('h3',{hasText:'Drying experiment'})});
  await expect(experiment.locator('[data-feed-field="runs"]')).toHaveText('Runs: 2');
  await expect(experiment.locator('[data-feed-field="status"]')).toHaveText('in progress');
  // Only the chosen types, and the runs listed on their own when the option is off.
  await titles.first().click();await page.locator('[data-feed-context]').click();await expect(dialog).toBeVisible();
  await expect(types.getByRole('radio',{name:'Every type but the chosen ones',exact:true})).toBeChecked();
  await expect(types.getByRole('checkbox',{name:'Protocol',exact:true})).toBeChecked();
  await expect(types.getByRole('checkbox',{name:'Leave out runs shown with their experiment',exact:true})).toBeChecked();
  await expect(dialog.getByRole('checkbox',{name:'Outcome',exact:true})).toBeChecked();
  await types.scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('feed-dialog-types.png')});
  await types.getByRole('radio',{name:'Only the chosen types',exact:true}).check();await types.getByRole('checkbox',{name:'Protocol',exact:true}).uncheck();
  await dialog.locator('[data-feed-apply]').click();await expect(dialog.getByRole('status')).toHaveText('Choose at least one record type.');
  await types.getByRole('checkbox',{name:'Run or take',exact:true}).check();await types.getByRole('checkbox',{name:'Leave out runs shown with their experiment',exact:true}).uncheck();
  await dialog.locator('[data-feed-apply]').click();await expect(dialog).not.toBeVisible({timeout:30000});
  await expect.poll(listed).toEqual(['Run 1','Run 2']);
  await expect.poll(()=>feed.locator('.website-feed-card-outcome').allTextContents().then(names=>names.sort())).toEqual(['Outcome: Criterion met','Outcome: Criterion not met']);
  await page.screenshot({path:test.info().outputPath('feed-options.png')});
 }finally{
  try{await app?.close();if(fixture)await clearVault(fixture.vault);}finally{if(database===undefined)delete process.env.OBSERVANDA_DATABASE_URL;else process.env.OBSERVANDA_DATABASE_URL=database;}
  if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-feed-options-'))throw Error('Unexpected fixture directory');
  await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});
 }
});
