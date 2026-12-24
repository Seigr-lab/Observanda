import path from 'node:path';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {pictureSizeSets} from './website-picture-library.js';
import {websiteFileName,websiteLocalURL,validateWebsiteCSS,validateWebsiteHTML} from './website-file-policy.js';
import {fileReferences,replaceWebsiteStyleURLs} from './website-page-dependencies.js';
import {movedWebsiteText} from './website-page-paths.js';
import {escapeWebsiteText} from './website-file-html.js';
import {mapImageCandidates} from './web/website-image-candidates.js';
import {websiteReferencePath} from './web/website-local-fragment.js';
import {withPreparedRecording} from './website-recordings.js';
import {websiteDownloadLimit} from './website-downloads.js';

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
 const {files,pages:_pages,editHistory,publicPageFiles,id,revision,...settings}=manifest,found=new Set();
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
   ...(file.label?{label:file.label}:{}),...(file.picture||file.recording?{managed:true}:{}),...(file.draft?{draft:true}:{}),...(set?{sizes:set}:{}),uses:[...used.values()]});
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

// Rename and replace change every page, stylesheet, component and setting that uses the file in
// one new version of the website, so nothing is left pointing at a file that is no longer there.
// `edit(text,name)` gives a document's new text; `renamed` maps old file names to new ones in the
// website's settings. The files the change takes away must be used nowhere afterwards.
const settingKeys=new Set(['files','pages','components','editHistory','publicPageFiles','sources','feeds','id','revision','version']);
function renamedValue(value,renamed){
 if(typeof value==='string')return renamed.get(value)??value;
 if(Array.isArray(value))return value.map(item=>renamedValue(item,renamed));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,renamedValue(item,renamed)]));
 return value;
}
async function changedSite(store,manifest,{affected,edit,renamed,files,signal}){
 const scripts=await store.scripts(manifest.files,manifest),pages=new Map(manifest.pages.map(page=>[page.path,page])),styles={...manifest.pictureStyles};
 const next=[];
 for(const file of files){
  signal?.throwIfAborted();
  if(file.sourceId||file.feedAsset||!/\.(?:html|css)$/.test(file.name)||!(await fileReferences(store,file,signal)).some(ref=>affected.has(ref.name))){next.push(file);continue;}
  const text=await store.readText(file,{signal}),edited=edit(text,file.name);
  if(edited===text){next.push(file);continue;}
  const page=pages.get(file.name);
  if(file.name.endsWith('.css')){const pictures=new Set();validateWebsiteCSS(edited,{file:file.name,pictures});if(styles[file.name]||pictures.size)styles[file.name]=[...pictures];}
  else{
   const pictures=new Set(),recordings=new Set(),pictureSets=new Map();validateWebsiteHTML(edited,{scripts,file:file.name,pictures,recordings,pictureSets});
   if(page){const {pictureSets:_sets,...rest}=page;pages.set(file.name,{...rest,pictures:[...pictures],recordings:[...recordings],...(pictureSets.size?{pictureSets:[...pictureSets.values()]}:{})});}
  }
  next.push({...file,...await store.siteFile(manifest.id,file.name,edited,{draft:file.draft,signal})});
 }
 // Fields of a page that name the file (a component's picture, for example) are changed too.
 const renamedPage=({path:at,...rest})=>({path:at,...renamedValue(rest,renamed)});
 const candidate={...manifest,files:next,pages:manifest.pages.map(page=>renamedPage(pages.get(page.path))),...(manifest.pictureStyles||Object.keys(styles).length?{pictureStyles:styles}:{})};
 if(manifest.components)candidate.components=manifest.components.map(main=>{const next=renamedValue(main,renamed);return typeof main.html==='string'?{...next,html:edit(main.html,'index.html')}:next;});
 for(const [key,value] of Object.entries(manifest))if(!settingKeys.has(key)&&key!=='pictureStyles')candidate[key]=renamedValue(value,renamed);
 const uses=websiteMediaUses(candidate);
 for(const name of affected)if(!candidate.files.some(file=>file.name===name)&&uses.has(name))throw new AppError('CONFLICT');
 return candidate;
}
async function listed(store,manifest,name,signal){
 if(typeof name!=='string')throw new AppError('INVALID');
 const item=(await mediaOf(store,manifest,signal)).find(row=>row.name===name);if(!item)throw new AppError('NOT_FOUND');
 return item;
}
async function finish(store,manifest,candidate,signal){
 await store.assertSources(candidate,{base:manifest});
 return {revision:(await store.commit(candidate,{signal})).revision};
}
const extension=name=>/\.([^./]+)$/.exec(name)?.[1].toLowerCase()??'';
// Pictures and recordings added in the editor keep the file names the editor gives them, which it
// relies on; renaming one gives it the name shown in the editor (its label). Any other file gets
// the new name, in any folder, keeping its file type, and every page, stylesheet and setting that
// uses it is changed to the new name.
const labelLimit=200;
export function renameWebsiteMedia(store,siteId,{expectedRevision,name,to,signal}){
 if(typeof to!=='string')throw new AppError('INVALID');
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),item=await listed(store,manifest,name,signal);
  const former=manifest.files.find(file=>file.name===name);
  if(former.picture||former.recording){
   const label=to.trim();if(label.length>labelLimit)throw new AppError('INVALID');
   if((former.label??'')===label)return {revision:manifest.revision,name,label};
   const files=manifest.files.map(file=>{if(file!==former)return file;const {label:_old,...rest}=file;return label?{...rest,label}:rest;});
   return {...await finish(store,manifest,{...manifest,files},signal),name,label};
  }
  try{websiteFileName(to);}catch{throw new AppError('WEBSITE_MEDIA_NAME');}
  // A page links to a file by its name as written, so the name holds no space, %, :, ? or backslash.
  if(websiteReferencePath(to)!==to)throw new AppError('WEBSITE_MEDIA_NAME');
  if(to===name)return {revision:manifest.revision,name};
  if(extension(to)!==extension(name)||codeName.test(to))throw new AppError('WEBSITE_MEDIA_TYPE');
  if(manifest.files.some(file=>file.name.toLowerCase()===to.toLowerCase()&&file.name!==name))throw new AppError('WEBSITE_MEDIA_EXISTS');
  const files=manifest.files.map(file=>file===former?{...file,name:to}:file);
  const candidate=await changedSite(store,manifest,{affected:new Set([item.name]),renamed:new Map([[name,to]]),files,signal,
   edit:(text,file)=>movedWebsiteText(text,file,file,name,to)});
  return {...await finish(store,manifest,candidate,signal),name:to};
 },{write:true,signal});
}
// The pictures in an <img> or <source> that showed the replaced picture show the new one, in all
// its sizes; links and style addresses to it lead to the new picture's largest size.
function replacedPictureText(text,file,members,replacement){
 const largest=replacement.at(-1),address=name=>path.posix.relative(path.posix.dirname(file),name);
 const old=url=>{const name=websiteLocalURL(url,file);return Boolean(name)&&members.has(name);};
 const set=replacement.length>1?replacement.map(row=>address(row.name)+' '+row.width+'w').join(', '):null;
 const single=url=>old(url)?address(largest.name):url;
 const style=css=>replaceWebsiteStyleURLs(css,value=>old(value)?'url("'+address(largest.name).replaceAll('\\','\\\\').replaceAll('"','\\"')+'")':undefined,{authoredOnly:true});
 if(file.endsWith('.css'))return style(text);
 const edits=[],pending=[parse(text,{sourceCodeLocationInfo:true})];
 const attribute=(location,attr,value)=>{const name=attr.prefix?attr.prefix+':'+attr.name:attr.name;edits.push({start:location.startOffset,end:location.endOffset,replacement:value===null?'':name+'="'+escapeWebsiteText(value)+'"'});};
 while(pending.length){
  const node=pending.pop(),loc=node.sourceCodeLocation;
  if(node.tagName==='style'&&loc?.endTag){const start=loc.startTag.endOffset,end=loc.endTag.startOffset,css=text.slice(start,end),value=style(css);if(value!==css)edits.push({start,end,replacement:value});}
  const attrs=node.attrs??[],get=name=>attrs.find(attr=>attr.name===name&&!attr.prefix);
  const candidates=value=>{const names=[];mapImageCandidates(value,url=>{names.push(url);return url;});return names;};
  const picture=(node.tagName==='img'||node.tagName==='source')&&(old(get('src')?.value??'')||candidates(get('srcset')?.value??'').some(old));
  for(const attr of attrs){
   const location=loc?.attrs?.[attr.name];if(!location)continue;
   if(picture&&attr.name==='srcset'){attribute(location,attr,set??(node.tagName==='source'?address(largest.name):null));continue;}
   if(picture&&attr.name==='src'){if(attr.value!==address(largest.name))attribute(location,attr,address(largest.name));continue;}
   if(picture&&node.tagName==='img'&&(attr.name==='width'||attr.name==='height')){const value=String(attr.name==='width'?largest.width:largest.height);if(attr.value!==value)attribute(location,attr,value);continue;}
   const value=attr.name==='style'?style(attr.value):['href','src','poster','background'].includes(attr.name)?single(attr.value):attr.name==='srcset'?mapImageCandidates(attr.value,single):attr.value;
   if(value!==attr.value)attribute(location,attr,value);
  }
  if(node.content)pending.push(node.content);
  for(const child of node.childNodes??[])if(child.tagName)pending.push(child);
 }
 if(!edits.length)return text;
 edits.sort((a,b)=>a.start-b.start);
 const parts=[];let at=0;for(const {start,end,replacement} of edits){parts.push(text.slice(at,start),replacement);at=end;}
 parts.push(text.slice(at));return parts.join('');
}
// A picture replaced by another, prepared by the editor like any added picture (its sizes, or one
// drawing). Everything that showed the old picture, in any of its sizes, shows the new one; the
// old picture's files leave the website.
export function replaceWebsitePicture(store,siteId,{expectedRevision,name,pictures,receivePictures,signal}){
 if(!Array.isArray(pictures)||!pictures.length||pictures.length>8||pictures.some(row=>!Number.isSafeInteger(row?.width)||row.width<1||!Number.isSafeInteger(row?.height)||row.height<1))throw new AppError('INVALID');
 const replacement=[...pictures].sort((a,b)=>a.width-b.width);
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),item=await listed(store,manifest,name,signal);
  if(item.kind!=='picture')throw new AppError('WEBSITE_MEDIA_TYPE');
  const members=new Set(item.sizes?.map(row=>row.name)??[name]),added=[],prior=new Set(manifest.files.map(file=>file.blob));
  // The new picture keeps the name shown in the editor; an imported file's own name becomes it.
  const former=manifest.files.find(file=>file.name===name),label=former.label??(former.picture?'':name.split('/').pop());
  try{
   for await(const upload of receivePictures()){
    if(!replacement.some(row=>row.name===upload.name)||manifest.files.some(file=>file.name===upload.name))throw new AppError('INVALID');
    added.push({...await store.siteFile(manifest.id,upload.name,upload.bytes,{draft:item.draft,signal}),picture:true,...(label?{label}:{})});
   }
   if(added.length!==replacement.length)throw new AppError('INVALID');
   const files=[...manifest.files.filter(file=>!members.has(file.name)),...added];
   const candidate=await changedSite(store,manifest,{affected:members,renamed:new Map([...members].map(member=>[member,replacement.at(-1).name])),files,signal,
    edit:(text,file)=>replacedPictureText(text,file,members,replacement)});
   return {...await finish(store,manifest,candidate,signal),name:replacement.at(-1).name};
  }catch(error){for(const file of added)if(!prior.has(file.blob))await store.discardStaged(file.blob).catch(()=>{});throw error;}
 },{write:true,signal});
}
// Any other file replaced by a new one of the same file type. A recording is prepared the way an
// added recording is (converted, without its metadata) and placed under a new name everywhere the
// old one was used; any other file keeps its name, so everything that uses it gets the new one.
export async function replaceWebsiteFile(store,siteId,{expectedRevision,name,fileName,size,bytes,signal}){
 if(typeof fileName!=='string'||fileName.length>255||!Number.isSafeInteger(size)||size<=0||typeof bytes!=='function')throw new AppError('INVALID');
 const check=async manifest=>{
  const item=await listed(store,manifest,name,signal),former=manifest.files.find(file=>file.name===name);
  if(item.kind==='picture')throw new AppError('WEBSITE_MEDIA_TYPE');
  if(former.recording&&(!/^recordings\/.+\.(?:wav|mp4)$/.test(name)||fileType(fileName)!==(item.kind==='audio'?'audio/':item.kind==='video'?'video/':'-')))throw new AppError('WEBSITE_MEDIA_TYPE');
  if(!former.recording&&extension(fileName)!==extension(name))throw new AppError('WEBSITE_MEDIA_TYPE');
  return former;
 };
 const known=await store.scope(async()=>check(await store.current(siteId,expectedRevision)),{signal});
 if(known.recording){
  // The recording is converted first, while the website stays open for other work; the change is
  // then made to the same version of the website the author saw.
  const to='recordings/'+crypto.randomUUID()+'.'+extension(name);
  return withPreparedRecording(store,{name:to,size,bytes,signal},prepared=>store.scope(async()=>{
   const manifest=await store.current(siteId,expectedRevision),former=await check(manifest);
   const added={...await store.siteFile(manifest.id,to,prepared,{draft:former.draft,signal}),recording:true,...(former.label?{label:former.label}:{})};
   try{
    const files=[...manifest.files.filter(file=>file!==former),added];
    const candidate=await changedSite(store,manifest,{affected:new Set([name]),renamed:new Map([[name,to]]),files,signal,edit:(text,file)=>movedWebsiteText(text,file,file,name,to)});
    return {...await finish(store,manifest,candidate,signal),name:to};
   }catch(error){if(!manifest.files.some(file=>file.blob===added.blob))await store.discardStaged(added.blob).catch(()=>{});throw error;}
  },{write:true,signal}));
 }
 if(size>websiteDownloadLimit)throw new AppError('LIMIT');
 const chunks=[];let read=0;for await(const chunk of bytes()){read+=chunk.length;chunks.push(chunk);}
 if(read!==size)throw new AppError('INVALID');
 const content=Buffer.concat(chunks,read);
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),former=await check(manifest);
  const descriptor=await store.siteFile(manifest.id,name,content,{draft:former.draft,signal});
  if(descriptor.contentType!==former.contentType){if(!manifest.files.some(file=>file.blob===descriptor.blob))await store.discardStaged(descriptor.blob).catch(()=>{});throw new AppError('WEBSITE_MEDIA_TYPE');}
  const candidate={...manifest,files:manifest.files.map(file=>file===former?{...former,...descriptor}:file)};
  return {...await finish(store,manifest,candidate,signal),name};
 },{write:true,signal});
}
const fileType=name=>/\.(?:wav|mp3|m4a|aac|ogg|oga|flac|opus|weba)$/i.test(name)?'audio/':/\.(?:mp4|m4v|mov|webm|ogv|mkv)$/i.test(name)?'video/':'';
// The body of a file replacement: a length, the request as JSON, then the file itself. The file is
// read as it arrives, and must have exactly the size the request names.
export async function readMediaReplacement(request,signal){
 const iterator=request[Symbol.asyncIterator]();let chunk=Buffer.alloc(0);
 const invalid=()=>{throw new AppError('INVALID');};
 async function read(size){
  const result=Buffer.allocUnsafe(size);let at=0;
  while(at<size){signal?.throwIfAborted();if(!chunk.length){const next=await iterator.next();if(next.done)invalid();chunk=next.value;}const count=Math.min(chunk.length,size-at);chunk.copy(result,at,0,count);chunk=chunk.subarray(count);at+=count;}
  return result;
 }
 const length=(await read(4)).readUInt32BE();if(!length||length>64*1024)invalid();
 let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await read(length)));}catch{invalid();}
 const allowed=new Set(['siteId','expectedRevision','name','fileName','size']);
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!allowed.has(key)))invalid();
 let used=false;
 async function* bytes(){
  if(used)invalid();used=true;let size=0;
  while(true){
   signal?.throwIfAborted();
   if(chunk.length){size+=chunk.length;if(size>data.size)invalid();yield chunk;chunk=Buffer.alloc(0);}
   const next=await iterator.next();if(next.done)break;chunk=next.value;
  }
  if(size!==data.size)invalid();
 }
 return {data,bytes};
}
