import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {parse} from 'parse5';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {feedPageOutline} from '../src/website-feed-shell.js';
import {WebsiteFilesCandidate} from '../src/website-files-candidate.js';
import {attr,descendants} from '../src/website-migration-views.js';
import {contentBuffer} from '../src/file-content.js';

const headings=html=>[...descendants(parse(html))].filter(n=>/^h[1-6]$/.test(n.tagName)&&!n.attrs.some(a=>a.name==='hidden'));
// The list's own heading, then the first heading of each record in it.
function listOutline(html,feedId){
 const list=[...descendants(parse(html))].find(n=>attr(n,'data-website-feed')===feedId);
 const items=list.childNodes.find(n=>attr(n,'class')==='website-feed-items').childNodes.filter(n=>n.tagName);
 return [list.childNodes.find(n=>/^h[1-6]$/.test(n.tagName)).tagName,...items.map(item=>[...descendants(item)].find(n=>/^h[1-6]$/.test(n.tagName)).tagName)];
}
const skips=html=>{let level=0;const found=[];for(const node of headings(html)){const next=Number(node.tagName[1]);if(next>level+1)found.push(node.tagName);level=next;}return found;};

test('a list of records on its own page is the page\'s subject, whatever its template',()=>{
 const id='f'.repeat(36);
 const list=items=>'<!doctype html><html><head><title>Records</title></head><body><main><p class="website-feed-return"><a href="../../index.html">Back</a></p><section class="website-feed" id="website-feed-'+id+'" data-website-feed="'+id+'" data-layout="list" data-template="custom"><h2>Records</h2><div class="website-feed-items" role="list">'+items+'</div></section></main></body></html>';
 const item=body=>'<article class="website-feed-item" role="listitem" data-website-feed-source="'+'a'.repeat(64)+'">'+body+'</article>';
 const card=list(item('<h3><a href="#x">Hive 4</a></h3>')+item('<h3>Hive 5</h3>'));
 const fitted=feedPageOutline(card,id);
 assert.deepEqual(listOutline(fitted,id),['h1','h2','h2']);assert.deepEqual(skips(fitted),[]);
 assert.equal(feedPageOutline(fitted,id),fitted);
 // A full record keeps its own outline below its title; an author's skipped level closes up.
 const full=feedPageOutline(list(item('<section data-observanda-part="title"><h2>Hive 4</h2></section><article><h3>Mite count</h3><h5>Method</h5></article>')),id);
 assert.deepEqual(headings(full).map(n=>n.tagName),['h1','h2','h3','h4']);
 // A custom template's own heading level is moved the same way.
 assert.deepEqual(listOutline(feedPageOutline(list(item('<h4>Hive 6</h4><p>Note</p>')),id),id),['h1','h2']);
});

test('a list\'s continuation pages show the list as the page heading while its host page and stored pages keep their levels',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-outline-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-outline-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 for(const title of ['Hive 4 inspection','Hive 5 inspection','Hive 6 inspection']){
  const provenance={workspaceId:workspace.vault.id,notebookId:randomUUID(),recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div data-observanda-part="body"><p>'+title+' notes.</p></div></article>';
  await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 }
 const document=title=>'<html lang="en"><head><title>'+title+'</title></head><body><main><h1>'+title+'</h1></main></body></html>';
 const site=randomUUID();let opened=await store.importFiles(site,{name:'Apiary',files:new Map([['index.html',document('Apiary')],['archive.html',document('Archive')],['style.css','']])});
 const cards=await saveWebsiteFeed(store,site,{expectedRevision:opened.site.revision,path:'index.html',heading:'Latest records',template:'card',pageSize:1});
 const full=await saveWebsiteFeed(store,site,{expectedRevision:cards.site.revision,path:'archive.html',heading:'All records',template:'full',layout:'grid',pageSize:2});
 const revision=full.site.revision,served=async name=>(await contentBuffer((await store.file(site,name,{revision})).content,{maxBytes:4*1024*1024})).toString('utf8');
 const preview=async name=>(await contentBuffer((await store.file(site,name,{editor:true})).content,{maxBytes:4*1024*1024})).toString('utf8');
 const pages=full.site.feedPages,cardPages=pages.filter(p=>p.ownerPage==='index.html').map(p=>p.path),fullPage=pages.find(p=>p.ownerPage==='archive.html').path;
 assert.equal(cardPages.length,2);
 // The host pages keep the list under the page heading.
 assert.deepEqual(listOutline(await served('index.html'),cards.feedId),['h2','h3']);
 assert.deepEqual(listOutline(await served('archive.html'),full.feedId),['h2','h2','h2']);
 // Each continuation page leads with the list, its records one level below, in preview and published alike.
 for(const name of cardPages)for(const html of [await served(name),await preview(name)]){
  assert.deepEqual(listOutline(html,cards.feedId),['h1','h2']);assert.deepEqual(skips(html),[]);assert.match(headings(html)[0].childNodes[0].value,/Latest records/);
 }
 assert.deepEqual(listOutline(await served(fullPage),full.feedId),['h1','h2']);assert.deepEqual(skips(await served(fullPage)),[]);
 // The saved continuation page keeps the host levels, so its records can move between pages unchanged.
 const manifest=await store.scope(()=>store.raw(site)),stored=await store.scope(()=>store.readText(manifest.files.find(f=>f.name===cardPages[0])));
 assert.deepEqual(listOutline(stored,cards.feedId),['h2','h3']);
 // The published edition carries the page outline too.
 const candidate=await WebsiteFilesCandidate.open(store,site,revision);await candidate.verify({});
 assert.deepEqual(listOutline((await contentBuffer(candidate.files.get(cardPages[0]))).toString(),cards.feedId),['h1','h2']);
});
