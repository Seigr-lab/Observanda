import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed,readWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {sampleNotebook} from '../src/sample.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';

// A list can let visitors filter it by a record field, such as the artist of each release: the
// list's public index then holds each record's values of that field, read from its website copy.
test('a list filtered by a record field indexes each record\'s values of it, named as the author chose',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-fields-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-fields-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const notebookId=book.entries[0].notebookId;
 const fields=[{key:'artist',label:'Artist',type:'text',unit:'',required:false,choices:[]},{key:'format',label:'Format',type:'text',unit:'',required:false,choices:[]}];
 async function release(title,values){
  const record={...book.entries[1],id:randomUUID(),notebookId,title,sections:[],attachments:[],share:true,template:{id:randomUUID(),profileId:null,label:'Label release',description:'',fields,values}};
  const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
  const converted=await convertPublicationRecord({},book,record);
  await store.putSource({sourceId,provenance,title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 }
 await release('Girth',{artist:'Tombwave',format:'EP'});
 await release('Joint',{artist:'ZZONEMAN + AWSER DERF',format:'Album'});
 await release('Split',{artist:'IJIN & AWSER DERF, Tombwave'});
 await release('Untitled',{});
 // A compilation by many artists keeps every one of them.
 const contributors=Array.from({length:30},(_,i)=>'Artist '+(i+1));
 await release('Tribute',{artist:contributors.join(', '),format:'Compilation'});
 const start=await store.create({name:'Antsy'}),site=start.site.id;
 const options={path:'index.html',heading:'Releases',template:'card',criteria:{sort:'title-asc'},pageSize:2};
 // At most four fields, each named once, with a field and a name of their own.
 for(const visitorFields of [[{field:'Artist'}],[{field:'Artist',label:''}],[{field:'Artist',label:'Artists',other:true}],[{field:'Artist',label:'Artists'},{field:' artist',label:'Again'}],
  Array.from({length:5},(_,i)=>({field:'Field '+i,label:'Field '+i})),[{field:'Artist',label:'Artists',split:'yes'}],{field:'Artist',label:'Artists'},[{field:'x'.repeat(161),label:'Artists'}],[{field:'Artist',label:'x'.repeat(81)}]])
  await assert.rejects(saveWebsiteFeed(store,site,{...options,expectedRevision:start.site.revision,visitorFields}),{code:'INVALID'},JSON.stringify(visitorFields));
 const saved=await saveWebsiteFeed(store,site,{...options,expectedRevision:start.site.revision,visitorFields:[{field:' Artist ',label:' Artists ',split:true},{field:'format',label:'Formats',split:false}]});
 const manifest=await store.scope(()=>store.raw(site)),feed=manifest.feeds[0];
 assert.deepEqual(feed.visitorFields,[{field:'Artist',label:'Artists',split:true},{field:'format',label:'Formats'}]);
 assert.deepEqual((await readWebsiteFeed(store,site,{expectedRevision:manifest.revision,path:'index.html',feedId:feed.id})).feed.visitorFields,feed.visitorFields);
 // A filter alone makes the list searchable: its pages carry the list script and name each filter as the author did.
 const settings=JSON.parse(saved.html.match(/data-feed-visitor="([^"]*)"/)[1].replaceAll('&quot;','"').replaceAll('&amp;','&'));
 assert.deepEqual(settings.controls,[]);assert.deepEqual(settings.fields,[{label:'Artists'},{label:'Formats'}]);
 assert.match(saved.html,/<script defer src="public-lists\.js"><\/script>/);
 // Field names are matched whatever their letter case; joined names count apart only where the author says so.
 const index=JSON.parse(await store.readText(manifest.files.find(file=>file.name==='feeds/'+feed.id+'/items.json')));
 assert.deepEqual(index.items.map(item=>[item.title,item.facets]),[
  ['Girth',[['Tombwave'],['EP']]],
  ['Joint',[['ZZONEMAN','AWSER DERF'],['Album']]],
  ['Split',[['IJIN','AWSER DERF','Tombwave'],[]]],
  ['Tribute',[contributors,['Compilation']]],
  ['Untitled',[[],[]]],
 ]);
 // Changing the filters writes the index again; turning them off removes it with the script.
 const again=await saveWebsiteFeed(store,site,{...options,expectedRevision:manifest.revision,feedId:feed.id,visitorFields:[{field:'Artist',label:'Artists'}]});
 const changed=await store.scope(()=>store.raw(site));
 const rewritten=JSON.parse(await store.readText(changed.files.find(file=>file.name==='feeds/'+feed.id+'/items.json')));
 assert.deepEqual(rewritten.items.map(item=>item.facets),[[['Tombwave']],[['ZZONEMAN + AWSER DERF']],[['IJIN & AWSER DERF, Tombwave']],[[contributors.join(', ')]],[[]]]);
 assert.match(again.html,/data-feed-visitor=/);
 const plain=await saveWebsiteFeed(store,site,{...options,expectedRevision:changed.revision,feedId:feed.id,visitorFields:[]});
 const after=await store.scope(()=>store.raw(site));
 assert.equal(after.feeds[0].visitorFields,undefined);assert.doesNotMatch(plain.html,/data-feed-visitor|public-lists\.js/);
 assert.equal(after.files.some(file=>file.name==='public-lists.js'||file.name.endsWith('/items.json')),false);
});
