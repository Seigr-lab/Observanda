import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {LOGOS_CSS,isHomeLink,logoOptions,logoImageStyle} from './web/website-logo-place.js';

// A website made in the website editor shows only its own pictures as logos:
// each page may keep up to four in an inert template, and the home page's
// logos are the website's logos. They are placed when the site is previewed or
// published, from the website's own files; no research storage is read.
// A Logos block shows this page's logos or the website's; a page without one
// shows its logos beside the website's name in its header (src/web/website-logo-place.js).
export const LOGOS_ATTRIBUTE='data-observanda-logos';
export const LOGOS_STYLESHEET='website-logos.css';
export {LOGOS_CSS};
export const PAGE_LOGOS_ATTRIBUTE='data-observanda-page-logos';
export const maxPageLogos=4;
function markers(html){
 const document=parse(html,{sourceCodeLocationInfo:true}),all=[...descendants(document)];
 const templates=all.filter(node=>node.tagName==='template'&&attr(node,PAGE_LOGOS_ATTRIBUTE)!==undefined);
 const own=templates.slice(0,1).flatMap(node=>[...descendants(node.content??{})]).filter(node=>node.tagName==='img'&&attr(node,'src')).slice(0,maxPageLogos).map(node=>({src:attr(node,'src'),alt:attr(node,'alt')??''}));
 const options=templates.length?logoOptions(name=>attr(templates[0],name)):null;
 return {document,templates,own,options,nodes:all.filter(node=>node.tagName&&attr(node,LOGOS_ATTRIBUTE)!==undefined)};
}
// The website's logos: the home page's own logos, as names from the site root.
const rootName=(src,page)=>{try{return new URL(src,new URL(page,'https://website.invalid/')).pathname.slice(1);}catch{return null;}};
export function homeLogos(html){
 return markers(html).own.map(logo=>({name:rootName(logo.src,'index.html'),alt:logo.alt})).filter(logo=>logo.name?.startsWith('pictures/'));
}
// How the website's logos show: where pages without a Logos block place them, and their height.
export function homeLogoOptions(html){return markers(html).options??{place:'name',height:null};}
const plan=html=>({home:homeLogos(html),homeOptions:homeLogoOptions(html)});
// Reads the saved home page once; given pages are used as they will be published.
export async function websiteLogoPlan(store,manifest,entries,{signal}={}){
 const given=entries.find(entry=>entry.name==='index.html');
 if(given)return plan(given.html);
 const file=manifest.files.find(row=>row.name==='index.html');
 return file?plan(await store.readText(file,{signal})):{home:[],homeOptions:{place:'name',height:null}};
}

