import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {researchId} from './web/research-reference.js';
import {websiteOutgoing} from './website-outgoing-review.js';
import {embedProviders} from './web/website-outgoing.js';
import {cookieCategories,consentRecord,embedCookieProviders,knownCookieCategory} from './web/website-cookie-providers.js';
import {cookieNoticeSettings,withCookieNotice,cookieNoticePlaceNames,cookieLiveCheck,withCookieLiveCheck} from './website-options.js';
import {cookiePageContent,cookieMessages} from './website-cookie-notice.js';
import {pageInclusion} from './website-page-inclusion.js';
import {publicHttpsRequest} from './public-https.js';
import {checkPublishedStorage,cookieBrowserAvailable} from './cookie-browser-service.js';

// The cookie check of a website: what its published pages, and the players, maps and forms on
// them, store on a visitor's device or send elsewhere, sorted into strictly necessary,
// preferences, statistics and marketing. It reads the website's own files only: the app's
// own scripts store nothing (src/web/website-cookie-providers.js says why), the players come
// from the measured provider list, and the visitor's choice of the notice is the website's one
// stored entry. What the host adds is known only from the published website: checkPublishedCookies
// reads its pages' replies and, in the desktop app, opens it as a new visitor would.
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const today=()=>new Date().toISOString().slice(0,10);
const providerOfName=new Map(Object.entries(embedProviders).map(([id,provider])=>[provider.name,id]));
function checked(siteId,expectedRevision){if(!researchId(siteId)||expectedRevision!==undefined&&!hex(expectedRevision))throw new AppError('INVALID');}

// The check's result for a manifest and its outgoing content (websiteOutgoing's items).
export function cookieCheckResult(manifest,items,{place}={}){
 const settings=cookieNoticeSettings(manifest),embeds=new Map(),forms=[];
 for(const item of items){
  if(item.kind==='form'){forms.push({path:item.path,title:item.title,target:item.target,fields:item.fields});continue;}
  const provider=providerOfName.get(item.provider);if(!provider)continue;
  const entry=embeds.get(provider)??{provider,name:item.provider,pages:[]};
  entry.pages.push({path:item.path,title:item.title,count:item.count});embeds.set(provider,entry);
 }
 const categories=Object.fromEntries(cookieCategories.map(kind=>[kind,[]]));
 for(const entry of embeds.values()){
  const known=embedCookieProviders[entry.provider];
  categories[known.category].push({provider:entry.provider,name:known.name,host:known.host,policy:known.policy,measuredOn:known.measuredOn,items:known.items,pages:entry.pages});
 }
 // A notice that shows by itself keeps the visitor's choice in their browser. Without a notice
 // yet, it is the one advised: a banner when something needs consent, else the footer line only.
 const advised=cookieCategories.some(kind=>kind!=='necessary'&&categories[kind].length)?'bottom':'none';
 if((place??settings?.notice??advised)!=='none')categories.necessary.unshift({provider:'site',name:'',items:[consentRecord],pages:[]});
 // What the host or a service in front of it sets reaches a visitor with the page, before any
 // script runs, so the notice cannot hold it back: it is listed, and the author is told when it
 // is more than strictly necessary. What no known name says is listed as not known.
 const live=cookieLiveCheck(manifest),unknown=[],warnings=[];
 if(live){
  const byKind=new Map();
  for(const item of live.items){
   const entry={name:item.name,kind:item.kind,host:item.host,lifetime:item.lifetime??'unknown',purpose:'unknown'};
   if(item.category)(byKind.get(item.category)??byKind.set(item.category,[]).get(item.category)).push(entry);else unknown.push(entry);
  }
  for(const kind of cookieCategories)if(byKind.has(kind)){
   categories[kind].push({provider:'host',name:'',items:byKind.get(kind),pages:[]});
   if(kind!=='necessary')warnings.push({kind:'host',category:kind,names:byKind.get(kind).map(item=>item.name)});
  }
  if(unknown.length)warnings.push({kind:'unknown',names:unknown.map(item=>item.name)});
 }
 const result={revision:manifest.revision,checkedOn:today(),embeds:[...embeds.values()],forms,categories,unknown,warnings,live};
 // Only players wait for the visitor's choice.
 result.kinds=cookieCategories.filter(kind=>kind!=='necessary'&&categories[kind].some(entry=>entry.provider!=='host'&&entry.provider!=='site'));
 const page=settings&&manifest.pages.find(row=>row.pageId===settings.page&&!row.archived);
 result.notice=settings&&page?{...settings,path:page.path,title:page.title??'',outdated:settings.kinds.join(' ')!==result.kinds.join(' ')}:null;
 result.address=manifest.discovery?.baseUrl??null;
 return result;
}

