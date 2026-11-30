import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {sampleNotebook} from '../src/sample.js';
import {upgradeNotebook} from '../src/model.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {Workspace} from '../src/storage.js';
import {clearVault} from '../src/encryption.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {SnapshotIndex} from '../src/snapshot-index.js';
import {WorkspaceReader} from '../src/workspace-reader.js';
import {workspaceReader} from '../src/web/workspace-reader.js';
import {ResearchRecords,recordRevision,recordRevisions} from '../src/research.js';
import {WorkspaceEdits} from '../src/workspace-edits.js';

test('record entry requires an outline and requests nothing beyond it',async()=>{
 const book=sampleNotebook(),etag='a'.repeat(64),start={metadata:{...book,entries:[]},etag,total:book.entries.length,totalBytes:1,notebookCounts:Object.fromEntries(book.notebooks.map(n=>[n.id,book.entries.filter(r=>r.notebookId===n.id).length]))};
 for(const first of [{book,etag},Object.fromEntries(Object.entries(start).filter(([key])=>key!=='notebookCounts'))]){
  const calls=[],reader=workspaceReader(async route=>{calls.push(route);if(route.endsWith('/start'))return first;throw Error('Only the outline may be requested');});
  await assert.rejects(reader.read({requireOutline:true}),{code:'WORKSPACE_READ_INVALID'});assert.deepEqual(calls,['/api/workspace/read/start']);
 }
 const calls=[],reader=workspaceReader(async route=>{calls.push(route);return start;});const result=await reader.read({requireOutline:true});assert.equal(result.outline,true);assert.deepEqual(result.book.entries,[]);assert.deepEqual(calls,['/api/workspace/read/start']);
});

async function fixture(t,count=45,{large=false}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-workspace-pages-')),book=upgradeNotebook(sampleNotebook()),seed=book.entries[0];
 book.entries=Array.from({length:count},(_,i)=>({...structuredClone(seed),id:randomUUID(),title:'Take '+i,share:false,
  body:'Original '+i,sections:large?Array.from({length:i===0?6:3},()=>({id:randomUUID(),title:'Notes',body:'x'.repeat(59000)})):[],figures:[],attachments:[],relations:[]}));
 const f=await encryptedFixture(directory,book);
 t.after(async()=>{await clearVault(f.vault);await rm(directory,{recursive:true,force:true});});
 return {...f,directory,base:await f.workspace.read(),reader:new WorkspaceReader(f.workspace)};
}

test('workspace version detects independent writes and counts records without loading record bodies or membership',async t=>{
 const f=await fixture(t,45),workspaceId=f.base.book.id;
 const {read,record}=ResearchCatalogue.prototype,members=SnapshotIndex.prototype.members;
 ResearchCatalogue.prototype.read=ResearchCatalogue.prototype.record=()=>{throw Error('Version read loaded record bodies');};
 SnapshotIndex.prototype.members=()=>{throw Error('Version read scanned membership');};
 try{
  assert.deepEqual(await f.reader.version({workspaceId}),{workspaceId,etag:f.base.etag,recordCount:45});
  for(const command of [null,{}, {workspaceId:'invalid'},{workspaceId,extra:true}])await assert.rejects(f.reader.version(command),{code:'INVALID'});
  await assert.rejects(f.reader.version({workspaceId:randomUUID()}),{code:'WORKSPACE_CHANGED'});
  await assert.rejects(f.reader.version({workspaceId},{signal:AbortSignal.abort()}),{name:'AbortError'});
 }finally{ResearchCatalogue.prototype.read=read;ResearchCatalogue.prototype.record=record;SnapshotIndex.prototype.members=members;}
 const writer=new Workspace(f.workspace.root,f.vault),snapshot=await writer.read();
 const updated=await writer.save({...snapshot.book,title:'Changed by another writer'},snapshot.etag);
 assert.deepEqual(await f.reader.version({workspaceId}),{workspaceId,etag:updated.etag,recordCount:45});
});

