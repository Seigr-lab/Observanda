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

// A list chooses several record types or leaves some out, can leave out the runs that a shared
// experiment shows with it, and its cards and designs can show a record's status, outcome and number
// of runs. What an earlier version cannot read is kept in the website's options, so the list it
// stores stays one that version reads and draws.
async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-options-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-options-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),notebookId=randomUUID(),ids=new Map();
 workspace.catalogue=()=>assert.fail('A website list opened a research store');
 const key=title=>{if(!ids.has(title))ids.set(title,randomUUID());return ids.get(title);};
 // A record's website copy as the conversion writes it: its type, status, outcome and the runs it lists.
 async function share(title,{type,status='completed',outcome=null,runs=[]}){
  const recordId=key(title),provenance={workspaceId:workspace.vault.id,notebookId,recordId},sourceId=websiteSourceId(provenance);
  const listed=runs.length?'<section class="record-related" data-observanda-part="relations"><h2>Runs</h2><ol>'+runs.map(run=>'<li><a href="#observanda-record-'+workspace.vault.id+'_'+key(run)+'">'+run+'</a> · completed</li>').join('')+'</ol></section>':'';
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span><time datetime="2026-05-02">2026-05-02</time><span>'+status+'</span></div>'+
   (outcome?'<p data-observanda-part="outcome"><strong data-observanda-label="websiteRecordText:outcome">Outcome</strong>: '+outcome+'</p>':'')+'<div class="prose rich-document" data-observanda-part="body"><p>About '+title+'.</p></div>'+listed+'</article>';
  await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  return sourceId;
 }
 return {store,share};
}
const titles=html=>[...html.matchAll(/<h3>(?:<a [^>]*>)?([^<]+)(?:<\/a>)?<\/h3>/g)].map(match=>match[1]);

test('a list chooses several record types, leaves types out, and leaves out runs shown with their experiment',async t=>{
 const {store,share}=await fixture(t);
 await share('Run 1',{type:'run',outcome:'Criterion met'});await share('Run 2',{type:'run',outcome:'Criterion not met',status:'failed'});
 await share('Drying experiment',{type:'experiment',status:'in progress',runs:['Run 1','Run 2']});
 await share('Field note',{type:'note'});await share('Loose run',{type:'run'});
 const start=await store.create({name:'Atlas'}),site=start.site.id;let revision=start.site.revision;
 const save=async options=>{const saved=await saveWebsiteFeed(store,site,{expectedRevision:revision,path:'index.html',heading:'Records',template:'card',...options});revision=saved.site.revision;return saved;};
 const stored=async()=>store.scope(()=>store.raw(site));
 // Several types: stored for earlier versions as a list of every type, the types kept in the options.
 let saved=await save({include:[{recordType:'experiment'},{recordType:'note'}]});
 assert.deepEqual(titles(saved.html).sort(),['Drying experiment','Field note']);
 let manifest=await stored(),feed=manifest.feeds[0];
 assert.deepEqual(feed.criteria,{});assert.deepEqual(manifest.options.feeds[feed.id].include,[{recordType:'experiment'},{recordType:'note'}]);
 // One type alone stays in the criteria every version reads.
 saved=await save({feedId:feed.id,include:[{recordType:'note'}]});
 manifest=await stored();assert.deepEqual(manifest.feeds[0].criteria,{recordType:'note'});assert.equal(manifest.options.feeds,undefined);
 await assert.rejects(save({feedId:feed.id,criteria:{recordType:'note'},include:[{recordType:'run'},{recordType:'note'}]}),{code:'INVALID'});
 // Every type but runs.
 saved=await save({feedId:feed.id,exclude:[{recordType:'run'}]});
 assert.deepEqual(titles(saved.html).sort(),['Drying experiment','Field note']);
 // Runs shown with their shared experiment are left out; a run of no shared experiment stays.
 saved=await save({feedId:feed.id,withoutRuns:true,cardFields:['status','runs','outcome']});
 assert.deepEqual(titles(saved.html).sort(),['Drying experiment','Field note','Loose run']);
 assert.match(saved.html,/<span data-feed-field="runs"><span data-observanda-format="websiteRecordText:runCount" data-observanda-args="\{&quot;count&quot;:2\}">Runs: 2<\/span><\/span>/);
 assert.match(saved.html,/<span data-feed-field="status" data-observanda-value="in progress">in progress<\/span>/);
 const read=await readWebsiteFeed(store,site,{expectedRevision:revision,path:'index.html',feedId:feed.id});
 assert.equal(read.feed.withoutRuns,true);assert.deepEqual(read.feed.cardFields,['status','outcome','runs'],'fields read back in the order cards show them');
 // Earlier versions read a card list without the fields they do not know.
 manifest=await stored();assert.equal(manifest.feeds[0].cardFields,undefined);assert.deepEqual(manifest.options.feeds[feed.id].cardFields,['status','outcome','runs']);
 // A run shared later shows in the list until its experiment lists it.
 await share('Run 3',{type:'run'});
 let page=await store.open(site);assert.ok(titles(page.html).includes('Run 3'));
 await share('Drying experiment',{type:'experiment',status:'in progress',runs:['Run 1','Run 2','Run 3']});
 page=await store.open(site);
 assert.deepEqual(titles(page.html).sort(),['Drying experiment','Field note','Loose run']);assert.match(page.html,/Runs: 3/);
});

test('a card shows the outcome and a design places status, outcome and runs, in the page language, stored for earlier versions without them',async t=>{
 const {store,share}=await fixture(t);
 await share('Run 1',{type:'run',outcome:'Criterion met'});await share('Drying experiment',{type:'experiment',runs:['Run 1']});
 const start=await store.create({name:'Atles',language:'ca'}),site=start.site.id;
 const cards=await saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Runs',template:'card',include:[{recordType:'run'}],cardFields:['outcome']});
 assert.match(cards.html,/<p class="website-feed-card-outcome" data-feed-field="outcome"><strong data-observanda-label="websiteRecordText:outcome">Resultat<\/strong>: Criterion met<\/p>/);
 const design='<article><h3 data-feed-field="title"></h3><p data-feed-field="status"></p><p data-feed-field="outcome"></p><p data-feed-field="runs"></p></article>';
 const custom=await saveWebsiteFeed(store,site,{expectedRevision:cards.site.revision,path:'index.html',heading:'Everything',template:'custom',itemHTML:design});
 assert.match(custom.html,/<p data-feed-field="outcome">Criterion met<\/p>/);assert.match(custom.html,/<p data-feed-field="runs"><span[^>]*>Execucions: 1<\/span><\/p>/);
 assert.match(custom.html,/<p data-feed-field="status" data-observanda-value="completed">completat<\/p>/);
 const manifest=await store.scope(()=>store.raw(site)),feed=manifest.feeds.find(row=>row.template==='custom');
 assert.equal(feed.itemHTML,'<article><h3 data-feed-field="title"></h3></article>','earlier versions get the design without the slots they would refuse');
 assert.equal(manifest.options.feeds[feed.id].itemHTML,design);
});
