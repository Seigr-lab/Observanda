import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {websitePageLifecycle} from '../src/website-page-lifecycle.js';
import {websiteAddresses,removeForward,addForward,websitePageParts} from '../src/website-page-forwards.js';
import {websiteSourceId} from '../src/website-file-store.js';
import {changeWebsitePlacement} from '../src/website-file-placements.js';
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
 assert.deepEqual(addresses.forwards,[{from:'field.html',path:'studies/field.html',title:'Field notes',fragment:null,state:'public'},{from:'notes/field.html',path:'studies/field.html',title:'Field notes',fragment:null,state:'public'}]);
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

// An author can send any old address to a page, such as the address of a page merged into it.
test('an old address the author chooses forwards to a page, follows it when it moves, and never hides a public page',async t=>{
 const {store,id}=await fixture(t);
 let saved=await store.importFiles(id,{name:'Atlas',files:new Map([['index.html',document('Home','<p>Home</p>')],['experiments/drying.html',document('Drying experiment','<p>Runs</p>')],['style.css','p{color:navy}']])});
 const add=(from,path='experiments/drying.html')=>addForward(store,id,{expectedRevision:saved.site.revision,from,path});
 let addresses=await add('/runs/run-3.html');saved={site:{revision:addresses.revision}};
 assert.deepEqual(addresses.forwards,[{from:'runs/run-3.html',path:'experiments/drying.html',title:'Drying experiment',fragment:null,state:'public'}]);
 let forward=await text((await store.export(id)).files.get('runs/run-3.html'));
 assert.ok(forward.includes('<meta http-equiv="refresh" content="0; url=../experiments/drying.html">'),forward);
 // An address that a public page uses, the page's own address, a part of a page and an unknown page are refused.
 for(const from of ['index.html','experiments/drying.html','runs/run-3.html#part','runs/run-3.txt'])await assert.rejects(async()=>add(from),{code:'INVALID'},from);
 await assert.rejects(add('runs/run-4.html','missing.html'),{code:'NOT_FOUND'});
 // A forward from the same address is replaced; the forward follows its page when it moves.
 addresses=await add('RUNS/run-3.html','index.html');saved={site:{revision:addresses.revision}};
 assert.deepEqual(addresses.forwards.map(row=>[row.from,row.path]),[['RUNS/run-3.html','index.html']]);
 addresses=await add('runs/run-5.html');saved={site:{revision:addresses.revision}};
 saved=await move(store,id,saved.site.revision,'experiments/drying.html','studies/drying.html');
 forward=await text((await store.export(id)).files.get('runs/run-5.html'));
 assert.ok(forward.includes('url=../studies/drying.html"'),forward);
 const removed=await removeForward(store,id,{expectedRevision:saved.site.revision,from:'runs/run-5.html'});
 assert.deepEqual(removed.forwards.map(row=>row.from).sort(),['RUNS/run-3.html','experiments/drying.html'].sort());
});

// An old address can lead to a part of its page: a record placed on it, at the anchor the record
// carries there, or a heading. The stored forward stays one earlier versions read; the part is kept
// in the website's options, and the forward leads to the page once the part is gone.
test('an old address leads to a record placed on a page or to a heading of it',async t=>{
 const {store,id}=await fixture(t),workspaceId=store.workspace.vault.id,recordId=randomUUID();
 const provenance={workspaceId,notebookId:randomUUID(),recordId},sourceId=websiteSourceId(provenance);
 await store.putSource({sourceId,provenance,title:'Run 3',html:'<section data-observanda-part="title"><h2>Run 3</h2></section><p>Dried in two days.</p>'},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 let saved=await store.importFiles(id,{name:'Atlas',files:new Map([['index.html',document('Home','<p>Home</p>')],['experiments/drying.html',document('Drying experiment','<main><h2 id="results">Results</h2><p>Runs</p></main>')],['style.css','p{color:navy}']])});
 saved=await store.insertSource(id,{expectedRevision:saved.site.revision,path:'experiments/drying.html',sourceId});
 const parts=await websitePageParts(store,id,{expectedRevision:saved.site.revision,path:'experiments/drying.html'});
 assert.deepEqual(parts.parts,[{fragment:'results',label:'Results',kind:'heading'},{fragment:'record-'+recordId,label:'Run 3',kind:'record'}]);
 const add=(from,fragment)=>addForward(store,id,{expectedRevision:saved.site.revision,from,path:'experiments/drying.html',fragment});
 for(const fragment of ['two words','#results','a'.repeat(201),7])await assert.rejects(async()=>add('runs/run-3.html',fragment),{code:'INVALID'},String(fragment));
 let addresses=await add('runs/run-3.html','record-'+recordId);saved={site:{revision:addresses.revision}};
 addresses=await add('runs/results.html','results');saved={site:{revision:addresses.revision}};
 assert.deepEqual(addresses.forwards.map(row=>[row.from,row.fragment]),[['runs/run-3.html','record-'+recordId],['runs/results.html','results']]);
 const manifest=await store.scope(()=>store.raw(id));
 assert.deepEqual(manifest.forwards.map(row=>Object.keys(row).sort()),[['from','page'],['from','page']],'The forwards earlier versions read keep their shape');
 let files=(await store.export(id)).files;
 assert.ok((await text(files.get('runs/run-3.html'))).includes('url=../experiments/drying.html#record-'+recordId+'"'));
 assert.ok((await text(files.get('runs/results.html'))).includes('url=../experiments/drying.html#results"'));
 assert.ok((await text(files.get('experiments/drying.html'))).includes('id="record-'+recordId+'"'));
 // Once the record leaves the page, its old address leads to the page.
 const site=await store.scope(()=>store.raw(id));
 await changeWebsitePlacement(store,id,'remove',{expectedRevision:site.revision,path:'experiments/drying.html',sourceId,sourceRevision:site.sources[0].revision,ordinal:0});
 files=(await store.export(id)).files;
 assert.ok((await text(files.get('runs/run-3.html'))).includes('url=../experiments/drying.html"'));
 // Choosing the page itself again clears the part.
 addresses=await addForward(store,id,{expectedRevision:(await store.scope(()=>store.raw(id))).revision,from:'runs/results.html',path:'experiments/drying.html'});
 assert.equal(addresses.forwards.find(row=>row.from==='runs/results.html').fragment,null);
});
