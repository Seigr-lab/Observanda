import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {operationStage,operationAdvance} from './operation-progress.js';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {pageStylesheet} from './website-page-style.js';
import {researchId} from './web/research-reference.js';
import {attr,descendants} from './website-migration-views.js';
import {websiteInsertionOffset} from './website-file-html.js';
import {validateWebsiteHTML,websiteFileName,withPagePolicy} from './website-file-policy.js';
import {normalizeFeedCriteria,enumerateFeedMembers,feedMemberForSource,compareFeedMembers} from './website-feed-query.js';
import {changeGroups,initialGroups} from './website-feed-groups.js';
import {feedMarker,digest,maxPageBytes,feedCSS,feedStyle,feedSection,makeFeedRenderer,priorFeedRows,pageName,feedCardFields,validCardSections,feedVisitorControls,validVisitorFields,searchableFeed,feedIndexName,LIST_SCRIPT,EMBED_SCRIPT,FEED_MARKUP_VERSION} from './website-feed-render.js';
import {PUBLIC_EMBED_SCRIPT} from './publication-embed.js';
import {PUBLIC_LISTS_SCRIPT} from './publication-lists.js';
import {continuationShell} from './website-feed-shell.js';
import {styledPageHTML} from './website-entry-styles.js';
import {compileWebsiteFeedTemplate,withoutLaterSlots} from './website-feed-template.js';
import {feedOptions,checkedFeedOptions,withFeedOptions,optionCardFields,usesRuns,listingSummaries} from './website-options.js';

