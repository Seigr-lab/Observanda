import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
export {labBookRoute} from './lab-book-fixture.js';
import {mediaFixtures} from './media-fixtures.js';
import {MediaStore} from '../src/media.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {RecordWriting} from '../src/record-writing.js';
import {RecordValues} from '../src/record-values.js';
// One record with `count` media attachments, kept in a lab book: `workspace` is the lab book's store, `vault` its key, and
// `book` its stored content; `home` the workspace's own store, `root` the application root, `address` the record's page and `addressOf(id)` another record's.
export async function mediaValueFixture({large=false,shared=false,count=9}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-media-values-'));
 const f=await labBookWorkspace(directory,{records:notebookId=>{const record=sampleRecords(notebookId)[2];record.sections=Array.from({length:large?73:70},(_,i)=>({id:randomUUID(),title:'Section '+i,body:large?'exact'.repeat(5600):'Retained observation '+i}));return [record];}});
 try{
  const workspace=f.book.storage,id=f.records[0].id,media=new MediaStore(workspace),files=await mediaFixtures(directory);
  const ready=await workspace.read(),record=ready.book.entries[0],stored=structuredClone(record),workspaceId=ready.book.id;record.attachments=[];
  for(let i=0;i<count;i++){
   const kind=['image','audio','video'][i%3],asset=await media.import(files[kind].bytes,kind);
   record.attachments.push({...asset,caption:'Media '+i,alt:'Description '+i,transcript:'Original transcript '+i,share:false});
  }
  // The attachments are saved through an ordinary record save; `shared` adds a second record using them.
  const changes=[{id,expectedRevision:recordRevision(stored),record}];
  if(shared){const other={...structuredClone(record),id:randomUUID(),title:'Another record using the same media',sections:[]};ready.book.entries.push(other);changes.push({id:other.id,expectedRevision:null,record:other});}
  await new ResearchRecords(workspace,media).save({workspaceId,changes});
  if(large){const writing=new RecordWriting(workspace),target={workspaceId,recordId:id,sectionId:null},base=await writing.read(target);record.body='Extended observations '.repeat(2500);await writing.save({...target,expectedRevision:base.revision,value:{body:record.body}});}
  const values=new RecordValues(workspace),target=assetId=>({workspaceId,recordId:id,field:'media:'+assetId});
  return {...f,home:f.workspace,workspace,vault:f.book.key,labBook:f.book,directory,book:ready.book,record,addressOf:id=>'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+id,address:'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+id,media,files,values,target,save:(base,value)=>values.save({...target(base.field.slice(6)),expectedRevision:base.revision,value:{value}}),async close(){try{await f.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}}};
 }catch(error){await f.close().catch(()=>{});await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});throw error;}
}
