import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit,websiteLocalURL} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {assertPublicFields} from './privacy.js';
import {resolveLanguage} from './web/i18n/runtime.js';
import {retainedFigureTranslator} from './retained-figure-localization.js';
import {surfacePageText} from './publication-surface-figure.js';
import {surfaceChoiceKey,surfaceChoice,sourceSurfaces} from './website-surface-choice.js';

// A 3D figure on a published page is its picture. Where the author let visitors open it in
// 3D, publishing writes the figure's values beside the picture and links the 3D view's
// script and stylesheet, both in their current version. The saved page holds only the
// choice, and the published page never does: what the record no longer shares has no name
// and no number on it. The values come from the permitted copy of the record.
export const SURFACE_SCRIPT='public-surface.js',SURFACE_STYLESHEET='public-surface.css';
const sourceOf=node=>attr(node,'data-observanda-source');
const named=(node,name,page,file)=>{const value=attr(node,name),local=value===undefined?null:websiteLocalURL(value,page);return local&&path.posix.basename(local)===file?local:null;};
const stylesheet=node=>node.tagName==='link'&&(attr(node,'rel')??'').toLowerCase().split(/\s+/).includes('stylesheet');
const hasClass=(node,name)=>(attr(node,'class')??'').split(/\s+/).includes(name);

// The page as published, and the site files of the 3D view it links.
export async function publishSurfacePage(store,html,page,{signal,source:read=store.sourceReader()}={}){
 if(!html.includes(surfaceChoiceKey)&&!html.includes(SURFACE_SCRIPT))return {html,files:[]};
 const document=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(document)],edits=[],files=new Set();let script=false,style=false,placed=false;
 for(const node of nodes){
  const linked=node.tagName==='script'?named(node,'src',page,SURFACE_SCRIPT):stylesheet(node)?named(node,'href',page,SURFACE_STYLESHEET):null;
  if(linked){files.add(linked);if(node.tagName==='script')script=true;else style=true;}
 }
 const language=resolveLanguage(attr(nodes.find(node=>node.tagName==='html')??{},'lang')),translate=await retainedFigureTranslator(language);
 for(const node of nodes){
  const choice=node.sourceCodeLocation?.attrs?.[surfaceChoiceKey];if(!choice)continue;
  edits.push({start:choice.startOffset-1,end:choice.endOffset,text:''});
  const id=sourceOf(node);if(!/^[a-f0-9]{64}$/.test(id??''))continue;signal?.throwIfAborted();
  const copy=await read(id);if(!copy?.visible||copy.target!=='website'||copy.revision!==attr(node,'data-observanda-source-revision'))continue;
  const figures=new Map((await sourceSurfaces(store,copy,{signal})).filter(row=>row.figure).map(row=>[row.id,row.figure]));
  for(const figureId of surfaceChoice(node,[...figures.keys()])){
   const figure=[...descendants(node)].find(child=>child.tagName==='figure'&&attr(child,'data-observanda-part')==='figure:'+figureId);
   const still=figure&&[...descendants(figure)].find(child=>hasClass(child,'figure-reading-view')),at=still?.sourceCodeLocation?.endTag?.endOffset;if(!at)continue;
   const value=figures.get(figureId);assertPublicFields([{field:'3D figure',value}]);placed=true;
   edits.push({start:at,end:at,text:'<div class="public-surface" data-public-surface="1" data-public-surface-figure="'+esc(surfacePageText(value))+'" hidden><button type="button" class="public-surface-button" aria-expanded="false">'+esc(translate('surfaceViewer','publicOpen'))+'</button></div>'});
  }
 }
 const head=nodes.find(node=>node.tagName==='head')?.sourceCodeLocation?.endTag?.startOffset;
 if(placed&&head!==undefined){
  const base=path.posix.dirname(page),tags=[];
  if(!style){tags.push('<link rel="stylesheet" href="'+esc(path.posix.relative(base,SURFACE_STYLESHEET))+'">');files.add(SURFACE_STYLESHEET);}
  if(!script){tags.push('<script defer src="'+esc(path.posix.relative(base,SURFACE_SCRIPT))+'"></script>');files.add(SURFACE_SCRIPT);}
  if(tags.length)edits.push({start:head,end:head,text:tags.join('')});
 }
 if(!edits.length)return {html,files:[...files]};
 for(const {start,end,text} of edits.sort((a,b)=>b.start-a.start))html=html.slice(0,start)+text+html.slice(end);
 if(Buffer.byteLength(html)>websiteHTMLByteLimit)throw new AppError('LIMIT');
 return {html,files:[...files]};
}

// The current text of the 3D view's own files.
export async function surfaceViewerText(name){
 const text=file=>readFile(new URL('./web/'+file,import.meta.url),'utf8');
 return path.posix.basename(name)===SURFACE_SCRIPT?text('vendor/public-surface.js'):await text('public-surface.css')+await text('surface-viewer.css');
}

export async function applySurfaceViewer(store,files,{signal,source}={}){
 const used=new Set();
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=await publishSurfacePage(store,html,name,{signal,source});
  if(output.html!==html)files.set(name,Buffer.from(output.html));
  for(const file of output.files)used.add(file);
 }
 for(const name of used)files.set(name,Buffer.from(await surfaceViewerText(name)));
 return [...used];
}