// notice: where the notice would show, when the website has none yet (a notice that shows by
// itself keeps the visitor's choice).
export async function websiteCookieCheck(store,siteId,{expectedRevision,notice,signal}={}){
 checked(siteId,expectedRevision);
 if(notice!==undefined&&!cookieNoticePlaceNames.includes(notice))throw new AppError('INVALID');
 return store.scope(async()=>{
  const outgoing=await websiteOutgoing(store,siteId,{expectedRevision,signal});
  const manifest=await store.current(siteId,outgoing.revision);
  return {...cookieCheckResult(manifest,outgoing.items,{place:cookieNoticeSettings(manifest)?undefined:notice}),browser:cookieBrowserAvailable()};
 },{signal});
}

const choices=({notice,footer,ownPage})=>{
 if(!cookieNoticePlaceNames.includes(notice)||typeof footer!=='boolean'||typeof ownPage!=='boolean')throw new AppError('INVALID');
 // Visitors need a way to read the notice again: a page of its own, a footer link or a notice that shows.
 if(notice==='none'&&!footer&&!ownPage)throw new AppError('INVALID',[{field:'notice'}]);
};
const homeLanguage=async(store,manifest,signal)=>{
 const home=manifest.files.find(file=>file.name==='index.html');
 const html=home?await store.readText(home,{signal}):'';
 return attr([...descendants(parse(html))].find(node=>node.tagName==='html'),'lang')||'en';
};
// The page's main content replaced: inside its <main>, or after its header when it has none.
function withContent(html,content){
 const nodes=[...descendants(parse(html,{sourceCodeLocationInfo:true}))];
 const main=nodes.find(node=>node.tagName==='main')?.sourceCodeLocation,body=nodes.find(node=>node.tagName==='body')?.sourceCodeLocation;
 if(main?.endTag)return html.slice(0,main.startTag.endOffset)+content+html.slice(main.endTag.startOffset);
 if(!body?.endTag)throw new AppError('INVALID');
 return html.slice(0,body.endTag.startOffset)+'<main>'+content+'</main>'+html.slice(body.endTag.startOffset);
}
const freePath=manifest=>{
 const taken=new Set(manifest.files.map(file=>file.name.toLowerCase()));
 for(let n=1;;n++){const name=n===1?'cookies.html':'cookies-'+n+'.html';if(!taken.has(name))return name;}
};
// The page's inclusion as the author chose: published when it is a page of its own.
async function include(store,siteId,saved,path,ownPage,signal){
 const page=saved.pages.find(row=>row.path===path);
 if(Boolean(page.draft)===!ownPage)return null;
 const inclusion=ownPage?'included':'private';
 const review=await pageInclusion(store,siteId,{expectedRevision:saved.revision,path,inclusion,signal});
 return pageInclusion(store,siteId,{expectedRevision:saved.revision,path,inclusion,reviewId:review.reviewId,signal},true);
}

// Writes the standard notice on the cookie page, made when the website has none, and keeps the
// author's choices of how it shows. Text written there before is replaced: the editor asks first.
export async function writeCookieNotice(store,siteId,{expectedRevision,path='index.html',notice,footer,ownPage,signal}={}){
 checked(siteId,expectedRevision);choices({notice,footer,ownPage});
 return store.scope(async()=>{
  const outgoing=await websiteOutgoing(store,siteId,{expectedRevision,signal});
  let manifest=await store.current(siteId,expectedRevision);
  const check=cookieCheckResult(manifest,outgoing.items,{place:notice}),settings=cookieNoticeSettings(manifest);
  let page=settings&&manifest.pages.find(row=>row.pageId===settings.page&&!row.archived);
  const language=page?null:await homeLanguage(store,manifest,signal);
  if(!page){
   const created=await store.createPage(siteId,{expectedRevision:manifest.revision,path:freePath(manifest),title:cookieMessages(language)('pageTitle'),language,inclusion:ownPage?'included':'private',signal});
   manifest=await store.current(siteId,created.site.revision);page=manifest.pages.find(row=>row.path===created.path);
  }
  const current=await store.present(manifest,page.path,{signal});
  const pageLanguage=attr([...descendants(parse(current.html))].find(node=>node.tagName==='html'),'lang')||language||'en';
  const html=withContent(current.html,cookiePageContent(check,{language:pageLanguage,checkedOn:check.checkedOn}));
  const saved=await store.save(siteId,{expectedRevision:manifest.revision,path:page.path,html,css:current.css,signal});
  manifest=await store.current(siteId,saved.site.revision);
  manifest=await store.current(siteId,(await include(store,siteId,manifest,page.path,ownPage,signal))?.site.revision??manifest.revision);
  page=manifest.pages.find(row=>row.path===page.path);
  const committed=await store.commit(withCookieNotice(manifest,{page:page.pageId,notice,footer,ownPage,kinds:check.kinds,writtenOn:check.checkedOn}),{signal});
  return {...await store.present(committed,path,{signal}),cookies:{...cookieCheckResult(committed,outgoing.items),browser:cookieBrowserAvailable()}};
 },{write:true,signal});
}

