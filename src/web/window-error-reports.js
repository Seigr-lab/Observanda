// An error in this window reaches the local service with only its built-in
// type and the positions of the app's own scripts, never its message. The
// service keeps it in the local diagnostics, and in the anonymous problem
// reports when the person has turned them on.
const builtIn=new Set(['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError','EvalError','AggregateError','AbortError','DOMException']);
const servedScript=/^[A-Za-z0-9_./-]{1,190}\.js$/,maxFrames=8,perMinute=10;
const frameLine=/(?:^\s*at (?:.*?\()?|@)((?:https?|file):\/\/[^\s()]+?):(\d{1,7}):(\d{1,7})\)?\s*$/;

// Browser scripts are served from src/web, or, in a packaged app, as built
// chunks from src/web-build/assets. Each position names the served file.
export function windowErrorFrames(stack,{origin=location.origin,message=''}={}){
 if(typeof stack!=='string')return [];
 // The stack begins with the error's name and message, which can span several lines.
 const lines=stack.split('\n').slice(Math.max(1,typeof message==='string'?message.split('\n').length:1)),frames=[];
 for(const line of lines){
  const match=frameLine.exec(line);if(!match)continue;
  let url;try{url=new URL(match[1]);}catch{continue;}
  if(url.origin!==origin)continue;
  const name=url.pathname.slice(1);
  if(!servedScript.test(name)||name.includes('..')||name.includes('//'))continue;
  frames.push((name.startsWith('assets/')?'src/web-build/':'src/web/')+name+':'+match[2]+':'+match[3]);
  if(frames.length===maxFrames)break;
 }
 return frames;
}
export function windowErrorDetails(error,options){
 let name,stack,message;try{name=error?.name;stack=error?.stack;message=error?.message;}catch{}
 return {errorType:builtIn.has(name)?name:'Error',origin:windowErrorFrames(stack,{...options,message})};
}
export function installWindowErrorReports({send,now=()=>Date.now(),target=window}={}){
 let times=[];
 const report=error=>{
  // Only a real error is reported; a rejected value without a stack says nothing about where it came from.
  let stack;try{stack=error?.stack;}catch{}if(typeof stack!=='string')return;
  const time=now();times=times.filter(value=>time-value<60000);if(times.length>=perMinute)return;times.push(time);
  // Reporting never raises another error in the window.
  Promise.resolve().then(()=>send(windowErrorDetails(error))).catch(()=>{});
 };
 const onError=event=>{if(event.target===target||event.target===undefined)report(event.error);};
 const onRejection=event=>report(event.reason);
 target.addEventListener('error',onError);target.addEventListener('unhandledrejection',onRejection);
 return ()=>{target.removeEventListener('error',onError);target.removeEventListener('unhandledrejection',onRejection);};
}
