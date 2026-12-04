import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed,readWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {PUBLIC_LISTS_SCRIPT} from '../src/publication-lists.js';
import {assertPublicFiles} from '../src/privacy.js';
import {contentBuffer} from '../src/file-content.js';

// A list can let visitors of the published website search, filter and reorder all of it. The list
// then publishes a small index of what its cards already show, and the script that reads it.
test('a record list visitors can search publishes its public index and script, kept current as records change',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-visitors-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-visitors-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),notebookId=randomUUID();
 const copy=async(recordId,{title,type,day,tags,body})=>{
  const provenance={workspaceId:workspace.vault.id,notebookId,recordId},sourceId=websiteSourceId(provenance);
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span><time datetime="'+day+'">'+day+'</time><span>completed</span></div>'+
   '<ul data-observanda-part="tags">'+tags.map(tag=>'<li>'+tag+'</li>').join('')+'</ul><div data-observanda-part="body"><p>'+body+'</p></div></article>';
  return store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 };
 const hive=randomUUID();
 await copy(hive,{title:'Hive inspection',type:'observation',day:'2026-05-02',tags:['bees','spring'],body:'Brood frames inspected after the spring flow.'});
 await copy(randomUUID(),{title:'Amplifier stage',type:'experiment',day:'2026-03-10',tags:['valves'],body:'Second stage biased for headroom.'});
 await copy(randomUUID(),{title:'Clock source',type:'experiment',day:'2026-04-21',tags:['valves','timing'],body:'Crystal drift measured over a week.'});
 const start=await store.create({name:'Lab'}),site=start.site.id;
 const options={path:'index.html',heading:'Records',template:'card',cardFields:['date','type','excerpt'],criteria:{sort:'title-asc'},pageSize:2};
 for(const visitorControls of [['filter'],['search','search'],'search'])
  await assert.rejects(saveWebsiteFeed(store,site,{...options,expectedRevision:start.site.revision,visitorControls}),{code:'INVALID'});
 const saved=await saveWebsiteFeed(store,site,{...options,expectedRevision:start.site.revision,visitorControls:['order','search','tag']});
 const read=async(name,revision)=>(await contentBuffer((await store.file(site,name,{revision})).content,{maxBytes:4*1024*1024})).toString('utf8');
 const manifest=async()=>store.scope(()=>store.raw(site));
 let current=await manifest(),feed=current.feeds[0];
 assert.deepEqual(feed.visitorControls,['search','tag','order']);
 assert.deepEqual((await readWebsiteFeed(store,site,{expectedRevision:current.revision,path:'index.html',feedId:feed.id})).feed.visitorControls,['search','tag','order']);
 // Every page of the list carries its settings and the script, linked from where that page is.
 const host=await read('index.html',current.revision),second='feeds/'+feed.id+'/'+feed.groups[1].key+'.html';
 const settings=html=>JSON.parse(html.match(/data-feed-visitor="([^"]*)"/)[1].replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
 assert.match(host,/<script defer src="public-lists\.js"><\/script>/);
 assert.deepEqual({...settings(host),messages:undefined,types:undefined},{index:'feeds/'+feed.id+'/items.json',controls:['search','tag','order'],pageSize:2,language:'en',messages:undefined,types:undefined});
 assert.equal(settings(host).types.experiment,'Experiment');assert.equal(settings(host).messages.matches,'{count} matching');
 const continuation=await read(second,current.revision);
 assert.match(continuation,/<script defer src="\.\.\/\.\.\/public-lists\.js"><\/script>/);assert.equal(settings(continuation).index,'items.json');
 // The script is the app's own published text; the index lists every item in the list's order with the page that shows it.
 const script=current.files.find(file=>file.name==='public-lists.js');
 assert.equal(script.feedScript,true);assert.equal(await read('public-lists.js',current.revision),PUBLIC_LISTS_SCRIPT);
 assert.doesNotThrow(()=>assertPublicFiles(new Map([['public-lists.js',PUBLIC_LISTS_SCRIPT]])));
 assert.throws(()=>assertPublicFiles(new Map([['public-lists.js',PUBLIC_LISTS_SCRIPT+'//']])),{code:'UNSAFE'});
 const index=async revision=>JSON.parse(await read('feeds/'+feed.id+'/items.json',revision));
 let items=(await index(current.revision)).items;
 assert.deepEqual(items.map(item=>[item.title,item.page,item.type,item.date,item.tags]),[
  ['Amplifier stage','../../index.html','experiment','2026-03-10',['valves']],
  ['Clock source','../../index.html','experiment','2026-04-21',['valves','timing']],
  ['Hive inspection',feed.groups[1].key+'.html','observation','2026-05-02',['bees','spring']],
 ]);
 assert.match(items[2].text,/Brood frames inspected after the spring flow\./);
 assert.equal(current.files.find(file=>file.name==='feeds/'+feed.id+'/items.json').feedIndex,feed.id);
 assert.match(saved.html,/data-feed-visitor=/);
 // A record saved again updates its own entry; the others are kept as they were written.
 await copy(hive,{title:'Apiary inspection',type:'observation',day:'2026-05-02',tags:['bees'],body:'Brood frames inspected again.'});
 current=await manifest();feed=current.feeds[0];items=(await index(current.revision)).items;
 assert.deepEqual(items.map(item=>[item.title,item.tags]),[['Amplifier stage',['valves']],['Apiary inspection',['bees']],['Clock source',['valves','timing']]]);
 assert.deepEqual(items.map(item=>item.page),['../../index.html','../../index.html',feed.groups[1].key+'.html']);
 // Saving the host page outside the list rebuilds the list's later pages around the new layout, script included.
 const opened=await store.open(site,{path:'index.html'});
 await store.save(site,{expectedRevision:current.revision,path:'index.html',html:opened.html.replace('</body>','<footer><p>Field notes</p></footer></body>'),css:opened.css});
 current=await manifest();feed=current.feeds[0];
 const rebuilt=await read('feeds/'+feed.id+'/'+feed.groups[1].key+'.html',current.revision);
 assert.match(rebuilt,/<footer><p>Field notes<\/p>/);
 assert.match(rebuilt,/<script defer src="\.\.\/\.\.\/public-lists\.js"><\/script>/);
 // Turning the controls off removes the index, the script and the settings.
 const plain=await saveWebsiteFeed(store,site,{...options,expectedRevision:current.revision,feedId:feed.id,visitorControls:[]});
 current=await manifest();
 assert.equal(current.feeds[0].visitorControls,undefined);
 assert.equal(current.files.some(file=>file.name==='public-lists.js'||file.name.endsWith('/items.json')),false);
 assert.doesNotMatch(plain.html,/data-feed-visitor|public-lists\.js/);
});
