import {parse} from 'parse5';
import {AppError} from './errors.js';
import {FileContent,contentSize,contentStream} from './file-content.js';
import {websiteFileName} from './website-file-policy.js';
import {websitePageIdentity} from './website-page-paths.js';
import {imageCandidates} from './web/website-image-candidates.js';
import {forwardFragment,forwardFragmentPattern,withForwardFragment} from './website-options.js';
import {anchorPlacedRecords} from './website-record-links.js';

// Addresses that keep working after a page moves, and the page shown for
// addresses that do not exist.
//
// A moved page leaves its old address behind as a forward: {from, page}, where
// page is the page's lasting identity, so the forward follows the page through
// later moves. Static hosts have no server redirects, so publishing writes a
// small file at each old address that sends visitors on (the same files static
// site generators write for moved pages). A forward is never a page of its own;
// it gives way when a page is made at its address, and it is left out while its
// page is private or archived, so the old address then shows the not-found page.
// A forward can lead to a part of its page (src/website-options.js), such as a
// record placed on it; when the page no longer has that part, it leads to the page.
export const notFoundPage='404.html';
export const maxForwards=2000;
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);

// Stored forwards: a value a later version adds to a row is kept and not used here.
export function validateForwards(value){
 const bad=()=>{throw new AppError('FORMAT');};
 if(value===undefined)return;
 if(!Array.isArray(value)||value.length>maxForwards)bad();
 const seen=new Set();
 for(const row of value){
  if(!row||typeof row!=='object'||Array.isArray(row)||!hex(row.page)||typeof row.from!=='string'||!row.from.endsWith('.html')||row.from.includes('#'))bad();
  try{websiteFileName(row.from);}catch{bad();}
  const key=row.from.toLowerCase();if(seen.has(key))bad();seen.add(key);
 }
}
// After a page moves from `from` to `to`: the page keeps its identity, its old
// address forwards to it, and an address now used by a page stops forwarding.
export function movedPageForwards(manifest,page,from,to){
 const id=websitePageIdentity(manifest.id,{...page,path:from}),taken=to.toLowerCase();
 const kept=(manifest.forwards??[]).filter(row=>row.from.toLowerCase()!==taken&&row.from.toLowerCase()!==from.toLowerCase());
 return {page:{...page,pageId:id},forwards:[...kept,{from,page:id}].slice(-maxForwards)};
}
// A page made at an address takes it over from a forward.
export function withoutForwardAt(manifest,path){
 if(!manifest.forwards?.some(row=>row.from.toLowerCase()===path.toLowerCase()))return manifest.forwards;
 return manifest.forwards.filter(row=>row.from.toLowerCase()!==path.toLowerCase());
}
const relative=(from,to)=>'../'.repeat(from.split('/').length-1)+to;
function activeForwards(manifest,has){
 const pages=new Map(manifest.pages.filter(page=>!page.draft&&!page.archived).map(page=>[websitePageIdentity(manifest.id,page),page]));
 return (manifest.forwards??[]).map(row=>({from:row.from,page:pages.get(row.page),fragment:forwardFragment(manifest,row)})).filter(row=>row.page&&has(row.page.path)&&!has(row.from));
}
// The forwarding file: it goes on at once, names the page for search engines
// and asks not to be listed itself; its link serves anyone it does not send on.
function forwardHTML(from,page,fragment){
 const href=escape(relative(from,page.path)+(fragment?'#'+fragment:'')),title=escape(page.title||page.path);
 return '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>'+title+'</title>\n<meta name="robots" content="noindex">\n<link rel="canonical" href="'+href+'">\n<meta http-equiv="refresh" content="0; url='+href+'">\n</head>\n<body>\n<p><a href="'+href+'">'+title+'</a></p>\n</body>\n</html>\n';
}
export function forwardNames(manifest,existing){
 return activeForwards(manifest,name=>existing.has(name)).map(row=>row.from);
}
export async function applyForwards(manifest,files,{signal}={}){
 const written=[],ids=new Map();
 for(const {from,page,fragment} of activeForwards(manifest,name=>files.has(name))){
  if(fragment&&!ids.has(page.path))ids.set(page.path,elementIds(parse(await text(files.get(page.path),signal))));
  files.set(from,Buffer.from(forwardHTML(from,page,fragment&&ids.get(page.path).has(fragment)?fragment:null)));written.push(from);
 }
 return written;
}
function elementIds(document){
 const ids=new Set(),visit=node=>{const id=node.attrs?.find(a=>a.name==='id')?.value;if(id)ids.add(id);for(const child of node.childNodes??[])visit(child);if(node.content)visit(node.content);};
 visit(document);return ids;
}
// The forwards for the page list: where each old address leads now.
export function websiteAddresses(store,siteId,{expectedRevision,signal}){
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);
  const pages=new Map(manifest.pages.map(page=>[websitePageIdentity(manifest.id,page),page]));
  const forwards=(manifest.forwards??[]).map(row=>{const page=pages.get(row.page);return {from:row.from,path:page?.path??null,title:page?.title??'',fragment:forwardFragment(manifest,row),state:!page?'missing':page.archived?'archived':page.draft?'private':'public'};});
  const missing=manifest.pages.find(page=>page.path===notFoundPage);
  signal?.throwIfAborted();
  return {revision:manifest.revision,forwards,notFound:missing?{path:missing.path,state:missing.archived?'archived':missing.draft?'private':'public'}:null,publicAddress:Boolean(manifest.discovery?.baseUrl)};
 },{signal});
}
// A forward the author sets: an old address that leads to a page of the site, kept like the
// forwards a moved page leaves behind, and replacing any earlier forward from that address. An
// address a public page uses shows that page, so it cannot forward. fragment, when given, is the
// part of the page it leads to: an id from websitePageParts.
export function addForward(store,siteId,{expectedRevision,from,path,fragment=null,signal}){
 if(!hex(expectedRevision)||typeof from!=='string'||typeof path!=='string')throw new AppError('INVALID');
 if(fragment===''||fragment===undefined)fragment=null;
 if(fragment!==null&&(typeof fragment!=='string'||!forwardFragmentPattern.test(fragment)))throw new AppError('INVALID',[{field:'fragment'}]);
 from=from.trim().replace(/^\/+/,'');
 if(!from.endsWith('.html')||from.includes('#'))throw new AppError('INVALID',[{field:'from'}]);
 try{websiteFileName(from);}catch{throw new AppError('INVALID',[{field:'from'}]);}
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),same=value=>value.toLowerCase()===from.toLowerCase();
  const page=manifest.pages.find(item=>item.path===path&&!item.archived);if(!page)throw new AppError('NOT_FOUND');
  if(same(path)||manifest.pages.some(item=>!item.draft&&!item.archived&&same(item.path)))throw new AppError('INVALID',[{field:'from',reason:'page'}]);
  const kept=(manifest.forwards??[]).filter(row=>!same(row.from));
  if(kept.length>=maxForwards)throw new AppError('LIMIT');
  const identity=websitePageIdentity(manifest.id,page);
  const committed=await store.commit(withForwardFragment({...manifest,forwards:[...kept,{from,page:identity}]},from,identity,fragment),{signal});
  return websiteAddresses(store,siteId,{expectedRevision:committed.revision,signal});
 },{write:true,signal});
}
// The parts of a page an old address can lead to, in page order: each record placed on it, by the
// anchor it carries on the published page, and each heading of the page's own text that has an id.
const partLimit=200;
export function websitePageParts(store,siteId,{expectedRevision,path,signal}){
 if(!hex(expectedRevision)||typeof path!=='string')throw new AppError('INVALID');
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),page=manifest.pages.find(item=>item.path===path&&!item.archived);
  const file=page&&manifest.files.find(item=>item.name===path);if(!file)throw new AppError('NOT_FOUND');
  const records=new Map(),titles=new Map();
  for(const row of page.placements){
   if(row.link||row.gallery||titles.has(row.id))continue;signal?.throwIfAborted();
   const source=await store.source(row.id),owner=source?.provenance;
   if(!source?.visible||source.target!=='website'||!owner?.workspaceId||!owner?.recordId)continue;
   records.set(row.id,owner.workspaceId+'_'+owner.recordId);titles.set(row.id,source.title);
  }
  const {html}=anchorPlacedRecords(await store.readText(file,{signal}),records),parts=[],seen=new Set();
  const words=node=>node.nodeName==='#text'?node.value:(node.childNodes??[]).map(words).join('');
  const visit=(node,placed)=>{
   if(parts.length>=partLimit)return;
   const id=node.attrs?.find(a=>a.name==='id')?.value,source=node.attrs?.find(a=>a.name==='data-observanda-source')?.value;
   if(source&&titles.has(source)&&id&&!seen.has(id)){seen.add(id);parts.push({fragment:id,label:titles.get(source),kind:'record'});}
   else if(!placed&&/^h[1-4]$/.test(node.tagName??'')&&id&&forwardFragmentPattern.test(id)&&!seen.has(id)){
    const label=words(node).replace(/\s+/g,' ').trim().slice(0,160);if(label){seen.add(id);parts.push({fragment:id,label,kind:'heading'});}
   }
   for(const child of node.childNodes??[])visit(child,placed||Boolean(source));
  };
  visit(parse(html),false);
  return {revision:manifest.revision,path,parts};
 },{signal});
}
export function removeForward(store,siteId,{expectedRevision,from,signal}){
 if(!hex(expectedRevision)||typeof from!=='string')throw new AppError('INVALID');
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);
  if(!manifest.forwards?.some(row=>row.from===from))throw new AppError('NOT_FOUND');
  const committed=await store.commit({...manifest,forwards:manifest.forwards.filter(row=>row.from!==from)},{signal});
  return websiteAddresses(store,siteId,{expectedRevision:committed.revision,signal});
 },{write:true,signal});
}

