import {AppError} from './errors.js';
import {RECORD_TYPES} from './web/record-types.js';
import {scriptOrigin,scriptOriginLimit} from './web/website-outgoing.js';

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

// The website's cookie notice (src/website-cookie-check.js): where it shows (a banner at the
// bottom or top, a corner box, a pop-up window, or none), whether each page's footer has a line
// about it and whether its page is a page of the website, the page that holds its text (by its
// lasting identity) and the kinds of cookies found the last check of
// the published website. Kept under one entry, "notice".
export const cookieNoticePlaceNames=Object.freeze(['bottom','top','corner','popup','none']);
const cookieKinds=['necessary','preferences','statistics','marketing'];
const kindList=value=>Array.isArray(value)&&value.length<=4&&value.every(kind=>cookieKinds.includes(kind))&&new Set(value).size===value.length;
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
const liveItem=value=>object(value)&&typeof value.name==='string'&&value.name.length<=200&&['cookie','local','session','indexedDB'].includes(value.kind)&&typeof value.host==='string'&&value.host.length<=255&&(value.category===null||cookieKinds.includes(value.category))&&(value.lifetime===undefined||typeof value.lifetime==='string'&&value.lifetime.length<=40);
const liveCheck=value=>object(value)&&day(value.checkedOn)&&typeof value.address==='string'&&value.address.length<=2000&&Array.isArray(value.items)&&value.items.length<=200&&value.items.every(liveItem)&&Array.isArray(value.pages)&&value.pages.length<=50&&value.pages.every(page=>typeof page==='string'&&page.length<=2000);
export function cookieNoticeSettings(manifest){
 const entry=section(manifest,'cookies').notice;
 if(!object(entry)||typeof entry.page!=='string'||!/^[a-f0-9]{64}$/.test(entry.page))return null;
 return {
  page:entry.page,
  notice:cookieNoticePlaceNames.includes(entry.notice)?entry.notice:'bottom',
  footer:entry.footer===true,
  ownPage:entry.ownPage===true,
  kinds:kindList(entry.kinds)?entry.kinds:[],
  writtenOn:day(entry.writtenOn)?entry.writtenOn:null
 };
}
// The last check of the published website, kept apart from the notice: a check can come first.
export function cookieLiveCheck(manifest){const live=section(manifest,'cookies').live;return liveCheck(live)?live:null;}
export function withCookieLiveCheck(manifest,live){
 if(!liveCheck(live))invalid('live');
 const options=object(manifest.options)?manifest.options:{};
 return {...manifest,options:{...options,cookies:{...section(manifest,'cookies'),live}}};
}
// The cookie notice's settings given by a caller, checked strictly; null removes the notice.
export function withCookieNotice(manifest,value){
 if(value===null)return withEntry(manifest,'cookies','notice',null);
 const {page,notice,footer,ownPage,kinds,writtenOn}=value??{};
 if(typeof page!=='string'||!/^[a-f0-9]{64}$/.test(page))invalid('page');
 if(!cookieNoticePlaceNames.includes(notice))invalid('notice');
 if(typeof footer!=='boolean')invalid('footer');
 if(typeof ownPage!=='boolean')invalid('ownPage');
 if(!kindList(kinds))invalid('kinds');
 if(writtenOn!==null&&!day(writtenOn))invalid('writtenOn');
 // Each value is written, false and empty ones too, so an earlier choice never survives a later one.
 const options=object(manifest.options)?manifest.options:{},entries={...section(manifest,'cookies')};
 const kept=object(entries.notice)?Object.fromEntries(Object.entries(entries.notice).filter(([field])=>!['page','notice','footer','ownPage','kinds','writtenOn'].includes(field))):{};
 entries.notice={...kept,page,notice,footer,ownPage,kinds,...(writtenOn?{writtenOn}:{})};
 return {...manifest,options:{...options,cookies:entries}};
}

