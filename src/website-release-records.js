import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {revisionId} from './web/revision-model.js';
import {maxReleaseRecords,readReleaseLedger,readReleaseRecords,latestWebsiteRelease} from './website-release-ledger.js';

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

// A record copy's version is the hash of its whole content, the record it shows included, so what
// one version shows never changes: each is read from storage once while the application runs. A
// website shows hundreds of copies, and asking again after every save cost a read of each one.
const knownCopies=new Map(),knownLimit=50000,parallelReads=8;
async function placedRecords(store,rows,signal){
 const results=new Array(rows.length),missing=[];
 rows.forEach((row,index)=>{const key=row.id+'@'+row.revision;if(knownCopies.has(key))results[index]=knownCopies.get(key);else missing.push(index);});
 if(!missing.length)return results;
 const pending=await store.pendingSources();let next=0;
 const read=async()=>{
  while(next<missing.length){
   signal?.throwIfAborted();const index=missing[next++],row=rows[index];
   if(pending.has(row.id))throw new AppError('WEBSITE_SOURCES_UPDATING');
   const source=await store.source(row.id,{pending:true}),owner=source?.provenance;
   const record=source?.target==='website'&&source.visible&&researchId(owner?.workspaceId)&&researchId(owner?.recordId)&&revisionId(owner?.recordRevision)?{workspaceId:owner.workspaceId,recordId:owner.recordId,recordRevision:owner.recordRevision}:null;
   if(source?.revision){if(knownCopies.size>=knownLimit)knownCopies.delete(knownCopies.keys().next().value);knownCopies.set(row.id+'@'+source.revision,record);}
   results[index]=record;
  }
 };
 await Promise.all(Array.from({length:Math.min(parallelReads,missing.length)},read));
 return results;
}
// Whether a website's saved draft has changed since its last published edition, read from the
// release ledger and the site's own placements; nothing is exported, built or fetched. Lab book
// saves update a website's draft by themselves, so this is how the author learns there is
// something to publish. `records` (when asked for) counts the records the draft shows in a version
// the published edition did not show; it is null when that edition recorded no record list.
export async function websiteReleasePending(store,siteId,metadata,{records=false,signal}={}){
 // Pages published on their own do not publish the rest of the draft: the latest release of the whole
 // website decides whether changes wait. Page updates after it never make the draft count as published.
 const ledger=await readReleaseLedger(metadata),latest=latestWebsiteRelease(ledger);
 const released=records&&latest?.edition==='website'?await readReleaseRecords(metadata,latest.releaseId):null;
 return store.scope(async()=>{
  const manifest=await store.raw(siteId,{missing:true});if(!manifest)throw new AppError('NOT_FOUND');
  if(!latest)return ledger.length?{published:true,withdrawn:false,pending:true,publishedAt:ledger[0].completedAt,records:null}:{published:false,withdrawn:false,pending:false,publishedAt:null,records:null};
  if(latest.edition==='withdrawal')return {published:false,withdrawn:true,pending:false,publishedAt:latest.completedAt,records:null};
  const pending=manifest.revision!==latest.revision;let changed=null;
  if(pending&&released){
   const shown=new Map(released.map(row=>[recordKey(row),row.recordRevision]));changed=0;
   for(const record of await placedRecords(store,manifest.sources,signal))if(record&&shown.get(recordKey(record))!==record.recordRevision)changed++;
  }
  return {published:true,withdrawn:false,pending,publishedAt:latest.completedAt,records:changed};
 },{signal});
}