// The not-found page is served at whatever address was missed, so a link that
// is relative to it would point somewhere else for a deeper address. With the
// site's public address known, its links become full addresses. It is never
// listed for search engines.
const linkAttributes=new Set(['href','src','poster','srcset']);
const external=value=>/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(value.trim());
async function text(content,signal){
 const size=contentSize(content);if(size>16*1024*1024)throw new AppError('LIMIT');if(!size)return '';
 const parts=[],stream=content instanceof FileContent?content.stream(0,size-1,{signal}):contentStream(content);
 for await(const bytes of stream){signal?.throwIfAborted();parts.push(bytes);}
 return Buffer.concat(parts).toString('utf8');
}
export async function applyNotFoundPage(manifest,files,{signal}={}){
 const page=manifest.pages.find(row=>row.path===notFoundPage);
 if(!page||page.draft||page.archived||!files.has(notFoundPage))return;
 const html=await text(files.get(notFoundPage),signal),base=manifest.discovery?.baseUrl??null,edits=[];
 const document=parse(html,{sourceCodeLocationInfo:true});
 let robots=false,headEnd=null;
 const visit=node=>{
  if(node.tagName==='head')headEnd=node.sourceCodeLocation?.endTag?.startOffset??null;
  if(node.tagName==='meta'&&node.attrs?.some(a=>a.name==='name'&&a.value.toLowerCase()==='robots'))robots=true;
  if(base)for(const attr of node.attrs??[]){
   if(!linkAttributes.has(attr.name))continue;
   const at=node.sourceCodeLocation?.attrs?.[attr.name];if(!at)continue;
   let value=null;
   if(attr.name==='srcset'){const candidates=imageCandidates(attr.value);if(candidates?.some(c=>!external(c.url)))value=candidates.map(({url,descriptor})=>(external(url)?url:new URL(url,base).href)+(descriptor?' '+descriptor:'')).join(', ');}
   else if(attr.value.trim()&&!external(attr.value))value=new URL(attr.value.trim(),base).href;
   if(value!==null)edits.push({start:at.startOffset,end:at.endOffset,text:attr.name+'="'+escape(value)+'"'});
  }
  for(const child of node.childNodes??[])visit(child);
  if(node.content)visit(node.content);
 };
 visit(document);
 if(!robots&&headEnd!==null)edits.push({start:headEnd,end:headEnd,text:'<meta name="robots" content="noindex">\n'});
 if(!edits.length)return;
 let output=html;
 for(const edit of edits.sort((a,b)=>b.start-a.start))output=output.slice(0,edit.start)+edit.text+output.slice(edit.end);
 files.set(notFoundPage,Buffer.from(output));
}
