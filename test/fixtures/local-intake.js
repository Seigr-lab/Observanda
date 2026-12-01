import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {recordRevision} from '../../src/research.js';
import {workspaceJobs} from '../../src/workspace-jobs.js';
import {LocalIntake} from '../../src/intake/service.js';
import {INTAKE_MANIFEST} from '../../src/intake/contract.js';
import {RecordWriting} from '../../src/record-writing.js';
import {ResearchMaterials} from '../../src/research-materials.js';
export const hash=v=>createHash('sha256').update(v).digest('hex');
// `password` protects the workspace, the project and the lab book alike. The databases run from the `postgresql`
// folder beside the fixture, where a command line given preferences in that folder runs them too.
export async function intakeFixture(t,{large=false,password=''}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-intake-')),source=path.join(directory,'source');await mkdir(source);
 // The record is kept in a lab book: `ws` is the lab book's store, `vault` its key and `book` its stored
 // content; `root` is the application root and `address` the record's page.
 const records=id=>{const list=sampleRecords(id);for(const e of list){e.attachments=[];e.figures=[];e.share=false;}if(large)list[0].sections=Array.from({length:73},(_,i)=>({id:randomUUID(),title:'Retained section '+i,body:'exact'.repeat(5600)}));return list;};
 const lab=await labBookWorkspace(path.join(directory,'workspace'),{records,workspacePassword:password,projectPassword:password,bookPassword:password,databaseDirectory:path.join(directory,'postgresql')}),ws=lab.book.storage,vault=lab.book.key,deviceStore=lab.deviceStore,book=(await ws.read()).book,record=book.entries.find(r=>r.id===lab.records[0].id);
 if(large){const writing=new RecordWriting(ws),target={workspaceId:book.id,recordId:record.id,sectionId:null},base=await writing.read(target);record.body='Extended source observations. '.repeat(1900);await writing.save({...target,expectedRevision:base.revision,value:{body:record.body}});}
 const services=workspaceJobs(ws);services.worker.enabled=true;
 t.after(async()=>{try{await services.worker.stop();}finally{await lab.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 const file={id:randomUUID(),path:'capture.bin',size:21,sha256:hash('PRIVATE native source'),provenance:'Independent acquired source'};await writeFile(path.join(source,file.path),'PRIVATE native source');
 const manifest={version:1,id:randomUUID(),workspaceId:book.id,recordId:record.id,expectedRevision:recordRevision(record),title:'Next run evidence',purpose:'evidence',files:[file],analyses:[{id:randomUUID(),expectedRevision:null,title:'External decoding',tool:'Independent decoder',version:'1.0',toolSha256:hash('source of decoder'),parameters:'base=6',inputs:[{file:file.id}],outputs:[]}],source:{revision:'private-source-v1',sha256:hash('private source revision')},verification:{tool:'external-validator',version:'1',sha256:hash('validator source'),statement:'Structure checked; physical meaning not verified'}};
 if(large)manifest.expectedRevision=(await new ResearchMaterials(ws).recordSummary(record.id)).revision;
 const write=()=>writeFile(path.join(source,INTAKE_MANIFEST),JSON.stringify(manifest));await write();
 const service=new LocalIntake(ws,services.queue),command={workspaceId:book.id,recordId:record.id,id:manifest.id,source};
 return {directory,keys:lab.keys,provider:lab.provider,root:lab.root,project:lab.project,labBook:lab.book,address:'#/owners/'+lab.project.id+'/books/'+lab.book.id+'/records/'+record.id,source,ws,vault,deviceStore,book,record,manifest,write,service,command,...services};
}
