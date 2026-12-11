import {AppError} from './errors.js';
import {RECORD_TYPES} from './web/record-types.js';

// The website's own options that earlier versions do not know: kept in one object of the site
// manifest, `options`, which earlier versions read past and keep through every edit. Each entry is
// keyed by something those versions keep too: a list by its id, a page by its lasting identity, a
// forward by its old address.
//
// Stored options are read tolerantly: each known value is checked on its own, and one that does not
// check out is left unused without failing its list, page or website. Values this version does not
// know are kept when an entry is written again. Input from callers is checked strictly.
const object=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const builtIn=new Set(RECORD_TYPES.map(type=>type.id));
const invalid=field=>{throw new AppError('INVALID',[{field}]);};

// What a list card can show besides the record's title, in the order the card shows them.
export const optionCardFields=Object.freeze(['date','type','status','outcome','runs','excerpt']);
// A record type is a built-in type or a lab book's own type, named by its label.
const typeEntry=value=>object(value)&&(Object.keys(value).length===1)&&(typeof value.recordType==='string'&&builtIn.has(value.recordType)||typeof value.typeLabel==='string'&&Boolean(value.typeLabel.trim())&&value.typeLabel.length<=160);
const typeList=value=>Array.isArray(value)&&value.length<=40&&value.every(typeEntry)&&new Set(value.map(typeKey)).size===value.length;
export const typeKey=entry=>entry.recordType?'type:'+entry.recordType:'label:'+entry.typeLabel.trim();
const cardList=value=>Array.isArray(value)&&value.length<=optionCardFields.length&&value.every(field=>optionCardFields.includes(field))&&new Set(value).size===value.length;

function section(manifest,name){const options=object(manifest?.options)?manifest.options:{};return object(options[name])?options[name]:{};}

// A list's options as stored: the record types it includes (any of them) or leaves out, whether it
// leaves out runs shown with their experiment, its card fields and its own design.
export function feedOptions(manifest,feedId){
 const entry=section(manifest,'feeds')[feedId];if(!object(entry))return {include:[],exclude:[],withoutRuns:false,cardFields:null,itemHTML:null};
 return {
  include:typeList(entry.include)?entry.include:[],
  exclude:typeList(entry.exclude)?entry.exclude:[],
  withoutRuns:entry.withoutRuns===true,
  cardFields:cardList(entry.cardFields)?entry.cardFields:null,
  itemHTML:typeof entry.itemHTML==='string'&&entry.itemHTML.length<=64*1024?entry.itemHTML:null
 };
}
// A list's options given by a caller; null when none were given.
export function checkedFeedOptions({include,exclude,withoutRuns}){
 if(include!==undefined&&!typeList(include))invalid('include');
 if(exclude!==undefined&&!typeList(exclude))invalid('exclude');
 if(withoutRuns!==undefined&&typeof withoutRuns!=='boolean')invalid('withoutRuns');
 const included=new Set((include??[]).map(typeKey));if((exclude??[]).some(entry=>included.has(typeKey(entry))))invalid('exclude');
 return {include:include??[],exclude:exclude??[],withoutRuns:withoutRuns===true};
}
export const admitsType=(options,row)=>{
 const matches=entry=>entry.recordType?row.recordType===entry.recordType:row.typeLabel===entry.typeLabel.trim();
 return (!options.include.length||options.include.some(matches))&&!options.exclude.some(matches);
};
export const usesRuns=options=>options.withoutRuns;

// The manifest with one entry of a section replaced (null removes it). The values this version does
// not know stay in the entry; empty known values are left out.
function withEntry(manifest,name,key,known){
 const options=object(manifest.options)?manifest.options:{},entries={...section(manifest,name)};
 const kept=Object.fromEntries(Object.entries(object(entries[key])?entries[key]:{}).filter(([field])=>!Object.hasOwn(known??{},field)));
 const given=Object.fromEntries(Object.entries(known??{}).filter(([,value])=>value!==null&&value!==undefined&&value!==false&&!(Array.isArray(value)&&!value.length)));
 const entry=known===null?{}:{...kept,...given};
 if(Object.keys(entry).length)entries[key]=entry;else delete entries[key];
 const next={...options,[name]:entries};if(!Object.keys(entries).length)delete next[name];
 const result={...manifest,options:next};if(!Object.keys(next).length)delete result.options;
 return result;
}
export const withFeedOptions=(manifest,feedId,value)=>withEntry(manifest,'feeds',feedId,value);


