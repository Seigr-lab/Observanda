import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {changeWebsitePlacement} from '../src/website-file-placements.js';

// An experiment placed with its runs brings its shared runs after it, in run order, and a run shared
// later joins them. Which experiments a page shows with their runs is kept in the website's options,
// which earlier versions keep, so the page they save stays as it is.
async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'website-experiment-runs-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-experiment-runs-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),notebookId=randomUUID(),ids=new Map();
 const key=title=>{if(!ids.has(title))ids.set(title,randomUUID());return ids.get(title);};
 // A record's website copy as the conversion writes it; an experiment lists its runs in run order.
 async function share(title,{type,runs=[]}){
  const recordId=key(title),provenance={workspaceId:workspace.vault.id,notebookId,recordId},sourceId=websiteSourceId(provenance);
  const listed=runs.length?'<section class="record-related" data-observanda-part="relations"><h2>Runs</h2><ol>'+runs.map(run=>'<li><a href="#observanda-record-'+workspace.vault.id+'_'+key(run)+'">'+run+'</a></li>').join('')+'</ol></section>':'';
  const html='<section data-observanda-part="title"><h2>'+title+'</h2></section><article class="record-page"><div class="entry-meta" data-observanda-part="metadata"><span>'+type+'</span></div><div class="prose rich-document" data-observanda-part="body"><p>About '+title+'.</p></div>'+listed+'</article>';
  await store.putSource({sourceId,provenance,title,html},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  return sourceId;
 }
 return {store,share};
}
const headings=html=>[...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(match=>match[1]).filter(text=>text!=='Runs');

test('an experiment placed with its runs keeps them after it, in run order, as runs are shared',async t=>{
 const {store,share}=await fixture(t);
 await share('Run 1',{type:'run'});await share('Run 2',{type:'run'});
 const experiment=await share('Drying experiment',{type:'experiment',runs:['Run 1','Run 2']});
 const start=await store.create({name:'Atlas'}),site=start.site.id;
 const stored=()=>store.scope(()=>store.raw(site));
 await assert.rejects(store.insertSource(site,{expectedRevision:start.site.revision,sourceId:experiment,presentation:'card',withRuns:true}),{code:'INVALID'});
 let opened=await store.insertSource(site,{expectedRevision:start.site.revision,sourceId:experiment,withRuns:true});
 assert.deepEqual(headings(opened.html),['Drying experiment','Run 1','Run 2']);
 let manifest=await stored();
 assert.deepEqual(Object.values(manifest.options.runs).map(entry=>entry.experiments),[[experiment]]);
 // A run shared later: its copy is written first, then its experiment's, which now lists it.
 await share('Run 3',{type:'run'});
 assert.deepEqual(headings((await store.open(site,{path:'index.html'})).html),['Drying experiment','Run 1','Run 2'],'A run waits for its experiment to list it');
 await share('Drying experiment',{type:'experiment',runs:['Run 1','Run 2','Run 3']});
 opened=await store.open(site,{path:'index.html'});
 assert.deepEqual(headings(opened.html),['Drying experiment','Run 1','Run 2','Run 3']);
 // A run shared out of order goes between the runs around it.
 await share('Run 5',{type:'run'});await share('Drying experiment',{type:'experiment',runs:['Run 1','Run 2','Run 3','Run 5']});
 await share('Run 4',{type:'run'});await share('Drying experiment',{type:'experiment',runs:['Run 1','Run 2','Run 3','Run 4','Run 5']});
 opened=await store.open(site,{path:'index.html'});
 assert.deepEqual(headings(opened.html),['Drying experiment','Run 1','Run 2','Run 3','Run 4','Run 5']);
 // Removing the experiment from the page ends it; its runs stay where they are.
 manifest=await stored();
 const saved=await changeWebsitePlacement(store,site,'remove',{expectedRevision:manifest.revision,path:'index.html',sourceId:experiment,sourceRevision:manifest.sources.find(row=>row.id===experiment).revision,ordinal:0});
 assert.deepEqual(headings(saved.html),['Run 1','Run 2','Run 3','Run 4','Run 5']);
 // The page's experiments go with their last placement; the website's other options stay.
 assert.deepEqual((await stored()).options,{pageSecurity:{enabled:true}});
});
