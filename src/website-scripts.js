import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {researchId} from './web/research-reference.js';
import {websiteFileName,websiteLocalURL} from './website-file-policy.js';
import {scriptSourceOrigin} from './web/website-outgoing.js';
import {scriptSettings,withScriptSettings} from './website-options.js';
import {assertPublicFiles} from './privacy.js';
import {authorScriptName,authorScriptByteLimit,reservedScriptName,scriptPagesShown,websiteScriptsModuleOn} from './web/website-scripts-model.js';

// The Website scripts module: an author's own JavaScript on a website. It runs on a website only
// while the optional module is on in Settings and the website's own Scripts switch is on
// (manifest.options.scripts, src/website-options.js). A page may then load the website's own .js
// files and files from the https origins its author lists; inline code, on* attributes and
// javascript: addresses stay refused (src/website-file-policy.js), and a page's policy tag opens
// script-src to exactly the listed origins it uses (src/web/website-outgoing.js pagePolicy).
// Every script file is public text and passes the private-text check like any other.

// The script files a page may load, with the listed origins it may load scripts from.
export class AllowedScripts extends Set{
 constructor(names=[],origins=[]){super(names);this.origins=Object.freeze([...origins]);}
}
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function checked(siteId,expectedRevision){if(!researchId(siteId)||expectedRevision!==undefined&&!hex(expectedRevision))throw new AppError('INVALID');}

