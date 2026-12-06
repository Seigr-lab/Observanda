import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {RecordQuery} from '../src/record-query.js';
import {recordBrowse} from '../src/web/record-query.js';
import {validFields,fieldValueErrors,RECORD_LIST_LIMIT} from '../src/web/custom-fields.js';
import {setCustomFieldProperty} from '../src/web/custom-field-numbers.js';
import {recordDraftParts} from '../src/record-draft-parts.js';
import {inspectRecordDraft} from '../src/record-draft-inspection.js';
import {DraftTemplateBuilder} from '../src/record-draft-template.js';
import {RecordValueTree} from '../src/record-value-tree.js';
import {digest,serialize} from '../src/storage-format.js';
import {ConfigurationCommands} from '../src/configuration-commands.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {readFile} from 'node:fs/promises';
import {prepareLanguage,activateLanguage} from '../src/web/i18n/index.js';
import {customFieldValueText} from '../src/web/custom-field-presentation.js';
import {recordRevisionField} from '../src/web/record-revision-view.js';

const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});

// A list of records holds each record once, in order, as a live link; only a list field has one.
test('a list of records is an ordered set of record links within a fixed bound',()=>{
 const workspaceId=randomUUID(),ref=()=>({workspaceId,kind:'record',id:randomUUID()}),tracks=field('tracks','Tracks','records',{recordType:'recording',required:true});
 const errors=value=>fieldValueErrors([tracks],{tracks:value});
 assert.equal(validFields([tracks]),true);assert.deepEqual(errors([ref(),ref()]),[]);
 for(const value of [[],null,undefined])assert.deepEqual(errors(value),['Tracks']);
 assert.deepEqual(fieldValueErrors([tracks],{tracks:[]},{draft:true}),[]);
 const one=ref();
 for(const value of [[one,one],[{...one,kind:'project'}],[{...one,revision:'a'.repeat(64)}],[{...one,id:'track'}],'Track one',Array.from({length:RECORD_LIST_LIMIT+1},ref)])assert.deepEqual(errors(value),['Tracks']);
 assert.deepEqual(errors(Array.from({length:RECORD_LIST_LIMIT},ref)),[]);
 for(const definition of [{...tracks,unit:'s'},{...tracks,choices:['A']},{...tracks,recordType:'Recording'},field('notes','Notes','text',{recordType:'recording'})])assert.equal(validFields([definition]),false);
 // Changing a field to a list clears what a list cannot have; changing it back drops the record type.
 const edited=field('tracks','Tracks','select',{unit:'min',choices:['A','B']});
 assert.equal(setCustomFieldProperty(edited,'type','records'),true);assert.deepEqual([edited.unit,edited.choices],['',[]]);
 assert.equal(setCustomFieldProperty(edited,'recordType','recording'),true);assert.equal(validFields([edited]),true);
 assert.equal(setCustomFieldProperty(edited,'recordType','Not a key'),false);
 assert.equal(setCustomFieldProperty(edited,'type','text'),true);assert.equal(Object.hasOwn(edited,'recordType'),false);
 assert.equal(setCustomFieldProperty(edited,'recordType','recording'),false);
});