const registry='.observanda/website-files/feed-sites',hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const scopeFile=id=>registry+'/'+id+'.json';
const bucket=criteria=>criteria.notebookId?'book-'+criteria.notebookId:criteria.projectId?'project-'+criteria.projectId:'all';
const buckets=site=>new Set((site?.feeds??[]).map(feed=>bucket(feed.criteria)));
const bucketDir=key=>registry+'/scopes/'+key;
// A list as callers see it: its stored definition with its own options (src/website-options.js).
function publicDefinition(feed,manifest){
 const {id,path,heading,criteria,layout,template,pageSize,cardSections,visitorControls,visitorFields}=feed,{cardFields,itemHTML}=drawnFeed(manifest,feed),settings=feedOptions(manifest,id);
 return {id,path,heading,criteria,layout,template,...(settings.include.length?{include:settings.include}:{}),...(settings.exclude.length?{exclude:settings.exclude}:{}),...(settings.withoutRuns?{withoutRuns:true}:{}),...(template==='custom'?{itemHTML}:{}),...(template==='card'&&cardFields?.length?{cardFields}:{}),...(template==='gallery'&&cardSections?.length?{cardSections}:{}),...(visitorControls?.length?{visitorControls}:{}),...(visitorFields?.length?{visitorFields}:{}),pageSize,total:feed.members.length,pages:feed.groups.length,...(feed.unavailable?{unavailable:feed.unavailable}:{})};
}
function sitePage(manifest,path){
 websiteFileName(path);const page=manifest.pages.find(p=>p.path===path);if(!page)throw new AppError('NOT_FOUND');return page;
}
function selectedFeed(manifest,id,path){
 if(!researchId(id))throw new AppError('INVALID');const feed=manifest.feeds?.find(f=>f.id===id&&f.path===path);
 if(!feed)throw new AppError('NOT_FOUND');return feed;
}
// The list as an earlier version reads it, with what it can draw; the rest of what the caller chose
// is kept in the website's options, which that version keeps without reading.
export function drawnFeed(manifest,feed){
 const settings=feedOptions(manifest,feed.id),listings=listingSummaries(manifest);
 return {...feed,...(listings.size?{listings}:{}),...(feed.template==='card'&&settings.cardFields?{cardFields:settings.cardFields}:{}),...(feed.template==='custom'&&settings.itemHTML?{itemHTML:settings.itemHTML}:{})};
}
// A list without options keeps no pin; summaries count only for the records it holds.
const drawingPin=(manifest,feed)=>{
 const {cardFields,itemHTML}=feedOptions(manifest,feed.id),summaries=listingSummaries(manifest);
 const listed=summaries.size?(feed.members??[]).flatMap(member=>summaries.has(member.id)?[[member.id,summaries.get(member.id)]]:[]):[];
 return cardFields||itemHTML||listed.length?digest(JSON.stringify(listed.length?[cardFields,itemHTML,listed]:[cardFields,itemHTML])):null;
};
function feedDefinition(options,id){
 const {path,heading,criteria={},template='full',layout='list',pageSize=12,itemHTML,cardFields=[],cardSections=[],visitorControls=[],visitorFields=[]}=options;
 const settings=checkedFeedOptions(options);
 if(!validVisitorFields(visitorFields))throw new AppError('INVALID');
 // A gallery's pop-up window may also show chosen sections of each record, named by their titles.
 if(!validCardSections(cardSections)||cardSections.length&&template!=='gallery')throw new AppError('INVALID');
 if(!Array.isArray(visitorControls)||visitorControls.some(value=>!feedVisitorControls.includes(value))||new Set(visitorControls).size!==visitorControls.length)throw new AppError('INVALID');
 // A card shows its title and, chosen visually, the date, type, status, outcome, number of runs and a short excerpt.
 if(!Array.isArray(cardFields)||cardFields.some(field=>!optionCardFields.includes(field))||new Set(cardFields).size!==cardFields.length||cardFields.length&&template!=='card')throw new AppError('INVALID');
 if(typeof heading!=='string'||!heading.trim()||heading.length>200||!['full','card','custom','gallery'].includes(template)||!['list','grid'].includes(layout)||template==='gallery'&&layout!=='grid'||!Number.isInteger(pageSize)||pageSize<1||pageSize>100)throw new AppError('INVALID');
 if(template!=='custom'&&itemHTML!==undefined&&itemHTML!==null&&itemHTML!=='')throw new AppError('INVALID');
 if(template==='custom')compileWebsiteFeedTemplate(itemHTML);
 // One record type chosen alone stays in the criteria, which every version reads.
 let chosen=normalizeFeedCriteria(criteria);
 if(settings.include.length&&(chosen.recordType||chosen.typeLabel))throw new AppError('INVALID',[{field:'include'}]);
 if(settings.include.length===1){chosen=normalizeFeedCriteria({...criteria,...settings.include[0]});settings.include=[];}
 const ordered=optionCardFields.filter(field=>cardFields.includes(field)),earlier=feedCardFields.filter(field=>ordered.includes(field)),later=template==='custom'?withoutLaterSlots(itemHTML):itemHTML;
 settings.cardFields=ordered.some(field=>!feedCardFields.includes(field))?ordered:null;
 settings.itemHTML=template==='custom'&&later!==itemHTML?itemHTML:null;
 return {settings,feed:{id,path,heading:heading.trim(),criteria:chosen,layout,template,...(template==='custom'?{itemHTML:later}:{}),...(earlier.length?{cardFields:earlier}:{}),...(cardSections.length?{cardSections:cardSections.map(title=>title.trim())}:{}),...(visitorControls.length?{visitorControls:feedVisitorControls.filter(value=>visitorControls.includes(value))}:{}),...(visitorFields.length?{visitorFields:visitorFields.map(({field,label,split})=>({field:field.trim(),label:label.trim(),...(split?{split:true}:{})}))}:{}),pageSize}};
}
function hostSlot(html,id,existing,position){
 const doc=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(doc)];
 const slots=nodes.filter(n=>attr(n,feedMarker)===id);
 if(slots.length!==Number(existing)||slots[0]&&!slots[0].sourceCodeLocation?.endTag)throw new AppError('FORMAT');
 const loc=slots[0]?.sourceCodeLocation;
 if(loc)for(let parent=slots[0].parentNode;parent;parent=parent.parentNode){
  if(['nav','header','footer','template'].includes(parent.tagName)||parent.attrs?.some(a=>a.name===feedMarker||a.name.startsWith('data-observanda-')||a.name==='data-website-instance'||a.name==='hidden'))throw new AppError('CONFLICT');
 }
 const start=loc?.startOffset??0,end=loc?.endOffset??0,shell=html.slice(0,start)+html.slice(end);
 let at=position===undefined&&loc?start:websiteInsertionOffset(doc,position??'end');
 if(at>start&&at<end)throw new AppError('INVALID');if(at>=end)at-=end-start;
 const language=attr(nodes.find(n=>n.tagName==='html')??{},'lang')||'en';
 return {shell,at,language,old:html.slice(start,end),insert:block=>shell.slice(0,at)+block+shell.slice(at)};
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function joinOwnedFile(files,descriptor){
 const former=files.get(descriptor.name);
 if(former&&!former.feedAsset||former&&former.sha256!==descriptor.sha256)throw new AppError('CONFLICT');
 if(!former||former.draft&&!descriptor.draft)files.set(descriptor.name,descriptor);
}
// Rebuild only the feed-owned public file membership from the sealed groups.
// Individual source blobs retain their own encrypted paths and content hashes.
export function retainWebsiteFeedAssets(manifest){
 const feeds=manifest.feeds??[];
 if(!feeds.length&&!manifest.files.some(f=>f.feedAsset))return manifest;
 const files=new Map(manifest.files.filter(f=>!f.feedAsset).map(f=>[f.name,f]));
 const pages=new Map(manifest.pages.map(p=>[p.path,p]));
 for(const feed of feeds){
  const page=pages.get(feed.path);if(!page)throw new AppError('FORMAT');
  for(const group of feed.groups)for(const asset of group.assets)joinOwnedFile(files,{...asset,...(page.draft?{draft:true}:{})});
 }
 return {...manifest,files:[...files.values()]};
}
export function websiteFeedPages(manifest){
 return (manifest.feeds??[]).flatMap(feed=>{
  const draft=manifest.pages.find(p=>p.path===feed.path)?.draft;
  return feed.groups.slice(1).map(group=>({path:pageName(feed,group.key),title:feed.heading,ownerPage:feed.path,...(draft?{draft:true}:{})}));
 });
}
export function validateFeedFiles(manifest,files){
 if(manifest.feeds===undefined)return;
 if(!Array.isArray(manifest.feeds))throw new AppError('FORMAT');
 const ids=new Set(),authored=new Set(manifest.pages.map(p=>p.path));
 for(const feed of manifest.feeds){
  if(!feed||!researchId(feed.id)||ids.has(feed.id)||!authored.has(feed.path)||!Array.isArray(feed.members)||!Array.isArray(feed.groups)||feed.groups[0]?.key!=='host')throw new AppError('FORMAT');
  ids.add(feed.id);const keys=new Set(),members=new Set();let index=0;
  for(const group of feed.groups){
   if(!group||keys.has(group.key)||group.key!=='host'&&(!researchId(group.key)||files.get(pageName(feed,group.key))?.feedPage!==feed.id)||!Array.isArray(group.ids)||!Array.isArray(group.assets)||!hex(group.stamp))throw new AppError('FORMAT');
   keys.add(group.key);
   for(const id of group.ids){
    const row=feed.members[index++];if(!hex(id)||members.has(id)||row?.id!==id||!hex(row.revision))throw new AppError('FORMAT');
    members.add(id);
   }
  }
  if(feed.unavailable==='capacity'){
   if(feed.groups.length!==1||index||feed.groups[0].assets.length)throw new AppError('FORMAT');
   for(const row of feed.members){if(!hex(row.id)||!hex(row.revision)||members.has(row.id))throw new AppError('FORMAT');members.add(row.id);}
  }else if(feed.unavailable||index!==feed.members.length)throw new AppError('FORMAT');
 }
 // A list's public index belongs to a list visitors can search, at that list's own address.
 for(const file of files.values())if(file.feedIndex){
  const feed=manifest.feeds.find(row=>row.id===file.feedIndex);
  if(!searchableFeed(feed)||file.name!==feedIndexName(feed))throw new AppError('FORMAT');
 }
}
export function websiteFeedOccurrences(manifest,sourceId){
 const items=[];
 for(const feed of manifest.feeds??[]){
  for(const group of feed.groups){
   const ordinal=group.ids.indexOf(sourceId);if(ordinal<0)continue;
   const owner=manifest.pages.find(p=>p.path===feed.path);if(!owner)throw new AppError('FORMAT');
   items.push({feedId:feed.id,path:pageName(feed,group.key),ownerPage:feed.path,pageTitle:group.key==='host'?owner.title:feed.heading,sectionTitle:feed.heading,
    anchor:'website-feed-'+feed.id,draft:Boolean(owner.draft),kind:'feed',editable:false,ordinal,blockPath:null});break;
  }
 }
 return items;
}
export async function writeFeedSubscription(store,manifest,prior,signal){
 if(!manifest.feeds?.length)return;
 const previous=buckets(prior);
 if(!prior?.feeds?.length)await store.writeControl(scopeFile(manifest.id),{id:manifest.id},{signal});
 for(const scope of buckets(manifest))if(!previous.has(scope)){
  await store.writeControl(bucketDir(scope)+'/'+manifest.id+'.json',{id:manifest.id},{signal});
 }
}
export async function clearFeedSubscription(store,manifest,prior){
 const next=buckets(manifest);
 for(const scope of buckets(prior))if(!next.has(scope))await store.remove(bucketDir(scope)+'/'+manifest.id+'.json');
 if(!manifest.feeds?.length&&prior?.feeds?.length)await store.remove(scopeFile(manifest.id));
}
async function* subscriptions(store,owners,signal){
 const dirs=new Set([bucketDir('all')]);
 for(const owner of owners){
  if(!owner){dirs.clear();dirs.add(registry);break;}
  for(const [type,id] of [['project',owner.projectId],['book',owner.notebookId]])if(id){
   if(!researchId(id))throw new AppError('FORMAT');dirs.add(bucketDir(type+'-'+id));
  }
 }
 const sites=new Map();
 for(const directory of dirs){
  await store.scope(scope=>scope.member(store.absolute(directory+'/sentinel'),async dir=>{
   if(!dir)return;
   for await(const member of dir.entries()){
    if(member.directory)continue;const name=member.name;
    signal?.throwIfAborted();const id=name.slice(0,-5);
    if(!researchId(id)||name!==id+'.json')throw new AppError('FORMAT');
    sites.set(id,directory+'/'+name);
   }
  },{missing:true}),{signal});
 }
 for(const [id,file] of sites){
  signal?.throwIfAborted();const row=await store.control(file);if(row.id!==id)throw new AppError('FORMAT');yield id;
 }
}
function reservePath(files,name,id){
 const previous=files.get(name);if(previous&&previous.feedPage!==id)throw new AppError('CONFLICT');
}
function stylesheet(store,manifest,files,feeds,signal){
 // Other feeds can still reference their previous layout until regenerated.
 // Reclaim a generated stylesheet once every remaining feed identifies its own.
 if(feeds.every(feed=>feed.layoutAsset)){
  const used=new Set(feeds.map(feed=>feed.layoutAsset));
  for(const [name,file] of files)if(file.feedStyle&&!used.has(name))files.delete(name);
 }
 const previous=files.get(feedStyle);if(previous&&!previous.feedStyle)throw new AppError('CONFLICT');files.delete(feedStyle);
 if(!feeds.length)return;
 const draft=feeds.every(feed=>manifest.pages.find(p=>p.path===feed.path).draft);
 if(previous&&Boolean(previous.draft)===draft){files.set(feedStyle,previous);return;}
 return store.siteFile(manifest.id,feedStyle,feedCSS,{draft,signal}).then(file=>files.set(feedStyle,{...file,feedStyle:true}));
}
// The script that lets visitors search lists, present while any list offers it.
async function listScript(store,manifest,files,feeds,signal){
 const previous=files.get(LIST_SCRIPT);if(previous&&!previous.feedScript)throw new AppError('CONFLICT');
 const searchable=feeds.filter(searchableFeed);
 if(!searchable.length){files.delete(LIST_SCRIPT);return;}
 const draft=searchable.every(feed=>manifest.pages.find(p=>p.path===feed.path).draft);
 if(previous&&Boolean(previous.draft)===draft&&previous.sha256===digest(PUBLIC_LISTS_SCRIPT))return;
 files.set(LIST_SCRIPT,{...await store.siteFile(manifest.id,LIST_SCRIPT,PUBLIC_LISTS_SCRIPT,{draft,signal}),feedScript:true});
}
// The script that loads music players when a visitor asks, present while a list plays music. Other
// pages may use it for their own embeds, so it is only ever added or brought up to date here.
async function embedScript(store,manifest,files,signal){
 const kept=files.get(EMBED_SCRIPT);
 if(kept&&(await store.readText(kept,{signal})).replaceAll('\r\n','\n')===PUBLIC_EMBED_SCRIPT)return;
 files.set(EMBED_SCRIPT,await store.siteFile(manifest.id,EMBED_SCRIPT,PUBLIC_EMBED_SCRIPT,{signal}));
}
// The public index of a list visitors can search: for each item, in the list's order, the page that
// shows it and the card details the list already publishes (title, date, type, tags and excerpt).
async function readFeedIndex(store,files,old,signal){
 const file=searchableFeed(old)?files.get(feedIndexName(old)):null;if(!file?.feedIndex)return new Map();
 try{const value=JSON.parse(await store.readText(file,{signal}));return new Map(value.items.map(item=>[item.id,item]));}
 catch(error){if(error.name==='AbortError')throw error;return new Map();}
}
function indexEntry(row,href,facets){
 return {id:row.id,page:href,title:row.title??'',date:row.dateFrom??null,type:row.recordType??row.typeLabel??null,tags:Array.isArray(row.tags)?row.tags:[],text:typeof row.preview==='string'?row.preview:'',...(facets?{facets}:{})};
}
async function materialize(store,manifest,old,feed,groups,position,signal,shared,renderer){
 const page=sitePage(manifest,feed?.path??old.path),files=new Map(manifest.files.map(f=>[f.name,f]));
 const id=feed?.id??old.id,original=await store.readText(files.get(page.path),{signal}),slot=hostSlot(original,id,Boolean(old),position);
 // Other lists on the site may already offer the list script; this list adds it when it does.
 const scripts=await store.scripts(manifest.files,manifest);
 // Pages written with another layout or an earlier item markup are written again, never kept.
 const pin=feed?drawingPin(manifest,feed):null;
 const compatible=old?.layoutAsset===feedStyle&&(old.markup??1)===FEED_MARKUP_VERSION&&(old.optionsPin??null)===pin?old:null;
 const previous=new Map(compatible?.groups.map(g=>[g.key,g])??[]),rendered=[];
 const feedList=(manifest.feeds??[]).filter(f=>f.id!==id);
 let hostMarkup='',plays=false;
 if(feed){
  const drawn=drawnFeed(manifest,feed),{render}=renderer??makeFeedRenderer(drawn,Boolean(shared),manifest.id,Boolean(page.draft),shared);
  const byId=new Map(feed.members.map(m=>[m.id,m])),priorRow=priorFeedRows(store,manifest,compatible,feed,original,signal);
  const templatePin=digest(JSON.stringify([feed.heading,feed.template,drawn.itemHTML,feed.layout,feed.path,slot.language,pageStylesheet(manifest,page),page.draft,feed.unavailable,...(drawn.cardFields?.length?[drawn.cardFields]:[]),...(feed.cardSections?.length?[feed.cardSections]:[]),...(searchableFeed(feed)?[feed.visitorControls??[],feed.visitorFields??[],feed.pageSize]:[])]));
  // Items of pages left as they were keep the index entries written with them.
  const indexed=Boolean(searchableFeed(feed)&&!feed.unavailable),earlier=indexed&&compatible?await readFeedIndex(store,files,compatible,signal):new Map(),entries=new Map();
  if(indexed){scripts.add(LIST_SCRIPT);}
  scripts.add(EMBED_SCRIPT);
  let shell;
  for(let i=0;i<groups.length;i++){
   signal?.throwIfAborted();
   const group=groups[i],file=pageName(feed,group.key),prev=groups[i-1]?.key??null,next=groups[i+1]?.key??null;
   const stamp=digest(JSON.stringify([templatePin,prev,next,group.ids.map(key=>byId.get(key)?.revision)])),prior=previous.get(group.key);
   const href=path.posix.relative(path.posix.dirname(feedIndexName(feed)),file);
   if(prior?.stamp===stamp&&(!indexed||group.ids.every(key=>earlier.has(key)))){
    for(const key of indexed?group.ids:[])entries.set(key,{...earlier.get(key),page:href});
    if(i===0)hostMarkup=slot.old;rendered.push(prior);operationAdvance(group.ids.length,'feedRender');continue;
   }
   if(i>0)reservePath(files,file,id);
   const rows=[];let bytes=i===0?Buffer.byteLength(slot.shell):0;
   let split=null;
   for(const key of group.ids){
    const member=byId.get(key);if(!member)throw new AppError('FORMAT');
    const reused=!indexed||earlier.has(key)?await priorRow(member,file):null,row=reused??await render(store,member,file,signal);bytes+=Buffer.byteLength(row.html);
    if(indexed)entries.set(key,reused?{...earlier.get(key),page:href}:indexEntry(row.entry,href,row.facets));
    if(bytes>maxPageBytes){split=rows.length;break;}rows.push(row);
   }
   if(split!==null){
    if(split===0&&i!==0)throw new AppError('WEBSITE_FEED_CAPACITY');
    const overflow=group.ids.splice(split);groups.splice(i+1,0,{key:randomUUID(),ids:overflow});i--;continue;
   }
   let {markup,assets}=feedSection(feed,rows,file,prev,next,slot.language);
   if(feed.unavailable&&Buffer.byteLength(slot.insert(markup))>maxPageBytes)markup=markup.replace(/<h2>[^<]*<\/h2>/,'');
   if(i>0)shell??=continuationShell(slot.insert('<section '+feedMarker+'="'+feed.id+'"></section>'),feed,pageStylesheet(manifest,page));
   // A policy tag copied from the host page is fitted to what this page holds.
   const html=withPagePolicy(styledPageHTML(i===0?slot.insert(markup):shell.render(markup),file).html);
   if(Buffer.byteLength(html)>maxPageBytes){
    if(!group.ids.length||i>0&&group.ids.length<2)throw new AppError('WEBSITE_FEED_CAPACITY');
    const count=group.ids.length===1?0:Math.ceil(group.ids.length/2);
    groups.splice(i+1,0,{key:randomUUID(),ids:group.ids.splice(count)});i--;continue;
   }
   if(i===0)hostMarkup=markup;
   else{
    validateWebsiteHTML(html,{file,scripts});plays||=html.includes(EMBED_SCRIPT);files.set(file,{...await store.siteFile(manifest.id,file,html,{draft:page.draft,signal}),feedPage:id,feedShell:shell.stamp});
   }
   rendered.push({key:group.key,ids:group.ids,stamp,assets});
   operationAdvance(group.ids.length,'feedRender');
  }
  // The pin of what the website's options change in its drawing, so a change draws its items again.
  const {optionsPin,...stored}=feed;
  feedList.push({...stored,groups:rendered,layoutAsset:feedStyle,markup:FEED_MARKUP_VERSION,...(pin?{optionsPin:pin}:{})});
  if(indexed){
   const items=feed.members.map(member=>entries.get(member.id));if(items.some(item=>!item))throw new AppError('FORMAT');
   const text=JSON.stringify({format:1,pageSize:feed.pageSize,items});
   files.set(feedIndexName(feed),{...await store.siteFile(manifest.id,feedIndexName(feed),text,{draft:page.draft,signal}),feedIndex:feed.id});
  }else files.delete(feedIndexName(feed));
 }else if(old)files.delete(feedIndexName(old));
 const kept=new Set(rendered.map(g=>g.key));
 for(const g of old?.groups??[])if(g.key!=='host'&&!kept.has(g.key))files.delete(pageName(old,g.key));
 const html=withPagePolicy(slot.insert(hostMarkup));
 if(html!==original){
  plays||=html.includes(EMBED_SCRIPT);
  validateWebsiteHTML(html,{file:page.path,scripts});
  files.set(page.path,await store.siteFile(manifest.id,page.path,html,{signal,draft:page.draft}));
 }
 await stylesheet(store,manifest,files,feedList,signal);
 await listScript(store,manifest,files,feedList,signal);
 if(plays)await embedScript(store,manifest,files,signal);
 return {...manifest,files:[...files.values()],feeds:feedList};
}
async function materializeUpdate(store,manifest,old,feed,groups,signal,shared){
 try{return await materialize(store,manifest,old,feed,groups,undefined,signal,shared);}
 catch(error){
  if(error.code!=='WEBSITE_FEED_CAPACITY')throw error;
  // Finish a legitimate grant even when the configured page cannot contain
  // one approved item. Keep the private rule editable and block publication.
  return materialize(store,manifest,old,{...feed,unavailable:'capacity'},[{key:'host',ids:[]}],undefined,signal,shared);
 }
}
export async function reflowFeedShell(store,manifest,feed,key,signal){
 const old={...feed,groups:feed.groups.map(g=>g.key===key?{...g,stamp:null}:g)};
 const next={...feed};delete next.shellHost;
 const groups=feed.groups.map(g=>({key:g.key,ids:[...g.ids]}));
 return materializeUpdate(store,manifest,old,next,groups,signal,{});
}
// A page that becomes private or published renders its lists again, so their pages and styles are
// stored with the page's new privacy instead of keeping files stored for the old one.
// The lists that hold a record draw again, after its summary in the website's lists changed.
export async function renderFeedsHolding(store,manifest,sourceId,signal){
 for(const feed of (manifest.feeds??[]).filter(row=>row.members.some(member=>member.id===sourceId))){
  const groups=feed.groups.map(group=>({key:group.key,ids:[...group.ids]}));
  manifest=await materializeUpdate(store,manifest,feed,feed,groups,signal,{});
 }
 return manifest;
}
export async function renderPageFeedsAgain(store,manifest,path,signal){
 for(const feed of (manifest.feeds??[]).filter(row=>row.path===path)){
  // No earlier rendering is reused: each item is rendered again with the page's new privacy.
  const old={...feed,layoutAsset:null,groups:feed.groups.map(group=>({...group,stamp:null}))};
  const groups=feed.groups.map(group=>({key:group.key,ids:[...group.ids]}));
  manifest=await materializeUpdate(store,manifest,old,feed,groups,signal,{});
 }
 return manifest;
}
// The owning page already contains the new, empty slot. Build its first
// materialization from the saved membership through the usual grant checks.
export function duplicateWebsiteFeed(store,manifest,original,id,path,keys,signal){
 const {shellHost,layoutAsset,groups,...definition}=original;
 const slots=groups.map(group=>({key:group.key==='host'?'host':keys.get(group.key),ids:[...group.ids]}));
 const feed={...definition,id,path};
 return materializeUpdate(store,manifest,{id,path,groups:[]},feed,slots,signal,{});
}
function requireExpected(revision){if(!hex(revision))throw new AppError('INVALID');}
export function readWebsiteFeed(store,siteId,{expectedRevision,path,feedId,signal}){
 if(!researchId(siteId))throw new AppError('INVALID');
 requireExpected(expectedRevision);
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);sitePage(manifest,path);
  if(feedId!=null)return {feed:publicDefinition(selectedFeed(manifest,feedId,path),manifest),revision:manifest.revision};
  return {feeds:(manifest.feeds??[]).filter(feed=>feed.path===path).map(feed=>publicDefinition(feed,manifest)),revision:manifest.revision};
 },{signal});
}
export function saveWebsiteFeed(store,siteId,options){
 if(!researchId(siteId))throw new AppError('INVALID');
 const {expectedRevision,path,feedId,position,signal}=options;requireExpected(expectedRevision);
 return store.scope(async()=>{
  const current=await store.current(siteId,expectedRevision),page=sitePage(current,path);
  const old=feedId==null?null:selectedFeed(current,feedId,path),{feed,settings}=feedDefinition(options,old?.id??randomUUID());
  const manifest=withFeedOptions(current,feed.id,settings),renderer=makeFeedRenderer(drawnFeed(manifest,feed),false,siteId,Boolean(page.draft));
  const members=await operationStage('feedScan',{unit:'records'},()=>enumerateFeedMembers(store,feed.criteria,{signal,admittedRows:renderer.admittedRows,options:feedOptions(manifest,feed.id)}));
  const groups=initialGroups(members,feed.pageSize,old?.groups);
  const next=await operationStage('feedRender',{unit:'records',total:members.length},()=>materialize(store,manifest,old,{...feed,members},groups,position,signal,undefined,renderer));
  return operationStage('feedCommit',{unit:'items',total:1},async()=>{
   const saved=await store.present(await store.commit(next,{signal}),path,{signal});operationAdvance();return {...saved,feedId:feed.id};
  });
 },{write:true,signal});
}
export function removeWebsiteFeed(store,siteId,{expectedRevision,path,feedId,signal}){
 if(!researchId(siteId))throw new AppError('INVALID');
 requireExpected(expectedRevision);
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),old=selectedFeed(manifest,feedId,path);
  const next=await materialize(store,manifest,old,null,[],undefined,signal);
  return store.present(await store.commit(next,{signal}),path,{signal});
 },{write:true,signal});
}
// A page that is deleted takes its lists with it: their item pages, index and shared files go too.
// Callers hold the store writer and commit the result.
export async function withoutPageFeeds(store,manifest,path,signal){
 for(const old of (manifest.feeds??[]).filter(feed=>feed.path===path))manifest=await materialize(store,manifest,old,null,[],undefined,signal);
 return manifest;
}
// Called under the file writer and the publication/owner fence. Apply all
// tombstones for an owner in one site revision before that fence is released.
export async function refreshFeedBatch(store,sources,{signal}={}){
 const updates=new Map(sources.filter(s=>s.target==='website').map(s=>[s.id,s]));if(!updates.size)return;
 const shared={};
 for await(const id of subscriptions(store,[...updates.values()].map(s=>s.provenance),signal)){
  let manifest=await store.raw(id,{missing:true});if(!manifest?.feeds?.length)continue;
  let changed=false;
  for(const feed of [...manifest.feeds]){
   const prior=new Map(feed.members.map(m=>[m.id,m])),revised=new Map(),options=feedOptions(manifest,feed.id);
   // A list that leaves out the runs of shared experiments depends on other records than the
   // changed ones, so it is listed again in full.
   if(usesRuns(options)){
    const members=await enumerateFeedMembers(store,feed.criteria,{signal,options,sources:updates.values()});
    if(same(members,feed.members))continue;
    const next={...feed,members};delete next.unavailable;
    manifest=await materializeUpdate(store,manifest,feed,next,initialGroups(members,feed.pageSize,feed.groups),signal,shared);
    changed=true;continue;
   }
   for(const source of updates.values()){
    const member=await feedMemberForSource(store,feed.criteria,source,{signal,options});
    if(!same(prior.get(source.id)??null,member??null))revised.set(source.id,member);
   }
   if(!revised.size)continue;
   const compare=(a,b)=>compareFeedMembers(a,b,feed.criteria);
   let members,groups;
   if(revised.size===1){
    const [key,member]=revised.entries().next().value;({members,groups}=changeGroups(feed,key,member,compare));
   }else{
    members=feed.members.filter(m=>!revised.has(m.id));
    const admitted=[...revised.values()].filter(Boolean);
    if(admitted.length){for(const row of admitted)members.push(row);members.sort(compare);groups=initialGroups(members,feed.pageSize,feed.groups);}
    else{
     groups=feed.groups.map(g=>({key:g.key,ids:g.ids.filter(key=>!revised.has(key))})).filter(g=>g.key==='host'||g.ids.length);
     if(!groups[0].ids.length&&groups.length>1)groups[0].ids=groups.splice(1,1)[0].ids;
    }
   }
   const next={...feed,members};delete next.unavailable;
   if(feed.unavailable)groups=initialGroups(members,feed.pageSize);
   manifest=await materializeUpdate(store,manifest,feed,next,groups,signal,shared);
   changed=true;
  }
  if(changed)await store.commit(manifest,{signal});
 }
}
// A bulk update gathers the copies it changes and refreshes their lists once at
// its end, instead of rewriting every list once per copy. Copies may be made
// by the conversion's own producer, so the batch belongs to the workspace.
const deferred=new Map();
export function refreshFeedSubscriptions(store,source,options){
 const batch=deferred.get(store.workspace.root);
 if(batch){if(source)batch.sources.set(source.id,source);return Promise.resolve();}
 return refreshFeedBatch(store,[source],options);
}
// Work that must follow the list refresh, such as removing a previous copy's
// files that lists still showed, waits for a deferred refresh too.
export function afterFeedRefresh(store,task){
 const batch=deferred.get(store.workspace.root);
 if(batch){batch.after.push(task);return Promise.resolve();}
 return task();
}
export async function withDeferredFeedRefresh(store,operation,{signal}={}){
 const root=store.workspace.root;if(deferred.has(root))return operation();
 const batch={sources:new Map(),after:[]};deferred.set(root,batch);
 try{return await operation();}
 finally{
  if(deferred.get(root)===batch)deferred.delete(root);
  if(batch.sources.size||batch.after.length)await store.scope(async()=>{
   if(batch.sources.size)await refreshFeedBatch(store,[...batch.sources.values()],{signal});
   for(const task of batch.after)await task();
  },{write:true,signal});
 }
}
