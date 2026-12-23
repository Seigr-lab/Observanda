import {AppError} from './errors.js';
const kinds=new Set(['cookie','local','session','indexedDB']);
const codes=new Set(['VIEW_BUSY','VIEW_TIMEOUT','VIEW_PAGE','VIEW_FAILED']);
// What the desktop's hidden window reports: names and hosts only, never values.
function validItem(item){
 return item&&typeof item.name==='string'&&item.name.length>0&&item.name.length<=200&&kinds.has(item.kind)&&typeof item.host==='string'&&item.host.length<=255&&(item.lifetime===undefined||['session','30-minutes','1-month','1-year'].includes(item.lifetime));
}
// The service side of the desktop's published-website check (desktop/cookie-check.js): one
// website at a time, answered with what it stored or one of the codes above.
export function cookieBrowserBridge(channel,{timeoutMs=60000}={}){
 const pending=new Map();let next=0,closed=false;
 const receive=message=>{
  if(message?.type!=='cookie-result')return;
  const entry=pending.get(message.id);if(!entry)return;entry.finish();
  if(message.error!==undefined){entry.reject(new AppError(codes.has(message.error)?message.error:'VIEW_FAILED'));return;}
  if(!Array.isArray(message.items)||message.items.length>500||!message.items.every(validItem)){entry.reject(new AppError('VIEW_FAILED'));return;}
  entry.resolve({items:message.items.map(({name,kind,host,lifetime})=>({name,kind,host,...(lifetime?{lifetime}:{})}))});
 };
 channel.on('message',receive);
 function check(input,{signal}={}){
  signal?.throwIfAborted();
  if(closed||!channel.connected)return Promise.reject(new AppError('VIEW_DESKTOP'));
  if(pending.size)return Promise.reject(new AppError('VIEW_BUSY'));
  return new Promise((resolve,reject)=>{
   const id=++next;let timer;
   const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);pending.delete(id);};
   const stop=error=>{if(!pending.has(id))return;finish();try{if(!closed&&channel.connected)channel.send({type:'cookie-cancel',id});}catch{}reject(error);};
   const abort=()=>stop(signal.reason??new AppError('VIEW_FAILED'));
   timer=setTimeout(()=>stop(new AppError('VIEW_TIMEOUT')),timeoutMs);
   pending.set(id,{resolve,reject,finish});signal?.addEventListener('abort',abort,{once:true});
   try{channel.send({type:'cookie-check',id,input:{address:input.address}});}catch{finish();reject(new AppError('VIEW_DESKTOP'));}
  });
 }
 function close(error=new AppError('VIEW_DESKTOP')){closed=true;channel.off('message',receive);for(const entry of pending.values()){entry.finish();entry.reject(error);}}
 return {check,close};
}
