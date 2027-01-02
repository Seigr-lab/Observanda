// A 3D surface figure as readers meet it: its still picture first, in their language
// and described by the figure's own description. The view to turn is fetched only when
// it is asked for, one surface at a time, and is released when it is closed or when
// the reader goes away. Every request names the one revision that is being read.
import './i18n/catalogues/surfaceViewer.js';
import './i18n/catalogues/surfaceReading.js';
import {t,language,onLanguageChange} from './i18n/index.js';
import {figureReadingView} from './figure-reading-view.js';
import {retryModule} from './retry-module.js';
const text=(key,args)=>t('surfaceReading',key,args),viewerText=(key,args)=>t('surfaceViewer',key,args);
const viewerModule=retryModule(()=>import('./surface-viewer.js'),'/surface-viewer.js');
const element=(name,attributes={},content='')=>{const node=document.createElement(name);for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);node.textContent=content;return node;};
// request(fields,{signal}) reads the figure; downloadURL(format,revision,language) names a
// download, or gives null for a picture that can only be kept as it is shown.
export function mountSurfaceReading(host,{request,downloadURL,title=''}){
 const life=new AbortController();let revision=null,header=null,viewer=null,pictureURL=null,drawing=0,disposed=false,opening=false,drawable=true;
 const still=element('div',{'data-surface-still':''}),status=element('p',{role:'status'}),retry=element('button',{type:'button',class:'button',hidden:''}),open=element('button',{type:'button',class:'button',hidden:'','aria-expanded':'false'}),view=element('div',{hidden:'','data-surface-view':''}),note=element('p',{class:'surface-reading-note',hidden:''}),downloads=element('p',{class:'inline-actions',hidden:''});
 const section=element('div',{class:'surface-reading'}),actions=element('div',{class:'inline-actions'});actions.append(open,retry);section.append(still,note,actions,status,view,downloads);host.replaceChildren(section);
 const say=(message='',again=false)=>{status.textContent=message;status.hidden=!message;retry.hidden=!again;};
 const current=()=>!disposed&&host.isConnected;
 function labels(){open.textContent=viewerText(viewer?'publicClose':'publicOpen');open.setAttribute('aria-expanded',String(Boolean(viewer)));retry.textContent=viewerText('retry');}
 function links(){
  downloads.replaceChildren(document.createTextNode(text('download')+' '));
  for(const format of ['svg','csv','json']){const href=downloadURL(format,revision,language())??(format==='svg'?pictureURL:null);if(href)downloads.append(element('a',{class:'button',href,download:'figure.'+format},text(format)));}
  downloads.hidden=false;
 }
 async function picture(){
  const turn=++drawing;say(text('loading'));labels();
  try{
   if(!header){const result=await request({operation:'header'},{signal:life.signal});if(!current()||turn!==drawing)return;if(result?.surface!==true||!result.header)throw Error(text('failed'));header=result.header;revision=result.revision;}
   const chosen=language(),result=await request({operation:'surface-still',language:chosen,expectedRevision:revision},{signal:life.signal});
   if(!current()||turn!==drawing)return;if(typeof result?.svg!=='string')throw Error(text('failed'));
   if(pictureURL)URL.revokeObjectURL(pictureURL);pictureURL=URL.createObjectURL(new Blob([result.svg],{type:'image/svg+xml'}));
   still.innerHTML=figureReadingView('<img decoding="async">',header.title||title);const image=still.querySelector('img');image.alt=header.description.trim()||header.title||title;image.src=pictureURL;
   note.textContent=header.note;note.hidden=!header.note.trim();say(drawable?'':viewerText('unavailable'));open.hidden=!drawable;labels();links();
  }catch(error){if(current()&&turn===drawing&&error?.name!=='AbortError')say(error?.message||text('failed'),true);}
 }
 function close(){viewer?.dispose();viewer=null;view.hidden=true;still.hidden=false;view.replaceChildren();if(!disposed)labels();}
 async function show(){
  if(opening||viewer)return;opening=true;open.disabled=true;
  try{
   const {mountSurfaceViewer}=await viewerModule();if(!current())return;view.hidden=false;
   const mounted=mountSurfaceViewer(view,{translate:viewerText,language:language(),load:{figure:header,surface:async(id,{signal}={})=>{const result=await request({operation:'surface',selection:{id},expectedRevision:revision},{signal:signal?AbortSignal.any([signal,life.signal]):life.signal});if(!result?.surface)throw Error(text('failed'));return result.surface;}},onUnavailable:()=>{drawable=false;}});
   if(!drawable){mounted.dispose();view.hidden=true;open.hidden=true;say(viewerText('unavailable'));return;}
   viewer=mounted;still.hidden=true;say();labels();
  }catch{if(current()){view.hidden=true;say(viewerText('figureFailed'));}}
  finally{opening=false;open.disabled=false;}
 }
 open.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(viewer)close();else void show();});
 retry.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();void picture();});
 const unlisten=onLanguageChange(()=>{if(!current())return;const shown=Boolean(viewer);close();void picture().then(()=>{if(shown&&current())void show();});}),ready=picture();
 return {ready,dispose(){if(disposed)return;disposed=true;drawing++;life.abort();unlisten();close();if(pictureURL)URL.revokeObjectURL(pictureURL);pictureURL=null;}};
}
// Readers leave a slot for each 3D figure. A slot is filled when it comes near the
// visible page and released as soon as it is taken out of it. `source` answers with
// what the slot needs, or null when it cannot be read here.
export function surfaceFigureSlots({root,slots='[data-surface-figure]',source}){
 const mounted=new Map(),waiting=new Set();let disposed=false;
 const near=new IntersectionObserver(seen=>{for(const entry of seen)if(entry.isIntersecting){near.unobserve(entry.target);waiting.delete(entry.target);if(!mounted.has(entry.target)&&entry.target.isConnected)fill(entry.target);}},{rootMargin:'600px'});
 function fill(node){const found=source(node);if(found)mounted.set(node,mountSurfaceReading(node,{title:node.dataset.figureTitle??'',...found}));}
 function add(node){if(!mounted.has(node)&&!waiting.has(node)){waiting.add(node);near.observe(node);}}
 const scan=scope=>{if(scope.matches?.(slots))add(scope);for(const node of scope.querySelectorAll?.(slots)??[])add(node);};
 const sweep=()=>{for(const [node,reading] of mounted)if(!node.isConnected){reading.dispose();mounted.delete(node);}for(const node of waiting)if(!node.isConnected){near.unobserve(node);waiting.delete(node);}};
 const observer=new MutationObserver(records=>{if(disposed)return;let removed=false;for(const record of records){for(const node of record.addedNodes)if(node.nodeType===1)scan(node);removed||=record.removedNodes.length>0;}if(removed&&(mounted.size||waiting.size))sweep();});
 observer.observe(root,{childList:true,subtree:true});scan(root);
 return {dispose(){disposed=true;observer.disconnect();near.disconnect();for(const reading of mounted.values())reading.dispose();mounted.clear();waiting.clear();}};
}
