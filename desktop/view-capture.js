// Pictures of pages for agents (POST /api/v1/agent/view), drawn with the app's own
// rendering in a hidden, off-screen window that is never shown:
// - a record page, an app screen or a website page is the app itself, opened with a one-use launch
//   the service issued for this picture. Its session only reads, within the agent
//   key's scope, and ends with the picture (src/view-capture-access.js);
// - a PDF page is the PDF the app made, drawn with PDF.js as the PDF editor previews
//   pages, in memory, with no app session at all.
// The window has the same isolation as the app's own window and reaches only its
// own page: no navigation, new windows, downloads, permissions or other hosts.
import {app,BrowserWindow,session} from 'electron';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {windowPreferences,localUrl} from './policy.js';
import {viewRequests} from './view-requests.js';

const fail=code=>Object.assign(new Error(code),{code});
const serviceModule=name=>import(app.isPackaged?pathToFileURL(path.join(process.resourcesPath,'service','src',...name.split('/'))).href:new URL('../src/'+name,import.meta.url).href);
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const recordRoute=new RegExp('^#/owners/'+uuid+'/books/'+uuid+'/records/('+uuid+')/read$');
// The app screens an agent may see (src/view-screens.js); no other address opens.
const screenRoute=new RegExp('^#/(?:workspace|records|projects|tools|publishing|modules/pdf-editor|modules/resources/scope/workspace/resource|laboratory/samples|modules/planning/scope/workspace/agenda|owners/('+uuid+')/projects/\\1|owners/'+uuid+'/books/('+uuid+')/notebooks/\\2|websites/'+uuid+'/editor|preferences/(?:general|interface|dashboard|templates|fonts))$');
const websitePage=new RegExp('^/api/website-files/(?:preview|edition)/'+uuid+'/[a-f0-9]{64}/[^?#]+$');
// The tallest picture, in page pixels (AGENT_VIEW_SIZE.fullHeight in src/agent-api.js).
const FULL_HEIGHT=16384,documentURL='https://view.invalid/';
const codes=['VIEW_BUSY','VIEW_TIMEOUT','VIEW_PAGE','VIEW_FAILED','ACCESS_LOCKED','AGENT_KEY_SCOPE','NOT_FOUND'];
let active=false,partition;

function validInput(input){
 if(input?.version!==1||!['record','screen','website-page','pdf'].includes(input.kind))return false;
 if(!Number.isSafeInteger(input.width)||input.width<320||input.width>3840||!Number.isSafeInteger(input.height)||input.height<240||input.height>4320)return false;
 if(typeof input.fullPage!=='boolean')return false;
 if(input.kind==='pdf')return typeof input.pdf==='string'&&input.pdf.length<=4*Math.ceil(64*1024*1024/3)&&Number.isSafeInteger(input.page)&&input.page>=1&&input.page<=100000;
 if(typeof input.launch!=='string'||!/^[a-f0-9]{64}$/.test(input.launch))return false;
 if(input.kind==='record'||input.kind==='screen')return typeof input.route==='string'&&(input.kind==='record'?recordRoute:screenRoute).test(input.route)&&['window','main'].includes(input.clip);
 return typeof input.path==='string'&&websitePage.test(input.path);
}
const pause=(ms,signal)=>new Promise((resolve,reject)=>{const done=()=>{signal.removeEventListener('abort',stop);resolve();},stop=()=>{clearTimeout(timer);reject(signal.reason);},timer=setTimeout(done,ms);signal.addEventListener('abort',stop,{once:true});});

export async function captureView(input,{origin,signal,timeoutMs=90000}={}){
 signal?.throwIfAborted();if(active)throw fail('VIEW_BUSY');
 if(!validInput(input)||input.kind!=='pdf'&&!localUrl(origin+'/',origin))throw fail('VIEW_FAILED');
 active=true;
 try{await app.whenReady();return await capture(input,{origin,external:signal,timeoutMs});}finally{active=false;}
}