// The modules an author script imports by a relative or site address: import … from "./x.js",
// import "./x.js", export … from "./x.js" and import("./x.js") with a written address.
const importPattern=/(?:\bimport\s*(?:[\w*{}\s,$]+\s*from\s*)?|\bexport\s*[\w*{}\s,$]*\s*from\s*|\bimport\s*\(\s*)(["'])((?:\.{1,2})?\/[^"'\n]{1,500})\1/g;
export function scriptImports(text,name){
 const found=new Set();
 for(const match of String(text).matchAll(importPattern)){
  const plain=match[2].split('#')[0].split('?')[0];
  const target=plain.startsWith('/')?websiteLocalURL(plain.slice(1),'index.html'):websiteLocalURL(plain,name);
  if(target&&target.endsWith('.js'))found.add(target);
 }
 return found;
}
// The website's own script files and listed origins each page uses (directly or through the
// modules its scripts import), for the pages that are not archived.
export async function websiteScriptUse(store,manifest,{signal}={}){
 const files=new Map(manifest.files.map(file=>[file.name,file])),imports=new Map(),use=new Map();
 const importsOf=async name=>{
  if(!imports.has(name)){
   imports.set(name,new Set());
   const file=files.get(name);
   if(file)imports.set(name,scriptImports(await store.readText(file,{signal}),name));
  }
  return imports.get(name);
 };
 for(const page of manifest.pages.filter(row=>!row.archived)){
  const file=files.get(page.path);if(!file)continue;
  signal?.throwIfAborted();
  const html=await store.readText(file,{signal});if(!/<script\b/i.test(html))continue;
  const scripts=new Set(),origins=new Set(),unchecked=new Set();
  for(const node of descendants(parse(html))){
   if(node.tagName!=='script')continue;
   const src=attr(node,'src');if(!src)continue;
   // A script from another website without an integrity hash runs whatever that website serves.
   const origin=scriptSourceOrigin(src);if(origin){origins.add(origin);if(!attr(node,'integrity'))unchecked.add(origin);continue;}
   const name=websiteLocalURL(src.split('#')[0].split('?')[0],page.path);
   if(name&&authorScriptName(name))scripts.add(name);
  }
  const pending=[...scripts];
  while(pending.length){for(const next of await importsOf(pending.pop()))if(!scripts.has(next)&&authorScriptName(next)){scripts.add(next);pending.push(next);}}
  if(scripts.size||origins.size)use.set(page.path,{path:page.path,title:page.title??'',draft:page.draft===true,files:scripts,origins,unchecked});
 }
 return use;
}
// Pages named in a refusal: at most scriptPagesShown of them.
const named=rows=>rows.slice(0,scriptPagesShown).map(row=>({path:row.path,title:row.title,...(row.site?{site:row.site,siteId:row.siteId}:{})}));
function inUse(rows){if(rows.length){const error=new AppError('WEBSITE_SCRIPTS_IN_USE',named(rows));error.pageCount=rows.length;throw error;}}

// What the Scripts section shows: the switch, the listed origins, the website's script files with
// the pages that load each, and the listed origins' pages.
export async function websiteScriptsResult(store,manifest,{signal}={}){
 const settings=scriptSettings(manifest),use=[...(await websiteScriptUse(store,manifest,{signal})).values()];
 const pagesOf=test=>use.filter(test).map(row=>({path:row.path,title:row.title,...(row.draft?{draft:true}:{})}));
 const files=manifest.files.filter(file=>authorScriptName(file.name)).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
  .map(file=>({name:file.name,size:file.size,pages:pagesOf(row=>row.files.has(file.name))}));
 const origins=[...new Set([...settings.origins,...use.flatMap(row=>[...row.origins])])].sort()
  .map(origin=>({origin,listed:settings.origins.includes(origin),pages:pagesOf(row=>row.origins.has(origin)),unchecked:use.some(row=>row.unchecked.has(origin))}));
 return {revision:manifest.revision,module:await store.authorScriptsAllowed(),enabled:settings.enabled,origins:settings.origins,files,addresses:origins};
}
export async function readWebsiteScripts(store,siteId,{expectedRevision,signal}={}){
 checked(siteId,expectedRevision);
 return store.scope(async()=>websiteScriptsResult(store,await store.current(siteId,expectedRevision,{updating:true}),{signal}),{signal});
}
async function answer(store,committed,path,signal){
 return {...await store.present(committed,path,{signal}),scripts:await websiteScriptsResult(store,committed,{signal})};
}
// Turns the website's Scripts switch on or off and sets its listed origins. Turning it off, or
// leaving out an origin, while pages still load those scripts is refused with the pages named, so
// nothing is left broken.
export async function saveWebsiteScripts(store,siteId,{expectedRevision,path='index.html',enabled,origins,signal}={}){
 checked(siteId,expectedRevision);
 withScriptSettings({},{enabled,origins});
 return store.scope(async()=>{
  if(enabled&&!await store.authorScriptsAllowed())throw new AppError('WEBSITE_SCRIPTS_MODULE_OFF');
  const manifest=await store.current(siteId,expectedRevision),next=withScriptSettings(manifest,{enabled,origins}),kept=scriptSettings(next);
  const use=[...(await websiteScriptUse(store,manifest,{signal})).values()];
  inUse(enabled?use.filter(row=>[...row.origins].some(origin=>!kept.origins.includes(origin))):use);
  return answer(store,await store.commit(next,{signal}),path,signal);
 },{write:true,signal});
}
// Adds a script file to the website, or replaces the one of that name: UTF-8 text with no
// private text, under a name that is not one of Observanda's own scripts.
export async function addWebsiteScript(store,siteId,{expectedRevision,path='index.html',name,text,blockedValues=[],signal}={}){
 checked(siteId,expectedRevision);
 if(typeof name!=='string'||typeof text!=='string')throw new AppError('INVALID');
 try{websiteFileName(name);}catch{throw new AppError('INVALID',[{field:'name'}]);}
 if(!authorScriptName(name)||reservedScriptName(name)||/^(?:api|\.observanda)(?:\/|$)/i.test(name))throw new AppError('INVALID',[{field:'name'}]);
 if(Buffer.byteLength(text)>authorScriptByteLimit)throw new AppError('LIMIT');
 assertPublicFiles(new Map([[name,text]]),blockedValues,{authorScripts:true});
 return store.scope(async()=>{
  if(!await store.authorScriptsAllowed())throw new AppError('WEBSITE_SCRIPTS_MODULE_OFF');
  const manifest=await store.current(siteId,expectedRevision);
  if(!scriptSettings(manifest).enabled)throw new AppError('WEBSITE_SCRIPTS_OFF');
  const taken=manifest.files.find(file=>file.name.toLowerCase()===name.toLowerCase());
  if(taken&&(taken.name!==name||taken.sourceId||taken.feedAsset||taken.feedScript))throw new AppError('CONFLICT');
  const descriptor=await store.siteFile(siteId,name,text,{signal});
  return answer(store,await store.commit({...manifest,files:[...manifest.files.filter(file=>file.name!==name),descriptor]},{signal}),path,signal);
 },{write:true,signal});
}
// Removes a script file no page loads.
export async function removeWebsiteScript(store,siteId,{expectedRevision,path='index.html',name,signal}={}){
 checked(siteId,expectedRevision);
 if(!authorScriptName(name))throw new AppError('INVALID',[{field:'name'}]);
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);
  if(!manifest.files.some(file=>file.name===name))throw new AppError('NOT_FOUND');
  inUse([...(await websiteScriptUse(store,manifest,{signal})).values()].filter(row=>row.files.has(name)));
  return answer(store,await store.commit({...manifest,files:manifest.files.filter(file=>file.name!==name)},{signal}),path,signal);
 },{write:true,signal});
}
// The pages of every website that load the authors' own scripts: the Website scripts module
// cannot be turned off while there are any. Only websites with their Scripts switch on can have them.
export function websiteScriptsInUse(store,{signal}={}){
 return store.scope(async()=>{
  const rows=[];let after=null;
  do{
   const batch=await store.list({limit:100,after,signal});after=batch.next;
   for(const site of batch.items){
    signal?.throwIfAborted();
    const manifest=await store.current(site.id,undefined,{updating:true});if(!scriptSettings(manifest).enabled)continue;
    for(const row of (await websiteScriptUse(store,manifest,{signal})).values())rows.push({...row,site:manifest.name,siteId:manifest.id});
   }
  }while(after);
  return {pages:named(rows),count:rows.length};
 },{signal});
}
// Refuses turning the Website scripts module off (directly, or with the website module it belongs
// to) while pages still load authors' scripts. before and after are the Settings choices.
export async function assertScriptsModuleChange(store,before,after,{signal}={}){
 if(!websiteScriptsModuleOn(before)||websiteScriptsModuleOn(after))return;
 const {pages,count}=await websiteScriptsInUse(store,{signal});
 if(count){const error=new AppError('WEBSITE_SCRIPTS_IN_USE',pages);error.pageCount=count;throw error;}
}
