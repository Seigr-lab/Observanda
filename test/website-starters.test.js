import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {WEBSITE_STARTERS,STARTER_IDS,starterText,starterPreview} from '../src/website-starters.js';
import {regionOperation} from '../src/website-region-storage.js';
import {contentBuffer} from '../src/file-content.js';

async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-starters-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();assert.equal(path.dirname(root),path.resolve(os.tmpdir()));await rm(root,{recursive:true,force:true,maxRetries:8});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
 return new WebsiteFileStore(workspace);
}

test('every starter catalogue text exists in every language',async()=>{
 const english=await starterText('en');
 for(const language of ['ca','es','nb','nn']){
  const text=await starterText(language);
  assert.deepEqual(Object.keys(text).sort(),Object.keys(english).sort(),language);
  assert.notEqual(text.starterHome,english.starterHome,language);
 }
 assert.equal((await starterText('pt-BR')).starterHome,english.starterHome);
});

for(const id of STARTER_IDS){
 test('the '+id+' starter creates a complete, publishable website',async t=>{
  const store=await fixture(t),starter=WEBSITE_STARTERS[id];
  const state=await store.create({name:'Bee yard',language:'en',starter:id});
  const site=state.site,paths=site.pages.map(page=>page.path).sort();
  assert.deepEqual(paths,starter.pages.map(page=>page.path).sort());
  const home=await store.open(site.id,{path:'index.html'});
  assert.match(home.html,/<h1>Bee yard<\/h1>/);
  if(starter.menu){
   const menu=await store.menu(site.id,{expectedRevision:site.revision});
   assert.deepEqual(menu.items.map(item=>item.href),starter.menu.map(([href])=>href));
   for(const page of starter.pages)assert.match((await store.open(site.id,{path:page.path})).html,/<nav[^>]*data-website-menu/,page.path);
  }
  const regions=await regionOperation(store,'list',site.id,{expectedRevision:site.revision});
  assert.deepEqual(regions.page.map(row=>row.slot),Object.keys(starter.regions??{}).sort((a,b)=>['header','sidebar','secondary-sidebar','footer'].indexOf(a)-['header','sidebar','secondary-sidebar','footer'].indexOf(b)));
  for(const page of starter.pages){
   const html=(await store.open(site.id,{path:page.path})).html;
   if(page.feed)assert.match(html,/data-website-feed=/,page.path);
   for(const href of html.matchAll(/<a href="([^"#:]+)"/g)){
    const target=path.posix.normalize(path.posix.join(path.posix.dirname(page.path),href[1]));
    assert.ok(paths.includes(target),page.path+' links to '+href[1]);
   }
  }
  const exported=await store.export(site.id,{expectedRevision:site.revision});
  assert.ok(exported.files.has('index.html'));
  if(starter.regions)assert.match((await contentBuffer(exported.files.get('styles/website-regions.css'))).toString(),/data-website-region/);
  // A sidebar's words never touch the window's edge.
  if(starter.regions?.sidebar)assert.match((await contentBuffer(exported.files.get('styles/website-regions.css'))).toString(),/\[data-website-region="sidebar"\] \{[^}]*padding: 24px/);
  // The site keeps growing after the starter: a lab book record placed on a page its menu and
  // shared regions link to, then other pages saved and added, all keeping the menu and regions.
  const sourceId=websiteSourceId({workspaceId:store.workspace.vault.id,notebookId:randomUUID(),recordId:randomUUID()});
  await store.putSource({sourceId,title:'Hive weights',visible:true,html:'<h2 data-observanda-part="title">Hive weights</h2><article><div data-observanda-part="body"><p>Weighed weekly.</p></div></article>',assets:[]},{token:await store.beginSourceUpdate({sourceId})});
  // Sharing a record refreshes the starter's record lists, so the site has moved on.
  const linked=starter.pages.at(-1).path,current=(await store.open(site.id,{path:linked})).site.revision;
  const placed=await store.insertSource(site.id,{expectedRevision:current,path:linked,sourceId});
  assert.match(placed.html,/Weighed weekly/);
  const opened=await store.open(site.id,{path:'index.html'});
  const resaved=await store.save(site.id,{expectedRevision:placed.site.revision,path:'index.html',html:opened.html,css:opened.css});
  if(JSON.stringify(starter.regions??{}).includes(linked))assert.match(resaved.html,new RegExp('<a href="'+linked+'">'),'a shared region links to the page that shows the record');
  const draft=await store.createPage(site.id,{expectedRevision:resaved.site.revision,path:'notes.html',title:'Notes'});
  const added=await store.createPage(site.id,{expectedRevision:draft.site.revision,path:'topics/first-topic.html',title:'First topic',language:'en',inclusion:'included'});
  assert.deepEqual(added.site.pages.map(page=>page.path).filter(name=>['notes.html','topics/first-topic.html'].includes(name)).sort(),['notes.html','topics/first-topic.html']);
  const topic=(await store.open(site.id,{path:'topics/first-topic.html'})).html;
  if(starter.menu)assert.match(topic,/<nav[^>]*data-website-menu/);
  for(const slot of Object.keys(starter.regions??{}))assert.match(topic,new RegExp('data-website-region="'+slot+'"'),slot);
 });
}

test('a starter writes its content in the site language and refuses unknown starters',async t=>{
 const store=await fixture(t);
 const state=await store.create({name:'Rusc',language:'ca',starter:'course'});
 const lesson=await store.open(state.site.id,{path:'lessons/lesson-2.html'});
 assert.match(lesson.html,/<html lang="ca">/);assert.match(lesson.html,/<h1>Lliçó 2<\/h1>/);
 assert.match(lesson.html,/<a href="lesson-1.html">Lliçó anterior<\/a>/);
 assert.match(lesson.html,/<details data-website-region-toggle="" open=""><summary>Lliçons<\/summary>/);
 await assert.rejects(store.create({name:'X',starter:'unknown'}),{code:'INVALID'});
 const blank=await store.create({name:'Plain',starter:'blank'});
 assert.deepEqual(blank.site.pages.map(page=>page.path),['index.html']);
});

test('each starter previews the home page it creates, self-contained and in the site language',async()=>{
 for(const language of ['en','nb']){
  const text=await starterText(language);
  for(const id of STARTER_IDS){
   const html=starterPreview(id,{name:'Field <station>',language,text}),starter=WEBSITE_STARTERS[id];
   assert.ok(html.includes('<title>Field &lt;station&gt;</title>')&&html.includes('<style>')&&!/<link|<script|style\.css/.test(html),id);
   assert.equal(html.includes('<header data-starter-preview-menu>'),Boolean(starter.menu),id);
   for(const slot of Object.keys(starter.regions??{}))assert.match(html,new RegExp('<(header|footer|aside) data-website-region="'+slot+'">'),id+' '+slot);
   assert.equal(html.includes('<section class="starter-preview-records">'),Boolean(starter.pages[0].feed),id);
  }
 }
 assert.throws(()=>starterPreview('unknown',{name:'A',language:'en',text:{}}),{code:'INVALID'});
});
