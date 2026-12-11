import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {listingEntries,listingSummaries,listingSummaryLimit,maxListingSummaries,withListingSummary} from './website-options.js';
import {renderFeedsHolding} from './website-dynamic-feeds.js';

// A record's summary in a website's lists: a short text the website shows for the record in its
// lists (card excerpt, a design's excerpt field, the list's search) in place of the cut start of the
// record's own summary. It is the website's own presentation of the record, kept in the website's
// options by the record's website copy, so no record or workspace format changes.
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function checked(siteId,sourceId){if(!researchId(siteId)||!hex(sourceId))throw new AppError('INVALID');}

export function readListingSummary(store,siteId,{sourceId,signal}={}){
 checked(siteId,sourceId);
 return store.scope(async()=>{
  const manifest=await store.current(siteId);signal?.throwIfAborted();
  return {revision:manifest.revision,sourceId,summary:listingSummaries(manifest).get(sourceId)??'',limit:listingSummaryLimit};
 },{signal});
}
// An empty summary removes it. The lists that hold the record draw again; the page given is returned
// as the editor shows it.
export function saveListingSummary(store,siteId,{expectedRevision,path='index.html',sourceId,summary,signal}={}){
 checked(siteId,sourceId);
 if(!hex(expectedRevision)||typeof summary!=='string')throw new AppError('INVALID');
 summary=summary.replace(/\s+/g,' ').trim();
 if(summary.length>listingSummaryLimit)throw new AppError('INVALID',[{field:'summary'}]);
 return store.scope(async()=>{
  let manifest=await store.current(siteId,expectedRevision);
  const known=listingSummaries(manifest).has(sourceId);
  if(summary&&!known&&listingEntries(manifest)>=maxListingSummaries)throw new AppError('LIMIT');
  manifest=await renderFeedsHolding(store,withListingSummary(manifest,sourceId,summary),sourceId,signal);
  const saved=await store.commit(manifest,{signal});
  return {...await store.present(saved,path,{signal}),summary};
 },{write:true,signal});
}
