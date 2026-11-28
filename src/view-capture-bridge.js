import {AppError} from './errors.js';
import {nativeResources} from './native-resource-budget.js';
const MiB=1024*1024,PNG=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
// The largest picture: 3840 by 16384 pixels of four bytes, before compression.
const MAX_PNG=256*MiB,MAX_BASE64=4*Math.ceil(MAX_PNG/3);
const codes=new Set(['VIEW_BUSY','VIEW_TIMEOUT','VIEW_PAGE','VIEW_FAILED','ACCESS_LOCKED','AGENT_KEY_SCOPE','NOT_FOUND']);
// A hidden window, its page and the picture are held in the desktop process; the
// service accounts for them as it does for the PDF renderer (pdf-render-bridge.js).
const captureBytes=input=>384*MiB+2*(typeof input?.pdf==='string'?input.pdf.length:0);

// The service side of the desktop's view capture (desktop/view-capture.js): one
// picture at a time, answered by a PNG or one of the codes above.
export function viewCaptureBridge(channel,{timeoutMs=100000,budget=nativeResources}={}){
 const pending=new Map();let next=0,closed=false;
 const receive=message=>{
  if(message?.type!=='view-result')return;
  const entry=pending.get(message.id);if(!entry)return;entry.finish({confirmed:true});
  if(message.error!==undefined){entry.reject(new AppError(codes.has(message.error)?message.error:'VIEW_FAILED'));return;}
  const png=typeof message.png==='string'&&message.png.length<=MAX_BASE64?Buffer.from(message.png,'base64'):null;
  if(!png||png.length<PNG.length+25||!png.subarray(0,PNG.length).equals(PNG)||png.toString('base64')!==message.png){entry.reject(new AppError('VIEW_FAILED'));return;}
  entry.resolve(png);
 };
 channel.on('message',receive);
 function capture(input,{signal}={}){
  signal?.throwIfAborted();if(closed||!channel.connected)return Promise.reject(new AppError('VIEW_DESKTOP'));
  if(pending.size)return Promise.reject(new AppError('VIEW_BUSY'));
  let reservation;try{reservation=budget.reserve('media',captureBytes(input));}catch(error){return Promise.reject(error);}
  return new Promise((resolve,reject)=>{
   const id=++next;let timer;
   // Without an answer the window may still be working: keep its place reserved.
   const finish=({confirmed=false}={})=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);pending.delete(id);if(confirmed)reservation.release();else reservation.uncertainExit();};
   const stop=error=>{if(!pending.has(id))return;finish();try{if(!closed&&channel.connected)channel.send({type:'view-cancel',id});}catch{}reject(error);};
   const abort=()=>stop(signal.reason??new AppError('VIEW_FAILED'));
   timer=setTimeout(()=>stop(new AppError('VIEW_TIMEOUT')),timeoutMs);
   pending.set(id,{resolve,reject,finish});signal?.addEventListener('abort',abort,{once:true});
   try{channel.send({type:'view-capture',id,input});}catch{finish();reject(new AppError('VIEW_DESKTOP'));}
  });
 }
 function close(error=new AppError('VIEW_DESKTOP')){closed=true;channel.off('message',receive);for(const entry of pending.values()){entry.finish();entry.reject(error);}}
 return {capture,close};
}
