import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants,words} from './website-migration-views.js';
import {linkSource} from './website-entry-links.js';
import {websiteSourcePlacements,websiteInsertionOffset} from './website-file-html.js';
import {websiteFileName,validateWebsiteHTML} from './website-file-policy.js';
import {libraryStamp,checkLibraryStamp} from './website-file-library.js';
import {websiteFeedOccurrences} from './website-dynamic-feeds.js';
import {siteHasPendingSources} from './website-feed-fence.js';
import {feedUsageWindow,checkFeedUsageRoot} from './website-feed-usage-index.js';
import {researchId} from './web/research-reference.js';
import {entryDisplayChoices,renderEntryPlacement,displayId,displayMode,recordPartGroups,recordPresentation,validRecordPresentation,cardCoverChoices,cardHasDate} from './website-entry-display.js';
import {entryCSS,styledPageHTML} from './website-entry-styles.js';
import {localizedRecordPage} from './website-record-language.js';
import {surfaceChoiceKey,surfaceChoice,changedSurfaceChoice,sourceSurfaces} from './website-surface-choice.js';
import {fitRecordOutlines} from './website-record-outline.js';

const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const owner=node=>attr(node,'data-observanda-source');
const guarded=node=>['nav','header','footer','template'].includes(node.tagName)||node.attrs?.some(a=>a.name.startsWith('data-observanda-')||['data-website-instance','data-website-menu','data-record-id','data-public-record','hidden'].includes(a.name));
function locationOf(node){
 const indices=[];let heading=null,editable=node.tagName==='section'&&owner(node)!==undefined&&attr(node,'data-observanda-view')===undefined;
 // Generated link labels, component instances and other owners may be
 // nested in an otherwise ordinary section. They need their own lifecycle.
 if(editable)for(const child of descendants(node))if(child!==node&&(linkSource(child)!==undefined||owner(child)!==undefined||attr(child,'data-website-instance')!==undefined)){editable=false;break;}
 for(let child=node;child.parentNode;child=child.parentNode){
  const parent=child.parentNode;
  if(guarded(parent))editable=false;
  if(!heading&&!guarded(parent)){
   const h=(parent.childNodes??[]).find(n=>/^h[1-6]$/.test(n.tagName)&&![...descendants(n)].some(guarded));
   if(h)heading=words(h).replace(/\s+/gu,' ').trim().slice(0,160)||null;
  }
  indices.push(parent.childNodes.filter(n=>n.tagName).indexOf(child));
  if(parent.tagName==='body')return {blockPath:indices.reverse().join('/'),sectionTitle:heading,editable};
 }
 return {blockPath:null,sectionTitle:null,editable:false};
}
function parseLocations(html,page,id,revision){
 const document=parse(html,{sourceCodeLocationInfo:true}),found=[];
 for(const node of descendants(document)){
  const link=linkSource(node)===id;if(!link&&owner(node)!==id)continue;
  let feed=false;for(let parent=node.parentNode;parent;parent=parent.parentNode)if(attr(parent,'data-website-feed')!==undefined){feed=true;break;}
  if(feed)continue;
  if(attr(node,link?'data-observanda-link-revision':'data-observanda-source-revision')!==revision)throw new AppError('CONFLICT');
  found.push({node,kind:link?'link':attr(node,'data-observanda-view')!==undefined||node.tagName!=='section'?'view':'block'});
 }
 const stored=page.placements.filter(p=>p.id===id);
 if(stored.length!==found.length||stored.some((p,i)=>p.revision!==revision||Boolean(p.link)!==(found[i].kind==='link')))throw new AppError('FORMAT');
 return {document,found};
}
async function requireSource(store,sourceId,sourceRevision,{withdrawn=false}={}){
 if(!hex(sourceId)||!hex(sourceRevision))throw new AppError('INVALID');
 const source=await store.source(sourceId);
 // A withdrawn copy can still be removed from a page: its place is all that remains.
 if(withdrawn&&source?.target==='website'&&source.visible===false)return source;
 if(!source?.visible||source.target!=='website')throw new AppError('NOT_FOUND');
 if(source.revision!==sourceRevision)throw new AppError('CONFLICT');
 return source;
}
async function openSourceSite(store,id,{sourceId,sourceRevision,expectedRevision},{withdrawn=false}={}){
 if(!hex(expectedRevision))throw new AppError('INVALID');
 await requireSource(store,sourceId,sourceRevision,{withdrawn});return store.current(id,expectedRevision);
}
// The writer registers this source's reverse row before it commits the new
// site head. An interrupted save may therefore leave a row for an absent or
// older site. Only a current authenticated site can contribute a name/count.
export function websitesUsingSource(store,{sourceId,sourceRevision,after=null,limit=8,signal}){
 if(after!==null&&!researchId(after)||!Number.isInteger(limit)||limit<1||limit>24)throw new AppError('INVALID');
 return store.scope(async()=>{
  const stamp=await libraryStamp(store);await requireSource(store,sourceId,sourceRevision);
  const directory='.observanda/website-files/sources/'+sourceId+'/placements',cursor=after===null?null:after+'.json';
  const ordinary=await store.names(directory,{after:cursor,limit,directories:false}),{ids:indexed,stamp:usageRoot}=await feedUsageWindow(store,sourceId,after,limit,signal);
  const files=new Set(ordinary.items),candidates=[...new Set([...files,...indexed.map(id=>id+'.json')])].sort();
  const window=candidates.slice(0,limit),items=[],pendingScopes=new Map();
  for(const member of window){
   signal?.throwIfAborted();
   const siteId=member.slice(0,-5);
   if(!researchId(siteId)||member!==siteId+'.json')throw new AppError('FORMAT');
   if(files.has(member)){
    const row=await store.control(directory+'/'+member,{missing:true});
    if(!row&&!indexed.includes(siteId))continue;
    if(row&&(row.siteId!==siteId||row.sourceId!==sourceId))throw new AppError('FORMAT');
   }
   const site=await store.raw(siteId,{missing:true}),placement=site?.sources.find(p=>p.id===sourceId);
   if(!site||await siteHasPendingSources(store,site,stamp.pending,pendingScopes))continue;
   if(placement&&placement.revision!==sourceRevision)throw new AppError('CONFLICT');
   const feedUses=websiteFeedOccurrences(site,sourceId),paths=new Set(feedUses.map(row=>row.path));let total=feedUses.length;
   for(const page of site.pages){
    let matched=false;
    for(const p of page.placements)if(p.id===sourceId){
     if(p.revision!==sourceRevision)throw new AppError('CONFLICT');
     matched=true;total++;
    }
    if(matched)paths.add(page.path);
   }
   if(!total){
    const dormant=site.pages.some(page=>page.sourceGalleries?.some(group=>group.slots.some(slot=>slot.sourceId===sourceId&&slot.unavailable)));
    if(!placement||dormant)continue;
    throw new AppError('FORMAT');
   }
   items.push({siteId,siteTitle:site.name,revision:site.revision,total,pageCount:paths.size});
  }
  // Recheck the returned pages of this reverse index only, even for an entry
  // shared by many sites. The file library needs no global site enumeration.
  for(const item of items)if(await store.siteVersion(item.siteId,{signal})!==item.revision)throw new AppError('WEBSITE_CHANGED');
  await checkFeedUsageRoot(store,usageRoot);await checkLibraryStamp(store,stamp);
  return {items,next:ordinary.next||candidates.length>limit?window.at(-1).slice(0,-5):null,generation:stamp.generation,visibilityToken:stamp.visibilityToken};
 },{signal});
}
export function websiteSourceUsage(store,id,options){
 const {sourceId,sourceRevision,path:currentPage,limit=16,offset=0,signal}=options;
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>40)throw new AppError('INVALID');
 if(currentPage!==undefined)websiteFileName(currentPage);
 return store.scope(async()=>{
  const stamp=await libraryStamp(store),manifest=await openSourceSite(store,id,options),items=[];
  let total=0,onPage=0,files;const paths=new Set();
  for(const page of manifest.pages){
   signal?.throwIfAborted();
   const count=page.placements.reduce((n,p)=>n+Number(p.id===sourceId),0);if(!count)continue;
   paths.add(page.path);if(page.path===currentPage)onPage=count;
   if(total+count>offset&&items.length<limit){
    files??=new Map(manifest.files.filter(file=>file.name.endsWith('.html')).map(file=>[file.name,file]));
    const {found}=parseLocations(await store.readText(files.get(page.path),{signal}),page,sourceId,sourceRevision);
    for(let ordinal=Math.max(0,offset-total);ordinal<count&&items.length<limit;ordinal++){
     const {node,kind}=found[ordinal];items.push({path:page.path,pageTitle:page.title,draft:Boolean(page.draft),ordinal,kind,...locationOf(node)});
    }
   }
   total+=count;
  }
  for(const row of websiteFeedOccurrences(manifest,sourceId)){
   if(total>=offset&&items.length<limit)items.push(row);
   paths.add(row.path);if(row.path===currentPage)onPage++;total++;
  }
  await store.current(id,manifest.revision);await checkLibraryStamp(store,stamp);
  return {items,total,pageCount:paths.size,...(currentPage===undefined?{}:{onPage}),next:offset+items.length<total?offset+items.length:null,revision:manifest.revision,generation:stamp.generation,visibilityToken:stamp.visibilityToken};
 },{signal});
}
function removeStyle(html,page,id){
 const href=path.posix.relative(path.posix.dirname(page),'source-'+id+'.css'),document=parse(html,{sourceCodeLocationInfo:true});
 for(const node of [...descendants(document)].reverse()){
  if(node.tagName==='link'&&node.parentNode?.tagName==='head'&&attr(node,'rel')==='stylesheet'&&attr(node,'href')===href){
   const loc=node.sourceCodeLocation;html=html.slice(0,loc.startOffset)+html.slice(loc.endOffset);
  }
 }
 return html;
}
function ensureStyle(html,page,id){
 const document=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(document)];
 const href=path.posix.relative(path.posix.dirname(page),'source-'+id+'.css');
 if(nodes.some(n=>n.tagName==='link'&&attr(n,'rel')==='stylesheet'&&attr(n,'href')===href))return html;
 const at=nodes.find(n=>n.tagName==='head')?.sourceCodeLocation?.startTag?.endOffset??nodes.find(n=>n.tagName==='html')?.sourceCodeLocation?.startTag?.endOffset??nodes.find(n=>n.nodeName==='#documentType')?.sourceCodeLocation?.endOffset??0;
 return html.slice(0,at)+'<link rel="stylesheet" href="'+href+'">'+html.slice(at);
}
async function selectedDisplay(store,id,options){
 const {path:pagePath,ordinal,sourceId,sourceRevision,expectedRevision,signal}=options;
 websiteFileName(pagePath);if(!hex(expectedRevision)||!Number.isSafeInteger(ordinal)||ordinal<0)throw new AppError('INVALID');
 const source=await requireSource(store,sourceId,sourceRevision),manifest=await store.current(id,expectedRevision);
 const page=manifest.pages.find(p=>p.path===pagePath);if(!page)throw new AppError('NOT_FOUND');
 const original=await store.readText(manifest.files.find(f=>f.name===pagePath),{signal});
 const selected=parseLocations(original,page,sourceId,sourceRevision).found[ordinal];if(!selected)throw new AppError('NOT_FOUND');
 if(selected.kind!=='block'||!locationOf(selected.node).editable)throw new AppError('CONFLICT');
 const slot=attr(selected.node,displayId),previous=slot===undefined?null:page.entryDisplays?.[slot];
 if(slot!==undefined&&(!previous||previous.id!==sourceId||previous.presentation!==attr(selected.node,displayMode)))throw new AppError('FORMAT');
 const html=await store.readText(source.html,{signal});
 return {manifest,page,source,node:selected.node,slot,previous,html,original};
}
export function placementPresentationOptions(store,id,options){
 const {offset=0,limit=12,signal}=options;
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>40)throw new AppError('INVALID');
 return store.scope(async()=>{
  const {manifest,previous,source,html,node}=await selectedDisplay(store,id,options),choices=entryDisplayChoices(html);
  const items=[...choices.values()].slice(offset,offset+limit).map(({key,kind,title,text})=>({key,kind,title:title||null,preview:text.length>240?text.slice(0,239)+'…':text}));
  const current=choices.get(previous?.choice),unavailable=Boolean(previous&&previous.choice!=='title'&&(!current||previous.presentation==='card'&&!current.text));
  // The record's 3D figures: which ones visitors may open, and which hold too many values for a page.
  const surfaces=(await sourceSurfaces(store,source,{signal})).map(row=>({id:row.id,title:row.title.slice(0,240),fits:Boolean(row.figure)})),open=surfaceChoice(node,surfaces.map(row=>row.id));
  await requireSource(store,source.id,source.revision);await store.current(id,manifest.revision);
  const record={groups:recordPartGroups(html),...(previous?{hidden:[],layout:'article'}:recordPresentation(node))};
  const card={covers:cardCoverChoices(choices),date:cardHasDate(choices),cover:previous?.presentation==='card'&&choices.card.covers.has(previous.cover)?previous.cover:null,showDate:previous?.presentation==='card'&&previous.date===true};
  return {presentation:previous?.presentation??'full',choice:unavailable?null:previous?.choice??null,unavailable,title:source.title,items,next:offset+limit<choices.size?offset+limit:null,record,card,...(surfaces.length?{surfaces,interactive:open}:{}),revision:manifest.revision,sourceRevision:source.revision};
 },{signal});
}
function presentationRequest(options){
 const {presentation,choice=presentation==='card'?'title':null,hidden=[],layout='article',cover=null,date=false,interactive=null}=options;
 // The 3D figures visitors may open. Left out, the copy keeps its choice.
 if(interactive!==null&&(!Array.isArray(interactive)||interactive.length>1000||!interactive.every(researchId)||new Set(interactive).size!==interactive.length))throw new AppError('INVALID');
 if(cover!==null&&(presentation!=='card'||typeof cover!=='string')||typeof date!=='boolean'||date&&presentation!=='card')throw new AppError('INVALID');
 if(!['full','card','section'].includes(presentation)||presentation==='full'&&choice!==null)throw new AppError('INVALID');
 if(!validRecordPresentation({hidden,layout})||presentation!=='full'&&(hidden.length||layout!=='article'))throw new AppError('INVALID');
 return {presentation,choice,hidden,layout,cover,date,interactive};
}
// The saved page with the chosen presentation, or null when nothing changes.
async function presentedPage(store,id,options,{presentation,choice,hidden,layout,cover,date,interactive}){
  const {manifest,page,source,node,slot,previous,html,original}=await selectedDisplay(store,id,options);
  const shown=previous?{hidden:[],layout:'article'}:recordPresentation(node),wanted={hidden:[...new Set(hidden)].sort(),layout};
  const groups=recordPartGroups(html);if(groups.length&&groups.every(group=>wanted.hidden.includes(group)))throw new AppError('INVALID');
  const covers=presentation==='card'&&(cover!==null||date)?entryDisplayChoices(html).card:null;
  if(cover!==null&&!covers.covers.has(cover)||date&&!covers.date)throw new AppError('NOT_FOUND');
  const kept=attr(node,surfaceChoiceKey)??'';let opened=kept;
  if(interactive!==null){
   const figures=await sourceSurfaces(store,source,{signal:options.signal});if(interactive.some(key=>!figures.find(row=>row.id===key)?.figure))throw new AppError('NOT_FOUND');
   const known=figures.map(row=>row.id);if(surfaceChoice(node,known).join()!==known.filter(key=>interactive.includes(key)).join())opened=changedSurfaceChoice(node,known,interactive);
  }
  if(opened===kept&&presentation===(previous?.presentation??'full')&&choice===(previous?.choice??null)&&(presentation!=='full'||JSON.stringify(shown)===JSON.stringify(wanted))&&(presentation!=='card'||(previous?.cover??null)===cover&&(previous?.date===true)===date))return {manifest,page,source,original,unchanged:true};
  // An unchanged full copy keeps its saved parts; another display starts again
  // from the permitted source.
  const loc=node.sourceCodeLocation,current=!previous&&loc.startTag&&loc.endTag?original.slice(loc.startTag.endOffset,loc.endTag.startOffset):null;
  const record=presentation==='full'&&(wanted.hidden.length||layout!=='article'||!previous)?{...wanted,...(current===null?{}:{current})}:null;
  const entries={...page.entryDisplays},key=slot??randomUUID(),display=presentation==='full'?null:{id:source.id,slot:key,presentation,choice,...(cover!==null?{cover}:{}),...(date?{date:true}:{})};
  if(display)entries[key]=display;else delete entries[key];
  const output=renderEntryPlacement(node,{id:source.id,revision:source.revision,title:source.title,visible:true,html,choices:display?entryDisplayChoices(html):null,page:page.path,display,requireChoice:true,record,surfaces:opened});
  const {startOffset,endOffset}=node.sourceCodeLocation;
  let next=original.slice(0,startOffset)+output+original.slice(endOffset);
  const placements=websiteSourcePlacements(next,page.placements);
  const full=placements.some(p=>p.id===source.id&&!p.display&&!p.gallery&&!p.link);
  next=full?ensureStyle(next,page.path,source.id):removeStyle(next,page.path,source.id);
  validateWebsiteHTML(next,{file:page.path,scripts:await store.scripts(manifest.files,manifest)});
  return {manifest,page,source,original,next,placements,entries};
}
export function setPlacementPresentation(store,id,options){
 const wanted=presentationRequest(options),{signal}=options;
 return store.scope(async()=>{
  const {manifest,page,next,placements,entries,unchanged}=await presentedPage(store,id,options,wanted);
  if(unchanged)return store.present(manifest,page.path,{signal});
  const pages=manifest.pages.map(p=>p===page?{...page,placements,entryDisplays:entries}:p);
  const files=await store.siteAssets(manifest.files.filter(f=>f.name!==page.path),manifest.sources,pages);
  files.push(await store.siteFile(id,page.path,next,{signal,draft:page.draft}));
  return store.present(await store.commit({...manifest,files,pages},{signal}),page.path,{signal});
 },{write:true,signal});
}
// The same page as a presentation would save it, without saving: the editor
// shows it in an isolated preview frame with the copy's own stylesheet and
// the entry display stylesheet, which the page may not link yet.
export function previewPlacementPresentation(store,id,options){
 const wanted=presentationRequest(options),{signal}=options;
 return store.scope(async()=>{
  const {manifest,page,source,original,next,unchanged}=await presentedPage(store,id,options,wanted);
  const html=styledPageHTML(localizedRecordPage(fitRecordOutlines(unchanged?original:next)),page.path).html;
  const sourceCSS=source.css?.size?await store.readText(source.css,{signal}):'';
  await store.current(id,manifest.revision);
  return {html,css:{display:entryCSS,source:sourceCSS},path:page.path,revision:manifest.revision,sourceRevision:source.revision};
 },{signal});
}
export function changeWebsitePlacement(store,id,operation,options){
 const {sourceId,sourceRevision,ordinal,path:pagePath,position,signal}=options;
 if(!Number.isInteger(ordinal)||ordinal<0||!['remove','move'].includes(operation)||operation==='remove'&&position!==undefined||operation==='move'&&position===undefined)throw new AppError('INVALID');
 websiteFileName(pagePath);
 return store.scope(async()=>{
  const manifest=await openSourceSite(store,id,options,{withdrawn:operation==='remove'}),page=manifest.pages.find(p=>p.path===pagePath);
  if(!page)throw new AppError('NOT_FOUND');
  const previous=await store.readText(manifest.files.find(f=>f.name===pagePath),{signal});
  const {document,found}=parseLocations(previous,page,sourceId,sourceRevision),selected=found[ordinal];
  if(!selected)throw new AppError('NOT_FOUND');
  if(selected.kind!=='block'||!locationOf(selected.node).editable)throw new AppError('CONFLICT');
  const loc=selected.node.sourceCodeLocation;if(!loc?.endTag)throw new AppError('FORMAT');
  const {startOffset:start,endOffset:end}=loc,block=previous.slice(start,end);
  let html=previous.slice(0,start)+previous.slice(end);
  if(operation==='move'){
   const at=websiteInsertionOffset(document,position);
   if(at>start&&at<end)throw new AppError('INVALID');
   const offset=at<=start?at:at-block.length;html=html.slice(0,offset)+block+html.slice(offset);
  }
  if(html===previous)return store.present(manifest,pagePath,{signal});
  const placements=websiteSourcePlacements(html,page.placements),lastOnPage=!placements.some(p=>p.id===sourceId&&!p.link&&!p.gallery&&!p.display);
  if(lastOnPage)html=removeStyle(html,pagePath,sourceId);
  const pictures=new Set(),recordings=new Set();
  validateWebsiteHTML(html,{file:pagePath,scripts:await store.scripts(manifest.files,manifest),pictures,recordings});
  const entryDisplays={...page.entryDisplays};
  if(operation==='remove')delete entryDisplays[attr(selected.node,displayId)];
  const pages=manifest.pages.map(p=>p===page?{...page,placements,...(page.entryDisplays?{entryDisplays}:{}),pictures:[...pictures],recordings:[...recordings]}:p);
  const sources=[...new Map(pages.flatMap(p=>p.placements.map(({id,revision})=>[id,{id,revision}]))).values()];
  const usedPictures=new Set([...pages.flatMap(p=>p.pictures??[]),...Object.values(manifest.pictureStyles??{}).flat()]),usedRecordings=new Set(pages.flatMap(p=>p.recordings??[]));
  let files=manifest.files.filter(f=>f.name!==pagePath&&(!f.picture||usedPictures.has(f.name))&&(!f.recording||usedRecordings.has(f.name)));
  if(lastOnPage)files=await store.siteAssets(files,sources,pages);
  files.push(await store.siteFile(id,pagePath,html,{signal,draft:page.draft}));
  return store.present(await store.commit({...manifest,files,pages,sources},{signal}),pagePath,{signal});
 },{write:true,signal});
}
