import {test,expect} from '@playwright/test';
import {pagePanel} from './website-page-panel-helper.js';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {sampleNotebook} from '../../src/sample.js';
import {clearVault} from '../../src/encryption.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';
import {savedWebsiteSearches} from '../../src/website-saved-searches.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {answerConfirmation} from './confirm-helper.js';
import {publishPanel} from './website-site-menu-helper.js';

test.use({screenshot:'off',trace:'off',video:'off'});
async function checkFeedDialogLayout(page,dialog){
 const pageSize=dialog.locator('[data-feed-page-size]'),save=dialog.locator('[data-feed-apply]');
 for(const [width,height] of [[1304,835],[1024,540]]){
  // A setting open in Site tools fits a resized window on the next frame.
  await page.setViewportSize({width,height});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await pageSize.focus();await expect(pageSize).toBeFocused();
  const geometry=await dialog.evaluate(d=>{
   const scroll=d.querySelector('.website-feed-scroll'),footer=d.querySelector('footer');
   const box=node=>node.getBoundingClientRect();
   return {dialogTop:box(d).top,dialogBottom:box(d).bottom,outerScroll:d.scrollTop,
    bodyBottom:box(scroll).bottom,footerTop:box(footer).top,footerBottom:box(footer).bottom,
    labelTop:box(d.querySelector('[data-feed-page-size]').parentElement).top,inputBottom:box(d.querySelector('[data-feed-page-size]')).bottom,
    bodyTop:box(scroll).top,hasOverflow:scroll.scrollHeight>scroll.clientHeight};
  });
  expect(geometry.dialogTop).toBeGreaterThanOrEqual(0);expect(geometry.dialogBottom).toBeLessThanOrEqual(height);
  expect(geometry.outerScroll).toBe(0);expect(geometry.bodyBottom).toBeLessThanOrEqual(geometry.footerTop+1);
  expect(Math.abs(geometry.footerBottom-geometry.dialogBottom)).toBeLessThan(3);
  expect(geometry.labelTop).toBeGreaterThanOrEqual(geometry.bodyTop-1);expect(geometry.inputBottom).toBeLessThanOrEqual(geometry.footerTop);
  if(height===540)expect(geometry.hasOverflow).toBe(true);
  await dialog.locator('[data-feed-position]').focus();await page.keyboard.press('Tab');await expect(dialog.getByRole('button',{name:'Cancel',exact:true})).toBeFocused();
  await page.keyboard.press('Tab');await expect(save).toBeFocused();
 }
 await page.setViewportSize({width:1304,height:835});
}
test('authors design, filter, rearrange and publish automatic entry feeds while research storage is offline',async({page,browser})=>{
 test.setTimeout(240000);page.setDefaultTimeout(20000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-website-entry-feeds-')),out=path.join(directory,'published'),database=process.env.OBSERVANDA_DATABASE_URL;
 let fixture,app,visitor,hosted;
 try{
  const book=sampleNotebook(),base=book.entries[2],notebook=book.notebooks[0];
  book.entries=Array.from({length:5},(_,i)=>({...structuredClone(base),id:randomUUID(),share:true,title:'Transect station '+(i+1),body:'Approved tide reading '+(i+1),tags:[i%2?'east':'west'],
   sections:[{id:randomUUID(),title:'Protected notes',body:'private-landowner-canary',share:false},{id:randomUUID(),title:'Public method',body:'Paired water samples.',share:true}]}));
  fixture=await encryptedFixture(directory,book);const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  const captures=[];
  for(const entry of book.entries){
   const provenance={workspaceId:book.id,projectId:notebook.projectId,notebookId:notebook.id,recordId:entry.id},sourceId=websiteSourceId(provenance);
   // As the app's producer does, the source carries its project and lab book names.
   const pickerContext={projectTitle:book.projects.find(p=>p.id===notebook.projectId).title,notebookTitle:notebook.title};
   const capture={sourceId,provenance,title:entry.title,pickerContext,...await convertPublicationRecord(fixture.workspace,book,entry)};
   captures.push(capture);if(captures.length<5)await store.putSource(capture,{token:await store.beginSourceUpdate({sourceId})});
  }
  await store.create({id,name:'Transect atlas',html:'<!doctype html><html><head><title>Transect atlas</title></head><body><main><h1>Transect atlas</h1><p>Original introduction.</p></main></body></html>'});
  const rule=await savedWebsiteSearches(store,'save',{siteId:id,id:randomUUID(),name:'Western stations',criteria:{tags:['west'],sort:'title-asc'}});
  const byBook=await savedWebsiteSearches(store,'save',{siteId:id,id:randomUUID(),name:'This lab book',criteria:{projectId:notebook.projectId,notebookId:notebook.id}});
  process.env.OBSERVANDA_DATABASE_URL='postgresql://unavailable:unavailable@127.0.0.1:1/unavailable';
  await expect(fixture.workspace.catalogue(db=>db.head())).rejects.toMatchObject({code:'DATABASE_UNAVAILABLE'});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  // The editor works from the website's own files. Only the two pre-publication reviews
  // (changed placed records, analyses behind placed research) consult the lab book; with
  // research storage offline they fail on their own and never block publishing.
  const unexpected=[];page.on('request',r=>{const p=new URL(r.url()).pathname;if(p.startsWith('/api/')&&!p.startsWith('/api/website-files/')&&!['/api/session','/api/session/renew','/api/access/status','/api/interface','/api/language','/api/website-record-updates/check','/api/website-analysis/check'].includes(p))unexpected.push(p);});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);await page.locator('[data-website-file-site]').selectOption(id);
  const canvas=page.frameLocator('#website-files-canvas'),feed=canvas.locator('section[data-website-feed]'),dialog=page.locator('dialog[data-website-feed-dialog]');
  const add=async()=>{await pagePanel(page,'Elements');await page.getByRole('button',{name:/^Lab book records/}).click();await expect(dialog).toBeVisible();};
  const save=async()=>{await dialog.locator('[data-feed-apply]').click();await expect(dialog).not.toBeVisible({timeout:30000});};
  const edit=async(title,expected=title)=>{await feed.getByRole('heading',{name:title,exact:true}).click();await page.locator('[data-feed-context]').click();await expect(dialog.locator('[data-feed-heading]')).toHaveValue(expected);};
  await add();await expect(dialog.getByRole('radio',{name:'All eligible records'})).toBeChecked();
  await expect(dialog.getByRole('radio',{name:'Full record'})).toBeChecked();
  await checkFeedDialogLayout(page,dialog);
  // The heading is required; an empty one is pointed out before anything is sent.
  await dialog.locator('[data-feed-apply]').click();await expect(dialog.locator('[data-feed-heading]')).toBeFocused();await expect(dialog).toBeVisible();
  await dialog.locator('[data-feed-heading]').fill('All stations');await dialog.locator('[data-feed-page-size]').fill('2');
  await dialog.getByRole('radio',{name:'Grid',exact:true}).check();
  // Visitors of the published website may search this list, filter it by tag and reorder it.
  for(const name of ['Search it','Filter by tag','Change the order'])await dialog.getByLabel(name,{exact:true}).check();
  await save();
  const all=feed.filter({hasText:'All stations'});
  await expect(all).toContainText('Paired water samples.');await expect(all).not.toContainText('private-landowner-canary');
  expect(await all.locator('h2').first().evaluate(node=>node.isContentEditable)).toBe(false);
  await expect(all.locator('a[rel=next]')).toHaveCount(1);
  // Choosing a list to edit opens it at once; nothing has changed, so nothing is asked.
  await add();await dialog.locator('[data-feed-select]').selectOption({label:'All stations'});
  await expect(dialog.locator('[data-feed-heading]')).toHaveValue('All stations');await expect(page.locator('dialog.confirm-action[open]')).toHaveCount(0);
  await expect(dialog.getByLabel('Filter by tag',{exact:true})).toBeChecked();await expect(dialog.getByLabel('Filter by record type',{exact:true})).not.toBeChecked();
  // A gallery's window may also show chosen sections, named by their titles; other designs have no such setting.
  await expect(dialog.locator('[data-feed-gallery-sections]')).toBeHidden();
  await dialog.getByRole('radio',{name:'Picture gallery',exact:true}).check();
  await dialog.locator('[data-feed-card-sections]').fill('Public method\nProtected notes');
  // Visitors may also filter by a record field, listed under the name the author gives it.
  const fieldRows=dialog.locator('[data-feed-visitor-field]');await expect(fieldRows).toHaveCount(0);
  await dialog.getByRole('button',{name:'Add a filter by a field',exact:true}).click();await expect(fieldRows).toHaveCount(1);
  await expect(dialog.getByLabel('Field, as named on the records',{exact:true})).toBeFocused();
  // A filter without its field and name is pointed out before anything is sent.
  await dialog.locator('[data-feed-apply]').click();await expect(dialog.getByLabel('Field, as named on the records',{exact:true})).toBeFocused();await expect(dialog).toBeVisible();
  await dialog.getByLabel('Field, as named on the records',{exact:true}).fill('Station');await dialog.getByLabel('Name visitors see',{exact:true}).fill('Stations');
  await dialog.getByLabel('Names joined by a comma, + or & are separate choices',{exact:true}).check();
  await page.screenshot({path:test.info().outputPath('list-field-filter.png')});
  await save();
  // Each of the two records on the page shows its shared section; the private one never appears.
  await expect(all.locator('.website-feed-details-section')).toHaveCount(2);
  await expect(all.locator('.website-feed-details-section h4').first()).toHaveText('Public method');
  await expect(all.locator('.website-feed-details-section').first()).toContainText('Paired water samples.');
  await expect(all).not.toContainText('private-landowner-canary');
  await edit('All stations');await expect(dialog.locator('[data-feed-card-sections]')).toHaveValue('Public method\nProtected notes');
  await expect(dialog.getByLabel('Field, as named on the records',{exact:true})).toHaveValue('Station');await expect(dialog.getByLabel('Name visitors see',{exact:true})).toHaveValue('Stations');
  await expect(dialog.getByLabel('Names joined by a comma, + or & are separate choices',{exact:true})).toBeChecked();
  await fieldRows.getByRole('button',{name:'Remove this filter',exact:true}).click();await expect(fieldRows).toHaveCount(0);
  await dialog.getByRole('radio',{name:'Full record',exact:true}).check();await expect(dialog.locator('[data-feed-gallery-sections]')).toBeHidden();
  await save();await expect(all).toContainText('Paired water samples.');await expect(all.locator('.website-feed-details-section')).toHaveCount(0);
  const customHTML='<article class="tide-plate">\n  <h3 data-feed-field="title"></h3>\n  <p data-feed-field="tags"></p>\n  <div data-feed-field="content"></div>\n</article>';
  await add();await dialog.locator('[data-feed-heading]').fill('Western stations');
  await dialog.getByRole('radio',{name:'Matching search',exact:true}).check();
  await dialog.locator('[data-feed-presets] > summary').click();
  // A search limited to a lab book names the lab book, never its identifier.
  await dialog.locator('[data-feed-saved-search]').selectOption(byBook.id);const criteria=dialog.locator('.website-feed-criteria');
  await expect(criteria).toContainText(notebook.title);await expect(criteria).not.toContainText(notebook.id);
  await dialog.locator('[data-feed-saved-search]').selectOption(rule.id);await dialog.getByRole('radio',{name:'Custom design',exact:true}).check();
  await dialog.getByText('Arrange fields',{exact:true}).click();await dialog.locator('[data-feed-field=tags]').check();
  await dialog.getByRole('button',{name:'Move up · Tags'}).click();
  const row=key=>dialog.locator('.website-feed-fields li').filter({has:page.locator('[data-feed-field="'+key+'"]')});
  await row('tags').locator('.website-feed-grip').dragTo(row('title'));
  await dialog.locator('.website-feed-custom summary').filter({hasText:'Item HTML'}).click();
  await expect(dialog.locator('[data-feed-item-html]')).toHaveValue(/data-feed-field="tags"[\s\S]+data-feed-field="title"/);
  await dialog.locator('[data-feed-item-html]').fill(customHTML);await dialog.locator('[data-feed-position]').selectOption('start');await save();
  await expect(feed).toHaveCount(2);const western=feed.filter({hasText:'Western stations'});
  await expect(feed.first()).toContainText('Western stations');await expect(western.locator('.tide-plate')).toHaveCount(2);
  await expect(western).not.toContainText('Transect station 2');await expect(western).not.toContainText('private-landowner-canary');
  await page.reload();await edit('Western stations');await dialog.locator('.website-feed-custom summary').filter({hasText:'Item HTML'}).click();
  await expect(dialog.locator('[data-feed-item-html]')).toHaveValue(customHTML);
  await dialog.getByText('Arrange fields',{exact:true}).click();await dialog.locator('[data-feed-field="tables"]').check();
  await dialog.locator('[data-feed-apply]').click();await expect(dialog.getByRole('status').filter({hasText:'Use this arrangement'})).toBeVisible();
  await expect(dialog.locator('[data-feed-item-html]')).toHaveValue(customHTML);
  await dialog.getByRole('button',{name:'Use this arrangement'}).click();
  await expect(dialog.locator('[data-feed-item-html]')).toHaveValue(/data-feed-field="tables"/);
  await dialog.locator('[data-feed-item-html]').fill(customHTML);
  await dialog.getByRole('radio',{name:'Grid',exact:true}).check();await dialog.locator('[data-feed-position]').selectOption('end');await save();
  await expect(feed.last()).toContainText('Western stations');await expect(western).toHaveAttribute('data-layout','grid');
  // A new eligible composition joins the existing filtered feed without an
  // individual placement or an editor operation. Withdrawing a source removes it.
  await edit('Western stations');await dialog.locator('[data-feed-heading]').fill('Unfinished heading');
  const newest=captures[4];await store.putSource(newest,{token:await store.beginSourceUpdate({sourceId:newest.sourceId})});
  await expect(dialog).not.toBeVisible({timeout:30000});
  await expect(western.locator('.tide-plate')).toHaveCount(3,{timeout:30000});
  await feed.getByRole('heading',{name:'Western stations',exact:true}).click();await page.locator('[data-feed-context]').click();await answerConfirmation(page,'Restore');await expect(dialog.locator('[data-feed-heading]')).toHaveValue('Unfinished heading');
  await dialog.locator('[data-feed-heading]').fill('Western stations');await save();
  const removed=captures[0];await store.putSource({...removed,visible:false,html:'',assets:[]},{token:await store.beginSourceUpdate({sourceId:removed.sourceId})});
  await expect(western.locator('.tide-plate')).toHaveCount(2,{timeout:30000});await expect(western).toContainText('Transect station 5');
  await expect(western).not.toContainText('Transect station 1');
  await page.getByRole('button',{name:'Preview saved website',exact:true}).click();
  const preview=page.frameLocator('#website-files-preview');await expect(preview.locator('.tide-plate')).toHaveCount(2);
  const more=await preview.locator('section[data-website-feed] a[rel=next]').first().getAttribute('href');
  await mkdir(out);await (await publishPanel(page)).getByRole('button',{name:'Publish to folder',exact:true}).click();
  await page.getByLabel('Destination folder',{exact:true}).fill(out);await page.getByRole('button',{name:'Review file changes'}).click();
  await page.locator('[data-website-file-folder-confirm]').check();await page.getByRole('button',{name:'Write reviewed files'}).click();
  await expect(page.getByText('Edition written and verified.',{exact:true})).toBeVisible({timeout:60000});
  visitor=await browser.newPage();await visitor.goto(pathToFileURL(path.join(out,'index.html')).href);
  await expect(visitor.locator('.tide-plate')).toHaveCount(2);await visitor.locator('a[rel=next]').first().click();await expect(visitor.locator('section[data-website-feed]')).toBeVisible();
  // Served as a website, the searchable list covers all its pages.
  hosted=createServer(async(request,response)=>{
   const name=decodeURIComponent(new URL(request.url,'http://site').pathname).replace(/^\/+/,'')||'index.html',file=path.resolve(out,name);
   if(!file.startsWith(path.resolve(out)+path.sep)){response.writeHead(404).end();return;}
   try{const body=await readFile(file);response.writeHead(200,{'content-type':{'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.css':'text/css'}[path.extname(file)]??'application/octet-stream'}).end(body);}
   catch{response.writeHead(404).end();}
  });
  await new Promise(resolve=>hosted.listen(0,'127.0.0.1',resolve));
  await visitor.goto('http://127.0.0.1:'+hosted.address().port+'/index.html');
  const listed=visitor.locator('section[data-website-feed]').filter({hasText:'All stations'}),cards=listed.locator('.website-feed-item'),find=listed.getByRole('search');
  // A withdrawn record can leave its page one item short: pages keep their items as records come and go.
  await expect(find).toBeVisible();await expect(find.getByLabel('Record type')).toHaveCount(0);const first=await cards.allTextContents();expect(first.length).toBeGreaterThan(0);
  await find.getByLabel('Search this feed').fill('station 5');await expect(cards).toHaveCount(1);await expect(cards).toContainText('Transect station 5');
  await expect(listed.getByRole('status').filter({hasText:'1 matching'})).toBeVisible();
  await find.getByLabel('Search this feed').fill('');await find.getByLabel('Tag').selectOption('east');
  await expect(cards).toHaveCount(2);await expect(cards.filter({hasText:'Transect station 2'})).toHaveCount(1);await expect(cards.filter({hasText:'Transect station 4'})).toHaveCount(1);
  // While filtered, the list's own page links give way to the matching pages.
  await expect(listed.locator('a[rel=next]')).toBeHidden();
  await find.getByLabel('Order').selectOption({label:'Z to A'});await expect(cards.nth(0)).toContainText('Transect station 4');
  await find.getByLabel('Tag').selectOption('');await expect(listed.getByText('Page 1 of 2',{exact:true})).toBeVisible();
  await expect(cards.nth(0)).toContainText('Transect station 5');await listed.getByRole('button',{name:'Next entries'}).click();
  await expect(listed.getByText('Page 2 of 2',{exact:true})).toBeVisible();await expect(cards.nth(1)).toContainText('Transect station 2');
  await visitor.screenshot({path:test.info().outputPath('list-visitor-controls.png'),fullPage:true});
  await find.getByRole('button',{name:'Clear filters'}).click();await expect(listed.locator('a[rel=next]')).toBeVisible();expect(await cards.allTextContents()).toEqual(first);
  expect(await readFile(path.join(out,(await listed.getAttribute('data-feed-visitor')).match(/"index":"([^"]+)"/)[1]),'utf8')).not.toMatch(/private-landowner-canary|Transect station 1/);
  const published=await readFile(path.join(out,'index.html'),'utf8'),continuation=await readFile(path.join(out,more.split('#')[0]),'utf8');
  expect(published+continuation).not.toMatch(/private-landowner-canary|Transect station 1/);
  await page.reload();await edit('Western stations');await dialog.getByRole('button',{name:'Remove record list',exact:true}).click();await answerConfirmation(page,'Remove');
  await expect(feed).toHaveCount(1);await expect(feed.first()).toContainText('All stations');expect(unexpected).toEqual([]);
 }finally{
  try{await visitor?.close();hosted?.close();await app?.close();if(fixture)await clearVault(fixture.vault);}finally{if(database===undefined)delete process.env.OBSERVANDA_DATABASE_URL;else process.env.OBSERVANDA_DATABASE_URL=database;}
  if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-website-entry-feeds-'))throw Error('Unexpected fixture directory');
  await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:120});
 }
});
