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
import {agentAppCommand} from '../src/agent-app-commands.js';

const page=(title,body,base='')=>'<!doctype html><html lang="en"><head><title>'+title+'</title></head><body><header><nav aria-label="Site"><a href="'+base+'index.html">Home</a></nav></header><main><h1>'+title+'</h1></main>'+body+'</body></html>';
const footer=base=>'<footer><span>© 2026 Field station</span><a href="'+base+'about.html">About</a></footer>';
const ownFooters=html=>html.match(/<footer(?![^>]*data-website-region)[^>]*>.*?<\/footer>/g)??[];

test('a page\'s own footer becomes the website footer on every page that follows the website',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-region-adopt-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),id=randomUUID();
 let site=await store.create({id,name:'Field station'});
 const write=async(file,html,create=true)=>{
  if(create)site=await store.createPage(id,{expectedRevision:site.site.revision,path:file,title:file,inclusion:'included'});
  site=await store.save(id,{expectedRevision:site.site.revision,path:file,html,css:''});
 };
 await write('index.html',page('Home',footer('')),false);
 await write('about.html',page('About',footer('')));
 await write('notes/one.html',page('One',footer('../'),'../'));
 await write('notes/two.html',page('Two','<footer><span>Older footer</span></footer>','../'));
 await write('kept.html',page('Kept','<footer><span>Its own</span></footer>'));
 await write('empty.html',page('Empty',''));
 // One page chooses no website footer, so it keeps its own.
 site=await regionOperation(store,'assign',id,{expectedRevision:site.site.revision,slot:'footer',scope:'page',target:'kept.html',component:null});

 // The regions panel offers the footer; the header holds a menu, which a shared component cannot hold.
 const listed=await regionOperation(store,'list',id,{expectedRevision:site.site.revision,path:'index.html'});
 assert.deepEqual(listed.own,{header:false,footer:true});
 assert.deepEqual((await regionOperation(store,'list',id,{expectedRevision:site.site.revision,path:'empty.html'})).own,{header:false,footer:null});
 await assert.rejects(regionOperation(store,'adopt-review',id,{expectedRevision:site.site.revision,path:'index.html',slot:'header'}),{code:'INVALID'});
 await assert.rejects(regionOperation(store,'adopt-review',id,{expectedRevision:site.site.revision,path:'empty.html',slot:'footer'}),{code:'NOT_FOUND'});

 // The review counts the pages that will show it, those whose own footer goes (a footer with the same content in
 // another folder is the same footer), the ones that differ and the pages that keep their own.
 const review=await regionOperation(store,'adopt-review',id,{expectedRevision:site.site.revision,path:'index.html',slot:'footer'});
 assert.deepEqual(review,{revision:site.site.revision,slot:'footer',pages:5,replaced:4,different:['notes/two.html'],differentTotal:1,keeping:1});

 const adopted=await regionOperation(store,'adopt',id,{expectedRevision:site.site.revision,path:'index.html',slot:'footer',name:'Website footer'});
 const open=async file=>(await store.open(id,{path:file})).html;
 for(const [file,base] of [['index.html',''],['about.html',''],['notes/one.html','../'],['notes/two.html','../'],['empty.html','']]){
  const html=await open(file);
  assert.deepEqual(ownFooters(html),[],file);
  assert.match(html,new RegExp('<footer data-website-region="footer"><div style="display: contents" data-website-instance="[^"]+"><span>© 2026 Field station</span><a href="'+base.replaceAll('.','\\.')+'about\\.html">About</a></div></footer></body>'),file);
 }
 // The page that chose no website footer keeps its own, untouched.
 assert.deepEqual(ownFooters(await open('kept.html')),['<footer><span>Its own</span></footer>']);
 const panel=await regionOperation(store,'list',id,{expectedRevision:adopted.site.revision,path:'index.html'});
 assert.deepEqual(panel.slots.find(row=>row.slot==='footer'),{slot:'footer',component:adopted.componentId,name:'Website footer',settings:panel.slots.find(row=>row.slot==='footer').settings});
 assert.deepEqual(panel.own,{header:false,footer:null});

 // A second footer taken from another page gets a name of its own.
 const second=await regionOperation(store,'adopt',id,{expectedRevision:adopted.site.revision,path:'kept.html',slot:'footer',name:'Website footer'});
 assert.equal((await regionOperation(store,'list',id,{expectedRevision:second.site.revision,path:'index.html'})).slots.find(row=>row.slot==='footer').name,'Website footer 2');

 // Published, the shared footer carries the Observanda credit once.
 const exported=await store.export(id,{expectedRevision:second.site.revision}),home=(await contentBuffer(exported.files.get('index.html'))).toString('utf8');
 assert.equal(home.split('Powered by Observanda').length,2);
 assert.match(home,/<footer data-website-region="footer">.*<p class="observanda-credit" style="margin: 0">.*<\/footer><\/body>/);
});