// The part of its page an old address leads to: an element id on that page, such as a placed
// record's anchor. Kept with the page it was chosen on, so it applies only while the address still
// forwards to that page.
export const forwardFragmentPattern=/^[A-Za-z0-9_:.%-]{1,200}$/;
export function forwardFragment(manifest,row){
 const entry=section(manifest,'forwards')[row.from];
 return object(entry)&&entry.page===row.page&&typeof entry.fragment==='string'&&forwardFragmentPattern.test(entry.fragment)?entry.fragment:null;
}
export const withForwardFragment=(manifest,from,page,fragment)=>withEntry(manifest,'forwards',from,{page:fragment?page:null,fragment:fragment||null});
// A record's summary in this website's lists, in place of the cut start of its own summary: how the
// website presents the record, keyed by its website copy (src/website-listing-summaries.js).
export const listingSummaryLimit=300,maxListingSummaries=2000;
const summaryText=value=>typeof value==='string'&&Boolean(value.trim())&&value.length<=listingSummaryLimit;
export function listingSummaries(manifest){
 const summaries=new Map();
 for(const [sourceId,entry] of Object.entries(section(manifest,'listings')))if(/^[a-f0-9]{64}$/.test(sourceId)&&object(entry)&&summaryText(entry.summary))summaries.set(sourceId,entry.summary.trim());
 return summaries;
}
export const withListingSummary=(manifest,sourceId,summary)=>withEntry(manifest,'listings',sourceId,{summary:summary||null});
export const listingEntries=manifest=>Object.keys(section(manifest,'listings')).length;

// The experiments a page shows with their runs: each one's shared runs follow it on the page, and a
// run shared later joins them (src/website-file-store.js). Keyed by the page's lasting identity.
const sourceKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export function pageRunExperiments(manifest,pageIdentity){
 const entry=section(manifest,'runs')[pageIdentity];
 return object(entry)&&Array.isArray(entry.experiments)?entry.experiments.filter(sourceKey):[];
}
export const withPageRunExperiments=(manifest,pageIdentity,experiments)=>withEntry(manifest,'runs',pageIdentity,{experiments:[...new Set(experiments)]});

// Entries whose list, page or forward is gone are dropped when this version saves the website, and so
// are experiments no longer placed on their page. Sections this version does not know are kept as they are.
// pageIdentity gives a page's lasting identity.
export function prunedWebsiteOptions(manifest,pageIdentity){
 if(manifest.options===undefined)return manifest;
 if(!object(manifest.options)){const {options,...rest}=manifest;return rest;}
 const pages=new Map(manifest.pages.map(page=>[pageIdentity(page),page]));
 const live={feeds:new Set((manifest.feeds??[]).map(feed=>feed.id)),runs:new Set(pages.keys()),forwards:new Set((manifest.forwards??[]).map(row=>row.from))};
 const options={...manifest.options};
 for(const [name,keys] of Object.entries(live)){
  if(options[name]===undefined)continue;
  if(!object(options[name])){delete options[name];continue;}
  const entries=Object.fromEntries(Object.entries(options[name]).filter(([key])=>keys.has(key)));
  if(Object.keys(entries).length)options[name]=entries;else delete options[name];
 }
 let result={...manifest,options};if(!Object.keys(options).length)delete result.options;
 for(const [key,page] of pages){
  const experiments=pageRunExperiments(result,key);if(!experiments.length)continue;
  const placed=experiments.filter(id=>page.placements.some(row=>row.id===id));
  if(placed.length!==experiments.length)result=withPageRunExperiments(result,key,placed);
 }
 return result;
}
