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
import {pagePolicy} from '../src/web/website-outgoing.js';
import {PUBLIC_EMBED_SCRIPT} from '../src/publication-embed.js';
import {websiteOutgoing} from '../src/website-outgoing-review.js';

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
 // Without links to Bandcamp's player there is nothing to play, so no player and no note.
 assert.doesNotMatch(html,/data-feed-player|website-feed-play/);
});

// A track list whose tracks link to Bandcamp's player plays them in the pop-up window: each link
// becomes a Play link named by its track, the window has one player and a note on what Play loads.
test('a gallery turns links to Bandcamp\'s player into Play links with one player per window',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-sections-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-sections-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const notebookId=book.entries[0].notebookId;
 const tracks='1. [Flares](https://bandcamp.com/EmbeddedPlayer/album=123/track=456/) — 2:04\n2. [Ticket](https://bandcamp.com/EmbeddedPlayer/album=123/track=789/size=small/) — 2:26\n3. [Elsewhere](https://example.com/ticket) — 3:00';
 async function release(title,text){
  const record={...book.entries[1],id:randomUUID(),notebookId,title,attachments:[],share:true,sections:[{id:randomUUID(),title:'Tracklist',body:markdownRichText(text),share:true}]};
  const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
  const converted=await convertPublicationRecord({},book,record);
  await store.putSource({sourceId,provenance,title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 }
 await release('Girth',tracks);await release('Quiet','1. **Hum** — 1:00');await release('Zen','1. [Calm](https://bandcamp.com/EmbeddedPlayer/album=321/track=654/) — 4:00');
 // The page carries the strict policy tag; the app keeps it fitted to what each page holds.
 const strict='<meta http-equiv="Content-Security-Policy" content="'+pagePolicy()+'">';
 const start=await store.create({name:'Antsy',html:'<!doctype html><html lang="en"><head><title>Antsy</title>'+strict+'</head><body><main><h1>Antsy</h1></main></body></html>'});
 const {html}=await saveWebsiteFeed(store,start.site.id,{expectedRevision:start.site.revision,path:'index.html',heading:'Releases',pageSize:1,template:'gallery',layout:'grid',cardSections:['Tracklist'],criteria:{sort:'title-asc'}});
 const site=await store.scope(()=>store.raw(start.site.id)),file=name=>site.files.find(item=>item.name===name);
 const later=await Promise.all(site.files.filter(item=>item.feedPage).map(item=>store.readText(item))),continuation=later.find(text=>text.includes('Hum'));
 // The page with Play links loads the embed script and may frame Bandcamp's player; the next
 // page, with nothing to play, keeps the strict policy and no script.
 assert.match(html,/<script defer src="public-embed\.js"><\/script>/);
 assert.ok(html.includes('content="'+pagePolicy([],['https://bandcamp.com'])+'"'));
 assert.equal(later.length,2);assert.doesNotMatch(continuation,/public-embed\.js|frame-src/);
 assert.ok(continuation.includes('content="'+pagePolicy()+'"'));
 assert.equal((await store.readText(file('public-embed.js'))).replaceAll('\r\n','\n'),PUBLIC_EMBED_SCRIPT);
 const plays=[...html.matchAll(/<a\b[^>]*class="website-feed-play"[^>]*>[\s\S]*?<\/a>/g)].map(match=>match[0]);
 assert.equal(plays.length,2);
 // The player is Bandcamp's compact one, starting at the track; without scripts the link opens
 // the full player in a new tab and says so.
 assert.match(plays[0],/data-embed-src="https:\/\/bandcamp\.com\/EmbeddedPlayer\/album=123\/track=456\/size=large\/bgcol=ffffff\/linkcol=0687f5\/artwork=none\/tracklist=false\/transparent=true\/"/);
 assert.match(plays[0],/href="https:\/\/bandcamp\.com\/EmbeddedPlayer\/album=123\/track=456\/size=large\/tracklist=true\/"/);
 assert.match(plays[0],/target="_blank" rel="noopener noreferrer"/);
 assert.match(plays[0],/<span class="website-feed-play-label" data-observanda-label="publication:playTrack">Play <\/span><span class="website-feed-play-name">Flares<\/span><span class="website-new-tab"/);
 assert.match(plays[1],/track=789\/size=large\//);
 // Other links stay as they were.
 assert.match(html,/<a href="https:\/\/example\.com\/ticket"[^>]*>Elsewhere<\/a>/);
 assert.equal(html.match(/data-feed-player/g).length,1);
 assert.equal(html.match(/data-observanda-label="publication:playNote"/g).length,1);
 assert.ok(html.indexOf('publication:playNote')<html.indexOf('<h4>Tracklist</h4>'));
 // Before publishing, the author sees the players of the list's pages counted together with the
 // page the list is on, once per provider, rather than one line per track.
 const review=await websiteOutgoing(store,start.site.id,{expectedRevision:site.revision});
 assert.deepEqual(review.items,[{kind:'embed',path:'index.html',title:'Antsy',provider:'Bandcamp',count:3}]);
});
