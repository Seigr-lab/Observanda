import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {parse} from 'parse5';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {setPlacementPresentation} from '../src/website-file-placements.js';
import {websiteMarkerShape} from '../src/website-file-html.js';
import {presentRecordParts} from '../src/website-entry-display.js';
import {fitCopyOutline,fitRecordOutlines} from '../src/website-record-outline.js';
import {WebsiteFilesCandidate} from '../src/website-files-candidate.js';
import {attr,descendants} from '../src/website-migration-views.js';
import {contentBuffer} from '../src/file-content.js';

const section=randomUUID(),added=randomUUID();
// A record's website copy as the conversion writes it: the title as an h2, its
// sections as h3 and an author's "###" inside a section as h5.
const fragment=(extra='')=>'<section data-observanda-part="title"><h2>Hive 4 inspection</h2></section><article class="record-page">'+
 '<section id="record-section-'+section+'" data-observanda-part="section:'+section+'"><h3>Mite count</h3><div class="prose"><h5>Method</h5><p>Three mites per hundred bees.</p></div></section>'+extra+'</article>';
const addedSection='<section id="record-section-'+added+'" data-observanda-part="section:'+added+'"><h3>Brood</h3><p>Capped brood on six frames.</p></section>';
const copy=(body=fragment(),id='a')=>'<section data-observanda-source="'+id.repeat(64)+'" data-observanda-source-revision="'+'b'.repeat(64)+'">'+body+'</section>';
const page=main=>'<!doctype html><html lang="en"><head><title>Apiary</title></head><body><header class="site-header"><h1>Field station</h1><nav><h2>Menu</h2></nav></header><main>'+main+'</main><footer><h2>Contact</h2></footer></body></html>';
// The heading levels inside each record copy of a page, in order.
function copyLevels(html){
 const copies=[...descendants(parse(html))].filter(n=>n.tagName==='section'&&attr(n,'data-observanda-source')!==undefined);
 return copies.map(node=>[...descendants(node)].filter(n=>/^h[1-6]$/.test(n.tagName)).map(n=>n.tagName));
}

test('a record copy takes its place in the outline of the page that holds it',()=>{
 // Under the page's h1 the copy's title is an h2, and the author's heading closes up under its section.
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<h1>Hives</h1>'+copy()))),[['h2','h3','h4']]);
 // Under an h2 everything moves one level deeper.
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<h1>Hives</h1><h2>Spring</h2>'+copy()))),[['h3','h4','h5']]);
 // With no heading of its own before it (the site's header, menu and footer do not count) the copy leads the page.
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<p>Notes from the yard.</p>'+copy()))),[['h1','h2','h3']]);
 // A heading that introduces the main content counts, even inside a header of its own.
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<header><h1>Hives</h1></header>'+copy()))),[['h2','h3','h4']]);
 // Copies in a row are siblings: one copy's own headings never decide the next one's level.
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<h1>Hives</h1>'+copy()+copy(fragment(),'c')))),[['h2','h3','h4'],['h2','h3','h4']]);
 // Deep pages stop at h6; hidden headings neither count nor are counted.
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<h1>A</h1><h2>B</h2><h3>C</h3><h4>D</h4><div hidden><h1>Hidden</h1></div>'+copy()))),[['h5','h6','h6']]);
 // Fitting a fitted page changes nothing.
 const fitted=fitRecordOutlines(page('<h1>Hives</h1><h2>Spring</h2>'+copy()));
 assert.equal(fitRecordOutlines(fitted),fitted);
 // Only heading levels change: the copy's text and attributes stay as they were.
 assert.equal(fitted.replace(/<(\/?)h[1-6]/g,'<$1h'),page('<h1>Hives</h1><h2>Spring</h2>'+copy()).replace(/<(\/?)h[1-6]/g,'<$1h'));
 // Headings at one level of the record stay siblings: every "###" of a section closes up to the same level,
 // and a deeper one stays below them.
 const siblings=fragment().replace('<p>Three mites per hundred bees.</p>','<p>Three mites per hundred bees.</p><h6>Counting board</h6><p>Sticky board.</p><h5>Result</h5><p>Low.</p><h5>Next step</h5><p>Recount.</p>');
 assert.deepEqual(copyLevels(fitRecordOutlines(page('<h1>Hives</h1>'+copy(siblings)))),[['h2','h3','h4','h5','h4','h4']]);
 // A page without a record copy is left exactly as it is.
 const plain=page('<h1>Hives</h1><h3>Skipped by the author</h3>');assert.equal(fitRecordOutlines(plain),plain);
});

test('a copy that leaves out its title puts its first shown heading at its place in the outline',()=>{
 const shown=presentRecordParts(fragment(),fragment(),['title']);
 const fitted=fitCopyOutline(fragment(),2,{shown});
 assert.deepEqual([...descendants(parse(presentRecordParts(fitted,fitted,['title'])))].filter(n=>/^h[1-6]$/.test(n.tagName)).map(n=>n.tagName),['h2','h3']);
 // Merging moves every part the same way and leaves gap closing to the page.
 assert.deepEqual([...descendants(parse(fitCopyOutline(fragment(),2,{shown,close:false})))].filter(n=>/^h[1-6]$/.test(n.tagName)).map(n=>n.tagName),['h1','h2','h4']);
});