// Fills each Logos block, or adds the automatic one at the top of the page,
// keeping every authored byte around them.
export function applyPageLogos(html,file,{home=[],homeOptions={place:'name',height:null}}={}){
 const {document,nodes,templates,own,options}=markers(html),prefix='../'.repeat(file.split('/').length-1);
 const image=(src,alt,height)=>{const style=logoImageStyle(height);return '<img src="'+esc(src)+'" alt="'+esc(alt)+'"'+(style?' style="'+style+'"':'')+'>';};
 // The page's own pictures are already written relative to the page.
 const ownMarkup=own.map(logo=>image(logo.src,logo.alt,options?.height)).join('');
 const homeMarkup=home.map(logo=>image(prefix+logo.name,logo.alt,homeOptions.height)).join('');
 const automatic=()=>ownMarkup||homeMarkup;
 const edits=templates.flatMap(node=>node.sourceCodeLocation?[[node.sourceCodeLocation.startOffset,node.sourceCodeLocation.endOffset,'']]:[]);let shown=false;
 for(const node of nodes){
  const location=node.sourceCodeLocation,scope=attr(node,LOGOS_ATTRIBUTE);if(!location?.startTag||!location.endTag)continue;
  const markup=scope==='auto'?automatic():scope==='home'?homeMarkup:'';if(markup)shown=true;
  edits.push([location.startTag.endOffset,location.endTag.startOffset,markup]);
 }
 const body=[...descendants(document)].find(node=>node.tagName==='body');
 if(!nodes.length&&body?.sourceCodeLocation?.startTag){
  const markup=automatic(),where=(ownMarkup?options:homeOptions)?.place??'name';
  if(markup&&where!=='blocks'){
   const place=automaticPlace(body,file,where);
   if(place.inline)edits.push([place.at,place.at,'<span class="site-logos" '+LOGOS_ATTRIBUTE+'="auto">'+markup+'</span>']);
   else edits.push([place.at,place.at,'<div class="site-logos" '+LOGOS_ATTRIBUTE+'="auto">'+markup+'</div>']);
   shown=true;
  }
 }
 if(!shown)return {html:edits.length?splice(html,edits):html,shown};
 const head=[...descendants(document)].find(node=>node.tagName==='head')?.sourceCodeLocation?.endTag;
 if(head)edits.push([head.startOffset,head.startOffset,'<link rel="stylesheet" href="'+esc(prefix+LOGOS_STYLESHEET)+'">']);
 return {html:splice(html,edits),shown};
}
// Where a page without a Logos block shows its logos: inside the header's link to the home page,
// before the website's name; else at the start of the header; else at the top of the page.
function automaticPlace(body,file,where='name'){
 const children=(body.childNodes??[]).filter(node=>node.tagName),header=children.find(node=>node.tagName==='header');
 if(where==='name'&&header?.sourceCodeLocation?.startTag){
  const link=[...descendants(header)].find(node=>node.tagName==='a'&&isHomeLink(attr(node,'href'),file)&&node.sourceCodeLocation?.startTag);
  return {inline:true,at:(link??header).sourceCodeLocation.startTag.endOffset};
 }
 const first=children[0],skip=first?.tagName==='a'&&(attr(first,'href')??'').startsWith('#');
 return {inline:false,at:skip?first.sourceCodeLocation.endOffset:body.sourceCodeLocation.startTag.endOffset};
}
// The home page with these website logos, as its own pictures from the site root.
export function withHomeLogos(html,logos,{place='name',height=null}={}){
 const {document,templates}=markers(html),edits=templates.flatMap(node=>node.sourceCodeLocation?[[node.sourceCodeLocation.startOffset,node.sourceCodeLocation.endOffset,'']]:[]);
 if(logos.length){
  const head=[...descendants(document)].find(node=>node.tagName==='head')?.sourceCodeLocation?.endTag;if(!head)throw new AppError('INVALID');
  const settings=(place!=='name'?' data-logo-place="'+esc(place)+'"':'')+(height?' data-logo-height="'+height+'"':'');
  edits.push([head.startOffset,head.startOffset,'<template '+PAGE_LOGOS_ATTRIBUTE+settings+'>'+logos.map(logo=>'<img src="'+esc(logo.name)+'" alt="'+esc(logo.alt)+'">').join('')+'</template>']);
 }
 return edits.length?splice(html,edits):html;
}
// Gives a set of output pages their logos and adds the logos stylesheet once.
export async function applyWebsiteLogos(store,manifest,files,descriptors,{signal}={}){
 const entries=[];
 for(const [name,content] of files){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  entries.push({name,html:(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8')});
 }
 const plan=await websiteLogoPlan(store,manifest,entries,{signal});let shown=false;
 for(const entry of entries){
  const output=applyPageLogos(entry.html,entry.name,plan);if(output.html===entry.html)continue;
  files.set(entry.name,Buffer.from(output.html));shown||=output.shown;
 }
 if(!shown)return [];
 if(files.has(LOGOS_STYLESHEET)||descriptors.has(LOGOS_STYLESHEET))throw new AppError('CONFLICT');
 files.set(LOGOS_STYLESHEET,Buffer.from(LOGOS_CSS));
 return [LOGOS_STYLESHEET];
}
function splice(html,edits){
 let output=html;
 for(const [start,end,text] of edits.sort((a,b)=>b[0]-a[0]||b[1]-a[1]))output=output.slice(0,start)+text+output.slice(end);
 return output;
}
