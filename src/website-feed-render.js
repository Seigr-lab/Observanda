import path from 'node:path';
import {createHash} from 'node:crypto';
import {parse,parseFragment,serialize} from 'parse5';
import {AppError} from './errors.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {attr,descendants} from './website-migration-views.js';
import {compileWebsiteFeedTemplate,feedContentAtPage,feedTitleLink,runCountHTML} from './website-feed-template.js';
import {galleryItem,recordFieldTexts,sectionTitleKey} from './website-feed-gallery.js';
import {popupCSS} from './web/website-popups.js';
import {readFeedSource,feedTemplateMetadata} from './website-feed-source.js';
import {websiteSearchFields} from './website-file-library-fields.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {retainedArticleCSS} from './website-entry-styles.js';
import {mapImageCandidates} from './web/website-image-candidates.js';
import {figureVariantKey,mapFigureVariants} from './website-figure-variants.js';
import {recordTypeName} from './website-record-language.js';
import {RECORD_TYPES} from './web/record-types.js';
import en from './web/locales/en/websiteFeeds.json' with {type:'json'};
import ca from './web/locales/ca/websiteFeeds.json' with {type:'json'};
import es from './web/locales/es/websiteFeeds.json' with {type:'json'};
import nb from './web/locales/nb/websiteFeeds.json' with {type:'json'};
import nn from './web/locales/nn/websiteFeeds.json' with {type:'json'};
import enErrors from './web/locales/en/errors.json' with {type:'json'};
import caErrors from './web/locales/ca/errors.json' with {type:'json'};
import esErrors from './web/locales/es/errors.json' with {type:'json'};
import nbErrors from './web/locales/nb/errors.json' with {type:'json'};
import nnErrors from './web/locales/nn/errors.json' with {type:'json'};