// The website's own scripts (the Website scripts module, src/website-scripts.js): whether its
// Scripts switch is on and the https origins its pages may load scripts from. Off for every
// website until its author turns it on. Read tolerantly: an origin that does not check out is left
// unused, and values this version does not know stay in the entry.
const listedOrigins=value=>Array.isArray(value)?[...new Set(value.map(scriptOrigin).filter(Boolean))].slice(0,scriptOriginLimit):[];
export function scriptSettings(manifest){
 const entry=section(manifest,'scripts');
 return {enabled:entry.enabled===true,origins:listedOrigins(entry.origins)};
}
// The Scripts settings given by a caller, checked strictly. The listed origins are kept while the
// switch is off, and apply again when it is turned on.
export function withScriptSettings(manifest,{enabled,origins}={}){
 if(typeof enabled!=='boolean')invalid('enabled');
 if(!Array.isArray(origins)||origins.length>scriptOriginLimit||origins.some(origin=>scriptOrigin(origin)===null))invalid('origins');
 const checked=[...new Set(origins.map(scriptOrigin))];
 const options=object(manifest.options)?manifest.options:{},entry=section(manifest,'scripts');
 const kept=Object.fromEntries(Object.entries(entry).filter(([field])=>!['enabled','origins'].includes(field)));
 const next={...kept,...(enabled?{enabled:true}:{}),...(checked.length?{origins:checked}:{})};
 const result={...manifest,options:{...options,scripts:next}};
 if(!Object.keys(next).length){delete result.options.scripts;if(!Object.keys(result.options).length)delete result.options;}
 return result;
}

// The website's Cloudflare settings (src/cloudflare/website-cloudflare.js): the zone its addresses
// belong to (null: the zone of its public address), whether a publication clears Cloudflare's cache
// of the files it changed, and the Web Analytics site its visitors are counted in. Read tolerantly:
// a value that does not check out is left unused, and values this version does not know stay.
const zoneName=value=>typeof value==='string'&&value.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(value);
const siteTag=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
export function cloudflareSettings(manifest){
 const entry=section(manifest,'cloudflare');
 return {zone:zoneName(entry.zone)?entry.zone:null,purgeAfterPublish:entry.purgeAfterPublish===true,analyticsSite:siteTag(entry.analyticsSite)?entry.analyticsSite:null};
}
// The Cloudflare settings given by a caller, checked strictly.
export function withCloudflareSettings(manifest,{zone,purgeAfterPublish,analyticsSite}={}){
 if(zone!==null&&!zoneName(zone))invalid('zone');
 if(typeof purgeAfterPublish!=='boolean')invalid('purgeAfterPublish');
 if(analyticsSite!==null&&!siteTag(analyticsSite))invalid('analyticsSite');
 const options=object(manifest.options)?manifest.options:{},entry=section(manifest,'cloudflare');
 const kept=Object.fromEntries(Object.entries(entry).filter(([field])=>!['zone','purgeAfterPublish','analyticsSite'].includes(field)));
 const next={...kept,...(zone?{zone}:{}),...(purgeAfterPublish?{purgeAfterPublish:true}:{}),...(analyticsSite?{analyticsSite}:{})};
 const result={...manifest,options:{...options,cloudflare:next}};
 if(!Object.keys(next).length){delete result.options.cloudflare;if(!Object.keys(result.options).length)delete result.options;}
 return result;
}

// Page security (src/website-page-security.js): whether each published page carries a policy that
// lets it load only what it uses. On for websites made from this version on; off for earlier
// websites until their author turns it on. Read tolerantly: anything but true is off.
export function pageSecuritySettings(manifest){return {enabled:section(manifest,'pageSecurity').enabled===true};}
export function withPageSecurity(manifest,{enabled}={}){
 if(typeof enabled!=='boolean')invalid('enabled');
 const options=object(manifest.options)?manifest.options:{},entry=section(manifest,'pageSecurity');
 const kept=Object.fromEntries(Object.entries(entry).filter(([field])=>field!=='enabled'));
 // Off is written too, so a website made with it on keeps the author's later choice.
 return {...manifest,options:{...options,pageSecurity:{...kept,enabled}}};
}
// Whether the website names Cloudflare settings: its pages may then load Cloudflare's visitor counting.
export function cloudflareLinked(manifest){const value=cloudflareSettings(manifest);return Boolean(value.zone||value.purgeAfterPublish||value.analyticsSite);}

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
 // A cookie notice whose page is gone has no text left to show.
 const notice=section(result,'cookies').notice;
 if(object(notice)&&!pages.has(notice.page))result=withEntry(result,'cookies','notice',null);
 return result;
}
