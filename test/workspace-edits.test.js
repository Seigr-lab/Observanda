import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {WorkspaceEdits} from '../src/workspace-edits.js';
import {Workspace} from '../src/storage.js';
import {createNotebook} from '../src/model.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {SnapshotIndex} from '../src/snapshot-index.js';
import {ResearchRecords,recordRevisions} from '../src/research.js';
import {workspaceSaveRequest} from '../src/web/workspace-edits.js';
import {applyRecordPatch} from '../src/web/record-patch.js';
import {startingAppearance} from '../src/web/themes.js';
import {validateWorkspaceOutline} from '../src/web/workspace-reader.js';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';

// The workspace keeps only its own details; its projects, lab books and records live in their own stores.
async function fixture(t,options={}){
 // One workspace database provider runs per process: `done` closes this one before the next fixture starts.
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-workspace-edits-'));let f,closing=null;
 const done=()=>closing??=(async()=>{try{await f?.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}})();
 t.after(done);f=await labBookWorkspace(directory,options);
 return {...f,ws:f.workspace,base:await f.workspace.read(),service:new WorkspaceEdits(f.workspace),done};
}
const request=(base,draft)=>({...workspaceSaveRequest(base.book,draft),baseEtag:base.etag});
const patch=(base,result)=>({etag:result.etag,...applyRecordPatch(base.book,base.etag,recordRevisions(base.book),result)});
async function bounded(ids,fn){
 const old={read:ResearchCatalogue.prototype.read,manifest:ResearchCatalogue.prototype.manifest,put:ResearchCatalogue.prototype.put,record:ResearchCatalogue.prototype.record},members=SnapshotIndex.prototype.members,loaded=[];
 for(const key of ['read','manifest','put'])ResearchCatalogue.prototype[key]=()=>{throw Error('Whole corpus '+key);};
 ResearchCatalogue.prototype.record=function(id,revision){assert.ok(ids.has(id),'Unrelated body loaded: '+id);loaded.push(id);return old.record.call(this,id,revision);};
 SnapshotIndex.prototype.members=()=>{throw Error('Whole membership scan');};
 try{return {result:await fn(),loaded};}finally{Object.assign(ResearchCatalogue.prototype,old);SnapshotIndex.prototype.members=members;}
}

test('general, appearance, theme and identity saves change only the workspace details',async t=>{
 const f=await fixture(t),labBook=await f.book.storage.read();let base=f.base;
 const edits=[
  b=>{b.description='Shared creative work';},
  b=>{b.appearance.accent='#735123';},
  b=>{b.themes.push({id:randomUUID(),name:'Field notes',appearance:startingAppearance('studio')});},
  b=>{b.identity={kind:'studio',label:''};}
 ];
 await bounded(new Set(),async()=>{
  for(const edit of edits){
   const draft=structuredClone(base.book);edit(draft);const command=request(base,draft);
   assert.deepEqual(Object.keys(command).sort(),['baseEtag','metadata','workspaceId']);
   const result=await f.service.save(command),next=patch(base,result);
   assert.equal(result.book,undefined);assert.equal(result.recordPatch.order,null);assert.deepEqual(result.recordPatch.records,[]);
   assert.deepEqual({...next.book,revision:draft.revision,updatedAt:draft.updatedAt},draft);base=next;
  }
 });
 assert.deepEqual(await f.ws.read(),{book:base.book,etag:base.etag});
 assert.deepEqual(await f.book.storage.read(),labBook);
 const unchanged=await f.service.save(request(base,base.book));assert.equal(unchanged.etag,base.etag);
});

test('workspace details save from an explicit outline',async t=>{
 const f=await fixture(t),base=await f.ws.catalogue(store=>store.recordOutline()),draft=structuredClone(base.book);draft.description='Research collective';
 const command={...request(base,draft),response:'outline'};
 const {result,loaded}=await bounded(new Set(),()=>f.service.save(command));
 assert.equal(loaded.length,0);validateWorkspaceOutline(result,{workspaceId:f.base.book.id});
 assert.equal(result.total,0);assert.equal(result.book.description,draft.description);assert.deepEqual(result.book.entries,[]);
 await assert.rejects(f.service.save(command),{code:'CONFLICT'});
 await assert.rejects(f.service.save({...command,response:'partial'}),{code:'INVALID'});
 for(const change of [{total:1},{recordRevisions:[]},{notebookCounts:{[randomUUID()]:1}},{recordPatch:{}}])assert.throws(()=>validateWorkspaceOutline({...result,...change}),{code:'WORKSPACE_READ_INVALID'});
});