// The author's choices of how the notice shows, without touching its text.
export async function saveCookieNotice(store,siteId,{expectedRevision,path='index.html',notice,footer,ownPage,signal}={}){
 checked(siteId,expectedRevision);choices({notice,footer,ownPage});
 return store.scope(async()=>{
  let manifest=await store.current(siteId,expectedRevision);
  const settings=cookieNoticeSettings(manifest),page=settings&&manifest.pages.find(row=>row.pageId===settings.page&&!row.archived);
  if(!page)throw new AppError('NOT_FOUND');
  manifest=await store.current(siteId,(await include(store,siteId,manifest,page.path,ownPage,signal))?.site.revision??manifest.revision);
  const committed=await store.commit(withCookieNotice(manifest,{...settings,notice,footer,ownPage}),{signal});
  const outgoing=await websiteOutgoing(store,siteId,{expectedRevision:committed.revision,signal});
  return {...await store.present(committed,path,{signal}),cookies:{...cookieCheckResult(committed,outgoing.items),browser:cookieBrowserAvailable()}};
 },{write:true,signal});
}

// A cookie a page's reply sets: its name, the host it belongs to and how long it is kept.
export function replyCookie(header,host){
 const [pair,...attributes]=String(header).split(';'),name=pair.split('=')[0].trim();
 if(!name||name.length>200)return null;
 const option=key=>attributes.map(part=>part.trim()).find(part=>part.toLowerCase().startsWith(key+'='))?.slice(key.length+1).trim();
 const age=Number(option('max-age')),expires=Date.parse(option('expires')??'');
 const seconds=Number.isFinite(age)?age:Number.isFinite(expires)?Math.round((expires-Date.now())/1000):null;
 const lifetime=seconds===null?'session':seconds<=3600?'30-minutes':seconds<=86400*31?'1-month':'1-year';
 return {name,kind:'cookie',host:(option('domain')??host).replace(/^\./,'').slice(0,255),category:knownCookieCategory(name),lifetime};
}
const pageAddress=(base,path)=>new URL(path==='index.html'?'':path.replace(/(^|\/)index\.html$/,'$1'),base.endsWith('/')?base:base+'/').href;
// The published website as a visitor's browser meets it: the cookies its pages' replies set,
// then, in the desktop app, what its home page stores once open, before any choice.
export async function checkPublishedCookies(store,siteId,{expectedRevision,path='index.html',request=publicHttpsRequest,browser=checkPublishedStorage,signal}={}){
 checked(siteId,expectedRevision);
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),base=manifest.discovery?.baseUrl;
  if(!base)throw new AppError('INVALID',[{field:'address'}]);
  const pages=manifest.pages.filter(row=>!row.draft&&!row.archived).map(row=>row.path).sort((a,b)=>a==='index.html'?-1:b==='index.html'?1:a.localeCompare(b,'en')).slice(0,20);
  const items=new Map(),read=[],add=item=>{if(item&&items.size<200)items.set(item.kind+':'+item.host+':'+item.name,item);};
  const host=new URL(base).hostname;
  for(const page of pages){
   signal?.throwIfAborted();const address=pageAddress(base,page);
   try{const reply=await request(address,{signal});await reply.body?.cancel();if(reply.ok)read.push(address);for(const header of reply.headers.getSetCookie?.()??[])add(replyCookie(header,host));}
   catch(error){if(signal?.aborted)throw error;}
  }
  if(!read.length)throw new AppError('INVALID',[{field:'address'}]);
  if(cookieBrowserAvailable()){
   const found=await browser({address:pageAddress(base,'index.html')},{signal});
   for(const item of found.items)add({name:item.name,kind:item.kind,host:item.host,category:knownCookieCategory(item.name),...(item.lifetime?{lifetime:item.lifetime}:{})});
  }
  // The visitor's choice of this website's own notice is not the host's.
  for(const key of [...items.keys()])if(items.get(key).name===consentRecord.name)items.delete(key);
  // Players load only when asked, so their own entries are not the host's either.
  const playerHosts=Object.values(embedCookieProviders).map(provider=>provider.host.replace(/^www\./,''));
  for(const [key,item] of items)if(playerHosts.some(name=>item.host===name||item.host.endsWith('.'+name)))items.delete(key);
  const live={checkedOn:today(),address:base,pages:read,items:[...items.values()]};
  const committed=await store.commit(withCookieLiveCheck(manifest,live),{signal});
  const outgoing=await websiteOutgoing(store,siteId,{expectedRevision:committed.revision,signal});
  return {...await store.present(committed,path,{signal}),cookies:{...cookieCheckResult(committed,outgoing.items),browser:cookieBrowserAvailable()}};
 },{write:true,signal});
}