test('an agent reviewing a footer for every page only reads; using it changes the website',()=>{
 const command=name=>agentAppCommand('POST','/api/v1/agent/app/website-files/'+name);
 assert.equal(command('regions/adopt-review').write,false);
 assert.equal(command('regions/adopt').write,true);
});

test('a shared footer can hold a pop-up window and the buttons that open and close it',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-region-popup-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),id=randomUUID();
 let site=await store.create({id,name:'Field station'});
 const support='<footer><span>© 2026 Field station</span><button type="button" popovertarget="support">Support</button>'+
  '<div class="site-popup" id="support" popover role="dialog" aria-labelledby="support-title"><h2 id="support-title">Support the station</h2><p><a href="https://example.org/give">Give</a></p>'+
  '<button type="button" popovertarget="support" popovertargetaction="hide">Close</button></div></footer>';
 const write=async(file,html,create=true)=>{
  if(create)site=await store.createPage(id,{expectedRevision:site.site.revision,path:file,title:file,inclusion:'included'});
  site=await store.save(id,{expectedRevision:site.site.revision,path:file,html,css:''});
 };
 await write('index.html',page('Home',support),false);
 await write('notes/one.html',page('One','','../'));
 // A form button, a pop-up named from outside the footer or an unknown action is not offered.
 for(const footer of ['<footer><button type="submit">Send</button></footer>','<footer><button type="button" popovertarget="elsewhere">Open</button></footer>','<footer><div id="w" popover="sometimes"></div></footer>']){
  await write('bad.html',page('Bad',footer),!site.site.pages.some(row=>row.path==='bad.html'));
  assert.equal((await regionOperation(store,'list',id,{expectedRevision:site.site.revision,path:'bad.html'})).own.footer,false,footer);
 }
 const adopted=await regionOperation(store,'adopt',id,{expectedRevision:site.site.revision,path:'index.html',slot:'footer',name:'Website footer'});
 // Every page shows the footer with a pop-up of its own, which its buttons name.
 for(const file of ['index.html','notes/one.html']){
  const html=(await store.open(id,{path:file})).html,popup=html.match(/<div class="site-popup" id="(wc-[^"]+-support)" popover="" role="dialog" aria-labelledby="(wc-[^"]+-support-title)">/);
  assert.ok(popup,file);
  assert.match(html,new RegExp('<button type="button" popovertarget="'+popup[1]+'">Support</button>'),file);
  assert.match(html,new RegExp('<button type="button" popovertarget="'+popup[1]+'" popovertargetaction="hide">Close</button>'),file);
  assert.match(html,new RegExp('<h2 id="'+popup[2]+'">Support the station</h2>'),file);
 }
 assert.equal((await regionOperation(store,'list',id,{expectedRevision:adopted.site.revision,path:'index.html'})).slots.find(row=>row.slot==='footer').name,'Website footer');
});
