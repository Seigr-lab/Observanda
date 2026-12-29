import {test,expect} from '@playwright/test';
import {openWebsitePage} from './website-page-helper.js';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdir,mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {createNotebook} from '../../src/model.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {defaultPublishing} from '../../src/publishing.js';
import {pageInclusion} from '../../src/website-page-inclusion.js';
import {clearVault} from '../../src/encryption.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {publishPanel} from './website-site-menu-helper.js';

test('a bilingual project publishes search and sharing declarations for its public pages without contacting the address',async({page})=>{
 test.setTimeout(150000);
 // Work folders stay inside the git-ignored test/run/ of the checkout.
 await mkdir(path.join('test','run','work'),{recursive:true});
 const dir=await mkdtemp(path.resolve('test','run','work','discovery-')),out=path.join(dir,'Publication');
 let app,fixture;
 try{
  await mkdir(out);fixture=await encryptedFixture(dir,createNotebook('Survey'));const id=randomUUID();
  const html=(title,lang)=>'<!doctype html><html lang="'+lang+'"><head><title>'+title+'</title><link rel="stylesheet" href="'+(lang==='ca'?'../':'')+'style.css"></head><body><main><h1>'+title+'</h1><p>Sampling stations.</p></main></body></html>';
  const store=new WebsiteFileStore(fixture.workspace);
  // A picture of the site, chosen below as its icon.
  const icon='pictures/'+randomUUID()+'.png',iconBytes=await readFile('src/preview-assets/image.png');
  await store.importFiles(id,{name:'Estuary survey',files:new Map([[icon,iconBytes],['index.html',html('Estuary survey','en').replace('</main>','<img src="'+icon+'" alt="Station"></main>')],['ca/index.html',html('Estudi de l’estuari','ca')],['notes.html',html('Unpublished canary','en')],['style.css','main{max-width:40rem}']])});
  const opened=await store.open(id),privately={expectedRevision:opened.site.revision,path:'notes.html',inclusion:'private'};
  await pageInclusion(store,id,{...privately,reviewId:(await pageInclusion(store,id,privately,false)).reviewId},true);
  // The publishing destination already knows the website's address, as GitHub Pages fills it in.
  const config=defaultPublishing();config.publicUrl='https://example.org/estuary/';Object.assign(config.github,{owner:'example',repository:'survey',branch:'main',pages:false});
  await websiteFilesHttp({method:'POST',headers:{}},new EventEmitter(),{url:new URL('/api/website-files/destination/save','https://website.test'),workspace:fixture.workspace,contextId:fixture.vault.id,title:'Estuary survey',body:async()=>({siteId:id,config,etag:'new'}),check:async()=>{},preparation:async()=>({state:'ready'}),json:()=>{}});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(dir,'preferences.json'),port:0});
  const errors=[],remote=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
  page.on('request',request=>{if(new URL(request.url()).hostname.endsWith('example.org'))remote.push(request.url());});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),panel=page.locator('[data-website-discovery]');
  await expect(canvas.getByRole('heading',{name:'Estuary survey'})).toBeVisible();
  expect(opened.site.pages.length).toBe(3);

  // Link the Catalan page as a language version of the home page.
  await openWebsitePage(page,'ca/index.html');
  await expect(canvas.getByRole('heading',{name:'Estudi de l’estuari'})).toBeVisible();
  await (await publishPanel(page)).getByRole('button',{name:'Search and sharing',exact:true}).click();
  await panel.getByLabel('Language version of').selectOption({label:'Estuary survey · index.html'});
  await panel.getByLabel('Translation status').selectOption('outdated');
  const link=panel.getByRole('button',{name:'Link language version'});await link.focus();await link.press('Enter');
  const group=panel.locator('.website-discovery-group li');await expect(group).toHaveCount(2);
  await expect(group.first()).toContainText('en · Original');await expect(group.last()).toContainText('ca · Needs update');
  // Without a public address, search engines are not told about the language versions, and the panel says so.
  await expect(panel.locator('[data-discovery-languages-address]')).toHaveText('Search engines are told about these language versions only when the public address above is set.');
  await page.getByRole('button',{name:'Back to the page',exact:true}).click();

  await openWebsitePage(page,'index.html');
  await expect(canvas.getByRole('heading',{name:'Estuary survey'})).toBeVisible();
  // The destination's address field says where search engines take the address from, one step away.
  await (await publishPanel(page)).getByRole('button',{name:'Publishing destination',exact:true}).click();
  await expect(page.locator('[data-destination-public-help]')).toHaveText('Used to check the live website after each publication. Search engines and language links use the public address in Search and sharing.');
  await page.locator('.website-files-publish').getByRole('button',{name:'Search and sharing',exact:true}).click();
  await expect(panel.getByRole('heading',{name:'Search and sharing'})).toBeFocused();
  await page.getByRole('button',{name:'Back to the page',exact:true}).click();
  await (await publishPanel(page)).getByRole('button',{name:'Search and sharing',exact:true}).click();
  await expect(panel.getByRole('heading',{name:'Search and sharing'})).toBeFocused();
  // The address the destination knows is offered in one step, and the field takes the focus.
  const address=panel.getByLabel('Public address');await expect(address).toHaveValue('');
  await expect(panel.locator('[data-discovery-known]')).toHaveText('The publishing destination gives this website’s address as https://example.org/estuary/.');
  for(const [width,height] of [[1366,720],[1904,960]]){await page.setViewportSize({width,height});await panel.locator('[data-discovery-known]').scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('known-address-'+width+'.png')});}
  await panel.getByRole('button',{name:'Use this address',exact:true}).press('Enter');
  await expect(address).toHaveValue('https://example.org/estuary/');await expect(address).toBeFocused();
  await expect(panel.locator('[data-discovery-known]')).toHaveCount(0);
  await address.fill('https://example.org/estuary');
  // The site icon is chosen by seeing the site's pictures.
  const icons=panel.getByRole('group',{name:'Site icon'});await expect(icons.locator('img')).toHaveCount(1);
  await expect.poll(()=>icons.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await icons.getByRole('radio',{name:'Picture 1'}).check();await page.screenshot({path:test.info().outputPath('site-icon.png')});
  await panel.getByRole('button',{name:'Save settings'}).click();
  await expect(address).toHaveValue('https://example.org/estuary/');
  await expect(panel).toContainText('Search engines read robots.txt only at the root of a site');
  await expect(panel.locator('[data-discovery-languages-address]')).toHaveCount(0);
  await page.getByRole('button',{name:'Back to the page',exact:true}).click();

  await (await publishPanel(page)).getByRole('button',{name:'Publish to folder',exact:true}).click();await page.getByLabel('Destination folder',{exact:true}).fill(out);
  await page.getByRole('button',{name:'Review file changes'}).click();await page.locator('[data-website-file-folder-confirm]').check();
  await page.getByRole('button',{name:'Write reviewed files'}).click();await expect(page.getByText('Edition written and verified.',{exact:true})).toBeVisible();

  const home=await readFile(path.join(out,'index.html'),'utf8'),catalan=await readFile(path.join(out,'ca','index.html'),'utf8');
  expect(home).toContain('<link rel="canonical" href="https://example.org/estuary/">');
  expect(home).toContain('<link rel="icon" type="image/png" href="'+icon+'">');expect(catalan).toContain('<link rel="icon" type="image/png" href="../'+icon+'">');
  expect(home).toContain('<link rel="alternate" hreflang="ca" href="https://example.org/estuary/ca/">');
  expect(home).toContain('<link rel="alternate" hreflang="x-default" href="https://example.org/estuary/">');
  expect(catalan).toContain('<link rel="canonical" href="https://example.org/estuary/ca/">');
  expect(catalan).toContain('<meta property="og:locale" content="ca">');
  const sitemap=await readFile(path.join(out,'sitemap.xml'),'utf8');
  expect(sitemap).toContain('<loc>https://example.org/estuary/ca/</loc>');
  const names=await readdir(out);expect(names).not.toContain('robots.txt');expect(names).not.toContain('notes.html');
  expect(sitemap).not.toContain('notes.html');for(const name of names.filter(name=>/\.(?:html|xml|json)$/.test(name)))expect(await readFile(path.join(out,name),'utf8')).not.toContain('Unpublished canary');
  expect(remote).toEqual([]);expect(errors).toEqual([]);
 }finally{
  try{await app?.close();if(fixture)await clearVault(fixture.vault);}finally{await rm(dir,{recursive:true,force:true,maxRetries:12,retryDelay:100});}
 }
});
