import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {sampleNotebook} from '../src/sample.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';
import {markdownRichText} from '../src/agent-markdown.js';

// A gallery's pop-up window may also show chosen sections of each record, such as a release's
// track list, named by their titles: in the order the list names them, after the fields.
test('a gallery shows the record sections its list names, by title, after the fields',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-sections-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-sections-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const notebookId=book.entries[0].notebookId,fields=[{key:'artist',label:'Artist',type:'text',unit:'',required:true,choices:[]}];
 const section=(title,text,share=true)=>({id:randomUUID(),title,body:markdownRichText(text),share});
 async function release(title,artist,sections){
  const record={...book.entries[1],id:randomUUID(),notebookId,title,sections,attachments:[],share:true,template:{id:randomUUID(),profileId:null,label:'Label release',description:'',fields,values:{artist}}};
  const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
  const converted=await convertPublicationRecord({},book,record);assert.ok(converted.visible);
  await store.putSource({sourceId,provenance,title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  return sourceId;
 }
 const girth=await release('Girth','Tombwave',[section('Credits','Recorded at home.'),section('Notes for the label','Private.',false),section('Tracklist','1. **Flares** — 2:04\n2. **Ticket** — 2:26')]);
 const huldren=await release('Huldren','Ijin',[section('Release details','Digital.')]);
 const start=await store.create({name:'Antsy',language:'en'}),site=start.site.id;
 const save=options=>saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Releases',pageSize:100,template:'gallery',layout:'grid',...options});
 // Sections are named by their titles, at most eight, without repeats; only a gallery shows them.
 for(const cardSections of [['Tracklist','tracklist '],Array.from({length:9},(_,i)=>'Part '+i),[''],['x'.repeat(161)],'Tracklist'])
  await assert.rejects(save({cardSections}),{code:'INVALID'},JSON.stringify(cardSections));
 await assert.rejects(save({template:'card',layout:'list',cardSections:['Tracklist']}),{code:'INVALID'});
 // Titles match whatever their spacing or letter case; the list's order wins over the record's.
 const saved=await save({cardSections:[' TRACKLIST','Credits','Notes for the label']}),html=saved.html;
 const feed=(await store.scope(()=>store.raw(site))).feeds.at(-1);assert.deepEqual(feed.cardSections,['TRACKLIST','Credits','Notes for the label']);
 const item=sourceId=>{const at=html.indexOf('data-website-feed-source="'+sourceId+'"');assert.ok(at>0);return html.slice(at,html.indexOf('</article>',at));};
 const one=item(girth),text=one.slice(one.indexOf('website-feed-details-text'));
 const order=['>Artist<','Tombwave','<h4>Tracklist</h4>','Flares','Ticket','<h4>Credits</h4>','Recorded at home.'].map(word=>text.indexOf(word));
 assert.ok(order.every((at,i)=>at>0&&(i===0||at>order[i-1])),JSON.stringify(order));
 assert.match(text,/<section class="website-feed-details-section"><h4>Tracklist<\/h4><div class="prose rich-document"><ol>/);
 // A private section never reaches the website, so naming it shows nothing.
 assert.doesNotMatch(html,/Notes for the label|Private\./);
 // A record without the named sections shows its fields alone.
 assert.doesNotMatch(item(huldren),/website-feed-details-section|Digital\./);
});
