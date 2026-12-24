import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {WebsiteFileContent} from './website-file-store.js';
import {escapeWebsiteText,websiteSourcePlacements,websiteInsertionOffset} from './website-file-html.js';
import {validateWebsiteHTML,validateWebsiteCSS,websiteFileName} from './website-file-policy.js';
import {attr,descendants,words} from './website-migration-views.js';
import {researchId} from './web/research-reference.js';
import {sourceGalleryItems,galleryKey,itemKey,galleryPart,galleryOverrides,renderGalleryItem,sourceGalleryLook,validGalleryLook,validPictureLook,sourceGridTag,galleryClick,emptyGalleryLook} from './website-source-gallery-items.js';
import {attachGalleryViewer,canonicalGalleryFile} from './website-gallery-support.js';
import {galleryLookCSS,galleryValueRule} from './web/website-gallery-look.js';
import {earlierGalleryLookCSS} from './web/website-gallery-look-earlier.js';
import {pageStylesheet} from './website-page-style.js';
import {imageFrameCSS,validImageFrame} from './web/website-image-frame.js';
import {imageCandidates} from './web/website-image-candidates.js';

const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const stylesheet='.website-source-grid{display:grid;gap:1rem;align-items:start}.website-source-grid>figure{margin:0;min-width:0}.website-source-grid img{display:block;max-width:100%;height:auto}'+
 Array.from({length:6},(_,i)=>'.website-source-grid[data-columns="'+(i+1)+'"]{grid-template-columns:repeat('+(i+1)+',minmax(0,1fr))}').join('')+
 '@media(max-width:600px){.website-source-grid[data-columns]{grid-template-columns:1fr}}'+imageFrameCSS;
