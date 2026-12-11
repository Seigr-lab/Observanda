import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {priorFeedRows,FEED_MARKUP_VERSION} from '../src/website-feed-render.js';
import {readableDay} from '../src/website-record-language.js';
import {contentBuffer} from '../src/file-content.js';

test('a card list shows the date, type and excerpt chosen for it, in the page language',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-cards-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-cards-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const notebookId=randomUUID(),recordId=randomUUID(),provenance={workspaceId:workspace.vault.id,notebookId,recordId},sourceId=websiteSourceId(provenance);
 const html='<section data-observanda-part="title"><h2>Hive 4 inspection</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>observation</span><time datetime="2026-05-02">2026-05-02</time><span>completed</span></div><div data-observanda-part="body"><p>Brood frames inspected after the spring flow.</p></div></article>';
 const put=await store.putSource({sourceId,provenance,title:'Hive 4 inspection',html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 const start=await store.create({name:'Apiari',language:'ca'}),site=start.site.id;
 await assert.rejects(saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Entrades',template:'full',cardFields:['date']}),{code:'INVALID'});
 await assert.rejects(saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Entrades',template:'card',cardFields:['cover']}),{code:'INVALID'});
 const plain=await saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Entrades',template:'card'});
 // A card's title leads to the record's own page once the website places the record on one.
 const served=async(revision,name='index.html')=>(await contentBuffer((await store.file(site,name,{revision})).content,{maxBytes:4*1024*1024})).toString('utf8');
 assert.match(plain.html,new RegExp('<h3><a href="#observanda-record-'+provenance.workspaceId+'_'+recordId+'">Hive 4 inspection</a></h3></article>'));
 assert.match(await served(plain.site.revision),/<h3>Hive 4 inspection<\/h3><\/article>/);
 const page=await store.createPage(site,{expectedRevision:plain.site.revision,path:'records/hive-4.html',title:'Hive 4 inspection',language:'ca',inclusion:'included'});
 const placed=await store.insertSource(site,{expectedRevision:page.site?.revision??page.revision,path:'records/hive-4.html',sourceId,sourceRevision:put.revision});
 // It leads to the record's own place on that page.
 assert.match(await served(placed.site?.revision??placed.revision),new RegExp('<h3><a href="records/hive-4.html#record-'+recordId+'">Hive 4 inspection</a></h3></article>'));
 const linked=placed.site?.revision??placed.revision;
 const cards=await saveWebsiteFeed(store,site,{expectedRevision:linked,path:'index.html',heading:'Entrades',template:'card',cardFields:['excerpt','date','type']});
 assert.match(cards.html,new RegExp('<p class="website-feed-card-meta"><span data-feed-field="type" data-observanda-value="observation">Observació</span> <span data-feed-field="date" data-observanda-value="2026-05-02">'+readableDay('2026-05-02','ca')+'</span></p>'));
 assert.match(cards.html,/<p class="website-feed-card-excerpt">[^<]*Brood frames inspected after the spring flow\.[^<]*<\/p>/);
 const feed=(await store.scope(()=>store.raw(site))).feeds.at(-1);assert.deepEqual(feed.cardFields,['date','type','excerpt']);
 // A list keeps the markup version it was rendered with; one stored by an earlier version renders its items again.
 assert.equal(feed.markup,FEED_MARKUP_VERSION);
 const {markup,...earlier}=feed,manifest=await store.scope(()=>store.raw(site));
 assert.equal(await priorFeedRows(store,manifest,earlier,feed,'',undefined)(feed.members[0]),null);
 // Saving the list again keeps a page written with the current markup, and writes again one an earlier version wrote.
 const stale=async version=>{
  const current=await store.scope(()=>store.raw(site)),host=current.files.find(file=>file.name==='index.html');
  const html=(await store.readText(host)).replace('Brood frames inspected after the spring flow.','An excerpt written by an earlier version.');
  const committed=await store.scope(async()=>{
   const file=await store.siteFile(site,'index.html',html);
   return store.commit({...current,files:current.files.map(f=>f.name==='index.html'?{...host,...file}:f),feeds:current.feeds.map(f=>({...f,markup:version}))});
  },{write:true});
  return (await saveWebsiteFeed(store,site,{expectedRevision:committed.revision,path:'index.html',feedId:feed.id,heading:'Entrades',template:'card',cardFields:['excerpt','date','type']})).html;
 };
 assert.match(await stale(FEED_MARKUP_VERSION),/An excerpt written by an earlier version\./);
 const rewritten=await stale(FEED_MARKUP_VERSION-1);
 assert.doesNotMatch(rewritten,/An excerpt written by an earlier version\./);assert.match(rewritten,/Brood frames inspected after the spring flow\./);
});

test("a list chooses the records of a lab book's own type and shows that type on its cards",async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-cards-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-cards-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),notebookId=randomUUID();
 // A record of a lab book's own type shows the type's name where a built-in type would be.
 for(const [title,type] of [['Same old round','Label release'],['Mundane','Recording'],['Hive 4 inspection','observation']]){
  const provenance={workspaceId:workspace.vault.id,notebookId,recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span><time datetime="2026-05-02">2026-05-02</time><span>completed</span></div></article>';
  await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 }
 const start=await store.create({name:'Label',language:'en'});
 const cards=await saveWebsiteFeed(store,start.site.id,{expectedRevision:start.site.revision,path:'index.html',heading:'Catalogue',criteria:{typeLabel:'Label release'},template:'card',cardFields:['type'],visitorControls:['type']});
 const items=[...cards.html.matchAll(/<h3>(?:<a [^>]*>)?([^<]+)/g)].map(match=>match[1]);
 assert.deepEqual(items,['Same old round']);
 assert.match(cards.html,/<span data-feed-field="type">Label release<\/span>/);
 const feed=(await store.scope(()=>store.raw(start.site.id))).feeds.at(-1);assert.deepEqual(feed.criteria,{typeLabel:'Label release'});
 // Visitors filter the list by the same name.
 const index=JSON.parse(await store.readText((await store.scope(()=>store.raw(start.site.id))).files.find(file=>file.name.endsWith('items.json'))));
 assert.deepEqual(index.items.map(item=>[item.title,item.type]),[['Same old round','Label release']]);
});