// Saved through the same command the record page and agents use: the list keeps its order, a track
// lists every release it is on, and an invalid list is refused without changing the record.
test('a saved list of records keeps its order and links each listed record back to the record',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-lists-'));
 const type={id:randomUUID(),profileId:null,label:'Label release',description:'',fields:[field('artist','Artist','text'),field('tracks','Tracks','records',{recordType:'recording'})],values:{artist:'Tombwave'}};
 const f=await labBookWorkspace(directory,{records:id=>{const [release,a,b]=sampleRecords(id);return [{...release,title:'Girth',template:type},{...a,title:'Opening'},{...b,title:'Closing'}];}});
 t.after(async()=>{await closeIdleMutationFiles();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});});
 const lab=f.book.storage,book=(await lab.read()).book,[release,opening,closing]=f.records,workspaceId=book.id;
 const target={workspaceId,recordId:release.id,field:'template:tracks'},call=(route,data)=>executeResearchRequest(lab,'/api/research/records/values/'+route,data);
 const save=async value=>{const base=await call('read',target);return call('save',{...target,expectedRevision:base.revision,value:{value}});};
 const ref=record=>({workspaceId,kind:'record',id:record.id});
 await save([ref(closing),ref(opening)]);
 assert.deepEqual((await call('read',target)).value.value,[ref(closing),ref(opening)]);
 const before=(await call('read',target)).revision;
 await assert.rejects(save([ref(opening),ref(opening)]),{code:'INVALID'});
 assert.equal((await call('read',target)).revision,before);
 const used=async record=>(await new RecordQuery(lab).list({workspaceId,query:{projectId:null,notebookId:null,filter:'all',search:'',browse:recordBrowse()},relatedTo:{workspaceId,id:record.id}})).records.map(row=>row.id);
 assert.deepEqual(await used(opening),[release.id]);assert.deepEqual(await used(closing),[release.id]);
 // Removing a track from the list removes the release from that track's links.
 await save([ref(closing)]);
 assert.deepEqual(await used(opening),[]);assert.deepEqual(await used(closing),[release.id]);
 // A list is not search text: the release is not found by its tracks' identifiers.
 const found=await new RecordQuery(lab).list({workspaceId,query:{projectId:null,notebookId:null,filter:'all',search:closing.id.slice(0,8),browse:recordBrowse()}});
 assert.deepEqual(found.records.map(row=>row.id),[]);
});

// An unsaved record keeps its list: the draft stream carries the list and its record type exactly,
// and refuses a reference with other properties or a record listed twice.
test('a record draft streams a list of records and its record type exactly',async()=>{
 const workspaceId=randomUUID(),ref=()=>({workspaceId,kind:'record',id:randomUUID()}),one=ref();
 const template={id:randomUUID(),profileId:null,label:'Label release',description:'',fields:[field('artist','Artist','text'),field('tracks','Tracks','records',{recordType:'recording'})],values:{artist:'Tombwave',tracks:[one,ref(),ref()]}};
 const bytes=value=>Buffer.from(JSON.stringify([{record:{...sampleRecords(workspaceId)[0],template:value},baseRevision:null,expectedRevision:null}]));
 async function* pieces(value,size=61){const all=bytes(value);for(let at=0;at<all.length;at+=size)yield all.subarray(at,at+size);}
 const nodes=new Map(),storage={async put(kind,value){const raw=serialize(value),revision=digest(raw);nodes.set(kind+':'+revision,raw);return revision;},async read(kind,revision){return JSON.parse(nodes.get(kind+':'+revision));},tree(){return new RecordValueTree(this);}};
 const builder=new DraftTemplateBuilder(storage);let root=null;
 for await(const part of recordDraftParts(pieces(template)))if(part.kind==='template')root=await builder.accept(part)??root;
 assert.deepEqual(await storage.tree().read(root),template);
 await inspectRecordDraft(pieces(template));
 for(const change of [t=>t.values.tracks[0].revision='a'.repeat(64),t=>t.values.tracks.push(one),t=>t.values.tracks=[[one]],t=>t.fields[1].recordType='Not a key',t=>t.fields[0].recordType='recording']){
  const value=structuredClone(template);change(value);await assert.rejects(inspectRecordDraft(pieces(value)),{code:'INVALID'});
 }
});

