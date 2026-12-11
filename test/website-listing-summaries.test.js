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
import {readListingSummary,saveListingSummary} from '../src/website-listing-summaries.js';
import {agentAppCommand} from '../src/agent-app-commands.js';

// A website can give a record a short summary for its lists, shown in place of the cut start of the
// record's own summary: on cards, in a design's excerpt field and in the list's search. It is the
// website's own data, kept in its options; earlier versions keep it and show the record's summary.
async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'website-listing-summaries-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-listing-summaries-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),notebookId=randomUUID();
 workspace.catalogue=()=>assert.fail('A website list opened a research store');
 async function share(title,body){
  const provenance={workspaceId:workspace.vault.id,notebookId,recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>run</span></div><div class="prose rich-document" data-observanda-part="body"><p>'+body+'</p></div></article>';
  await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  return sourceId;
 }
 return {store,share};
}
const excerpts=html=>[...html.matchAll(/<p class="website-feed-card-excerpt">([^<]*)<\/p>/g)].map(match=>match[1]);

test('a record\'s summary in a website\'s lists replaces the start of its summary on cards, designs and search',async t=>{
 const {store,share}=await fixture(t);
 const first=await share('Run 1','Batch A-17 / B-3 prepared at 14:02, then dried for two days.');
 await share('Run 2','Dried in one day.');
 const start=await store.create({name:'Atlas'}),site=start.site.id;
 let saved=await saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Runs',template:'card',cardFields:['excerpt'],visitorControls:['search'],criteria:{sort:'title-asc'}});
 assert.deepEqual(excerpts(saved.html),['Batch A-17 / B-3 prepared at 14:02, then dried for two days.','Dried in one day.']);
 // Saving a summary draws the list again; an empty one removes it.
 await assert.rejects(async()=>saveListingSummary(store,site,{expectedRevision:saved.site.revision,sourceId:first,summary:'x'.repeat(301)}),{code:'INVALID'});
 saved=await saveListingSummary(store,site,{expectedRevision:saved.site.revision,sourceId:first,summary:'  Criterion met   after two days. '});
 assert.equal(saved.summary,'Criterion met after two days.');
 assert.deepEqual(excerpts(saved.html),['Criterion met after two days.','Dried in one day.']);
 assert.equal((await readListingSummary(store,site,{sourceId:first})).summary,'Criterion met after two days.');
 const stored=()=>store.scope(()=>store.raw(site));
 let manifest=await stored(),index=manifest.files.find(file=>file.feedIndex);
 const items=JSON.parse(await store.scope(()=>store.readText(index))).items;
 assert.ok(items.some(item=>item.text==='Criterion met after two days.'),'The list\'s search finds the summary');
 // A design's excerpt field shows it too; earlier versions get the design without that field.
 saved=await saveWebsiteFeed(store,site,{expectedRevision:manifest.revision,path:'index.html',feedId:manifest.feeds[0].id,heading:'Runs',template:'custom',itemHTML:'<article><h3 data-feed-field="title"></h3><p data-feed-field="excerpt"></p></article>',criteria:{sort:'title-asc'}});
 assert.match(saved.html,/<p data-feed-field="excerpt">Criterion met after two days\.<\/p>/);
 manifest=await stored();assert.equal(manifest.feeds[0].itemHTML,'<article><h3 data-feed-field="title"></h3></article>');
 // Read tolerantly: a value a later version adds is kept, a malformed summary is left unused.
 await store.scope(()=>store.commit({...manifest,options:{...manifest.options,listings:{...manifest.options.listings,[first]:{...manifest.options.listings[first],laterValue:1},['f'.repeat(64)]:{summary:7}}}}),{write:true});
 manifest=await stored();
 saved=await saveListingSummary(store,site,{expectedRevision:manifest.revision,sourceId:first,summary:'Criterion met.'});
 manifest=await stored();
 assert.deepEqual(manifest.options.listings[first],{laterValue:1,summary:'Criterion met.'});
 assert.deepEqual(manifest.options.listings['f'.repeat(64)],{summary:7});
 saved=await saveListingSummary(store,site,{expectedRevision:manifest.revision,sourceId:first,summary:''});
 assert.match(saved.html,/<p data-feed-field="excerpt">Batch A-17/);
 assert.deepEqual((await stored()).options.listings[first],{laterValue:1});
 // A summary stays when its record leaves the list, and the number of summaries is bounded.
 manifest=await stored();
 saved=await saveListingSummary(store,site,{expectedRevision:manifest.revision,sourceId:'e'.repeat(64),summary:'Not listed here.'});
 assert.equal((await readListingSummary(store,site,{sourceId:'e'.repeat(64)})).summary,'Not listed here.');
 manifest=await stored();
 const many=Object.fromEntries(Array.from({length:2000},(_,i)=>[i.toString(16).padStart(64,'0'),{summary:'S'}]));
 await store.scope(()=>store.commit({...manifest,options:{...manifest.options,listings:many}}),{write:true});
 await assert.rejects(saveListingSummary(store,site,{expectedRevision:(await stored()).revision,sourceId:first,summary:'One more.'}),{code:'LIMIT'});
});

test('agent keys that only read can read a listing summary, and saving one is a write',()=>{
 const command=name=>agentAppCommand('POST','/api/v1/agent/app/website-files/'+name);
 assert.equal(command('listing-summary/read').write,false);assert.equal(command('listing-summary/save').write,true);
});