async function capture(input,{origin,external,timeoutMs}){
 const controller=new AbortController(),signal=external?AbortSignal.any([external,controller.signal]):controller.signal;
 const pdf=input.kind==='pdf',isolated=partition??=session.fromPartition('observanda-view-capture',{cache:false});
 const allowed=url=>pdf?url.startsWith(documentURL):localUrl(url,origin)||url.startsWith('data:')||url.startsWith('blob:'+origin+'/');
 let win,timer,registered=false,abort;const denyDownload=event=>event.preventDefault(),requests=viewRequests();
 const ended=details=>requests.end(details.id);
 try{
  isolated.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  isolated.setPermissionCheckHandler(()=>false);
  // The page's own requests are followed, so the picture waits for parts that load after the page.
  isolated.webRequest.onBeforeRequest((details,callback)=>{const cancel=!allowed(details.url);if(!cancel&&!pdf&&details.url.startsWith(origin+'/'))requests.begin(details.id,details.method+' '+details.url);callback({cancel});});
  isolated.webRequest.onCompleted(ended);isolated.webRequest.onErrorOccurred(ended);
  isolated.on('will-download',denyDownload);
  if(pdf){await isolated.protocol.handle('https',await pdfDocument(input));registered=true;}
  signal.throwIfAborted();
  win=new BrowserWindow({show:false,focusable:false,useContentSize:true,width:input.width,height:pdf?input.width:input.height,webPreferences:{...windowPreferences,session:isolated,offscreen:true,backgroundThrottling:false}});
  const contents=win.webContents;
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  // Only this process loads pages; a page cannot leave for another one.
  contents.on('will-navigate',event=>event.preventDefault());
  contents.on('will-redirect',event=>event.preventDefault());
  contents.on('will-attach-webview',event=>event.preventDefault());
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(signal.reason??fail('VIEW_FAILED'));signal.addEventListener('abort',abort,{once:true});});
  timer=setTimeout(()=>controller.abort(fail('VIEW_TIMEOUT')),timeoutMs);
  const operation=draw(win,input,{origin,signal,quiet:requests.quiet});operation.catch(()=>{});
  return await Promise.race([operation,cancelled]);
 }finally{
  clearTimeout(timer);if(abort)signal.removeEventListener('abort',abort);controller.abort();
  if(win&&!win.isDestroyed())win.destroy();
  if(registered)isolated.protocol.unhandle('https');
  isolated.webRequest.onBeforeRequest(null);isolated.webRequest.onCompleted(null);isolated.webRequest.onErrorOccurred(null);isolated.removeListener('will-download',denyDownload);
  // Nothing of this picture, its session or its page remains for the next one.
  try{await isolated.closeAllConnections();await isolated.clearStorageData();await isolated.clearCache();}catch{}
 }
}

async function draw(win,input,{origin,signal,quiet}){
 // The app is drawn in the theme its owner chose (the app's own theme, not the system's light or dark mode).
 const contents=win.webContents;
 const page=script=>contents.executeJavaScript(script,true);
 if(input.kind==='pdf'){
  await contents.loadURL(documentURL);
  const drawn=await until(page,pdfState,signal);
  win.setContentSize(input.width,Math.min(FULL_HEIGHT,drawn.height));
  return picture(win,{x:0,y:0,width:input.width,height:Math.min(FULL_HEIGHT,drawn.height)},signal);
 }
 // The app starts as the owner's window does, with its launch. A record or a project or lab book
 // screen is named in that launch, so the app opens it directly, as a link to it does, and never
 // starts the workspace dashboard's reads first. Workspace screens open from the workspace.
 const opened=['record','screen'].includes(input.kind)&&input.route.startsWith('#/owners/')?'?open='+encodeURIComponent(input.route):'';
 await contents.loadURL(origin+'/'+opened+'#'+input.launch);
 await until(page,appState,signal);
 let status=200,ready;
 if(input.kind==='record'){
  const recordId=recordRoute.exec(input.route)[1];
  // The record opens as a link to it does; asked again if the app was still busy opening.
  const open=()=>page('if(location.hash!=='+JSON.stringify(input.route)+')location.hash='+JSON.stringify(input.route));
  ready=recordState(recordId);
  await open();await until(page,ready,signal,{stable:true,again:open,quiet});
 }else if(input.kind==='screen'){
  // A screen opens as the app's own links open it.
  const open=()=>page('if(location.hash!=='+JSON.stringify(input.route)+')location.hash='+JSON.stringify(input.route));
  ready=screenState(input.route);
  await open();await until(page,ready,signal,{stable:true,again:open,quiet});
 }else{
  const navigated=(_event,_url,code)=>{status=code;};contents.on('did-navigate',navigated);
  try{await contents.loadURL(origin+input.path);}finally{contents.off('did-navigate',navigated);}
  if(status!==200)throw fail(status===404?'NOT_FOUND':status===403?'AGENT_KEY_SCOPE':status===401?'ACCESS_LOCKED':'VIEW_FAILED');
  ready=documentState;
  await until(page,ready,signal,{stable:true,quiet});
 }
 let measured=await page(measure);
 if(input.fullPage){
  // Grow the window to the page's length, then measure again: the layout follows the window.
  // Parts that come into view load now; the page is measured once they are drawn.
  for(let round=0;round<2;round++){win.setContentSize(input.width,Math.max(input.height,Math.min(FULL_HEIGHT,measured.length)));await settle(page,signal);await until(page,ready,signal,{stable:true,quiet});measured=await page(measure);}
 }
 const [width,height]=win.getContentSize();
 const area=input.clip==='main'?measured.main:{x:0,y:0,width,height};
 if(!area)throw fail('VIEW_FAILED');
 const x=Math.max(0,area.x),y=Math.max(0,area.y),rect={x,y,width:Math.min(width,area.x+area.width)-x,height:Math.min(height,area.y+area.height)-y};
 if(rect.width<1||rect.height<1)throw fail('VIEW_FAILED');
 return picture(win,rect,signal);
}