// A lab book's settings define a list field and the record type it holds; changing the field to
// another type removes the record type, and a record type that is not a key is refused. A choice
// field made a list drops its choices.
test('lab book settings keep a list field and the record type it holds',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-list-settings-')),sectionId=randomUUID();
 const sections=[{id:sectionId,profileId:null,key:'release',label:'Release',description:'',enabled:true,fields:[field('artist','Artist','text'),field('medium','Medium','select',{choices:['Vinyl','Tape']})]},{id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[]}];
 const f=await labBookWorkspace(directory,{configuration:{profiles:[],sections}});
 t.after(async()=>{await closeIdleMutationFiles();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});});
 const lab=f.book.storage,book=(await lab.read()).book,notebook=book.notebooks[0],commands=new ConfigurationCommands(lab);
 const owner={workspaceId:book.id,projectId:notebook.projectId,notebookId:notebook.id,slot:'configuration'},base={...owner,configurationPin:(await commands.open(owner)).configurationPin};
 const first=await commands.change({...base,draftId:null,expectedRevision:null,commandId:randomUUID(),operations:[{type:'append',collection:'fields',sectionId,value:field('tracks','Tracks','records',{recordType:'recording'})}]});
 // Choices are read separately from a field's window row.
 const rows=async draft=>(await commands.window({...base,draftId:draft.id,draftRevision:draft.revision,collection:'fields',sectionId,offset:0,limit:10})).rows.map(row=>({...row.value,choices:[]}));
 assert.deepEqual((await rows(first.draft)).at(-1),field('tracks','Tracks','records',{recordType:'recording'}));
 const change=(draft,operation)=>commands.change({...base,draftId:draft.id,expectedRevision:draft.revision,commandId:randomUUID(),operations:[operation]});
 await assert.rejects(change(first.draft,{type:'replace',collection:'fields',sectionId,key:'tracks',value:{recordType:'Not a key'}}),{code:'INVALID'});
 await assert.rejects(change(first.draft,{type:'replace',collection:'fields',sectionId,key:'artist',value:{recordType:'recording'}}),{code:'INVALID'});
 const second=await change(first.draft,{type:'replace',collection:'fields',sectionId,key:'tracks',value:{type:'text'},remove:['recordType']});
 assert.deepEqual((await rows(second.draft)).at(-1),field('tracks','Tracks','text'));
 const third=await change(second.draft,{type:'replace',collection:'fields',sectionId,key:'medium',value:{type:'records'}});
 assert.deepEqual((await rows(third.draft))[1],field('medium','Medium','records'));
 assert.equal((await commands.window({...base,draftId:third.draft.id,draftRevision:third.draft.revision,collection:'choices',sectionId,fieldKey:'medium',offset:0,limit:10})).total,0);
});

// From a list, a new record of the list's type is made in the list owner's lab book, and the list
// shows each listed record's title, type and duration; a removed record or one in another
// workspace says so. The list's type is found beside the list's own type first.
test('a list makes new records of its type and shows what each listed record is',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-list-entries-'));
 const recording={id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'One recorded work',enabled:true,fields:[field('length','Length','text',{format:'duration'}),field('isrc','ISRC','text',{format:'isrc'}),field('medium','Medium','select',{choices:['Studio','Live']})]};
 const release={id:randomUUID(),profileId:null,key:'release',label:'Label release',description:'',enabled:true,fields:[field('tracks','Tracks','records',{recordType:'recording'})]};
 const f=await labBookWorkspace(directory,{configuration:{profiles:[],sections:[release,recording,{...recording,id:randomUUID(),key:'old-recording',enabled:false}]}});
 t.after(async()=>{await closeIdleMutationFiles();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});});
 const lab=f.book.storage,book=(await lab.read()).book,notebookId=book.notebooks[0].id,workspaceId=book.id,call=(route,data)=>executeResearchRequest(lab,'/api/research/records/lists/'+route,data);
 const owner={workspaceId,notebookId,profileId:null,recordType:'recording'};
 const type=(await call('type',owner)).type;
 assert.deepEqual([type.id,type.label,type.fields.map(value=>value.key)],[recording.id,'Recording',['length','isrc','medium']]);
 assert.deepEqual(type.fields[2].choices,['Studio','Live']);assert.equal(Object.hasOwn(type.fields[0],'choices'),false);
 assert.equal((await call('type',{...owner,recordType:'old-recording'})).type,null);
 assert.equal((await call('type',{...owner,recordType:'missing'})).type,null);
 const create=(title,values)=>call('create',{...owner,title,occurredOn:'2026-12-06',values});
 // A new record never reads the whole workspace back: a large workspace cannot be read in one reply.
 const whole=ResearchCatalogue.prototype.read;ResearchCatalogue.prototype.read=()=>{throw Object.assign(new Error('whole workspace read'),{code:'WORKSPACE_READ_LIMIT'});};
 let first,second;try{first=await create('Opening',{length:'5:12',isrc:'US-S1Z-99-00001',medium:'Live'});second=await create('  Closing  ',{});}finally{ResearchCatalogue.prototype.read=whole;}
 assert.equal(second.title,'Closing');
 for(const values of [{length:'5 minutes'},{medium:'Radio'},{unknown:'x'}])await assert.rejects(create('Wrong',values),{code:'INVALID'});
 await assert.rejects(call('create',{...owner,recordType:'old-recording',title:'Gone',occurredOn:'2026-12-06',values:{}}),{code:'NOT_FOUND'});
 const saved=(await lab.read()).book.entries.find(entry=>entry.id===first.record.id);
 assert.deepEqual([saved.notebookId,saved.template.id,saved.template.values],[notebookId,recording.id,{length:'5:12',isrc:'US-S1Z-99-00001',medium:'Live'}]);
 const missing={workspaceId,kind:'record',id:randomUUID()},elsewhere={workspaceId:randomUUID(),kind:'record',id:randomUUID()};
 const {entries}=await call('entries',{workspaceId,items:[second.record,first.record,missing,elsewhere]});
 assert.deepEqual(entries.map(({id,state,title,typeLabel,duration})=>[id,state,title??null,typeLabel??null,duration??null]),[[second.record.id,'present','Closing','Recording',null],[first.record.id,'present','Opening','Recording','5:12'],[missing.id,'missing',null,null,null],[elsewhere.id,'elsewhere',null,null,null]]);
 // Records made from a list start private: neither websites nor PDFs show them until shared.
 assert.deepEqual(entries.slice(0,2).map(({website,pdf})=>[website,pdf]),[[false,false],[false,false]]);
 // The list's type filters the record search to records of that type.
 const search=async selection=>(await new RecordQuery(lab).list({workspaceId,query:{projectId:null,notebookId:null,filter:'all',search:'',browse:recordBrowse()},selection:{excludeId:null,recordType:'all',...selection}})).records.map(row=>row.id).sort();
 assert.deepEqual(await search({templateId:recording.id}),[first.record.id,second.record.id].sort());
 assert.equal((await search({})).length,5,'the two new recordings and the three sample records');
 await assert.rejects(search({templateId:'recording'}),{code:'INVALID'});
 await assert.rejects(call('entries',{workspaceId,items:Array.from({length:51},()=>({workspaceId,kind:'record',id:randomUUID()}))}),{code:'INVALID'});
});

