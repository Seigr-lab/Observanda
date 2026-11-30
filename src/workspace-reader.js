// Read a snapshot's outline, versions, changes and selected records. No read
// session writes or server-held transaction spans requests.
import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {revisionId} from './web/revision-model.js';
import {validRecordSelection} from './web/record-scope.js';
import {recordUpdatePage} from './record-updates.js';
import {catalogueOutline} from './catalogue-outline.js';

export class WorkspaceReader {
 constructor(workspace){this.workspace=workspace;}
 async version(command,{signal}={}){
  if(!command||Object.keys(command).join()!=='workspaceId'||!researchId(command.workspaceId))throw new AppError('INVALID');
  const {workspaceId}=command;
  signal?.throwIfAborted();
  if(!this.workspace)throw new AppError('MISSING');
  // The outline already holds the snapshot's record count: a lab book's count
  // is read with its revision, without reading any record.
  const {metadata,etag,recordCount}=await this.workspace.outline();
  signal?.throwIfAborted();
  if(metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
  return {workspaceId,etag,recordCount};
 }
 async start({signal,snapshotId=null,workspaceId=null}={}){
  if(snapshotId!==null&&(!revisionId(snapshotId)||!researchId(workspaceId)))throw new AppError('INVALID');
  signal?.throwIfAborted();
  if(!this.workspace)return {book:null};
  try{
   const outline=await this.workspace.outline();
   return await this.workspace.catalogue(async store=>{
    const etag=snapshotId??await store.head(),snapshot=await store.snapshot(etag);
    if(workspaceId&&snapshot.metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
    if(snapshot.metadata.id!==outline.metadata.id)throw new AppError('WORKSPACE_CHANGED');
    signal?.throwIfAborted();
    return {metadata:snapshot.metadata,etag,...await catalogueOutline(store,snapshot,{signal})};
   });
  }catch(error){if(error.code==='MISSING')return {book:null};throw error;}
 }
 async selection(command,{signal}={}){
  const snapshotId=command?.snapshotId??null;
  if(!command||Object.keys(command).sort().join()!==(Object.hasOwn(command,'snapshotId')?'ids,snapshotId,workspaceId':'ids,workspaceId')||!researchId(command.workspaceId)||!validRecordSelection(command.ids)||snapshotId!==null&&!revisionId(snapshotId))throw new AppError('INVALID');
  if(!this.workspace)throw new AppError('MISSING');
  return this.workspace.catalogue(async store=>{
   if((await store.snapshot()).metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   return store.recordSelection(command.ids,{signal,snapshotId,workspaceId:command.workspaceId});
  });
 }
 async labels(command,{signal}={}){
  if(!command||Object.keys(command).sort().join()!=='etag,ids,workspaceId'||!researchId(command.workspaceId)||!revisionId(command.etag)||!validRecordSelection(command.ids))throw new AppError('INVALID');
  signal?.throwIfAborted();if(!this.workspace)throw new AppError('MISSING');
  return this.workspace.catalogue(async store=>{
   if((await store.snapshot()).metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   const source=await store.snapshot(command.etag);
   if(source.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   const records=[],missing=[];
   for(const id of command.ids){
    signal?.throwIfAborted();const row=await store.member(source,id);
    if(!row){missing.push(id);continue;}
    // The query document owns display labels. Do not retrieve original bodies
    // or return search text, fields or other unrelated record metadata.
    for await(const label of store.queryDocuments([row],source.metadata,{signal,search:false}))records.push({id:label.id,title:label.title,notebookId:label.notebookId});
   }
   signal?.throwIfAborted();return {workspaceId:command.workspaceId,etag:command.etag,records,missing};
  });
 }
 async changes(command,{signal}={}){
  if(!command||typeof command!=='object'||Array.isArray(command)||Object.keys(command).length!==2)throw new AppError('INVALID');
  const {workspaceId,baseEtag}=command;
  if(!researchId(workspaceId)||!revisionId(baseEtag))throw new AppError('INVALID');
  signal?.throwIfAborted();
  if(!this.workspace)throw new AppError('MISSING');
  return this.workspace.catalogue(async store=>{
   const current=await store.snapshot();
   if(current.metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
   const base=await store.snapshot(baseEtag);
   if(base.metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
   signal?.throwIfAborted();
   const patch=await store.recordPatch(baseEtag,{signal});
   signal?.throwIfAborted();return patch;
  });
 }
 async changePage(command,{signal}={}){
  if(!command||Object.keys(command).sort().join()!=='cursor,workspaceId'||!researchId(command.workspaceId)||typeof command.cursor!=='string'||!command.cursor.length||command.cursor.length>4096)throw new AppError('INVALID');
  signal?.throwIfAborted();if(!this.workspace)throw new AppError('MISSING');
  return this.workspace.catalogue(store=>recordUpdatePage(store,command,{signal}));
 }
}