// Polls the page until it reports ready; with stable, until two reports agree; with quiet,
// only while the page has no request open. again runs every few seconds while it waits.
async function until(page,script,signal,{stable=false,again=null,quiet=null}={}){
 let last=null;
 for(let round=1;;round++){
  signal.throwIfAborted();
  if(again&&round%16===0)await again().catch(()=>{});
  let value;try{value=await page(script);}catch{value={state:'waiting'};}
  if(['failed','locked','missing'].includes(value?.state))throw fail({failed:'VIEW_FAILED',locked:'ACCESS_LOCKED',missing:'VIEW_PAGE'}[value.state]);
  if(value?.state==='ready'&&(!quiet||quiet())){if(!stable||last===value.size)return value;last=value.size;}else last=null;
  await pause(250,signal);
 }
}
const settle=(page,signal)=>Promise.race([page('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,200))))'),pause(5000,signal)]);
// The app reports its mode on the document; its start-up error page has a reload button.
const appState=`(()=>{if(document.getElementById('startup-reload'))return {state:'failed'};const mode=document.documentElement.dataset.appMode;if(mode==='access')return {state:'locked'};
 const main=document.getElementById('main');return {state:mode==='workspace'&&navigator.serviceWorker?.controller&&main&&!main.classList.contains('loading')&&!main.inert&&main.getAttribute('aria-busy')!=='true'?'ready':'waiting'};})()`;
// A lazy picture outside the hidden window would never load, so the capture window loads every
// picture at once: the picture shows the whole page, and the page itself is not changed.
const loaded=`(()=>{for(const image of document.images)if(image.loading==='lazy')image.loading='eager';return document.readyState==='complete'&&document.fonts.status==='loaded'&&[...document.images].every(image=>image.complete);})()`;
const recordState=recordId=>`(()=>{if(document.getElementById('startup-reload'))return {state:'failed'};if(document.documentElement.dataset.appMode==='access')return {state:'locked'};
 const main=document.getElementById('main'),reader=main?.querySelector('article.record-reader[aria-busy="false"]');
 if(!location.hash.includes(${JSON.stringify(recordId)})||!reader||main.inert||main.getAttribute('aria-busy')==='true'||!(${loaded}))return {state:'waiting'};
 return {state:'ready',size:main.innerHTML.length+':'+document.documentElement.scrollHeight};})()`;
const screenState=route=>`(()=>{if(document.getElementById('startup-reload'))return {state:'failed'};if(document.documentElement.dataset.appMode==='access')return {state:'locked'};
 const main=document.getElementById('main');
 if(location.hash!==${JSON.stringify(route)}||!main||main.classList.contains('loading')||main.inert||main.getAttribute('aria-busy')==='true'||main.querySelector('[aria-busy="true"]')||!(${loaded}))return {state:'waiting'};
 return {state:'ready',size:main.innerHTML.length+':'+document.documentElement.scrollHeight};})()`;
const documentState=`(()=>(${loaded})?{state:'ready',size:document.documentElement.innerHTML.length+':'+document.documentElement.scrollHeight}:{state:'waiting'})()`;
// The page's length (the app scrolls its main area, a website its document) and the main area's place.
const measure=`(()=>{const main=document.getElementById('main'),box=main?.getBoundingClientRect(),scrolled=[document.documentElement,document.body,main,main?.parentElement].filter(Boolean);
 return {length:Math.ceil(Math.max(...scrolled.map(node=>node.getBoundingClientRect().top+node.scrollHeight))),main:box?{x:Math.floor(box.left),y:Math.floor(box.top),width:Math.ceil(box.width),height:Math.ceil(box.height)}:null};})()`;

