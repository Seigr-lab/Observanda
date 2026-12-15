import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {contentBuffer} from '../src/file-content.js';
import {markCurrentLinks} from '../src/website-current-links.js';

const page=body=>'<!doctype html><html lang="en"><head><title>Page</title></head><body>'+body+'</body></html>';

test('the link to the page itself is marked in the website\'s shared parts only',()=>{
 const side='<aside data-website-region="sidebar"><section data-website-instance="a"><ul><li><a href="../index.html">Home</a></li><li><a href="install.html">Install</a></li><li><a href="install.html#steps">Steps</a></li><li><a href="tour.html">Tour</a></li><li><a href="https://example.org/start/install.html">Elsewhere</a></li><li><a href="#top">Top</a></li></ul></section></aside>';
 const menu='<nav aria-label="Website" data-website-menu=""><ul class="site-menu"><li><a href="install.html">Install</a></li></ul></nav>';
 const record='<main><section data-observanda-source="r"><a href="install.html">Install</a></section><p><a href="install.html">In the text</a></p></main>';
 const footer='<footer data-website-region="footer"><section data-website-instance="b"><a href="install.html" aria-current="step">Install</a></section></footer>';
 const marked=markCurrentLinks(page(menu+side+record+footer),'start/install.html');
 // In the side list, both links to this page are marked, including the one to a part of it.
 assert.match(marked,/<a href="install\.html" aria-current="page">Install<\/a><\/li><li><a href="install\.html#steps" aria-current="page">Steps<\/a>/);
 // Other pages, other websites and parts of the page are not.
 for(const other of ['../index.html','tour.html','https://example.org/start/install.html','#top'])assert.match(marked,new RegExp('<a href="'+other.replace(/[.?]/g,'\\$&')+'">'));
 // The menu, a placed record, the page's own text and an author's own mark are left as they are.
 assert.ok(marked.includes(menu));assert.ok(marked.includes(record));assert.ok(marked.includes(footer));
 // A page without shared parts is not even read.
 const plain=page('<main><a href="install.html">Install</a></main>');
 assert.equal(markCurrentLinks(plain,'start/install.html'),plain);
});

test('a published and previewed handbook marks the current page in its contents list',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-current-links-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:8});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)}));
 const {site}=await store.create({name:'Bee yard',language:'en',starter:'handbook'});
 const contents=html=>/<aside data-website-region="sidebar">.*?<\/aside>/s.exec(html)[0];
 const {files}=await store.export(site.id,{expectedRevision:site.revision}),text=async name=>(await contentBuffer(files.get(name))).toString('utf8');
 const pages=site.pages.map(item=>item.path).filter(name=>files.has(name));
 assert.ok(pages.length>=3);
 for(const name of pages){
  const list=contents(await text(name)),current=[...list.matchAll(/<a href="([^"]+)" aria-current="page">/g)].map(match=>path.posix.normalize(path.posix.join(path.posix.dirname(name),match[1])));
  // Exactly the page itself is marked, wherever the page sits in the website's folders.
  assert.deepEqual(current,[name],name);
 }
 // The page served for preview has the same mark; the stored page has none.
 const served=await store.file(site.id,pages[1],{revision:site.revision});
 assert.equal(contents((await contentBuffer(served.content)).toString('utf8')),contents(await text(pages[1])));
 assert.doesNotMatch(contents((await store.open(site.id,{path:pages[1]})).html),/aria-current/);
});