test('record labels are bounded, pinned and omit bodies, queries and unrelated metadata',async t=>{
 const f=await fixture(t,320),book=f.base.book,ids=[book.entries[0].id,book.entries.at(-1).id,randomUUID()],command={workspaceId:book.id,etag:f.base.etag,ids};
 const originalRecord=ResearchCatalogue.prototype.record,originalRead=ResearchCatalogue.prototype.read,originalMembers=SnapshotIndex.prototype.members;
 let labels;
 ResearchCatalogue.prototype.record=ResearchCatalogue.prototype.read=()=>{throw Error('Record body loaded for label');};
 SnapshotIndex.prototype.members=()=>{throw Error('Whole membership scanned for labels');};
 try{
  labels=await f.reader.labels(command);
  assert.deepEqual(labels,{workspaceId:book.id,etag:f.base.etag,records:[book.entries[0],book.entries.at(-1)].map(({id,title,notebookId})=>({id,title,notebookId})),missing:[ids[2]]});
  for(const ids of [[],[command.ids[0],command.ids[0]],Array.from({length:21},()=>randomUUID()),['bad']])await assert.rejects(f.reader.labels({...command,ids}),{code:'INVALID'});
  await assert.rejects(f.reader.labels({...command,workspaceId:randomUUID()}),{code:'WORKSPACE_CHANGED'});
  await assert.rejects(f.reader.labels({...command,extra:true}),{code:'INVALID'});
  const controller=new AbortController();controller.abort();await assert.rejects(f.reader.labels(command,{signal:controller.signal}),{name:'AbortError'});
 }finally{ResearchCatalogue.prototype.record=originalRecord;ResearchCatalogue.prototype.read=originalRead;SnapshotIndex.prototype.members=originalMembers;}
 const records=new ResearchRecords(f.workspace,{}),[first,last]=[book.entries[0],book.entries.at(-1)];
 await records.save({workspaceId:book.id,changes:[{id:first.id,expectedRevision:recordRevision(first),record:{...first,title:'A later title'}}]});
 await records.remove({workspaceId:book.id,recordId:last.id,expectedRevision:recordRevision(last)});
 assert.deepEqual(await f.reader.labels(command),labels);
 const latest=await f.reader.labels({...command,etag:(await f.workspace.outline()).etag});assert.equal(latest.records[0].title,'A later title');assert.deepEqual(latest.missing,ids.slice(1));
});

test('inconsistent authenticated membership totals fail closed when a workspace opens',async t=>{
 const f=await fixture(t,1),anchor=await f.reader.start();
 await f.workspace.withLock(()=>f.workspace.catalogue(async store=>{
  const value=await store.snapshot(anchor.etag);value.count++;
  await store.db.run('UPDATE snapshots SET payload=$1 WHERE id=$2',store.encode('snapshot',anchor.etag,value),anchor.etag);
 }));
 await assert.rejects(f.reader.start(),{code:'CATALOGUE_DAMAGED'});
});

