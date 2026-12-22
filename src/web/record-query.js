import {compareKey,compareTitles} from './query-order.js';
import {calendarDate,dateInRange,dateKnowledge,compareRecordDates} from './record-date.js';
import {matchesRecordType} from './record-model.js';
import {proseText,proseReferences} from './prose-model.js';
import {STATUSES} from './record-types.js';
import {BOOK_JOURNEYS,readingJourney} from './book-journeys.js';
import {researchCardSources} from './research-card-items.js';
import {attemptReferences,attemptSearchText} from './attempt-model.js';
import {parseRecordTagList} from './record-tags-model.js';

const text=(value,max=512)=>typeof value==='string'?value.slice(0,max):'';
export function recordBrowse(value={}) {
 value=value&&typeof value==='object'?value:{};
 return {...(value.journey&&value.journey!=='all'?{journey:BOOK_JOURNEYS.includes(value.journey)?value.journey:'all'}:{}),dateKnowledge:['known','estimated','unknown'].includes(value.dateKnowledge)?value.dateKnowledge:'all',tags:text(value.tags),tagMode:value.tagMode==='any'?'any':'all',from:text(value.from,10),to:text(value.to,10),domain:text(value.domain,80)||'all',status:STATUSES.includes(value.status)?value.status:'all',outcome:text(value.outcome,500),sort:['date-asc','title'].includes(value.sort)?value.sort:'date-desc'};
}
export const browseTags=value=>[...new Set(parseRecordTagList(value.tags))];
export const browseActive=value=>[value.journey&&value.journey!=='all',value.dateKnowledge!=='all',value.tags.trim(),value.from,value.to,value.domain!=='all',value.status!=='all',value.outcome.trim(),value.sort!=='date-desc'].filter(Boolean).length;
export function browseIssue(value) {
 if(value.dateKnowledge==='unknown'&&(value.from||value.to))return 'unknownDateRange';
 if([value.from,value.to].some(s=>s&&!calendarDate(s)))return 'invalidRecordDate';
 return value.from&&value.to&&value.from>value.to?'reversedDateRange':'';
}
// A search that looks like a record ID, whole or its first eight characters or more, also finds the record
// with that ID. IDs are matched from their start, so an ordinary word never matches part of an ID.
export const recordIdSearch=needle=>/^[0-9a-f]{8}[0-9a-f-]{0,28}$/.test(needle)?needle:null;
// Shared semantics for local previews and encrypted catalogue queries.
export const recordSearchText=e=>[e.title,proseText(e.body),e.outcome??'',...e.tags,...e.sections.flatMap(s=>[s.title,proseText(s.body)]),...e.contributors.flatMap(c=>[c.name,c.role]),e.template?.label??'',...Object.values(e.template?.values??{}).filter(value=>!Array.isArray(value)),...(e.attempt?[attemptSearchText(e.attempt)]:[]),...(e.results?.statements??[]).flatMap(s=>[s.title,s.text,s.limitations])].join(' ').toLocaleLowerCase();
export function recordQueryMatcher({notebook='all',filter='all',search='',browse={},relatedTo=null,referenceNamespaces=null}={}) {
 const b=recordBrowse(browse),tags=browseTags(b),needle=search.trim().toLocaleLowerCase(),outcome=b.outcome.trim().toLocaleLowerCase(),idSearch=recordIdSearch(needle);
 return e=>{
  if(browseIssue(b))return false;
  if(b.journey&&b.journey!=='all'&&readingJourney(e)!==b.journey)return false;
  if(relatedTo&&!(e.referenceTargets??recordReferenceTargets(e)).some(t=>(referenceNamespaces??[relatedTo.workspaceId]).includes(t.workspaceId)&&t.id===relatedTo.id))return false;
  if(notebook!=='all'&&e.notebookId!==notebook||!matchesRecordType(e,filter))return false;
  if(b.domain!=='all'&&(e.template?.profileId??'general')!==b.domain||b.status!=='all'&&e.status!==b.status)return false;
  // An outcome is the record's own words, such as passed, failed or partial.
  if(outcome&&!(e.outcome??'').toLocaleLowerCase().includes(outcome))return false;
  if(b.dateKnowledge!=='all'&&dateKnowledge(e.occurredOn)!==b.dateKnowledge||!dateInRange(e.occurredOn,b.from,b.to))return false;
  if(tags.length){const recordTags=new Set(e.tags);if(!(b.tagMode==='any'?tags.some(t=>recordTags.has(t)):tags.every(t=>recordTags.has(t))))return false;}
  return !needle||(e.searchText??recordSearchText(e)).includes(needle)||Boolean(idSearch&&e.id?.startsWith(idSearch));
 };
}
export function recordQueryOrder(browse={}){
 const b=recordBrowse(browse);
 return (a,c)=>(b.sort==='title'?compareTitles(a.title,c.title):compareRecordDates(a,c,{descending:b.sort==='date-desc'}))||compareKey(a.id,c.id);
}
export function recordReferenceTargets(record){
 const mentions=[record.body,...(record.sections??[]).map(s=>s.body)].flatMap(proseReferences).map(target=>({type:'Mentioned in text',target}));
 // A list of records in the record's type links each listed record under the list's label.
 const lists=(record.template?.fields??[]).filter(field=>field.type==='records').flatMap(field=>(Array.isArray(record.template.values?.[field.key])?record.template.values[field.key]:[]).map(target=>({type:field.label,target})));
 const references=[...(record.relations??[]),...mentions,...attemptReferences(record.attempt).map(target=>({type:target.label,target})),...lists].filter(l=>l.target.kind==='record').map(l=>({workspaceId:l.target.workspaceId,id:l.target.id,type:l.type,...(l.target.revision?{revision:l.target.revision}:{})}));
 return [...new Map(references.map(value=>[JSON.stringify(value),value])).values()];
}
// A derived search document, never an editable record or publication input.
export function recordQueryDocument(record){
 const {id,notebookId,type,title,occurredOn,status,outcome,share,tags,template}=record;
 return {id,notebookId,type,title,occurredOn,status,...(outcome!==undefined?{outcome}:{}),share,tags,
  ...(template?{template:{id:template.id,label:template.label,profileId:template.profileId}}:{}),referenceTargets:recordReferenceTargets(record),cardSources:researchCardSources(record),searchText:recordSearchText(record)};
}