const styleHash=createHash('sha256').update(stylesheet).digest('hex'),styleName='gallery-'+styleHash.slice(0,20)+'.css';
const projections=new WeakMap(),cacheBytes=4*1024*1024,maxEntries=24;
async function currentSource(store,id,revision){
 if(!hex(id)||!hex(revision))throw new AppError('INVALID');
 const source=await store.source(id);
 if(!source?.visible||source.target!=='website')throw new AppError('NOT_FOUND');
 if(source.revision!==revision)throw new AppError('CONFLICT');
 return source;
}
async function readSource(store,id,revision,signal){
 const source=await currentSource(store,id,revision);
 const owner=store.workspace.vault;let cache=projections.get(owner);if(!cache){cache=new Map();projections.set(owner,cache);}
 const key=JSON.stringify([store.workspace.root,id,revision]);
 let held=cache.get(key);
 if(!held){
  const entry={size:0};held=entry;
  entry.pending=(async()=>{
   const items=sourceGalleryItems(await store.readText(source.html),source.assets);
   const order=[...items.values()];
   entry.size=order.reduce((size,item)=>size+256+2*(item.caption.length+item.alt.length+item.asset.length+(item.srcset?.length??0)),0);
   if(entry.size>cacheBytes&&cache.get(key)===entry)cache.delete(key);
   let total=0;for(const value of cache.values())total+=value.size;
   while(total>cacheBytes){const [oldest,value]=cache.entries().next().value;total-=value.size;cache.delete(oldest);}
   return {items,order};
  })();
  cache.set(key,entry);if(cache.size>maxEntries)cache.delete(cache.keys().next().value);
  entry.pending.catch(()=>{if(cache.get(key)===entry)cache.delete(key);});
 }else{cache.delete(key);cache.set(key,held);}
 const projection=await held.pending;signal?.throwIfAborted();
 return {source,...projection};
}
function publicItem(source,item){
 const {id,revision,title:sourceTitle}=source;
 const {key,kind,alt,caption}=item;
 const originalUrl='/api/website-files/gallery/image/'+id+'/'+revision+'/'+encodeURIComponent(key);
 return {sourceId:id,sourceRevision:revision,sourceTitle,key,kind,alt,caption,originalUrl,previewUrl:item.srcset?originalUrl+'?display=thumbnail':originalUrl};
}
export function listGalleryItems(store,{sourceId,sourceRevision,offset=0,limit=12,signal}){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>40)throw new AppError('INVALID');
 return store.scope(async()=>{
  const {source,order}=await readSource(store,sourceId,sourceRevision,signal);
  const result=order.slice(offset,offset+limit).map(item=>publicItem(source,item));
  await currentSource(store,sourceId,sourceRevision);
  return {items:result,next:offset+limit<order.length?offset+limit:null,revision:sourceRevision};
 },{signal});
}
class GalleryImage extends WebsiteFileContent{
 constructor(store,source,descriptor){super(store,undefined,null,descriptor);this.source=source;}
 async *read(start,end,opts){
  await this.store.scope(()=>currentSource(this.store,this.source.id,this.source.revision),opts);
  for await(const part of super.read(start,end,opts)){
   await this.store.scope(()=>currentSource(this.store,this.source.id,this.source.revision),opts);
   yield part;
  }
 }
}
export function openGalleryImage(store,sourceId,revision,key,signal,thumbnail=false){
 if(!galleryPart(key))throw new AppError('INVALID');
 return store.scope(async()=>{
  const {source,items}=await readSource(store,sourceId,revision,signal),item=items.get(key);
  if(!item)throw new AppError('NOT_FOUND');
  const target=thumbnail&&item.srcset?imageCandidates(item.srcset)[0].url:item.asset;
  const descriptor=source.assets.find(f=>f.name===target);
  await currentSource(store,sourceId,revision);
  return {content:new GalleryImage(store,source,descriptor),contentType:descriptor.contentType};
 },{signal});
}
function findGallery(document,id){
 if(!researchId(id))throw new AppError('INVALID');
 const nodes=[...descendants(document)].filter(n=>attr(n,galleryKey)===id);
 if(!nodes.length)throw new AppError('NOT_FOUND');
 if(nodes.length!==1||nodes[0].tagName!=='section')throw new AppError('FORMAT');
 const node=nodes[0];
 for(let parent=node.parentNode;parent;parent=parent.parentNode){
  if(['template','nav','header','footer'].includes(parent.tagName)||parent.attrs?.some(a=>a.name.startsWith('data-observanda-')||['hidden','data-website-instance',galleryKey].includes(a.name)))throw new AppError('CONFLICT');
 }
 const [head,grid,...extra]=node.childNodes.filter(n=>n.tagName);
 if(head?.tagName!=='h2'||grid?.tagName!=='div'||extra.length||!node.sourceCodeLocation?.endTag)throw new AppError('FORMAT');
 const columns=Number(attr(grid,'data-columns'));if(!Number.isInteger(columns)||columns<1||columns>6)throw new AppError('FORMAT');
 return {node,head,grid,columns};
}
async function pageData(store,siteId,{path:pagePath,expectedRevision,galleryId,signal}){
 websiteFileName(pagePath);if(!hex(expectedRevision))throw new AppError('INVALID');
 const manifest=await store.current(siteId,expectedRevision),page=manifest.pages.find(p=>p.path===pagePath);
 if(!page)throw new AppError('NOT_FOUND');
 const html=await store.readText(manifest.files.find(f=>f.name===pagePath),{signal}),document=parse(html,{sourceCodeLocationInfo:true});
 const gallery=galleryId===null?null:findGallery(document,galleryId);
 return {manifest,page,html,document,gallery};
}
export function readSourceGallery(store,siteId,options){
 return store.scope(async()=>{
  const {gallery,manifest,page}=await pageData(store,siteId,options);
  if(!gallery)throw new AppError('INVALID');
  const group=page.sourceGalleries?.find(g=>g.id===options.galleryId);if(!group)throw new AppError('FORMAT');
  const figures=new Map(gallery.grid.childNodes.filter(n=>n.tagName).map(n=>[attr(n,'data-website-source-slot'),n]));
  const items=[],sources=new Map();
  for(const slot of group.slots){
   const figure=figures.get(slot.slotId);
   if(slot.unavailable){if(figure)throw new AppError('FORMAT');items.push({slotId:slot.slotId,unavailable:true});continue;}
   if(!figure)throw new AppError('FORMAT');
   const key=attr(figure,itemKey),id=attr(figure,'data-observanda-source'),revision=attr(figure,'data-observanda-source-revision');
   if(slot.key!==key||slot.sourceId!==id||slot.revision!==revision)throw new AppError('FORMAT');
   if(!sources.has(id))sources.set(id,await readSource(store,id,revision,options.signal));
   const current=sources.get(id),item=current.items.get(key);if(current.source.revision!==revision||!item)throw new AppError('CONFLICT');
   items.push({slotId:slot.slotId,...publicItem(current.source,item),...galleryOverrides(figure),...(slot.frame?{frame:slot.frame}:{})});
  }
  await store.current(siteId,manifest.revision);
  return {galleryId:options.galleryId,heading:words(gallery.head),columns:gallery.columns,look:sourceGalleryLook(gallery.grid),items};
 },{signal:options.signal});
}
export function saveSourceGallery(store,siteId,options){
 const {galleryId,heading,columns,items,position='end',signal}=options;
 if(!Array.isArray(items)||!items.length&&galleryId===null||typeof heading!=='string'||heading.length>200||!heading.trim()||!Number.isInteger(columns)||columns<1||columns>6)throw new AppError('INVALID');
 return store.scope(async()=>{
  const {manifest,page,document,gallery,html:original}=await pageData(store,siteId,options);
  const oldGroup=page.sourceGalleries?.find(g=>g.id===galleryId);if(gallery&&!oldGroup)throw new AppError('FORMAT');
  const remaining=new Map(oldGroup?.slots.map(slot=>[slot.slotId,slot])??[]),slots=[];
  // Choosing other figures keeps the gallery's look and each kept picture's own look.
  const look=gallery?sourceGalleryLook(gallery.grid):emptyGalleryLook(),click=galleryClick(look);
  const sources=new Map(),rendered=[];let imageBytes=0;
  for(const row of items){
   signal?.throwIfAborted();
   const previous=remaining.get(row?.slotId);
   if(row?.slotId!==undefined){if(!previous)throw new AppError('CONFLICT');remaining.delete(row.slotId);}
   if(row?.unavailable===true){
    if(!previous?.unavailable||Object.keys(row).some(key=>!['slotId','unavailable'].includes(key)))throw new AppError('CONFLICT');
    slots.push(previous);continue;
   }
   if(!row||!galleryPart(row.key)||!hex(row.sourceId)||!hex(row.sourceRevision))throw new AppError('INVALID');
   if(previous&&(previous.unavailable||previous.key!==row.key||previous.sourceId!==row.sourceId))throw new AppError('CONFLICT');
   let current=sources.get(row.sourceId);
   if(!current){current=await readSource(store,row.sourceId,row.sourceRevision,signal);sources.set(row.sourceId,current);}
   if(current.source.revision!==row.sourceRevision)throw new AppError('CONFLICT');
   const item=current.items.get(row.key);if(!item)throw new AppError('NOT_FOUND');
   if(row.altOverride!=null&&(typeof row.altOverride!=='string'||row.altOverride.length>1500)||row.captionOverride!=null&&(typeof row.captionOverride!=='string'||row.captionOverride.length>4000))throw new AppError('INVALID');
   if(row.frame!==undefined&&!validImageFrame(row.frame))throw new AppError('INVALID');
   const slotId=previous?.slotId??randomUUID();slots.push({slotId,sourceId:row.sourceId,revision:row.sourceRevision,key:row.key,unavailable:false,...(row.frame?{frame:row.frame}:{}),...(previous?.look?.length?{look:previous.look}:{})});
   const markup=renderGalleryItem(item,row.sourceId,row.sourceRevision,page.path,{...row,slotId,look:previous?.look,click});
   imageBytes+=Buffer.byteLength(markup);if(imageBytes>16*1024*1024)throw new AppError('LIMIT');rendered.push(markup);
  }
  const id=galleryId??randomUUID();
  const markup=items.length?'<section '+galleryKey+'="'+id+'"><h2>'+escapeWebsiteText(heading.trim())+'</h2>'+sourceGridTag(columns,look)+rendered.join('')+'</div></section>':'';
  const loc=gallery?.node.sourceCodeLocation,at=loc?.startOffset??websiteInsertionOffset(document,position);
  let html=original.slice(0,at)+markup+original.slice(loc?.endOffset??at);
  const members=manifest.files.filter(f=>f.name!==page.path),href=path.posix.relative(path.posix.dirname(page.path),styleName);
  if(items.length)html=await withViewer(store,siteId,html,page,members,signal);
  const nodes=[...descendants(document)],hasGallery=items.length>0||nodes.some(n=>attr(n,galleryKey)!==undefined&&n!==gallery?.node);
  const hasLink=nodes.some(n=>n.tagName==='link'&&attr(n,'rel')==='stylesheet'&&attr(n,'href')===href);
  if(hasGallery&&!hasLink){
   const head=nodes.find(n=>n.tagName==='head'),htmlTag=nodes.find(n=>n.tagName==='html'),doctype=nodes.find(n=>n.nodeName==='#documentType');
   const atStyle=head?.sourceCodeLocation?.startTag?.endOffset??htmlTag?.sourceCodeLocation?.startTag?.endOffset??doctype?.sourceCodeLocation?.endOffset??0;
   html=html.slice(0,atStyle)+'<link rel="stylesheet" href="'+href+'">'+html.slice(atStyle);
  }
  if(!hasGallery&&hasLink){
   const links=[...descendants(parse(html,{sourceCodeLocationInfo:true}))].filter(n=>n.tagName==='link'&&attr(n,'href')===href&&attr(n,'rel')==='stylesheet');
   for(const link of links.reverse())html=html.slice(0,link.sourceCodeLocation.startOffset)+html.slice(link.sourceCodeLocation.endOffset);
  }
  const placements=websiteSourcePlacements(html,page.placements);
  validateWebsiteHTML(html,{file:page.path,scripts:await store.scripts(members,manifest)});
  const groups=(page.sourceGalleries??[]).filter(group=>group.id!==id);if(items.length)groups.push({id,slots});
  const pages=manifest.pages.map(p=>p===page?{...p,placements,sourceGalleries:groups}:p);
  const sheet=members.find(f=>f.name===styleName),uses=pages.filter(p=>p.sourceGalleries?.length),draft=uses.every(p=>p.draft);
  if(sheet&&sheet.sha256!==styleHash)throw new AppError('CONFLICT');
  if(sheet&&(!uses.length||Boolean(sheet.draft)!==draft))members.splice(members.indexOf(sheet),1);
  if(uses.length&&(!sheet||Boolean(sheet.draft)!==draft))members.push(await store.siteFile(siteId,styleName,stylesheet,{signal,draft}));
  const refs=[...new Map(pages.flatMap(p=>p.placements.map(({id,revision})=>[id,{id,revision}]))).values()];
  if(html===original&&JSON.stringify(oldGroup?.slots)===JSON.stringify(slots))return store.present(manifest,page.path,{signal});
  members.push(await store.siteFile(siteId,page.path,html,{signal,draft:page.draft}));
  const files=await store.siteAssets(members,refs,pages);
  return store.present(await store.commit({...manifest,files,pages,sources:refs},{signal}),page.path,{signal});
 },{write:true,signal});
}