test('invalid details, structure, record changes and stale bases never save',async t=>{
 const f=await fixture(t),base=request(f.base,f.base.book),record=f.records[0];
 const invalid=[
  // Websites keep their own settings; the workspace refuses the earlier ones.
  ...[['website',{}],['pages',[]],['branding',[]],['websites',[]]].map(([key,value])=>({...base,metadata:{[key]:value}})),
  // Website sharing choices belong to each website, never to a workspace save.
  {...base,selection:{includeProjects:[],records:[]}},
  {...base,metadata:{themes:null}},
  {...base,metadata:{id:randomUUID()}},
  {...base,metadata:{title:''}},
  {...base,metadata:{projects:[{id:randomUUID(),title:'Bypass',description:'',share:true,logoId:null}]}},
  {...base,metadata:{notebooks:[{id:randomUUID(),projectId:f.project.id,title:'Unowned book'}]}},
  // Projects and records are saved in their own stores, never through the workspace details.
  {...base,projects:[]},
  {...base,changes:[{id:record.id,expectedRevision:null,record}]},
  {...base,removed:[]}
 ];
 for(const command of invalid)await assert.rejects(f.service.save(command),{code:'INVALID'});
 await assert.rejects(f.service.save({...base,workspaceId:randomUUID()}),{code:'WORKSPACE_CHANGED'});
 assert.deepEqual(await f.ws.read(),f.base);
 const committed=await f.service.save({...base,metadata:{description:'Concurrent changes'}});
 await assert.rejects(f.service.save({...base,metadata:{description:'Stale description'}}),{code:'CONFLICT'});
 assert.equal((await f.ws.outline()).etag,committed.etag);
});

test('an unchanged save is idempotent and cannot erase a writer that commits after preflight',async t=>{
 const f=await fixture(t),command=request(f.base,f.base.book),unchanged=await f.service.save(command);
 assert.equal(unchanged.etag,f.base.etag);
 const outline=f.ws.outline.bind(f.ws);let once=true;
 f.ws.outline=async()=>{
  const current=await outline();
  if(once){once=false;await new WorkspaceEdits(new Workspace(f.ws.root,f.vault)).save({...command,metadata:{description:'Saved by another writer'}});}
  return current;
 };
 await assert.rejects(f.service.save({...command,metadata:{appearance:{...f.base.book.appearance,accent:'#123456'}}}),{code:'CONFLICT'});
 const saved=await f.ws.read();assert.equal(saved.book.description,'Saved by another writer');assert.deepEqual(saved.book.appearance,f.base.book.appearance);
});

test('client workspace commands carry only changed details and refuse structural or record edits',()=>{
 const book=createNotebook('A closer look'),next=structuredClone(book);
 next.description='Only metadata';const command=workspaceSaveRequest(book,next);
 assert.deepEqual(command,{workspaceId:book.id,metadata:{description:next.description}});
 next.notebooks=[{id:randomUUID(),projectId:randomUUID(),title:'Structural change'}];assert.equal(workspaceSaveRequest(book,next),null);
 next.notebooks=book.notebooks;next.projects=[{id:randomUUID(),title:'Other structure',description:'',share:false,logoId:null}];assert.equal(workspaceSaveRequest(book,next),null);
 next.projects=book.projects;next.entries=sampleRecords(randomUUID());assert.equal(workspaceSaveRequest(book,next),null);
 assert.equal(workspaceSaveRequest({...book,id:randomUUID()},next),null);
});

test('ordinary record creation in a lab book returns only appended bodies without scanning the growing catalogue',async t=>{
 for(const count of [32,320]){
  const f=await fixture(t,{records:id=>Array.from({length:count},(_,i)=>({...sampleRecords(id)[0],title:'Private take '+i,body:'Unrelated original body '+i,chart:null,share:false}))});
  try{
  const base=await f.book.storage.read(),record={...structuredClone(base.book.entries[0]),id:randomUUID(),sections:[],title:'New field observation'};
  const command={workspaceId:base.book.id,baseEtag:base.etag,changes:[{id:record.id,expectedRevision:null,record}]};
  const {result,loaded}=await bounded(new Set(),()=>new ResearchRecords(f.book.storage,{}).save(command,{compact:true}));
  assert.deepEqual(loaded,[]);assert.equal(result.recordPatch.order,null);assert.deepEqual(result.recordPatch.appended,[record.id]);assert.equal(result.recordPatch.count,count+1);
  assert.deepEqual(patch(base,result).book,(await f.book.storage.read()).book);
  assert.deepEqual((await f.book.storage.read()).book.entries.slice(0,count),base.book.entries);
  }finally{await f.done();}
 }
});
