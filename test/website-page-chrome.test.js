import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {readWebsiteMenu} from '../src/website-file-menu.js';
import {inheritPageChrome} from '../src/website-page-chrome.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-chrome-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});workspace.catalogue=()=>assert.fail('A new page read a research database');
 return {store:new WebsiteFileStore(workspace),id:randomUUID()};
}
const home='<!doctype html><html><head><title>Atlas</title></head><body><header><a class="wordmark" href="index.html">Atlas</a><nav aria-label="Atlas" data-website-menu=""><ul><li><a href="index.html" aria-current="page">Home</a></li><li><a href="field/notes.html">Notes</a></li></ul></nav></header><main><h1>Atlas</h1><p>Home writing</p></main><footer><a href="about.html">About</a> <a href="https://example.org/">Elsewhere</a></footer></body></html>';

test('a new page starts with the website header and footer, its links rebased and its own menu item current',async t=>{
 const {store,id}=await fixture(t);
 const site=await store.importFiles(id,{name:'Atlas',files:new Map([['index.html',home],['field/notes.html',home.replaceAll('href="index.html"','href="../index.html"').replace('href="field/notes.html"','href="notes.html"').replace('href="about.html"','href="../about.html"')],['about.html','<html><body><main>About</main></body></html>'],['style.css','']])});
 const created=await store.createPage(id,{expectedRevision:site.site.revision,path:'field/plate.html',title:'Plate',inclusion:'included'});
 assert.match(created.html,/<body><header><a class="wordmark" href="\.\.\/index.html">Atlas<\/a><nav[^>]*data-website-menu/);
 assert.match(created.html,/<\/main><footer><a href="\.\.\/about.html">About<\/a> <a href="https:\/\/example.org\/">Elsewhere<\/a><\/footer><\/body>/);
 assert.match(created.html,/<main><h1>Plate<\/h1><\/main>/);assert.doesNotMatch(created.html,/Home writing/);
 assert.equal(created.html.match(/<nav\b/g).length,1,'the menu is the header\'s own, not a second one');
 assert.deepEqual(readWebsiteMenu(created.html,'field/plate.html').items.map(i=>i.href),['index.html','field/notes.html']);
 assert.doesNotMatch(created.html,/aria-current/,'no other page is marked as the current one');
 const top=await store.createPage(id,{expectedRevision:created.site.revision,path:'plain.html',title:'Plain',inclusion:'included'});
 assert.match(top.html,/<a class="wordmark" href="index.html">/);
});

test('header and footer that hold lab book content, a linked part or a site region stay on their page',()=>{
 const owned=home.replace('<footer>','<footer><section data-observanda-source="'+randomUUID()+'"></section>').replace('<header>','<header data-website-region="header">');
 const page='<!doctype html><html><head><title>New</title></head><body><main><h1>New</h1></main></body></html>';
 assert.equal(inheritPageChrome(page,owned,'new.html'),page);
 const instance=home.replace('<footer>','<footer><div data-website-instance="'+randomUUID()+'"></div>');
 const withHeader=inheritPageChrome(page,instance,'new.html');
 assert.match(withHeader,/<body><header>/);assert.doesNotMatch(withHeader,/<footer>/);
 assert.equal(inheritPageChrome(page,'','new.html'),page);
});