// The gallery's viewer works on the published page: its script and stylesheet are linked and kept with the site.
async function withViewer(store,siteId,html,page,members,signal){
 const next=attachGalleryViewer(html,page.path);
 for(const name of ['public-gallery.js','public-gallery.css']){
  const existing=members.find(file=>file.name===name);
  if(existing){if(existing.sourceId||existing.draft&&!page.draft)throw new AppError('CONFLICT');continue;}
  members.push(await canonicalGalleryFile(store,siteId,name,signal));
 }
 return next;
}
// The look's rules go into the page's stylesheet once, with a rule for each number it uses; earlier versions are replaced.
function withLookRules(css,classes){
 let next=css;for(const stale of earlierGalleryLookCSS)next=next.replace(stale.trim(),'');
 const rules=[galleryLookCSS.trim(),...classes.map(galleryValueRule).filter(Boolean)];
 return next+rules.filter(rule=>!next.includes(rule)).map(rule=>'\n'+rule).join('');
}
const pictureLinkTag=(href,click)=>'<a'+(click==='none'?'':' href="'+href.replace(/"/g,'&quot;')+'"')+' data-gallery-image'+(click==='viewer'?' aria-haspopup="dialog"':'')+'>';
// A lab book gallery's look: its layout, sizes, effects and viewer, and each picture's own look.
// The figures stay as the lab books give them; only their classes, links and the viewer change.
export async function saveSourceGalleryLook(store,siteId,options){
 const {galleryId,columns,pictures={},signal}=options,look=validGalleryLook(options.look);
 if(!Number.isInteger(columns)||columns<1||columns>6||!pictures||typeof pictures!=='object'||Array.isArray(pictures)||Object.keys(pictures).length>2000)throw new AppError('INVALID');
 const own=new Map(Object.entries(pictures).map(([slotId,classes])=>[slotId,validPictureLook(classes)]));
 return store.scope(async()=>{
  const {manifest,page,html:original,gallery}=await pageData(store,siteId,options);
  if(!gallery)throw new AppError('INVALID');
  const group=page.sourceGalleries?.find(g=>g.id===galleryId);if(!group)throw new AppError('FORMAT');
  for(const slotId of own.keys())if(!group.slots.some(slot=>slot.slotId===slotId&&!slot.unavailable))throw new AppError('CONFLICT');
  const slots=group.slots.map(slot=>{if(!own.has(slot.slotId))return slot;const next={...slot};if(own.get(slot.slotId).length)next.look=own.get(slot.slotId);else delete next.look;return next;});
  const click=galleryClick(look),grid=gallery.grid.sourceCodeLocation.startTag,edits=[{start:grid.startOffset,end:grid.endOffset,text:sourceGridTag(columns,look)}];
  for(const figure of gallery.grid.childNodes.filter(n=>n.tagName)){
   const slot=slots.find(row=>row.slotId===attr(figure,'data-website-source-slot')),link=figure.childNodes.find(n=>n.tagName==='a');
   if(figure.tagName!=='figure'||!slot||!link)throw new AppError('FORMAT');
   // The picture's shape class, written when it was placed, is kept beside its own look.
   const shape=(attr(figure,'class')??'').split(/\s+/).filter(token=>token.startsWith('gp-ar-')),classes=[...(slot.look??[]),...shape],tag=figure.sourceCodeLocation.startTag;
   const opening=original.slice(tag.startOffset,tag.endOffset).replace(/^<figure(?:\s+class="[^"]*")?/,'<figure'+(classes.length?' class="'+classes.join(' ')+'"':''));
   edits.push({start:tag.startOffset,end:tag.endOffset,text:opening});
   const at=link.sourceCodeLocation.startTag;
   edits.push({start:at.startOffset,end:at.endOffset,text:pictureLinkTag(path.posix.relative(path.posix.dirname(page.path),attr(figure,'data-observanda-gallery-asset')),click)});
  }
  let html=original;for(const edit of edits.sort((a,b)=>b.start-a.start))html=html.slice(0,edit.start)+edit.text+html.slice(edit.end);
  const members=manifest.files.filter(f=>f.name!==page.path);
  html=await withViewer(store,siteId,html,page,members,signal);
  // The look's rules go into the page's own stylesheet, which the page links.
  const cssName=pageStylesheet(manifest,page),sheet=members.find(file=>file.name===cssName),before=sheet?await store.readText(sheet,{signal}):'';
  const css=withLookRules(before,[...look.classes,...slots.flatMap(slot=>slot.look??[])]);
  validateWebsiteCSS(css,{file:cssName});
  if(!sheet||css!==before){if(sheet)members.splice(members.indexOf(sheet),1);members.push(await store.siteFile(siteId,cssName,css,{signal,draft:sheet?Boolean(sheet.draft):Boolean(page.draft)}));}
  const href=path.posix.relative(path.posix.dirname(page.path),cssName);
  if(![...descendants(parse(html))].some(n=>n.tagName==='link'&&attr(n,'rel')==='stylesheet'&&attr(n,'href')===href)){
   const at=html.search(/<\/head>/i);if(at<0)throw new AppError('FORMAT');html=html.slice(0,at)+'<link rel="stylesheet" href="'+href+'">'+html.slice(at);
  }
  validateWebsiteHTML(html,{file:page.path,scripts:await store.scripts(members,manifest)});
  if(html===original&&css===before&&JSON.stringify(group.slots)===JSON.stringify(slots))return store.present(manifest,page.path,{signal});
  const placements=websiteSourcePlacements(html,page.placements),groups=(page.sourceGalleries??[]).map(g=>g.id===galleryId?{...g,slots}:g);
  const pages=manifest.pages.map(p=>p===page?{...p,placements,sourceGalleries:groups}:p);
  members.push(await store.siteFile(siteId,page.path,html,{signal,draft:page.draft}));
  const refs=[...new Map(pages.flatMap(p=>p.placements.map(({id,revision})=>[id,{id,revision}]))).values()];
  const files=await store.siteAssets(members,refs,pages);
  return store.present(await store.commit({...manifest,files,pages,sources:refs},{signal}),page.path,{signal});
 },{write:true,signal});
}
