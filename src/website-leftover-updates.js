import {SnapshotIndex} from './snapshot-index.js';
import {websiteSourceId} from './website-file-store.js';
import {pendingScopeFile} from './website-feed-fence.js';
import {withRecordStore} from './record-source-store.js';
import {researchId} from './web/research-reference.js';

// While a record's website or PDF copy is being made, the copy is marked as updating, and
// websites that show it wait for the new copy. If Observanda stops before the copy is
// written, the mark would stay until the record changes again. Every mark made before
// this run of Observanda started is such a leftover: no work of this run can finish it.
const started=Date.now();
const locked=error=>['ACCESS_LOCKED','ACCESS_DENIED','ACCESS_WAIT','AUTH','DEVICE_UNKNOWN'].includes(error?.code);

export async function leftoverSourceUpdates(store,{startedBefore=started,signal}={}){
 return store.scope(async()=>{
  const rows=[];
  for(const id of await store.pendingSources()){
   signal?.throwIfAborted();
   const {source,pending}=await store.sourceStatus(id);
   if(pending&&!(Date.parse(pending.startedAt)<startedBefore))continue;
   const scope=await store.control(pendingScopeFile(id),{missing:true});
   rows.push({id,source,pending,target:pending?.target??source?.target??scope?.target??'website',
    provenance:pending?.previous?.provenance??source?.provenance??null,scope});
  }
  return rows;
 },{signal});
}

// The record a leftover belongs to: its earlier copy names it; a first copy that was never
// written names only its lab book, so that lab book's records are matched by their copy's ID.
async function locate(reader,row,signal){
 const known=row.provenance;
 if(researchId(known?.workspaceId)&&researchId(known?.recordId)&&researchId(known?.notebookId))return known;
 const notebookId=row.scope?.notebookId;if(!researchId(notebookId))return null;
 const find=async namespace=>{
  try{
   // The reader answers with the owner it read and the value read there.
   return (await reader.use(namespace,undefined,async(catalogue,snapshot)=>{
    const book=snapshot.metadata.notebooks.find(item=>item.id===notebookId);if(!book)return null;
    for await(const member of new SnapshotIndex(catalogue).members(snapshot.membership,{notebookId})){
     signal?.throwIfAborted();
     const provenance={workspaceId:snapshot.metadata.id,projectId:book.projectId,notebookId,recordId:member.id};
     if(websiteSourceId({...provenance,target:row.target})===row.id)return provenance;
    }
    return null;
   })).value;
  }catch(error){if(error?.code==='NOT_FOUND'||locked(error))return null;throw error;}
 };
 const found=await find(reader.host.workspaceId);if(found)return found;
 let after=null;
 do{
  const projects=await reader.projectOwners(after);
  for(const project of projects.items){
   if(row.scope.projectId&&project.projectId!==row.scope.projectId)continue;
   const own=await find(project.namespaceId);if(own)return own;
   let books=null,revision=null;
   do{
    const page=await reader.bookOwners(project.projectId,project.namespaceId,{after:books,revision});
    for(const book of page.items){const value=await find(book.namespaceId);if(value)return value;}
    books=page.next;revision=page.revision;
   }while(books!==null);
  }
  after=projects.next;
 }while(after!==null);
 return null;
}

// Each leftover is finished from the record as it is now: its copy is made again (or
// withdrawn when the record is no longer shared). A leftover whose record no longer exists
// is released: a website copy it had is removed from record lists, as when the record is
// removed, and an update that never wrote a copy leaves nothing behind.
export async function finishLeftoverSourceUpdates(store,conversion,reader,{startedBefore,signal,onProgress}={}){
 const rows=await leftoverSourceUpdates(store,{startedBefore,signal});let done=0,finished=0;
 onProgress?.({completed:0,total:rows.length});
 for(const row of rows){
  signal?.throwIfAborted();
  const provenance=await locate(reader,row,signal);
  let member=false;
  if(provenance)member=await withRecordStore(reader,provenance.workspaceId,async(storage,catalogue,snapshot)=>{
   const found=await catalogue.member(snapshot,provenance.recordId);
   if(!found||found.notebookId!==provenance.notebookId)return false;
   await conversion.refreshRecord(storage,{workspaceId:provenance.workspaceId,notebookId:provenance.notebookId,recordId:provenance.recordId},{target:row.target});
   return true;
  }).then(result=>result.value===true,error=>{if(error?.code==='NOT_FOUND')return false;throw error;});
  if(!member)await releaseLeftover(store,conversion,row,signal);
  finished++;onProgress?.({completed:++done,total:rows.length});
 }
 return {finished};
}
async function releaseLeftover(store,conversion,row,signal){
 const {source,pending}=await store.sourceStatus(row.id);
 if(!pending&&!(await store.scope(()=>store.pendingSources(),{signal})).has(row.id))return;
 if(row.target==='website'&&source?.visible&&pending?.previous?.visible&&pending.previous.revision===source.revision){
  const token=await store.beginSourceUpdate({sourceId:row.id,target:'website',signal});
  await conversion.commitLive(row.id,null,token,signal);return;
 }
 await store.releaseSourceUpdate(row.id,{signal});
}
