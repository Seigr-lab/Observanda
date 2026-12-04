import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {regionOperation} from '../src/website-region-storage.js';
import {contentBuffer} from '../src/file-content.js';
import {linkPopupsScript,POPUPS_SCRIPT} from '../src/website-copy-script.js';
import {PUBLIC_POPUPS_SCRIPT} from '../src/publication-popups.js';
import {recordMessages} from '../src/website-record-language.js';

const copy='<div class="public-copy"><code class="copy-value">0x6E1d</code><button type="button" class="copy-button">Copy</button><p class="copy-status" role="status"></p></div>';
const page=(title,body,head='')=>'<!doctype html><html lang="en"><head><title>'+title+'</title>'+head+'</head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';

test('a page that holds a Copy block links Observanda\'s copy script, and only such a page',()=>{
 // The link is relative to the page's folder and is added once.
 const linked=linkPopupsScript(page('Notes',copy),'notes/one.html');
 assert.equal(linked.uses,true);
 assert.equal(linked.html,page('Notes',copy,'<script defer src="../public-popups.js"></script>'));
 assert.deepEqual(linkPopupsScript(linked.html,'notes/one.html'),linked);
 // A page that no longer holds one loses the link; a page that never did is left alone.
 assert.deepEqual(linkPopupsScript(page('Notes','<p>Text</p>','<script defer src="../public-popups.js"></script>'),'notes/one.html'),{html:page('Notes','<p>Text</p>'),uses:false});
 assert.deepEqual(linkPopupsScript(page('Plain','<p>Text</p>'),'index.html'),{html:page('Plain','<p>Text</p>'),uses:false});
 // Two links become one.
 const twice=page('Home',copy,'<script defer src="public-popups.js"></script><script defer src="./public-popups.js"></script>');
 assert.equal(linkPopupsScript(twice,'index.html').html,page('Home',copy,'<script defer src="public-popups.js"></script>'));
});

test('the copy script says "Copied" in the language of each page',()=>{
 for(const id of ['en','es','nb']){
  const text=recordMessages(id);
  assert.ok(PUBLIC_POPUPS_SCRIPT.includes(JSON.stringify({copied:text('publication','copySuccess'),fallback:text('publication','copyFallback')})),id);
 }
 assert.ok(PUBLIC_POPUPS_SCRIPT.endsWith(');\n'));
});

test('the copy script is part of the website exactly while a page uses it, and is published only with a published page',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-copy-text-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),id=randomUUID();
 let site=await store.create({id,name:'Field station'});
 const write=async(file,html,{create,inclusion='included'}={})=>{
  if(create)site=await store.createPage(id,{expectedRevision:site.site.revision,path:file,title:file,inclusion});
  site=await store.save(id,{expectedRevision:site.site.revision,path:file,html,css:''});
 };
 const script=async()=>(await store.scope(()=>store.current(id))).files.find(file=>file.name===POPUPS_SCRIPT);
 const open=async file=>(await store.open(id,{path:file})).html;

 // A private page with a Copy block: the script exists, as a draft like the page.
 await write('notes/private.html',page('Private',copy),{create:true,inclusion:'private'});
 assert.match(await open('notes/private.html'),/<script defer src="\.\.\/public-popups\.js"><\/script><\/head>/);
 assert.equal((await script())?.draft,true);
 assert.doesNotMatch(await open('index.html'),/public-popups/);
 let exported=await store.export(id,{expectedRevision:site.site.revision});
 assert.ok(!exported.files.has(POPUPS_SCRIPT));

 // A published page with one: the script is published, with exactly the product's content.
 await write('index.html',page('Home',copy));
 assert.equal((await script()).draft,undefined);
 exported=await store.export(id,{expectedRevision:site.site.revision});
 assert.equal((await contentBuffer(exported.files.get(POPUPS_SCRIPT))).toString('utf8'),PUBLIC_POPUPS_SCRIPT);
 assert.match((await contentBuffer(exported.files.get('index.html'))).toString('utf8'),/<script defer src="public-popups\.js\?v=[0-9a-f]+"><\/script>/);

 // Saving the page again as the editor sends it (with the link) keeps one link.
 await write('index.html',await open('index.html'));
 assert.equal((await open('index.html')).split('public-popups.js').length,2);

 // When no page holds one any more, the links and the script go.
 await write('index.html',page('Home','<p>Text</p>'));
 assert.equal((await script()).draft,true);
 await write('notes/private.html',await open('notes/private.html').then(html=>html.replace(copy,'<p>Text</p>')));
 assert.equal(await script(),undefined);
 assert.doesNotMatch(await open('notes/private.html'),/public-popups/);
});

test('a Copy block in the website footer brings the script to every page that shows the footer',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-copy-footer-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),id=randomUUID();
 let site=await store.create({id,name:'Field station'});
 const withFooter=(title,footer)=>'<!doctype html><html lang="en"><head><title>'+title+'</title></head><body><main><h1>'+title+'</h1></main>'+footer+'</body></html>';
 site=await store.save(id,{expectedRevision:site.site.revision,path:'index.html',html:withFooter('Home','<footer><span>Support</span>'+copy+'</footer>'),css:''});
 site=await store.createPage(id,{expectedRevision:site.site.revision,path:'notes/one.html',title:'One',inclusion:'included'});
 site=await store.save(id,{expectedRevision:site.site.revision,path:'notes/one.html',html:withFooter('One',''),css:''});
 await regionOperation(store,'adopt',id,{expectedRevision:site.site.revision,path:'index.html',slot:'footer',name:'Website footer'});
 const one=(await store.open(id,{path:'notes/one.html'})).html;
 assert.match(one,/class="public-copy"/);
 assert.match(one,/<script defer src="\.\.\/public-popups\.js"><\/script><\/head>/);
});