export const feedMarker='data-website-feed';
export const feedCardFields=Object.freeze(['date','type','excerpt']);
// The sections of a record a gallery's pop-up window shows after its fields, named by their titles,
// which records written with the same type share: at most eight, each a title of up to 160 characters.
export function validCardSections(value){
 return Array.isArray(value)&&value.length<=8&&value.every(title=>typeof title==='string'&&title.trim()&&title.length<=160)&&new Set(value.map(sectionTitleKey)).size===value.length;
}
// What visitors of the published list may do: search it, filter it by record type or tag, and reorder it.
export const feedVisitorControls=Object.freeze(['search','type','tag','order']);
// Record fields visitors may also filter the list by, each from a list of the values its records
// hold: at most four, each named by the field's label on the records and by the name visitors see.
// split counts names joined by a comma, + or & as separate values, such as the artists of a release.
export function validVisitorFields(value){
 return Array.isArray(value)&&value.length<=4&&value.every(item=>item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).every(key=>['field','label','split'].includes(key))&&
  typeof item.field==='string'&&item.field.trim()&&item.field.length<=160&&typeof item.label==='string'&&item.label.trim()&&item.label.length<=80&&(item.split===undefined||typeof item.split==='boolean'))&&
  new Set(value.map(item=>sectionTitleKey(item.field))).size===value.length;
}
// A list visitors can search or filter keeps a public index of its items.
export const searchableFeed=feed=>Boolean(feed?.visitorControls?.length||feed?.visitorFields?.length);
// The values a record holds for each of the list's filter fields, read from its website copy. A
// compilation names every one of its artists, so the bound only stops a runaway field.
const visitorValuesPerRecord=100;
function visitorFieldValues(feed,html){
 if(!feed.visitorFields?.length)return null;
 const texts=recordFieldTexts(html,feed.visitorFields.map(item=>item.field));
 return feed.visitorFields.map(({split},i)=>[...new Set((split?texts[i].split(/\s*(?:,|\+|&)\s*/u):[texts[i]]).map(value=>value.trim()).filter(Boolean))].slice(0,visitorValuesPerRecord));
}
// A list visitors can search keeps a small public index of its items and the script that reads it.
export const LIST_SCRIPT='public-lists.js';
// Items that play music from another website bring the script that loads its player when asked.
export const EMBED_SCRIPT='public-embed.js';
export const feedIndexName=feed=>'feeds/'+feed.id+'/items.json';
export const maxPageBytes=websiteHTMLByteLimit;
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const feedCSS=`:where(.website-feed){margin-block:var(--section-space,2rem);color:inherit}
:where(.website-feed-items){display:grid;gap:var(--card-gap,1rem);align-items:start}
:where(.website-feed[data-layout="grid"]>.website-feed-items){grid-template-columns:repeat(auto-fit,minmax(min(18rem,100%),1fr))}
:where(.website-feed-item){min-inline-size:0;overflow-wrap:anywhere}
:where(.website-feed-item img,.website-feed-item video){max-inline-size:100%;height:auto}
:where(.website-feed-figure-grid){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(20rem,100%),1fr));gap:var(--card-gap,1rem);align-items:start}
:where(.website-feed-figure-grid > *){min-inline-size:0;max-inline-size:100%}
:where(.website-feed[data-template="card"] .website-feed-item){padding:var(--card-padding,1rem);border:1px solid var(--page-border,currentColor);border-radius:var(--corner-radius,.4rem);background:var(--page-surface,transparent)}
:where(.website-feed-item>:first-child){margin-block-start:0}
:where(.website-feed-card-meta){display:flex;flex-wrap:wrap;gap:.25rem .75rem;margin-block:-.25em .5em;color:var(--page-muted,inherit);font-size:.9em}
:where(.website-feed-card-excerpt,.website-feed-card-outcome){margin-block:.25em 0}
:where(.website-feed-nav){display:flex;gap:1rem;flex-wrap:wrap;justify-content:space-between;margin-block:1rem}
:where(.website-feed-nav a:focus-visible){outline:2px solid var(--accent,currentColor);outline-offset:2px}
:where(.website-feed-find){display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:end;margin-block:0 1rem}
:where(.website-feed-find label){display:grid;gap:.25rem;font-size:.9em}
:where(.website-feed-find input,.website-feed-find select,.website-feed-find button){font:inherit;min-block-size:2.5rem;padding:.35rem .6rem;border:1px solid var(--page-border,currentColor);border-radius:var(--corner-radius,.4rem);background:var(--page-surface,transparent);color:inherit}
:where(.website-feed-find input[type="search"]){min-inline-size:min(16rem,100%)}
:where(.website-feed-find :focus-visible,.website-feed-nav button:focus-visible){outline:2px solid var(--accent,currentColor);outline-offset:2px}
:where(.website-feed-find-status){margin-block:0 .75rem;color:var(--page-muted,inherit);font-size:.9em}
:where(.website-feed-nav button){font:inherit;padding:.35rem .6rem;border:1px solid var(--page-border,currentColor);border-radius:var(--corner-radius,.4rem);background:transparent;color:inherit;cursor:pointer}
:where(.website-feed-nav button:disabled){opacity:.5;cursor:default}
:where(.website-feed) [hidden]{display:none}
:where(.website-feed[data-template="gallery"]>.website-feed-items){grid-template-columns:repeat(auto-fill,minmax(min(clamp(8.5rem,28vw,11rem),100%),1fr))}
:where(.website-feed-cover){display:grid;gap:.5rem;inline-size:100%;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
:where(.website-feed-cover img,.website-feed-cover-blank){display:block;inline-size:100%;block-size:auto;aspect-ratio:1;object-fit:cover;border-radius:var(--corner-radius,.4rem);background:var(--page-surface,transparent);box-shadow:0 1px 3px rgb(0 0 0 / .18);transition:transform .2s ease,box-shadow .2s ease}
:where(.website-feed-cover-blank){border:1px solid var(--page-border,currentColor)}
:where(.website-feed-cover:hover) :where(img,.website-feed-cover-blank){transform:translateY(-3px);box-shadow:0 6px 16px rgb(0 0 0 / .25)}
:where(.website-feed-cover:focus-visible){outline:none}
:where(.website-feed-cover:focus-visible) :where(img,.website-feed-cover-blank){outline:3px solid var(--accent,currentColor);outline-offset:3px}
:where(.website-feed-cover-title){font-weight:600;line-height:1.3}
:where(.website-feed-details){inline-size:min(100% - 2rem,52rem)}
:where(.website-feed-details-bar){display:flex;justify-content:flex-end;margin-block:-.75rem .25rem;margin-inline-end:-.75rem}
:where(.website-feed-details-close){min-inline-size:2.75rem;min-block-size:2.75rem;padding:0;border-color:transparent;font-size:1.5rem;line-height:1}
:where(.website-feed-details-close:focus-visible,.website-feed-links a:focus-visible,.website-feed-details h3 a:focus-visible){outline:2px solid var(--accent,currentColor);outline-offset:2px}
:where(.website-feed-details-body){display:grid;gap:1.5rem;grid-template-columns:minmax(0,1fr);align-items:start}
:where(.website-feed-details-picture){max-inline-size:14rem}
@media (min-width:40rem){:where(.website-feed-details-body:has(>.website-feed-details-picture)){grid-template-columns:minmax(0,2fr) minmax(0,3fr)}:where(.website-feed-details-picture){max-inline-size:none}}
:where(.website-feed-details-picture img){display:block;inline-size:100%;block-size:auto;border-radius:var(--corner-radius,.4rem)}
:where(.website-feed-details-text>h3){margin-block:0 1rem}
:where(.website-feed-facts){display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.35rem 1rem;margin-block:0 1rem}
:where(.website-feed-facts>div){display:contents}
:where(.website-feed-facts dt){color:var(--page-muted,color-mix(in srgb,currentColor 70%,transparent))}
:where(.website-feed-facts dd){margin:0}
:where(.website-feed-facts dd :is(p,div)){margin-block:0}
:where(.website-feed-details-section){margin-block:0 1rem}
:where(.website-feed-details-section>h4){margin-block:0 .5rem}
:where(.website-feed-details-section :is(ol,ul)){margin-block:0;padding-inline-start:1.5rem}
:where(.website-feed-play-note){margin-block:0 1rem;font-size:.9em;color:var(--page-muted,color-mix(in srgb,currentColor 70%,transparent))}
:where(.website-feed-play){color:inherit;text-underline-offset:.2em}
:where(.website-feed-play-icon){display:inline-block;inline-size:1.25em;color:var(--accent,currentColor);font-size:.85em;text-decoration:none}
:where(.website-feed-play[aria-current]){font-weight:600}
:where(.website-feed-play:focus-visible){outline:2px solid var(--accent,currentColor);outline-offset:2px}
:where(.website-feed-play-label,.website-feed-details-section .website-new-tab){position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.website-feed-player){position:sticky;inset-block-end:0;margin:1rem -1.5rem -1.5rem;padding:.75rem 1.5rem;background:var(--page-surface,#fff);border-block-start:1px solid var(--page-border,#c8c8c8)}
:where(.website-feed-player iframe){display:block;inline-size:100%;block-size:120px;border:0}
:where(.website-feed-links){display:flex;flex-wrap:wrap;gap:.5rem;margin-block:0 1rem;padding:0;list-style:none}
:where(.website-feed-links a){display:inline-flex;align-items:center;min-block-size:2.5rem;padding:.35rem .9rem;border:1px solid var(--accent,currentColor);border-radius:999px;color:inherit;text-decoration:none}
:where(.website-feed-links .website-new-tab){position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.website-feed-links a:hover){background:color-mix(in srgb,var(--accent,currentColor) 15%,transparent)}
@media (prefers-reduced-motion:reduce){:where(.website-feed-cover) :where(img,.website-feed-cover-blank){transition:none}:where(.website-feed-cover:hover) :where(img,.website-feed-cover-blank){transform:none}}
`+popupCSS.replace(/\.site-popup(-close)?/g,match=>':where(.website-feed '+match+')')+'\n';
export const feedStyle='feed-assets/layout-'+digest(feedCSS).slice(0,20)+'.css';
export const pageName=(feed,key)=>key==='host'?feed.path:'feeds/'+feed.id+'/'+key+'.html';
const relative=(page,name)=>path.posix.relative(path.posix.dirname(page),name);
const isolated=name=>'feed-assets/'+name;
const canonicalAsset=/^assets\/[a-f0-9]{64}\.[a-z0-9]+$/;
function memberAssets(markup,page,source){
 const root=parseFragment(markup),allowed=new Map(source.assets.map(a=>[a.name,a])),used=new Map();
 function rewrite(url){
  if(!url||url.startsWith('#')||/^[a-z][a-z\d+.-]*:/i.test(url))return url;
  const name=path.posix.normalize(path.posix.join(path.posix.dirname(page),url));
  if(!canonicalAsset.test(name))return url;
  const asset=allowed.get(name);if(!asset)throw new AppError('CONFLICT');
  const alias=isolated(name);used.set(alias,{...asset,name:alias,sourceId:source.id,feedAsset:true});return relative(page,alias);
 }
 for(const node of descendants(root))for(const a of node.attrs??[]){
  if(a.name==='srcset')a.value=mapImageCandidates(a.value,rewrite);
  else if(a.name===figureVariantKey)a.value=mapFigureVariants(a.value,rewrite);
  else if(['src','href','poster'].includes(a.name))a.value=rewrite(a.value);
 }
 return {markup:serialize(root),used};
}
// The page localizer gives the date, type, status and number of runs the page language.
function cardDetails(feed,row){
 const fields=new Set(feed.template==='card'?feed.cardFields??[]:[]),meta=[];
 const type=row.recordType??row.typeLabel;
 if(fields.has('type')&&type)meta.push('<span data-feed-field="type">'+esc(type)+'</span>');
 if(fields.has('date')&&row.displayDate)meta.push('<span data-feed-field="date">'+esc(row.displayDate)+'</span>');
 if(fields.has('status')&&row.status)meta.push('<span data-feed-field="status">'+esc(row.status)+'</span>');
 // An experiment shows how many of its runs are shared.
 if(fields.has('runs')&&row.runs?.length)meta.push('<span data-feed-field="runs">'+runCountHTML(row.runs.length)+'</span>');
 const outcome=fields.has('outcome')&&row.outcome?'<p class="website-feed-card-outcome" data-feed-field="outcome"><strong data-observanda-label="websiteRecordText:outcome">Outcome</strong>: '+esc(row.outcome)+'</p>':'';
 return (meta.length?'<p class="website-feed-card-meta">'+meta.join(' ')+'</p>':'')+outcome+(fields.has('excerpt')&&row.preview?'<p class="website-feed-card-excerpt">'+esc(row.preview)+'</p>':'');
}
export function makeFeedRenderer(feed,pending,siteId,draft,shared){
 const custom=feed.template==='custom'?compileWebsiteFeedTemplate(feed.itemHTML,{stored:true}):null;
 const withContent=feed.template==='full'||feed.template==='gallery'||custom?.needsContent,admittedRows=new WeakMap(),styles=new Map();
 // Filter fields are read from the record's copy even when the item does not show it, and so are
 // the outcome and runs a card or design shows (rows indexed before they held them lack them).
 const copyFields=feed.template==='card'&&(feed.cardFields??[]).some(field=>field==='outcome'||field==='runs')||Boolean(custom?.slots.some(field=>field==='outcome'||field==='runs'));
 const readsHTML=withContent||copyFields||Boolean(feed.visitorFields?.length);
 async function render(store,member,page,signal){
  let admission=admittedRows.get(member);
  if(admission&&admission.writer!==store.writerToken())admission=null;
  let row=admission?.verified,source;
  if(!row){
   source=shared?.source;
   if(!source||source.id!==member.id||source.revision!==member.revision){
    source=await readFeedSource(store,member.id,member.revision,{signal,pending:pending||Boolean(admission),indexedRow:admission?.base});
    if(shared){shared.source=source;shared.html=null;shared.css=null;}
   }
   if(!source?.visible||source.target!=='website'||source.revision!==member.revision)throw new AppError('CONFLICT');
   row=source.feedRow;
  }
  if(row?.id!==member.id||row.revision!==member.revision)throw new AppError('CONFLICT');
  // A row is kept verified only for items drawn without the copy, which the next drawing reads again.
  if(admission&&!readsHTML&&!admission.verified){admission.verified=feedTemplateMetadata(row);delete admission.base;}
  const instance=feed.id+'-'+member.id;
  const html=readsHTML?shared?.html??await store.readText(source.html,{signal}):'';
  if(readsHTML&&shared)shared.html=html;
  if(copyFields){const fields=websiteSearchFields(parseFragment(html));row={...row,outcome:fields.outcome,runs:fields.runs};}
  // The website's own summary of the record for its lists replaces the start of the record's summary.
  const summary=feed.listings?.get(member.id);if(summary)row={...row,preview:summary};
  let markup=custom?custom.render({row,html,page,instance,maxBytes:maxPageBytes}):feed.template==='gallery'?galleryItem({row,html,page,instance,sections:feed.cardSections??[]}):feed.template==='full'?feedContentAtPage(html,page,instance):'<h3>'+feedTitleLink(row,esc(row.title))+'</h3>'+cardDetails(feed,row);
  if(Buffer.byteLength(markup)>maxPageBytes)throw new AppError('WEBSITE_FEED_CAPACITY');
  let used=new Map(),style=null,styleKey='';
  if(withContent){
   ({markup,used}=memberAssets(markup,page,source));
   if(source.css.size){
    styleKey=source.css.sha256;let sheet=styles.get(styleKey);
    if(!sheet){
     const saved=shared?.css??await store.readText(source.css,{signal});
     if(shared)shared.css=saved;
     const css=retainedArticleCSS(saved,source.provenance?.recordId,markup);
     if(css!==saved){styleKey=digest(css);sheet=styles.get(styleKey);}
     if(!sheet){
      const scope='[data-website-feed-style="'+styleKey+'"]';
      const scoped=css.includes('@scope ([data-observanda-source])')?css.replaceAll('[data-observanda-source]',scope):'@scope ('+scope+') {\n'+css+'\n}';
      const name=isolated('styles-'+(draft?'draft-':'')+styleKey+'.css'),file=await store.siteFile(siteId,name,scoped,{signal,draft});
      const references=new Set(css.match(/assets\/[a-f0-9]{64}\.[a-z0-9]+/g)??[]);
      sheet={file,references};styles.set(styleKey,sheet);
     }
    }
    style=sheet.file.name;used.set(style,{...sheet.file,sourceId:source.id,feedAsset:true});
    for(const asset of source.assets)if(sheet.references.has(asset.name))used.set(isolated(asset.name),{...asset,name:isolated(asset.name),sourceId:source.id,feedAsset:true});
   }
  }
  return {entry:row,facets:visitorFieldValues(feed,html),assets:used,style,html:'<article class="website-feed-item" role="listitem" data-website-feed-source="'+member.id+'"'+(styleKey?' data-website-feed-style="'+styleKey+'"':'')+'>'+markup+'</article>'};
 }
 return {render,admittedRows};
}
// Reuse an unchanged member's sealed row when its neighbours or page change.
// In particular, a second pending source may already have a newer head while
// its own site refresh is still outstanding. Its last committed row and assets
// remain valid in the fenced intermediate revision until its writer finishes.
// The markup an item renders to. A list rendered with an earlier version renders
// its items again instead of reusing them (version 2: titles lead to record pages;
// version 3: card excerpts read the record's summary; version 4: links to other websites open in a
// new tab; version 5: a gallery plays links to Bandcamp's player in its own window; version 6: cards
// show the type of a record of a lab book's own type).
export const FEED_MARKUP_VERSION=6;
export function priorFeedRows(store,manifest,old,feed,hostHTML,signal){
 if(!old||old.unavailable||(old.markup??1)!==FEED_MARKUP_VERSION||feed.template!==old.template||feed.itemHTML!==old.itemHTML||JSON.stringify(feed.cardFields??[])!==JSON.stringify(old.cardFields??[])||JSON.stringify(feed.cardSections??[])!==JSON.stringify(old.cardSections??[])||JSON.stringify(feed.visitorFields??[])!==JSON.stringify(old.visitorFields??[]))return async()=>null;
 const revisions=new Map(old.members.map(row=>[row.id,row.revision])),locations=new Map(),cache=new Map();
 for(const group of old.groups)for(const id of group.ids)locations.set(id,group);
 const files=new Map(manifest.files.map(f=>[f.name,f]));
 return async(member,page)=>{
  if(revisions.get(member.id)!==member.revision)return null;
  const group=locations.get(member.id);if(!group)throw new AppError('FORMAT');
  const from=pageName(old,group.key);let rows=cache.get(from);
  if(!rows){
   const html=group.key==='host'?hostHTML:await store.readText(files.get(from),{signal});
   const wrapper=[...descendants(parse(html,{sourceCodeLocationInfo:true}))].find(n=>attr(n,feedMarker)===feed.id);
   const items=wrapper?.childNodes.find(n=>attr(n,'class')==='website-feed-items');if(!items)throw new AppError('FORMAT');
   rows=new Map();
   for(const item of items.childNodes.filter(n=>n.tagName)){
    const id=attr(item,'data-website-feed-source'),loc=item.sourceCodeLocation;
    if(!id||!loc?.endTag||rows.has(id))throw new AppError('FORMAT');
    rows.set(id,html.slice(loc.startOffset,loc.endOffset));
   }
   cache.set(from,rows);if(cache.size>2)cache.delete(cache.keys().next().value);
  }
  let html=rows.get(member.id);if(!html)throw new AppError('FORMAT');
  const assets=new Map(group.assets.filter(a=>a.sourceId===member.id).map(a=>[a.name,a]));
  if(path.posix.dirname(from)!==path.posix.dirname(page)){
   const root=parseFragment(html);
   const rewrite=url=>{
    const target=path.posix.normalize(path.posix.join(path.posix.dirname(from),url));return assets.has(target)?relative(page,target):url;
   };
   for(const node of descendants(root))for(const a of node.attrs??[]){
    if(a.name==='srcset')a.value=mapImageCandidates(a.value,rewrite);
    else if(a.name===figureVariantKey)a.value=mapFigureVariants(a.value,rewrite);
    else if(['src','href','poster'].includes(a.name))a.value=rewrite(a.value);
   }
   html=serialize(root);
  }
  const style=[...assets.keys()].find(name=>name.startsWith('feed-assets/styles-'))??null;
  return {html,assets,style};
 };
}
export function feedSection(feed,rows,page,previous,next,language){
 const locale=language.toLowerCase().split('-')[0],messages=({en,ca,es,nb,nn})[locale]??en;
 if(feed.unavailable==='capacity'){
  const message=({en:enErrors,ca:caErrors,es:esErrors,nb:nbErrors,nn:nnErrors}[locale]??enErrors).WEBSITE_FEED_CAPACITY;
  return {markup:'<section class="website-feed" id="website-feed-'+feed.id+'" '+feedMarker+'="'+feed.id+'"><h2>'+esc(feed.heading)+'</h2><p role="status">'+esc(message)+'</p></section>',assets:[]};
 }
 const links=new Set([feedStyle]),assets=[];
 for(const row of rows){if(row.style)links.add(row.style);for(const descriptor of row.assets.values())assets.push(descriptor);}
 const css=[...links].map(name=>'<link rel="stylesheet" href="'+esc(relative(page,name))+'">').join('');
 const go=(key,rel,label)=>key===null?'':'<a rel="'+rel+'" href="'+esc(relative(page,pageName(feed,key))+'#website-feed-'+feed.id)+'">'+esc(label)+'</a>';
 const nav=go(previous,'prev',messages.previous)+go(next,'next',messages.next);
 const empty=!feed.members.length?'<p>'+esc(messages.empty)+'</p>':'';
 // Visitor controls are drawn by the list script from this configuration; without scripts the list reads as plain pages.
 let visitor='',script='';
 if(searchableFeed(feed)&&feed.members.length){
  const words=Object.fromEntries(['search','type','tag','order','clear','newest','oldest','alphabetical','reverse-alphabetical','loading','empty','failed','previous','next','pages','any','listed','findLabel','matches','page'].map(key=>[key,messages[key]??en[key]]));
  const types=Object.fromEntries(RECORD_TYPES.map(type=>[type.id,recordTypeName(type.id,language)]).filter(([,name])=>name));
  visitor=' data-feed-visitor="'+esc(JSON.stringify({index:relative(page,feedIndexName(feed)),controls:feed.visitorControls??[],...(feed.visitorFields?.length?{fields:feed.visitorFields.map(({label})=>({label}))}:{}),pageSize:feed.pageSize,language,messages:words,types}))+'"';
  script='<script defer src="'+esc(relative(page,LIST_SCRIPT))+'"></script>';
 }
 if(rows.some(row=>row.html.includes('data-embed-src=')))script+='<script defer src="'+esc(relative(page,EMBED_SCRIPT))+'"></script>';
 const markup='<section class="website-feed" id="website-feed-'+feed.id+'" '+feedMarker+'="'+feed.id+'" data-layout="'+feed.layout+'" data-template="'+feed.template+'"'+visitor+'>'+css+script+'<h2>'+esc(feed.heading)+'</h2>'+empty+'<div class="website-feed-items" role="list">'+rows.map(row=>row.html).join('')+'</div>'+(nav?'<nav class="website-feed-nav" aria-label="'+esc(messages.pages)+'">'+nav+'</nav>':'')+'</section>';
 return {markup,assets};
}
