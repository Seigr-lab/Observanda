import {AppError} from './errors.js';
import {pictureSizeSets} from './website-picture-library.js';

// The website's media organizer: every picture, recording and file the website holds, with where
// each is used, and the removal of those nothing uses. Pictures and files of lab book content belong
// to their records and are not listed. Pages, stylesheets and scripts are the website itself.
const kinds=['picture','audio','video','document'];
const code=/^(?:text\/(?:html|css|javascript)|application\/(?:javascript|json|manifest\+json)|font\/)/;
const codeName=/\.(?:html?|css|m?js|json|woff2?|ttf|otf)$/i;
const pageSize=60,removeLimit=200;
function mediaKind(file){
 if(file.sourceId||file.feedAsset||code.test(file.contentType)||codeName.test(file.name))return null;
 const type=file.contentType.split('/')[0];
 return type==='image'?'picture':type==='audio'?'audio':type==='video'?'video':'document';
}
// Names written in a stored value: the value itself, and each address in a longer text.
function namesIn(value,found,names){
 if(typeof value==='string'){
  if(names.has(value)){found.add(value);return;}
  if(value.length>200000)return;
  for(const token of value.split(/[\s"'()<>,=;]+/)){const name=token.replace(/^(?:\.\.?\/)+|^\//,'').split(/[?#]/)[0];if(names.has(name))found.add(name);}
 }else if(Array.isArray(value))for(const item of value)namesIn(item,found,names);
 else if(value&&typeof value==='object')for(const item of Object.values(value))namesIn(item,found,names);
}
// Where each file is used: pages (archived and unpublished ones too), stylesheets, other files of the
// website, and the website's own settings (search and sharing, designs, components and the like).
// Earlier versions keep their own copies and do not count.
export function websiteMediaUses(manifest){
 const uses=new Map(),names=new Set(manifest.files.map(file=>file.name)),pages=new Map(manifest.pages.map(page=>[page.path,page]));
 const keyOf=use=>use.kind+':'+(use.path??use.name??'');
 const add=(name,use)=>{if(!uses.has(name))uses.set(name,new Map());uses.get(name).set(keyOf(use),use);};
 const pageUse=page=>({kind:'page',path:page.path,title:page.title??'',...(page.draft?{draft:true}:{}),...(page.archived?{archived:true}:{})});
 for(const file of manifest.files)for(const reference of file.references??[]){
  if(!names.has(reference.name)||reference.name===file.name)continue;
  const page=pages.get(file.name);
  add(reference.name,page?pageUse(page):file.name.endsWith('.css')?{kind:'style',name:file.name}:{kind:'file',name:file.name});
 }
 for(const page of manifest.pages){const found=new Set();namesIn({...page,path:undefined},found,names);for(const name of found)add(name,pageUse(page));}
 const {files,pages:_pages,editHistory,id,revision,...settings}=manifest,found=new Set();
 namesIn(settings,found,names);for(const name of found)add(name,{kind:'site'});
 return new Map([...uses].map(([name,map])=>[name,[...map.values()]]));
}
async function mediaOf(store,manifest,signal){
 const uses=websiteMediaUses(manifest),{sizes,smaller}=await pictureSizeSets(store,manifest,signal),stored=new Map(manifest.files.map(file=>[file.name,file]));
 const items=[];
 for(const file of manifest.files){
  const kind=mediaKind(file);if(!kind||smaller.has(file.name)&&!sizes.has(file.name))continue;
  const set=sizes.get(file.name)?.map(([name,width])=>({name,width}))??null,members=set?set.map(row=>row.name):[file.name];
  const used=new Map();for(const name of members)for(const use of uses.get(name)??[])used.set(use.kind+':'+(use.path??use.name??''),use);
  items.push({name:file.name,kind,contentType:file.contentType,size:members.reduce((sum,name)=>sum+(stored.get(name)?.size??0),0),
   ...(file.label?{label:file.label}:{}),...(file.draft?{draft:true}:{}),...(set?{sizes:set}:{}),uses:[...used.values()]});
 }
 return items.sort((a,b)=>a.name.localeCompare(b.name));
}
export function websiteMediaFiles(store,siteId,{expectedRevision,kind='all',usage='all',query='',offset=0,signal}={}){
 if(!['all',...kinds].includes(kind)||!['all','used','unused'].includes(usage)||typeof query!=='string'||query.length>160||!Number.isSafeInteger(offset)||offset<0)throw new AppError('INVALID');
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),all=await mediaOf(store,manifest,signal),term=query.trim().toLocaleLowerCase();
  const unused=all.filter(item=>!item.uses.length);
  const shown=all.filter(item=>(kind==='all'||item.kind===kind)&&(usage==='all'||(usage==='unused')===!item.uses.length)&&(!term||item.name.toLocaleLowerCase().includes(term)||item.label?.toLocaleLowerCase().includes(term)));
  signal?.throwIfAborted();
  return {revision:manifest.revision,items:shown.slice(offset,offset+pageSize),total:shown.length,next:offset+pageSize<shown.length?offset+pageSize:null,
   counts:{all:all.length,unused:unused.length,unusedBytes:unused.reduce((sum,item)=>sum+item.size,0)}};
 },{signal});
}
// Removes media nothing uses, each with all its sizes. Something used is refused: the website
// would show a missing picture or file. The website's earlier versions keep their own copies.
export function removeWebsiteMedia(store,siteId,{expectedRevision,names,signal}){
 if(!Array.isArray(names)||!names.length||names.length>removeLimit||names.some(name=>typeof name!=='string')||new Set(names).size!==names.length)throw new AppError('INVALID');
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),items=new Map((await mediaOf(store,manifest,signal)).map(item=>[item.name,item]));
  const removed=new Set();
  for(const name of names){
   const item=items.get(name);if(!item)throw new AppError('NOT_FOUND');if(item.uses.length)throw new AppError('CONFLICT');
   for(const member of item.sizes?.map(row=>row.name)??[name])removed.add(member);
  }
  const saved=await store.commit({...manifest,files:manifest.files.filter(file=>!removed.has(file.name))},{signal});
  return {revision:saved.revision,removed:removed.size};
 },{write:true,signal});
}
