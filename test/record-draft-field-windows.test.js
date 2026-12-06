import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ConfigurationCommands} from '../src/configuration-commands.js';
import {RecordConfigurationSeed} from '../src/record-configuration-seed.js';
import {RecordDraftReview} from '../src/record-draft-review.js';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
const media={get:async()=>{throw Error('Unexpected synthetic media');}};

// A new record of a type with many fields opens like any other: its fields are read in windows
// of 32 inside a read transaction, where nothing can be written, so reading them writes nothing.
test('a new record of a type with many fields reads its field windows',{timeout:120000},async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-draft-field-windows-')),sectionId=randomUUID();
 const fields=Array.from({length:40},(_,i)=>({key:'field-'+i,label:'Field '+i,type:'text',unit:'',required:false,choices:[]}));
 const configuration={profiles:[],sections:[{id:sectionId,profileId:null,key:'release',label:'Release',description:'',enabled:true,fields}]};
 const fixture=await labBookWorkspace(directory,{configuration,records:id=>[{...sampleRecords(id)[0],share:false,attachments:[],figures:[],relations:[],sections:[]}]});
 t.after(async()=>{await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const workspace=fixture.book.storage,book=(await workspace.read()).book,notebook=book.notebooks[0];
 const owner={workspaceId:book.id,projectId:notebook.projectId,notebookId:notebook.id,slot:'configuration'},pin=(await new ConfigurationCommands(workspace).open({...owner,saved:true})).configurationPin;
 const id=randomUUID(),recordId=randomUUID(),record={...book.entries[0],id:recordId,title:'New release',template:null};
 const receipt=await new RecordConfigurationSeed(workspace).seed({id,workspaceId:book.id,recordId,notebookId:notebook.id,configurationPin:pin,sectionId,record});
 const review=new RecordDraftReview(workspace,media),plan=await review.prepare({id,workspaceId:book.id,expectedRevision:receipt.revision}),target={id:plan.id,workspaceId:book.id,expectedRevision:plan.revision};
 const first=await review.reading(target);
 assert.equal(first.newRecord,true);assert.deepEqual(first.header.template.fields.map(field=>field.key),fields.slice(0,32).map(field=>field.key));
 assert.deepEqual(first.collections.fields,{offset:0,total:40,count:32});
 const late=await review.reading({...target,windows:{fields:32}});
 assert.deepEqual(late.header.template.fields.map(field=>field.label),fields.slice(32).map(field=>field.label));
 // The same field has the same schema revision whichever window reads it.
 const again=await review.reading({...target,windows:{fields:31}});
 assert.equal(again.header.template.fields[1].schemaRevision,late.header.template.fields[0].schemaRevision);
});
