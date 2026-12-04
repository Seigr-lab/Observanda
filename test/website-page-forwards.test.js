import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {websitePageLifecycle} from '../src/website-page-lifecycle.js';
import {websiteAddresses,removeForward} from '../src/website-page-forwards.js';
import {websiteDiscovery} from '../src/website-discovery-settings.js';
import {pageInclusion} from '../src/website-page-inclusion.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {contentBuffer} from '../src/file-content.js';

async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'page-forwards-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
 workspace.catalogue=()=>assert.fail('Page forwards opened a research store');
 return {store:new WebsiteFileStore(workspace),id:randomUUID()};
}
const document=(title,body)=>'<!doctype html><html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body>'+body+'</body></html>';
const text=async file=>(await contentBuffer(file,2*1024*1024)).toString();
async function move(store,id,revision,from,to){
 const request={expectedRevision:revision,path:from,action:'move',destination:to},review=await websitePageLifecycle(store,id,request);
 return websitePageLifecycle(store,id,{...request,reviewId:review.reviewId},true);
}

test('a moved page leaves a forward at its old address that follows it, gives way to a new page and can be removed',async t=>{
 const {store,id}=await fixture(t);
 let saved=await store.importFiles(id,{name:'Atlas',files:new Map([['index.html',document('Home','<a href="field.html">Field</a>')],['field.html',document('Field notes','<p>Plots</p>')],['style.css','p{color:navy}']])});
 saved=await move(store,id,saved.site.revision,'field.html','notes/field.html');
 saved=await move(store,id,saved.site.revision,'notes/field.html','studies/field.html');
 // Both old addresses lead to where the page is now, written as small forwarding files.
 let edition=await store.export(id);
 for(const old of ['field.html','notes/field.html']){
  const forward=await text(edition.files.get(old)),onward='../'.repeat(old.split('/').length-1)+'studies/field.html';
  assert.ok(forward.includes('<meta http-equiv="refresh" content="0; url='+onward+'">'),forward);
  assert.ok(forward.includes('<link rel="canonical" href="'+onward+'">'));assert.ok(forward.includes('<a href="'+onward+'">Field notes</a>'));
 }
 const inventory=await store.publicationInventory(id);assert.ok(inventory.files.includes('field.html'));assert.ok(inventory.files.includes('notes/field.html'));
 let addresses=await websiteAddresses(store,id,{expectedRevision:saved.site.revision});
 assert.deepEqual(addresses.forwards,[{from:'field.html',path:'studies/field.html',title:'Field notes',state:'public'},{from:'notes/field.html',path:'studies/field.html',title:'Field notes',state:'public'}]);
 assert.equal(addresses.notFound,null);assert.equal(addresses.publicAddress,false);
 // While the page is private no forwarding file is written: the old address shows nothing of it.
 const review=await pageInclusion(store,id,{expectedRevision:saved.site.revision,path:'studies/field.html',inclusion:'private'});
 saved=await pageInclusion(store,id,{expectedRevision:saved.site.revision,path:'studies/field.html',inclusion:'private',reviewId:review.reviewId},true);
 edition=await store.export(id);assert.equal(edition.files.has('field.html'),false);assert.equal(edition.files.has('notes/field.html'),false);
 assert.equal((await websiteAddresses(store,id,{expectedRevision:saved.site.revision})).forwards[0].state,'private');
 // A forward is removed on request; a new page at an old address takes it over.
 addresses=await removeForward(store,id,{expectedRevision:saved.site.revision,from:'notes/field.html'});
 assert.deepEqual(addresses.forwards.map(row=>row.from),['field.html']);
 saved=await store.createPage(id,{expectedRevision:addresses.revision,path:'field.html',title:'New field page',inclusion:'included'});
 assert.deepEqual((await websiteAddresses(store,id,{expectedRevision:saved.site.revision})).forwards,[]);
 await assert.rejects(removeForward(store,id,{expectedRevision:saved.site.revision,from:'field.html'}),{code:'NOT_FOUND'});
});

test('the not-found page links to full addresses once the public address is known, and is never named or listed',async t=>{
 const {store,id}=await fixture(t);
 let saved=await store.importFiles(id,{name:'Atlas',files:new Map([['index.html',document('Home','<p>Home</p>')],['style.css','p{color:navy}']])});
 saved=await store.createPage(id,{expectedRevision:saved.site.revision,path:'404.html',title:'Page not found',inclusion:'included'});
 saved=await store.save(id,{expectedRevision:saved.site.revision,path:'404.html',html:saved.html.replace('</body>','<p><a href="index.html">Go to the home page</a> <a href="#top">Top</a> <a href="https://example.org/">Elsewhere</a></p></body>'),css:saved.css});
 // Without the public address its links stay relative, and it asks not to be listed.
 let page=await text((await store.export(id)).files.get('404.html'));
 assert.ok(page.includes('href="index.html"'));assert.ok(page.includes('<meta name="robots" content="noindex">'));
 assert.equal((await websiteAddresses(store,id,{expectedRevision:saved.site.revision})).notFound.state,'public');
 const settings={baseUrl:'https://example.net/atlas/',indexing:true,sitemap:true,socialImage:null,socialImageAlt:'',siteIcon:null,translations:[]};
 saved=await websiteDiscovery(store,id,{expectedRevision:saved.site.revision,settings},true);
 const edition=await store.export(id);page=await text(edition.files.get('404.html'));
 assert.ok(page.includes('href="https://example.net/atlas/index.html"'),page);assert.ok(page.includes('https://example.net/atlas/styles/style.css'));
 assert.ok(page.includes('href="#top"'));assert.ok(page.includes('href="https://example.org/"'));
 assert.equal(page.match(/name="robots"/g).length,1);assert.ok(!page.includes('rel="canonical"'));assert.ok(!page.includes('og:url'));
 const sitemap=await text(edition.files.get('sitemap.xml'));assert.ok(sitemap.includes('https://example.net/atlas/'));assert.ok(!sitemap.includes('404'));
});
