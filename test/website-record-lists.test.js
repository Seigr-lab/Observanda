import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {labBookContent,sampleRecords} from './lab-book-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {upgradeNotebook} from '../src/model.js';
import {templateFrom} from '../src/web/notebook-schema.js';
import {defaultPublicationPrivacy} from '../src/web/record-publication-privacy.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {PublicationConversion,WEBSITE_COPY_VERSION} from '../src/publication-conversion.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {galleryParts} from '../src/website-feed-gallery.js';
import {serializeOuter} from 'parse5';

const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});

// A release's website copy lists its shared recordings where its Tracks field sits: each title,
// with the recording's type and length when the recording publishes them, and the total when the
// whole list is shown. A private recording never appears, and a change to a listed recording takes
// the release's copy again by itself.
test('a list of records on a website shows only its shared records and follows their changes',async t=>{
 const book=upgradeNotebook(labBookContent('Field journal')),notebookId=book.notebooks[0].id,[source]=sampleRecords(notebookId);
 const release={id:randomUUID(),profileId:null,key:'release',label:'Label release',description:'',enabled:true,fields:[field('artist','Artist','text'),field('tracks','Tracks','records',{recordType:'recording'})]};
 const recording={id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[field('length','Length','text',{format:'duration'})]};
 book.notebooks[0].configuration={profiles:[],sections:[release,recording]};book.notebooks[0].sharePdf=true;
 const record=(title,template,values,extra={})=>({...structuredClone(source),id:randomUUID(),type:'note',title,body:'',sections:[],relations:[],figures:[],attachments:[],share:true,template:{...templateFrom(template),values},...extra});
 const opening=record('Opening',recording,{length:'4:00'}),closing=record('Closing',recording,{length:'5:12'},{share:false}),interlude=record('Interlude',recording,{length:'1:30'},{publication:(privacy=>({...privacy,website:{...privacy.website,template:false}}))(defaultPublicationPrivacy())});
 const reference=item=>({workspaceId:book.id,kind:'record',id:item.id});
 const girth=record('Girth',release,{artist:'Tombwave',tracks:[opening,closing,interlude].map(reference)});
 book.entries=[girth,opening,closing,interlude];
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-website-lists-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const command=(name,data)=>executeResearchRequest(f.workspace,'/api/research/records/'+name,data,{publicationConversion:conversion});
 const save=async(recordId,name,value)=>{const identity={workspaceId:book.id,recordId},base=await command('values/read',{...identity,field:name});await command('values/save',{...identity,field:name,expectedRevision:base.revision,value:{value}});};
 // Saving the release takes its first copy.
 await save(girth.id,'title','Girth');
 const notebook=book.notebooks[0],sourceId=websiteSourceId({workspaceId:book.id,recordId:girth.id,projectId:notebook.projectId,notebookId:notebook.id});
 const created=await store.create({name:'Label'}),siteId=created.site.id;await store.insertSource(siteId,{expectedRevision:created.site.revision,sourceId});
 const list=async()=>{const html=(await store.open(siteId)).html,found=html.match(/<ol class="record-field-list">([\s\S]*?)<\/ol>/);return {html,rows:found?[...found[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match=>match[1].replace(/<[^>]+>/g,'').replace(/&middot;/g,'·').replace(/\s+/g,' ').trim()):[]};};

 // Shared recordings only; the one that keeps its fields to itself shows its title alone.
 let shown=await list();
 assert.deepEqual(shown.rows,['Opening Recording · 4:00','Interlude']);
 assert.doesNotMatch(shown.html,/Closing|5:12/);
 // A recording is left out, so no total stands for the whole list.
 assert.doesNotMatch(shown.html,/record-field-list-total/);
 assert.match(shown.html,/<h\d[^>]*>Tracks<\/h\d>/);
 assert.equal((await store.scope(()=>store.source(sourceId))).provenance.copyVersion,WEBSITE_COPY_VERSION);

 // Sharing the private recording lists it, though the release itself was not saved.
 await save(closing.id,'share',true);
 shown=await list();assert.deepEqual(shown.rows,['Opening Recording · 4:00','Closing Recording · 5:12','Interlude']);
 // Renaming a listed recording follows on the release's page.
 await save(opening.id,'title','Opening theme');
 shown=await list();assert.equal(shown.rows[0],'Opening theme Recording · 4:00');
 // With every listed recording shown with its length, the total follows.
 await save(girth.id,'template:tracks',[opening,closing].map(reference));
 shown=await list();assert.deepEqual(shown.rows,['Opening theme Recording · 4:00','Closing Recording · 5:12']);
 assert.match(shown.html,/<p class="record-field-list-total"><span[^>]*>Total length<\/span>: 9:12<\/p>/);
 // A card window shows the list and its total together among the release's details.
 const copy=await store.scope(async()=>store.readText((await store.source(sourceId)).html)),tracks=galleryParts(copy).fields.find(item=>item.label==='Tracks');
 assert.match(copy,new RegExp('<li><a href="#observanda-record-'+book.id+'_'+opening.id+'">Opening theme</a>'));assert.equal(tracks.kind,'fact');assert.match(serializeOuter(tracks.value),/^<div class="record-field-records"><ol class="record-field-list">[\s\S]*record-field-list-total[\s\S]*<\/div>$/);
 // A PDF copy lists only the records shared to PDFs, as words: PDFs link to no other record.
 await save(opening.id,'sharePdf',true);await save(girth.id,'sharePdf',true);
 const pdf=await store.getSource((await store.sourceForRecord({workspaceId:book.id,recordId:girth.id,target:'pdf'})).id,{target:'pdf'});
 assert.match(pdf.html,/<ol class="record-field-list"><li>Opening theme <span class="record-field-list-details">/);assert.doesNotMatch(pdf.html,/Closing|observanda-record-/);
});
