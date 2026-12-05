import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ConfigurationCommands} from '../src/configuration-commands.js';
import {RecordTypeUpdates} from '../src/record-type-updates.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';

// A saved record keeps the version of its type it was saved with. After the lab book's type
// changes, the record is moved onto the type as it is now without losing any value.
test('a saved record moves onto the current version of its type and keeps every value',{timeout:120000},async t=>{
 const parent=await realpath(os.tmpdir()),directory=await mkdtemp(path.join(parent,'observanda-record-type-updates-')),sectionId=randomUUID();
 const fields=[
  {key:'artist',label:'Artist',type:'text',unit:'',required:true,choices:[]},
  {key:'format',label:'Format',type:'select',unit:'',required:false,choices:['CD','Vinyl','Cassette']},
  {key:'notes',label:'Notes',type:'text',unit:'',required:false,choices:[]}
 ];
 const type={id:sectionId,profileId:null,label:'Label release',description:'One release of the label.',fields};
 const release=(notebookId,title,values)=>({...sampleRecords(notebookId)[2],id:randomUUID(),type:'reference',title,template:{...structuredClone(type),values}});
 let ids;
 const fixture=await labBookWorkspace(directory,{records:notebookId=>{
  const records=[release(notebookId,'First album',{artist:'Tombwave',format:'Cassette',notes:'Hand-numbered'}),release(notebookId,'Second album',{artist:'Ijin',format:'CD',notes:''}),release(notebookId,'Third album',{artist:'Awser',format:'Vinyl'})];
  ids=records.map(record=>record.id);return records;
 }});
 t.after(async()=>{try{await fixture.close();}finally{assert.equal(path.dirname(directory),parent);assert.ok(path.basename(directory).startsWith('observanda-record-type-updates-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 const workspace=fixture.book.storage,book=(await workspace.read()).book,notebook=book.notebooks[0],updates=new RecordTypeUpdates(workspace);
 const [first,second,third]=ids,owner={workspaceId:book.id,projectId:notebook.projectId,notebookId:notebook.id,slot:'configuration'};
 const review=recordId=>updates.review({workspaceId:book.id,recordId});
 const template=async recordId=>(await workspace.read()).book.entries.find(entry=>entry.id===recordId).template;

 // Nothing has changed yet: every record uses the type as it is.
 assert.equal((await review(first)).state,'current');
 assert.deepEqual((await updates.pending({workspaceId:book.id,notebookId:notebook.id,sectionId,offset:0})).records,[]);

 // The type is renamed, gains three fields (one required), loses Notes and drops the Cassette choice.
 const commands=new ConfigurationCommands(workspace),opened=await commands.open({...owner,saved:true});
 const section=(await commands.item({...owner,configurationPin:opened.configurationPin,collection:'sections',key:sectionId})).item;
 const change=await commands.change({...owner,configurationPin:opened.configurationPin,draftId:null,expectedRevision:null,commandId:randomUUID(),operations:[
  {type:'replace',collection:'sections',key:sectionId,value:{...section.value,label:'Release'}},
  {type:'append',collection:'fields',sectionId,value:{key:'elasticstage',label:'elasticStage',type:'text',unit:'',required:false,choices:[],format:'uri'}},
  {type:'append',collection:'fields',sectionId,value:{key:'physical',label:'Physical formats',type:'select',unit:'',required:false,choices:['Vinyl','CD']}},
  {type:'append',collection:'fields',sectionId,value:{key:'catalogue',label:'Catalogue number',type:'text',unit:'',required:true,choices:[]}},
  {type:'remove',collection:'fields',sectionId,key:'notes'},
  {type:'remove',collection:'choices',sectionId,fieldKey:'format',key:'Cassette'}
 ]});
 await commands.save({...owner,configurationPin:opened.configurationPin,draftId:change.draft.id,expectedRevision:change.draft.revision,commandId:randomUUID()});

 // The first record's Cassette no longer fits the changed Format, and its Notes hold a value: both stay as they were.
 const one=await review(first);
 assert.equal(one.state,'available');assert.deepEqual(one.type,{label:'Release',previousLabel:'Label release'});
 assert.deepEqual(one.added.map(field=>field.key),['elasticstage','physical','catalogue']);assert.deepEqual(one.changed,[]);assert.deepEqual(one.removed,[]);
 assert.deepEqual(one.kept,[{key:'format',label:'Format',reason:'value'},{key:'notes',label:'Notes',reason:'removed'}]);
 assert.deepEqual(one.needsValue,[{key:'catalogue',label:'Catalogue number',type:'text',unit:'',required:true,choices:[]}]);
 // The second record's CD fits the changed Format, and its Notes are empty, so they go.
 const two=await review(second);
 assert.deepEqual(two.changed.map(field=>field.key),['format']);assert.deepEqual(two.removed.map(field=>field.key),['notes']);assert.deepEqual(two.kept,[]);
 // The same review through the app's own request route.
 assert.deepEqual(await executeResearchRequest(workspace,'/api/research/records/type-update/review',{workspaceId:book.id,recordId:first}),one);

 // Every record of the type is listed; each still asks for the new required value.
 const pending=await updates.pending({workspaceId:book.id,notebookId:notebook.id,sectionId,offset:0});
 assert.deepEqual(pending.records.map(item=>[item.title,item.needsValue]).sort(),[['First album',true],['Second album',true],['Third album',true]]);assert.equal(pending.next,null);

 // The required value is asked for, must be given exactly, and must be one the field accepts.
 const apply=(recordId,storageRevision,values)=>updates.apply({workspaceId:book.id,recordId,storageRevision,values});
 await assert.rejects(apply(first,one.storageRevision,{}),{code:'INVALID'});
 await assert.rejects(apply(first,one.storageRevision,{catalogue:''}),{code:'INVALID'});
 await assert.rejects(apply(first,one.storageRevision,{catalogue:'AR-001',artist:'Other'}),{code:'INVALID'});
 const saved=await apply(first,one.storageRevision,{catalogue:'AR-001'});
 assert.equal(saved.updated,true);assert.notEqual(saved.storageRevision,one.storageRevision);
 // A second apply from the old revision is refused; from the new one there is nothing left to do.
 await assert.rejects(apply(first,one.storageRevision,{catalogue:'AR-001'}),{code:'RECORD_CHANGED'});
 assert.equal((await review(first)).state,'current');
 assert.deepEqual(await apply(first,saved.storageRevision,{}),{workspaceId:book.id,recordId:first,storageRevision:saved.storageRevision,etag:(await workspace.outline()).etag,state:'current',updated:false});

 // The record now has the current type's fields in its order, followed by Notes, with every value kept.
 const updated=await template(first);
 assert.equal(updated.label,'Release');assert.equal(updated.id,sectionId);
 assert.deepEqual(updated.fields.map(field=>field.key),['artist','format','elasticstage','physical','catalogue','notes']);
 assert.deepEqual(updated.fields.find(field=>field.key==='format').choices,['CD','Vinyl','Cassette']);
 assert.deepEqual(updated.fields.find(field=>field.key==='elasticstage'),{key:'elasticstage',label:'elasticStage',type:'text',unit:'',required:false,choices:[],format:'uri'});
 assert.deepEqual(updated.values,{artist:'Tombwave',format:'Cassette',notes:'Hand-numbered',catalogue:'AR-001'});

 // The second record takes the changed Format and loses only its empty Notes.
 const other=await apply(second,two.storageRevision,{catalogue:'AR-002'});assert.equal(other.updated,true);
 const secondTemplate=await template(second);
 assert.deepEqual(secondTemplate.fields.map(field=>field.key),['artist','format','elasticstage','physical','catalogue']);
 assert.deepEqual(secondTemplate.fields.find(field=>field.key==='format').choices,['CD','Vinyl']);
 assert.deepEqual(secondTemplate.values,{artist:'Ijin',format:'CD',catalogue:'AR-002'});
 assert.deepEqual((await updates.pending({workspaceId:book.id,notebookId:notebook.id,sectionId,offset:0})).records.map(item=>item.title),['Third album']);

 // A type the lab book no longer offers leaves its records as they are.
 const later=await commands.open({...owner,saved:true}),current=(await commands.item({...owner,configurationPin:later.configurationPin,collection:'sections',key:sectionId})).item;
 const removal=await commands.change({...owner,configurationPin:later.configurationPin,draftId:null,expectedRevision:null,commandId:randomUUID(),operations:[{type:'replace',collection:'sections',key:sectionId,value:{...current.value,enabled:false}}]});
 await commands.save({...owner,configurationPin:later.configurationPin,draftId:removal.draft.id,expectedRevision:removal.draft.revision,commandId:randomUUID()});
 const gone=await review(third);assert.deepEqual(gone,{workspaceId:book.id,recordId:third,storageRevision:gone.storageRevision,state:'unavailable',type:{label:'Label release'}});
 assert.equal((await apply(third,gone.storageRevision,{})).updated,false);

 // A record of a built-in type has no type version to move onto.
 const plain=(await workspace.read()).book.entries.find(entry=>!entry.template);
 if(plain)assert.equal((await review(plain.id)).state,'none');
 await assert.rejects(updates.review({workspaceId:book.id,recordId:first,extra:true}),{code:'INVALID'});
});