test('refresh reads only changed originals and reuses unchanged snapshots at growing corpus sizes',async t=>{
 for(const count of [32,320]){
  const f=await fixture(t,count),base=f.base,record=base.book.entries[0],removed=base.book.entries[1];
  const records=new ResearchRecords(f.workspace,{});
  await records.save({workspaceId:base.book.id,changes:[{id:record.id,expectedRevision:recordRevision(record),record:{...record,title:'Changed remote take'}}]});
  await records.remove({workspaceId:base.book.id,recordId:removed.id,expectedRevision:recordRevision(removed)});
  await new WorkspaceEdits(f.workspace).save({workspaceId:base.book.id,baseEtag:(await f.workspace.outline()).etag,metadata:{description:'Updated workspace'}});
  const old={read:ResearchCatalogue.prototype.read,manifest:ResearchCatalogue.prototype.manifest,record:ResearchCatalogue.prototype.record};
  const loaded=[];ResearchCatalogue.prototype.read=ResearchCatalogue.prototype.manifest=()=>{throw Error('Whole workspace loaded for refresh');};
  ResearchCatalogue.prototype.record=function(id,...rest){loaded.push(id);assert.equal(id,record.id);return old.record.call(this,id,...rest);};
  let refreshed;
  try{
   refreshed=await f.reader.changes({workspaceId:base.book.id,baseEtag:base.etag});
   assert.equal(refreshed.book,undefined);assert.equal(refreshed.recordPatch.order,null);
   assert.deepEqual(refreshed.recordPatch.removed,[removed.id]);assert.equal(refreshed.recordPatch.records.length,1);
   assert.equal(refreshed.recordPatch.metadata.description,'Updated workspace');assert.deepEqual(loaded,[record.id]);
   const unchanged=await f.reader.changes({workspaceId:base.book.id,baseEtag:refreshed.etag});
   assert.deepEqual(unchanged.recordPatch.records,[]);assert.deepEqual(unchanged.recordPatch.removed,[]);assert.equal(loaded.length,1);
  }finally{Object.assign(ResearchCatalogue.prototype,old);}
  const {applyRecordPatch}=await import('../src/web/record-patch.js');
  const patched=applyRecordPatch(base.book,base.etag,recordRevisions(base.book),refreshed);
  assert.deepEqual(patched.book,(await f.workspace.read()).book);
  t.diagnostic(count+' records: refresh reads one changed original; unchanged refresh reads none.');
 }
});

test('refresh preserves appended identities and validates workspace/base',async t=>{
 const f=await fixture(t,3),command={workspaceId:f.base.book.id,baseEtag:f.base.etag};
 const before=await f.workspace.read(),next={...structuredClone(before.book.entries[0]),id:randomUUID(),title:'Appended remote take'};
 await new ResearchRecords(f.workspace,{}).save({workspaceId:before.book.id,changes:[{id:next.id,expectedRevision:null,record:next}]});
 const refreshed=await f.reader.changes(command),{applyRecordPatch}=await import('../src/web/record-patch.js');
 assert.deepEqual(applyRecordPatch(before.book,before.etag,recordRevisions(before.book),refreshed).book,(await f.workspace.read()).book);
 for(const value of [null,[],{}, {...command,extra:true},{...command,baseEtag:'bad'}])await assert.rejects(f.reader.changes(value),{code:'INVALID'});
 await assert.rejects(f.reader.changes({...command,workspaceId:randomUUID()}),{code:'WORKSPACE_CHANGED'});
 const controller=new AbortController();controller.abort();
 await assert.rejects(f.reader.changes(command,{signal:controller.signal}),{name:'AbortError'});
 await assert.rejects(new WorkspaceReader(null).changes(command),{code:'MISSING'});
});

test('refresh cancellation during a body read publishes no response and leaves the saved revision intact',async t=>{
 const f=await fixture(t,2),record=f.base.book.entries[0];
 const saved=await new ResearchRecords(f.workspace,{}).save({workspaceId:f.base.book.id,changes:[{id:record.id,expectedRevision:recordRevision(record),record:{...record,title:'New saved title'}}]});
 const original=ResearchCatalogue.prototype.record,controller=new AbortController();
 ResearchCatalogue.prototype.record=async function(...args){const value=await original.apply(this,args);controller.abort();return value;};
 try{await assert.rejects(f.reader.changes({workspaceId:f.base.book.id,baseEtag:f.base.etag},{signal:controller.signal}),{name:'AbortError'});}
 finally{ResearchCatalogue.prototype.record=original;}
 assert.equal((await f.workspace.read()).etag,saved.etag);
 assert.equal((await f.reader.changes({workspaceId:f.base.book.id,baseEtag:f.base.etag})).recordPatch.records[0].title,'New saved title');
});
