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
import {savedWebsiteSearches} from '../src/website-saved-searches.js';
import {recordCountChoices,recordCountOf} from '../src/website-record-counts.js';
import {agentAppCommand} from '../src/agent-app-commands.js';
import {contentBuffer} from '../src/file-content.js';

// A page shows how many records a list or a saved search holds: the preview and the published
// website write the current number, so it never has to be corrected by hand.
test('a page shows the current number of records of a list and of a saved search',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-record-counts-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-record-counts-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),notebookId=randomUUID();
 workspace.catalogue=()=>assert.fail('A record count opened a research store');
 const share=async(title,type)=>{
  const provenance={workspaceId:workspace.vault.id,notebookId,recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span><time datetime="2026-05-02">2026-05-02</time><span>completed</span></div></article>';
  await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 };
 await share('Run 1','run');await share('Run 2','run');await share('Drying experiment','experiment');
 const start=await store.create({name:'Atlas'}),site=start.site.id;
 const listed=await saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Everything',template:'card'});
 const feedId=(await store.scope(()=>store.raw(site))).feeds[0].id,searchId=randomUUID();
 await savedWebsiteSearches(store,'save',{siteId:site,id:searchId,name:'Runs',criteria:{recordType:'run'}});
 const choices=await recordCountChoices(store,site);
 assert.deepEqual(choices.lists.map(row=>[row.key,row.label,row.count]),[['list:'+feedId,'Everything',3]]);
 assert.deepEqual(choices.searches,[{key:'search:'+searchId,label:'Runs'}]);
 assert.deepEqual(await recordCountOf(store,site,{key:'search:'+searchId}),{key:'search:'+searchId,count:2});
 await assert.rejects(recordCountOf(store,site,{key:'search:'+randomUUID()}),{code:'NOT_FOUND'});
 await assert.rejects(recordCountOf(store,site,{key:'list:'}),{code:'INVALID'});
 // The page holds the numbers it was given; an unknown list keeps its number, and an element with
 // markup inside is never rewritten.
 const opened=await store.open(site),gone=randomUUID();
 const counts='<p><span data-website-count="list:'+feedId+'">0</span> records, <span data-website-count="search:'+searchId+'">0</span> runs, '+
  '<span data-website-count="list:'+gone+'">7</span> old, <span data-website-count="list:'+feedId+'"><b>1</b></span> kept.</p>';
 const saved=await store.save(site,{expectedRevision:listed.site.revision,html:opened.html.replace('</main>',counts+'</main>'),css:opened.css});
 assert.match(saved.html,/<span data-website-count="list:[^"]+">0<\/span> records/,'the editor keeps the page as written');
 const preview=async()=>(await contentBuffer((await store.file(site,'index.html')).content,{maxBytes:4*1024*1024})).toString('utf8');
 const shown=html=>[...html.matchAll(/<span data-website-count="[^"]+">(.*?)<\/span>/g)].map(match=>match[1]);
 assert.deepEqual(shown(await preview()),['3','2','7','<b>1</b>']);
 // A newly shared run is counted at once, by the list and by the saved search.
 await share('Run 3','run');
 assert.deepEqual(shown(await preview()),['4','3','7','<b>1</b>']);
 const revision=await store.siteVersion(site),{files}=await store.export(site,{expectedRevision:revision});
 assert.deepEqual(shown((await contentBuffer(files.get('index.html'),{maxBytes:4*1024*1024})).toString('utf8')),['4','3','7','<b>1</b>']);
});

test('agent keys that only read can read the number of records',()=>{
 for(const name of ['record-counts/choices','record-counts/count'])assert.equal(agentAppCommand('POST','/api/v1/agent/app/website-files/'+name).write,false,name);
});
