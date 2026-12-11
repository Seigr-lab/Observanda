import {AppError} from './errors.js';
import {operationAdvance} from './operation-progress.js';
import {researchId} from './web/research-reference.js';
import {libraryQuery,matchesQuery,compareLibraryRows,libraryMatchRank} from './website-file-library-query.js';
import {libraryStamp,checkLibraryStamp,scanEligibleWebsiteRows,indexedWebsiteRow} from './website-file-library.js';
import {feedRowShard,readFeedSource,feedTemplateMetadata} from './website-feed-source.js';
import {siteHasPendingSources} from './website-feed-fence.js';
import {admitsType} from './website-options.js';
import {parseFragment} from 'parse5';
import {websiteSearchFields} from './website-file-library-fields.js';

// An experiment's runs, from its row or, for a row indexed before rows held them, from its copy.
async function rowRuns(store,row,signal){
 if(Array.isArray(row.runs))return row.runs;
 const source=await store.source(row.id,{pending:true});
 if(!source?.visible||source.target!=='website'||source.revision!==row.revision)return [];
 return websiteSearchFields(parseFragment(await store.readText(source.html,{signal}))).runs;
}
export {readFeedSource};

const fields=['search','searchField','filter','dateFrom','dateTo','dateKnowledge','recordType','typeLabel','status','tagMode','sort','projectId','notebookId','tags','locale'];
const defaults=libraryQuery();
// Criteria from a caller are checked strictly. Stored criteria may hold keys of a later version:
// those are kept where they are stored and not used here.
export function normalizeFeedCriteria(criteria={},{stored=false}={}){
 if(!criteria||typeof criteria!=='object'||Array.isArray(criteria)||!stored&&Object.keys(criteria).some(key=>!fields.includes(key)))throw new AppError('INVALID');
 const q=libraryQuery(criteria),normalized={};
 for(const key of fields){
  const value=key==='search'?criteria.search?.trim():q[key];
  if(Array.isArray(value)){if(value.length)normalized[key]=value;}
  else if(value!=null&&value!==''&&value!==defaults[key])normalized[key]=value;
 }
 return normalized;
}
function member(row,q){
 if(!row||!matchesQuery(row,q))return null;
 const result={id:row.id,revision:row.revision};
 if(q.sort.startsWith('title')||q.sort==='relevance')result.title=row.title;
 if(q.sort.startsWith('date')){result.dateFrom=row.dateFrom;result.dateTo=row.dateTo;}
 if(q.sort==='relevance')result.rank=libraryMatchRank(row,q);
 return result;
}
export function compareFeedMembers(a,b,criteria={}){
 return compareLibraryRows(a,b,criteria.sort??'default',criteria.locale??'en');
}
// A list's options (src/website-options.js) narrow it further: by record types, and by leaving out
// the runs that a shared experiment shows with it.
// A refresh lists a list again while the copies it was called for are still being written: `sources`
// are those copies, read from what they are becoming instead of from the library.
// reading: only counting the members (a page's number of records, src/website-record-counts.js),
// which works inside a preview or an export: no writer is held, and a library change during the
// scan is still refused by the stamp check.
export function enumerateFeedMembers(store,criteria,{signal,admittedRows,options=null,sources=null,reading=false}={}){
 if(reading&&admittedRows)throw new AppError('INVALID');
 const q=libraryQuery(normalizeFeedCriteria(criteria,{stored:true}));
 return store.scope(async scope=>{
  const stamp=await libraryStamp(store),updating=new Map([...(sources??[])].map(source=>[source.id,source]));
  const pending=updating.size?new Set([...stamp.pending].filter(id=>!updating.has(id))):stamp.pending;
  if(await siteHasPendingSources(store,{sources:[],feeds:[{criteria,members:[]}]},pending))throw new AppError('WEBSITE_SOURCES_UPDATING');
  const updated=new Map();
  for(const source of updating.values())updated.set(source.id,source.visible&&source.target==='website'?source.feedRow??await indexedWebsiteRow(store,source,{signal}):null);
  const writer=admittedRows&&researchId(stamp.generation)?store.writerToken():null,result=[],runs=new Set(),keys=new Map();let prefix,overlay;
  for await(const row of scanEligibleWebsiteRows(store,scope,stamp,{signal})){
   operationAdvance(1,'feedScan');
   signal?.throwIfAborted();
   if(prefix!==row.id.slice(0,2)){prefix=row.id.slice(0,2);overlay=await feedRowShard(store,prefix,signal);}
   const live=overlay[row.id],current=live?.baseRevision===row.revision;
   if(current&&live.row!==null&&(live.row?.id!==row.id||typeof live.row.revision!=='string'||!/^[a-f0-9]{64}$/.test(live.row.revision)||typeof live.row.title!=='string'))throw new AppError('FORMAT');
   const effective=updated.has(row.id)?updated.get(row.id):current?live.row&&{...row,...live.row}:row;updated.delete(row.id);
   if(options?.withoutRuns&&effective)for(const run of await rowRuns(store,effective,signal))runs.add(run);
   const selected=options&&effective&&!admitsType(options,effective)?null:member(effective,q);
   if(!selected)continue;
   result.push(selected);if(options?.withoutRuns&&effective.workspaceId&&effective.recordId)keys.set(selected,effective.workspaceId+'_'+effective.recordId);
   // The site writer owns the scan and render under one fence snapshot. Carry
   // only the base projection. The renderer must still check both source heads
   // before it can distinguish a current row from a replayed index or tombstone.
   if(writer&&(!live||current))admittedRows.set(selected,{writer,base:feedTemplateMetadata(row)});
  }
  // Copies that become visible with this refresh are not in the library yet.
  for(const row of updated.values()){
   if(!row)continue;if(options?.withoutRuns)for(const run of await rowRuns(store,row,signal))runs.add(run);
   const selected=options&&!admitsType(options,row)?null:member(row,q);
   if(selected){result.push(selected);if(options?.withoutRuns&&row.workspaceId&&row.recordId)keys.set(selected,row.workspaceId+'_'+row.recordId);}
  }
  await checkLibraryStamp(store,stamp);
  const kept=options?.withoutRuns?result.filter(row=>!runs.has(keys.get(row))):result;
  return kept.sort((a,b)=>compareLibraryRows(a,b,q.sort,q.locale));
 },{write:!reading,signal});
}
// A list that leaves out runs depends on other records too, so its caller enumerates it again.
export async function feedMemberForSource(store,criteria,source,{signal,options=null}={}){
 if(!source?.visible||source.target!=='website')return null;
 const row=source.feedRow??await indexedWebsiteRow(store,source,{signal});
 if(options&&row&&!admitsType(options,row))return null;
 return member(row,libraryQuery(normalizeFeedCriteria(criteria,{stored:true})));
}