// A list reads as its records' linked titles where a page can read them, and as its count anywhere else.
test('a list of records reads as linked titles, or as its count where titles are not read',async()=>{
 await prepareLanguage('en',{fetcher:async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})});activateLanguage('en');
 const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const workspaceId=randomUUID(),items=[randomUUID(),randomUUID(),randomUUID(),randomUUID()].map(id=>({workspaceId,kind:'record',id})),definition={key:'tracks',label:'Tracks',type:'records',unit:'',required:false,recordType:'recording'};
 assert.equal(customFieldValueText(definition,items.slice(0,1)),'1 record');assert.equal(customFieldValueText(definition,items),'4 records');assert.equal(customFieldValueText(definition,undefined),undefined);
 const record={template:{label:'Label release',fields:[definition],values:{tracks:items}}};
 assert.match(recordRevisionField('template',record,esc),/<dd>4 records<\/dd>/);
 const known={[items[0].id]:{id:items[0].id,state:'present',title:'Closing <b>',typeLabel:'Recording',duration:'5:12'},[items[1].id]:{id:items[1].id,state:'missing'},[items[2].id]:{id:items[2].id,state:'elsewhere'}};
 const html=recordRevisionField('template',record,esc,{listEntry:item=>known[item.id]});
 const rows=[...html.matchAll(/<li><a href="([^"]+)">([^<]*)<\/a>(?:<small class="muted"> — ([^<]*)<\/small>)?<\/li>/g)].map(match=>match.slice(1));
 assert.deepEqual(rows,[['observanda://'+workspaceId+'/record/'+items[0].id,'Closing &lt;b&gt;','Recording · 5:12'],['observanda://'+workspaceId+'/record/'+items[1].id,'A removed record',undefined],['observanda://'+workspaceId+'/record/'+items[2].id,'A record in another workspace',undefined],['observanda://'+workspaceId+'/record/'+items[3].id,'…',undefined]]);
 // The total needs every record's length; the count stands alone until then.
 assert.match(html,/<p class="muted record-list-total">4 records<\/p>/);
 const complete=recordRevisionField('template',{template:{...record.template,values:{tracks:items.slice(0,1)}}},esc,{listEntry:item=>known[item.id]});
 assert.match(complete,/<p class="muted record-list-total">1 record · Total length 5:12<\/p>/);
});
