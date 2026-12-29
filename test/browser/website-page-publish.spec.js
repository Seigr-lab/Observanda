import {test,expect} from '@playwright/test';
import {randomBytes,randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {Workspace} from '../../src/storage.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {mountFilesEditor} from './mount-files-editor.js';

// "Publish page", the first choice in the website editor's publish panel: the open page goes to the published folder on its own,
// published pages it links to that are not live yet go with it once named, and shared files are sent only when chosen.
const html=(title,body='')=>'<!doctype html><html><head><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';
const work=path.resolve('test','run','work');

async function publishedSite(page,next){
 await mkdir(work,{recursive:true});
 const base=await mkdtemp(path.join(work,'page-publish-')),root=path.join(base,'workspace'),destination=path.join(base,'published');
 await mkdir(path.join(root,'.observanda'),{recursive:true});await mkdir(destination);
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),id=randomUUID(),siteName='Field guide';
 const first=new Map([['index.html',html('Stations','<p><a href="about.html">About</a></p>')],['about.html',html('About')],['style.css','main{display:block}']]);
 let saved=await store.importFiles(id,{name:siteName,files:first});
 const calls=[];
 async function call(op,data){
  calls.push(op);const res=new EventEmitter(),url=new URL('/api/website-files/'+op,'https://website.test');let result;
  await websiteFilesHttp({method:'POST',headers:{}},res,{workspace,url,title:siteName,contextId:'fixture',body:async()=>data??{},json:value=>{result=value;},check:async()=>{},preparation:async()=>({state:'ready',defaultSiteId:id})});
  return result;
 }
 const plan=await call('folder/plan',{siteId:id,expectedRevision:saved.site.revision,directory:destination});
 await call('folder/apply',{siteId:id,expectedRevision:saved.site.revision,id:plan.id,reviewed:true});
 saved=await store.importFiles(id,{name:siteName,expectedRevision:saved.site.revision,files:next(first)});
 await page.exposeFunction('filesAPI',(route,data)=>call(route.replace('/api/website-files/',''),data));
 await page.setViewportSize({width:1440,height:1000});await mountFilesEditor(page);
 for(const css of ['app','website','experience'])await page.addStyleTag({url:'/'+css+'.css'});
 return {base,destination,calls,cleanup:async()=>{await closeIdleMutationFiles();await rm(base,{recursive:true,force:true,maxRetries:10,retryDelay:100});}};
}
const publishButton=page=>page.getByRole('button',{name:'Publish page',exact:true});
// Publish in the editor bar opens the publish panel beside the page; Publish page is its first choice.
const openPublish=async page=>{await page.getByRole('button',{name:'Publish',exact:true}).click();await expect(publishButton(page)).toBeVisible();};
const status=page=>page.locator('[data-website-page-publish-status]');

test('a changed page alone goes at once and the result names what waits for the full publication',async({page})=>{
 test.setTimeout(90000);
 const fixture=await publishedSite(page,first=>new Map(first).set('index.html',html('Stations and methods','<p><a href="about.html">About</a></p>')));
 try{
  await openPublish(page);
  await expect(page.locator('[data-website-page-publish-hint]')).toHaveText(/^Sends only the open page and the new files it needs/);
  await publishButton(page).press('Enter');
  await expect(status(page)).toContainText('Stations and methods is published with 1 file.');
  await expect(status(page)).toContainText('wait for the next full publication');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await readFile(path.join(fixture.destination,'index.html'),'utf8')).toContain('Stations and methods');
  expect(await readFile(path.join(fixture.destination,'about.html'),'utf8')).toContain('About');
  expect(fixture.calls.filter(op=>op==='page/publish')).toHaveLength(1);
 }finally{await fixture.cleanup();}
});

test('a changed shared style sheet is named and is sent only when chosen',async({page})=>{
 test.setTimeout(90000);
 const fixture=await publishedSite(page,first=>new Map(first).set('index.html',html('Stations revised','<p><a href="about.html">About</a></p>')).set('style.css','main{display:block;color:navy}'));
 try{
  const styleBefore=await readFile(path.join(fixture.destination,'styles','style.css'),'utf8');
  const sizes=[[1366,720],[1904,960]];
  await openPublish(page);
  for(const [width,height] of sizes){await page.setViewportSize({width,height});await expect(publishButton(page)).toBeInViewport();await page.screenshot({path:test.info().outputPath('editor-'+width+'.png')});}
  await publishButton(page).press('Enter');
  const dialog=page.getByRole('dialog',{name:'This page also needs files that other published pages use'});
  await expect(dialog).toBeVisible();
  for(const [width,height] of sizes){await page.setViewportSize({width,height});await page.screenshot({path:test.info().outputPath('shared-'+width+'.png')});}
  await expect(dialog.getByText('styles/style.css',{exact:true})).toBeVisible();
  await expect(dialog.getByText('Style sheet used by every page',{exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Cancel'})).toBeFocused();
  await dialog.getByRole('button',{name:'Send the page only',exact:true}).press('Enter');
  await expect(status(page)).toContainText('1 shared file waits for the next full publication.');
  expect(await readFile(path.join(fixture.destination,'index.html'),'utf8')).toContain('Stations revised');
  expect(await readFile(path.join(fixture.destination,'styles','style.css'),'utf8')).toBe(styleBefore);
 }finally{await fixture.cleanup();}
});

test('a published page it links to that is not live yet is named and goes with it',async({page})=>{
 test.setTimeout(90000);
 const fixture=await publishedSite(page,first=>new Map(first).set('index.html',html('Stations','<p><a href="about.html">About</a> <a href="notes.html">Notes</a></p>')).set('notes.html',html('Notes','<p><a href="index.html">Stations</a></p>')));
 try{
  await openPublish(page);
  await publishButton(page).press('Enter');
  const dialog=page.getByRole('dialog',{name:'This page links to pages that are not live yet'});
  await expect(dialog).toBeVisible();
  for(const [width,height] of [[1366,720],[1904,960]]){await page.setViewportSize({width,height});await page.screenshot({path:test.info().outputPath('linked-'+width+'.png')});}
  await expect(dialog.getByText('They are published with it, so the live website never has a broken link.')).toBeVisible();
  await expect(dialog.getByText('Notes',{exact:true})).toBeVisible();
  await expect(dialog.getByText('Linked page, not live yet',{exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Cancel'})).toBeFocused();
  // Nothing goes before the person chooses.
  expect(await readFile(path.join(fixture.destination,'index.html'),'utf8')).not.toContain('notes.html');
  await dialog.getByRole('button',{name:'Publish this page and 1 linked page',exact:true}).press('Enter');
  await expect(status(page)).toContainText('1 linked page went with it.');
  expect(await readFile(path.join(fixture.destination,'index.html'),'utf8')).toContain('notes.html');
  expect(await readFile(path.join(fixture.destination,'notes.html'),'utf8')).toContain('Notes');
  expect(fixture.calls.filter(op=>op==='page/publish')).toHaveLength(2);
 }finally{await fixture.cleanup();}
});
