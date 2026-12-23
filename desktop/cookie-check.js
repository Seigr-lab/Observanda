// The cookie check of a published website (src/website-cookie-check.js): its home page opened as
// a new visitor would open it, in a hidden, off-screen window with a storage of its own that
// starts empty, then the names of the cookies and the stored entries it left, never their values.
// Nothing is pressed or accepted, so it shows what the website stores before a visitor chooses.
// The window cannot open other windows, download, ask for permissions or leave for another
// website; its storage is cleared afterwards.
import {app,BrowserWindow,session} from 'electron';
import {windowPreferences} from './policy.js';

const fail=code=>Object.assign(new Error(code),{code});
const codes=['VIEW_BUSY','VIEW_TIMEOUT','VIEW_PAGE','VIEW_FAILED'];
const SETTLE_MS=6000;
let active=false,partition;

const validAddress=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}};
const lifetime=cookie=>{
 if(cookie.session||!cookie.expirationDate)return 'session';
 const seconds=cookie.expirationDate-Date.now()/1000;
 return seconds<=3600?'30-minutes':seconds<=86400*31?'1-month':'1-year';
};
// Run in each frame: the names of what the frame stored, and its host.
const frameStorage=`(async()=>{const names=store=>{try{return Object.keys(store);}catch{return [];}};
 let databases=[];try{databases=(await indexedDB.databases()).map(d=>d.name).filter(Boolean);}catch{}
 return {host:location.hostname,local:names(localStorage),session:names(sessionStorage),indexedDB:databases};})()`;

export async function checkPublishedStorage(input,{signal,timeoutMs=45000}={}){
 signal?.throwIfAborted();if(active)throw fail('VIEW_BUSY');
 if(!validAddress(input?.address))throw fail('VIEW_FAILED');
 active=true;
 try{await app.whenReady();return await check(input.address,{external:signal,timeoutMs});}finally{active=false;}
}

async function check(address,{external,timeoutMs}){
 const controller=new AbortController(),signal=external?AbortSignal.any([external,controller.signal]):controller.signal;
 const isolated=partition??=session.fromPartition('observanda-cookie-check',{cache:false});
 const origin=new URL(address).origin;
 let win,timer;const denyDownload=event=>event.preventDefault();
 try{
  await isolated.clearStorageData();
  isolated.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  isolated.setPermissionCheckHandler(()=>false);
  isolated.on('will-download',denyDownload);
  win=new BrowserWindow({show:false,focusable:false,width:1280,height:900,webPreferences:{...windowPreferences,session:isolated,offscreen:true,backgroundThrottling:false}});
  const contents=win.webContents;
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  contents.on('will-navigate',(event,url)=>{if(!url.startsWith(origin+'/'))event.preventDefault();});
  contents.on('will-attach-webview',event=>event.preventDefault());
  timer=setTimeout(()=>controller.abort(fail('VIEW_TIMEOUT')),timeoutMs);
  const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason??fail('VIEW_FAILED')),{once:true}));
  const operation=(async()=>{
   let status=200;const navigated=(_event,_url,code)=>{status=code;};contents.on('did-navigate',navigated);
   try{await contents.loadURL(address);}catch{throw fail('VIEW_PAGE');}finally{contents.off('did-navigate',navigated);}
   if(status>=400)throw fail('VIEW_PAGE');
   await new Promise(resolve=>setTimeout(resolve,SETTLE_MS));
   signal.throwIfAborted();
   const items=new Map(),add=item=>{if(items.size<500&&item.name&&item.name.length<=200)items.set(item.kind+':'+item.host+':'+item.name,item);};
   for(const cookie of await isolated.cookies.get({}))add({name:cookie.name,kind:'cookie',host:String(cookie.domain??'').replace(/^\./,'').slice(0,255),lifetime:lifetime(cookie)});
   for(const frame of contents.mainFrame.framesInSubtree){
    let found;try{found=await frame.executeJavaScript(frameStorage,true);}catch{continue;}
    const host=String(found?.host??'').slice(0,255);
    for(const kind of ['local','session','indexedDB'])for(const name of Array.isArray(found?.[kind])?found[kind]:[])if(typeof name==='string')add({name,kind,host});
   }
   return [...items.values()];
  })();
  operation.catch(()=>{});
  return await Promise.race([operation,cancelled]);
 }finally{
  clearTimeout(timer);controller.abort();
  if(win&&!win.isDestroyed())win.destroy();
  isolated.removeListener('will-download',denyDownload);
  try{await isolated.closeAllConnections();await isolated.clearStorageData();await isolated.clearCache();}catch{}
 }
}

// The service asks for one website at a time over the service channel.
export function attachCookieCheckService(child){
 let active=null;
 const send=value=>{if(child.connected)child.send(value);};
 const receive=async message=>{
  if(message?.type==='cookie-cancel'){if(active?.id===message.id)active.controller.abort(fail('VIEW_FAILED'));return;}
  if(message?.type!=='cookie-check'||!Number.isSafeInteger(message.id))return;
  if(active){send({type:'cookie-result',id:message.id,error:'VIEW_BUSY'});return;}
  const request={id:message.id,controller:new AbortController()};active=request;
  try{send({type:'cookie-result',id:message.id,items:await checkPublishedStorage(message.input,{signal:request.controller.signal})});}
  catch(error){send({type:'cookie-result',id:message.id,error:codes.includes(error?.code)?error.code:'VIEW_FAILED'});}
  finally{if(active===request)active=null;}
 };
 const close=()=>{active?.controller.abort(fail('VIEW_FAILED'));child.off('message',receive);child.off('exit',close);};
 child.on('message',receive);child.on('exit',close);return close;
}
