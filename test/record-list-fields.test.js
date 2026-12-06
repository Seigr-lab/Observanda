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