test('page protection compares the page as shown, with its copies fitted',()=>{
 const card='<section data-observanda-source="'+'a'.repeat(64)+'" data-observanda-source-revision="'+'b'.repeat(64)+'" data-observanda-display-id="'+randomUUID()+'" data-observanda-display="card"><article class="website-entry-card"><h2>Hive 4 inspection</h2><p>Three mites.</p></article></section>';
 // A page saved before copies were fitted: the card's title sits at the converter's level under an h2.
 const saved=page('<h1>Hives</h1><h2>Spring</h2>'+card),shown=fitRecordOutlines(saved);
 assert.notDeepEqual(websiteMarkerShape(saved),websiteMarkerShape(shown));
 assert.deepEqual(websiteMarkerShape(fitRecordOutlines(saved)),websiteMarkerShape(shown));
 assert.notDeepEqual(websiteMarkerShape(fitRecordOutlines(saved)),websiteMarkerShape(shown.replace('Three mites.','Edited on the page.')));
});

test('placed, refreshed and published copies fit their pages, and page saves keep the protection',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-record-outline-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-record-outline-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const sourceId=websiteSourceId({workspaceId:workspace.vault.id,notebookId:randomUUID(),recordId:randomUUID()}),site=randomUUID();
 const document=main=>'<html lang="en"><head><title>Apiary</title></head><body><main>'+main+'</main></body></html>';
 await store.importFiles(site,{name:'Apiary',files:new Map([['index.html',document('<h1>Hives</h1>')],['notes.html',document('<p>Notes from the yard.</p>')],['style.css','']])});
 let source=await store.putSource({sourceId,title:'Hive 4 inspection',visible:true,html:fragment()},{token:await store.beginSourceUpdate({sourceId})});
 let opened=await store.open(site);
 opened=await store.insertSource(site,{expectedRevision:opened.site.revision,path:'index.html',sourceId,sourceRevision:source.revision});
 assert.deepEqual(copyLevels(opened.html),[['h2','h3','h4']]);
 let notes=await store.insertSource(site,{expectedRevision:opened.site.revision,path:'notes.html',sourceId,sourceRevision:source.revision});
 assert.deepEqual(copyLevels(notes.html),[['h1','h2','h3']]);
 // The editor's preview and the published page show the same outline.
 const served=async(name,options={})=>(await contentBuffer((await store.file(site,name,options)).content,{maxBytes:4*1024*1024})).toString('utf8');
 assert.deepEqual(copyLevels(await served('notes.html',{editor:true})),[['h1','h2','h3']]);
 assert.deepEqual(copyLevels(await served('notes.html')),[['h1','h2','h3']]);
 // A copy that leaves out its title starts at the page's top level with its first section.
 notes=await setPlacementPresentation(store,site,{expectedRevision:notes.site.revision,path:'notes.html',sourceId,sourceRevision:source.revision,ordinal:0,presentation:'full',hidden:['title']});
 assert.deepEqual(copyLevels(notes.html),[['h1','h2']]);
 // A card on the home page fits under the page heading.
 opened=await setPlacementPresentation(store,site,{expectedRevision:notes.site.revision,path:'index.html',sourceId,sourceRevision:source.revision,ordinal:0,presentation:'card',choice:'title'});
 assert.deepEqual(copyLevels(opened.html),[['h2']]);
 // Saving the page as shown succeeds; a heading added before the card moves it down a level.
 opened=await store.save(site,{...opened,expectedRevision:opened.site.revision,html:opened.html.replace('<h1>Hives</h1>','<h1>Hives</h1><h2>Spring</h2>')});
 assert.deepEqual(copyLevels(opened.html),[['h3']]);
 // Changing the lab book's words on the page is still refused.
 await assert.rejects(store.save(site,{...opened,expectedRevision:opened.site.revision,html:opened.html.replace('>Hive 4 inspection<','>Edited title<')}),{code:'CONFLICT'});
 // A new version of the record refreshes every copy at its place in the outline.
 source=await store.putSource({sourceId,title:'Hive 4 inspection',visible:true,html:fragment(addedSection)},{token:await store.beginSourceUpdate({sourceId})});
 notes=await store.open(site,{path:'notes.html'});
 assert.match(notes.html,/Capped brood/);
 assert.deepEqual(copyLevels(notes.html),[['h1','h2','h1']]);
 assert.deepEqual(copyLevels((await store.open(site)).html),[['h3']]);
 // The published edition carries the same outline.
 const candidate=await WebsiteFilesCandidate.open(store,site,(await store.open(site)).site.revision);await candidate.verify({});
 assert.deepEqual(copyLevels((await contentBuffer(candidate.files.get('notes.html'))).toString()),[['h1','h2','h1']]);
});