// An off-screen window paints whole frames; the picture is the next frame of the window's
// current size, cut to the area and brought to page pixels.
async function picture(win,rect,signal){
 const contents=win.webContents,[width,height]=win.getContentSize();
 for(let attempt=0;attempt<20;attempt++){
  signal.throwIfAborted();
  const frame=await new Promise((resolve,reject)=>{
   const done=value=>{clearTimeout(timer);contents.off('paint',paint);signal.removeEventListener('abort',stop);resolve(value);};
   const paint=(_event,_dirty,image)=>done(image),stop=()=>{clearTimeout(timer);contents.off('paint',paint);reject(signal.reason);},timer=setTimeout(()=>done(null),2000);
   contents.on('paint',paint);signal.addEventListener('abort',stop,{once:true});contents.invalidate();
  });
  if(!frame||frame.isEmpty())continue;
  const size=frame.getSize(),scale=size.width/width;
  if(Math.abs(size.height/scale-height)>1)continue;
  const x=Math.min(size.width-1,Math.round(rect.x*scale)),y=Math.min(size.height-1,Math.round(rect.y*scale));
  let part=frame.crop({x,y,width:Math.min(size.width-x,Math.round(rect.width*scale)),height:Math.min(size.height-y,Math.round(rect.height*scale))});
  if(scale!==1)part=part.resize({width:rect.width,height:rect.height,quality:'best'});
  if(!part.isEmpty())return part.toPNG();
 }
 throw fail('VIEW_FAILED');
}

// The PDF page, drawn in memory: the document, PDF.js and this page script are the
// only things the window can load.
async function pdfDocument(input){
 const [{pdfPreviewAssets},{pdfPreviewDocumentOptions}]=await Promise.all([serviceModule('pdf-preview-assets.js'),serviceModule('web/pdf-preview-document.js')]);
 const bytes=Buffer.from(input.pdf,'base64');if(bytes.toString('base64')!==input.pdf||bytes.subarray(0,5).toString()!=='%PDF-')throw fail('VIEW_FAILED');
 const vendor=new Map((await pdfPreviewAssets()).map(([name,content])=>[name.slice(name.lastIndexOf('/')),content]));
 const script=`import * as pdf from '/pdf.js';
const root=document.documentElement;
try{
 pdf.GlobalWorkerOptions.workerSrc='/pdf.worker.js';
 const data=new Uint8Array(await (await fetch('/document.pdf')).arrayBuffer());
 const loaded=await pdf.getDocument({data,...${JSON.stringify(pdfPreviewDocumentOptions)}}).promise;
 if(${input.page}>loaded.numPages)root.dataset.viewState='missing';
 else{
  const page=await loaded.getPage(${input.page}),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:${input.width}/base.width}),canvas=document.querySelector('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=canvas.width+'px';canvas.style.height=canvas.height+'px';
  await page.render({canvas,viewport,annotationMode:0}).promise;
  root.dataset.viewHeight=String(canvas.height);root.dataset.viewState='ready';
 }
}catch{root.dataset.viewState='failed';}`;
 const html='<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}canvas{display:block}</style></head><body><canvas></canvas><script type="module" src="/view.js"></script></body></html>';
 const policy="default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
 const files=new Map([['/',['text/html; charset=utf-8',html]],['/view.js',['text/javascript; charset=utf-8',script]],['/pdf.js',['text/javascript; charset=utf-8',vendor.get('/pdf.js')]],['/pdf.worker.js',['text/javascript; charset=utf-8',vendor.get('/pdf.worker.js')]],['/document.pdf',['application/pdf',bytes]]]);
 return request=>{const url=new URL(request.url),file=url.origin+'/'===documentURL&&files.get(url.pathname);return file?new Response(file[1],{headers:{'Content-Type':file[0],'Content-Security-Policy':policy}}):new Response('',{status:404});};
}
const pdfState=`(()=>{const state=document.documentElement.dataset.viewState;return state==='ready'?{state,height:Number(document.documentElement.dataset.viewHeight)}:{state:state??'waiting'};})()`;

// The service asks for one picture at a time over the service channel.
export function attachViewCaptureService(child,{origin}){
 let active=null;
 const send=value=>{if(child.connected)child.send(value);};
 const receive=async message=>{
  if(message?.type==='view-cancel'){if(active?.id===message.id)active.controller.abort(fail('VIEW_FAILED'));return;}
  if(message?.type!=='view-capture'||!Number.isSafeInteger(message.id))return;
  if(active){send({type:'view-result',id:message.id,error:'VIEW_BUSY'});return;}
  const request={id:message.id,controller:new AbortController()};active=request;
  try{const png=await captureView(message.input,{origin:origin(),signal:request.controller.signal});send({type:'view-result',id:message.id,png:png.toString('base64')});}
  catch(error){send({type:'view-result',id:message.id,error:codes.includes(error?.code)?error.code:'VIEW_FAILED'});}
  finally{if(active===request)active=null;}
 };
 const close=()=>{active?.controller.abort(fail('VIEW_FAILED'));child.off('message',receive);child.off('exit',close);};child.on('message',receive);child.on('exit',close);return close;
}
