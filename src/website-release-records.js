import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {revisionId} from './web/revision-model.js';
import {maxReleaseRecords,readReleaseLedger,readReleaseRecords} from './website-release-ledger.js';

// The lab book record a placed source shows, with the record revision its copy was made from.
async function placedRecord(store,row,{exact=false}={}){
 const source=await store.source(row.id);
 if(exact&&(!source||source.revision!==row.revision))throw new AppError('CONFLICT');
 const owner=source?.provenance;
 if(source?.target!=='website'||!source.visible||!researchId(owner?.workspaceId)||!researchId(owner?.recordId)||!revisionId(owner?.recordRevision))return null;
 return {workspaceId:owner.workspaceId,recordId:owner.recordId,recordRevision:owner.recordRevision};
}
const recordKey=row=>row.workspaceId+'/'+row.recordId;

// The lab book records a saved website revision shows, each with the record
// revision its placed copy was made from. A placed copy always matches its
// source when the revision is saved, so the source provenance is exact.
export async function placedReleaseRecords(store,siteId,revision,{signal}={}){
 return store.scope(async()=>{
  const manifest=await store.current(siteId,revision),records=new Map();
  for(const row of manifest.sources){
   signal?.throwIfAborted();
   const record=await placedRecord(store,row,{exact:true});if(!record)continue;
   records.set(recordKey(record),record);
   if(records.size>maxReleaseRecords)throw new AppError('LIMIT');
  }
  return [...records.values()];
 },{signal});
}

// Whether a website's saved draft has changed since its last published edition, read from the
// release ledger and the site's own placements; nothing is exported, built or fetched. Lab book
// saves update a website's draft by themselves, so this is how the author learns there is
// something to publish. `records` (when asked for) counts the records the draft shows in a version
// the published edition did not show; it is null when that edition recorded no record list.
export async function websiteReleasePending(store,siteId,metadata,{records=false,signal}={}){
 const latest=(await readReleaseLedger(metadata))[0]??null;
 const released=records&&latest?.edition==='website'?await readReleaseRecords(metadata,latest.releaseId):null;
 return store.scope(async()=>{
  const manifest=await store.raw(siteId,{missing:true});if(!manifest)throw new AppError('NOT_FOUND');
  if(!latest)return {published:false,withdrawn:false,pending:false,publishedAt:null,records:null};
  if(latest.edition==='withdrawal')return {published:false,withdrawn:true,pending:false,publishedAt:latest.completedAt,records:null};
  const pending=manifest.revision!==latest.revision;let changed=null;
  if(pending&&released){
   const shown=new Map(released.map(row=>[recordKey(row),row.recordRevision]));changed=0;
   for(const row of manifest.sources){
    signal?.throwIfAborted();
    const record=await placedRecord(store,row);
    if(record&&shown.get(recordKey(record))!==record.recordRevision)changed++;
   }
  }
  return {published:true,withdrawn:false,pending,publishedAt:latest.completedAt,records:changed};
 },{signal});
}
