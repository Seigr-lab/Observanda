import {createHash} from 'node:crypto';
import {lstat,mkdir,open,readFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {atomicReplace} from './atomic-replace.js';
import {temporaryWriteName} from './storage-temporary.js';
import {diagnosticErrorTypes,errorEvents} from './operational-diagnostics.js';

// Anonymous problem reports, sent only when the person turns them on (off by
// default). Seigr Lab's report service files them as public GitHub issues for
// Observanda. A report holds only an error event's fixed names and the app's
// own source positions, already free of personal data in the diagnostics:
// never a message, path, name, address, time of day or identifier.
export const PROBLEM_REPORTS_URL='https://reports.seigr.net/v1/reports';
const MINUTE=60_000,DAY=24*60*MINUTE;
export const problemReportLimits=Object.freeze({fingerprints:64,perRequest:10,perDay:20,interval:10*MINUTE,resend:DAY,timeout:15_000,maxBytes:16384,maxCount:1_000_000,maxBackoff:DAY,windowErrors:10,windowPeriod:MINUTE});
const stateBytes=256*1024,incomingLimit=256;
const patterns={version:/^[0-9A-Za-z.+-]{1,40}$/,code:/^[A-Z][A-Z0-9_]{0,63}$/,nativeOperation:/^[a-z][a-z-]{0,31}$/,phase:/^[a-z][a-z0-9-]{0,63}$/,route:/^[a-z][a-z-]{0,31}$/,frame:/^src\/[A-Za-z0-9_./-]{1,200}\.js:\d{1,7}:\d{1,7}$/,day:/^\d{4}-\d\d-\d\d$/,fingerprint:/^[a-f0-9]{64}$/};
const platforms=new Set(['win32','darwin','linux']),architectures=new Set(['x64','arm64']);
const optional=['errorType','nativeOperation','phase','route'];
const validFrame=frame=>typeof frame==='string'&&patterns.frame.test(frame)&&!frame.includes('..')&&!frame.includes('//');
const count=value=>Number.isSafeInteger(value)&&value>=0;
export const reportDay=time=>new Date(time).toISOString().slice(0,10);

// One report from a recorded diagnostic event, checked field by field against the report contract.
export function problemReport(value){
 if(!value||typeof value!=='object'||!errorEvents.has(value.event)||typeof value.code!=='string'||!patterns.code.test(value.code))return null;
 const report={event:value.event,code:value.code};
 if(diagnosticErrorTypes.has(value.errorType))report.errorType=value.errorType;
 for(const key of optional.slice(1))if(typeof value[key]==='string'&&patterns[key].test(value[key]))report[key]=value[key];
 report.origin=Array.isArray(value.origin)?value.origin.filter(validFrame).slice(0,8):[];
 return report;
}
// Occurrences of the same problem are counted together; phase and route do not split them.
export const problemFingerprint=report=>createHash('sha256').update(JSON.stringify([report.event,report.code,report.errorType??null,report.nativeOperation??null,report.origin])).digest('hex');

// The exact body the report service accepts; nothing else is ever sent.
export function validProblemPayload(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 if(Object.keys(value).join()!=='format,version,platform,arch,reports'||value.format!==1||typeof value.version!=='string'||!patterns.version.test(value.version)||!platforms.has(value.platform)||!architectures.has(value.arch))return false;
 if(!Array.isArray(value.reports)||value.reports.length<1||value.reports.length>problemReportLimits.perRequest)return false;
 for(const report of value.reports){
  if(!report||typeof report!=='object'||Array.isArray(report))return false;
  const allowed=['event','code',...optional,'origin','count','firstSeen'];
  if(Object.keys(report).some(key=>!allowed.includes(key))||!errorEvents.has(report.event)||typeof report.code!=='string'||!patterns.code.test(report.code))return false;
  if(report.errorType!==undefined&&!diagnosticErrorTypes.has(report.errorType))return false;
  for(const key of optional.slice(1))if(report[key]!==undefined&&(typeof report[key]!=='string'||!patterns[key].test(report[key])))return false;
  if(!Array.isArray(report.origin)||report.origin.length>8||!report.origin.every(validFrame))return false;
  if(!Number.isSafeInteger(report.count)||report.count<1||report.count>problemReportLimits.maxCount||typeof report.firstSeen!=='string'||!patterns.day.test(report.firstSeen))return false;
 }
 return Buffer.byteLength(JSON.stringify(value))<=problemReportLimits.maxBytes;
}

// An error in the app's window, sent by the window to the service: only its
// built-in type and the positions of the app's own served scripts.
export function windowErrorReport(data,{known=()=>false}={}){
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!['errorType','origin'].includes(key)))return null;
 if(!diagnosticErrorTypes.has(data.errorType)||!Array.isArray(data.origin)||data.origin.length>8)return null;
 for(const frame of data.origin){
  if(!validFrame(frame))return null;
  const file=frame.replace(/:\d+:\d+$/,''),served=file.startsWith('src/web-build/assets/')?file.slice('src/web-build/'.length):file.startsWith('src/web/')?file.slice('src/web/'.length):null;
  if(!served||!known(served))return null;
 }
 return {errorType:data.errorType,origin:[...data.origin]};
}
// At most ten window errors a minute reach the reports.
export class WindowErrorAdmission{
 constructor({now=Date.now}={}){this.now=now;this.times=[];}
 admit(){const now=this.now();this.times=this.times.filter(time=>now-time<problemReportLimits.windowPeriod);if(this.times.length>=problemReportLimits.windowErrors)return false;this.times.push(now);return true;}
}

const emptyState=version=>({format:1,version,entries:[],lastRequestAt:0,retryAt:0,failures:0,sentDay:null,sentToday:0,lastSent:null});
// The state file is this device's own record of waiting reports. It is read
// tolerantly: a damaged entry is dropped, never sent, and never stops the app.
function readState(value,version){
 const state=emptyState(version);if(!value||typeof value!=='object'||value.format!==1)return state;
 for(const key of ['lastRequestAt','retryAt','failures','sentToday'])if(count(value[key]))state[key]=value[key];
 if(typeof value.sentDay==='string'&&patterns.day.test(value.sentDay))state.sentDay=value.sentDay;
 // A new version starts its own reports; the limits carry over.
 if(value.version!==version)return state;
 if(Array.isArray(value.entries))for(const entry of value.entries.slice(0,problemReportLimits.fingerprints)){
  const report=problemReport(entry);
  if(!report||entry.fingerprint!==problemFingerprint(report)||!count(entry.count)||entry.count<1||entry.count>problemReportLimits.maxCount||!count(entry.sentCount)||entry.sentCount>entry.count||!count(entry.sentAt)||typeof entry.firstSeen!=='string'||!patterns.day.test(entry.firstSeen)||entry.sentDay!==null&&(typeof entry.sentDay!=='string'||!patterns.day.test(entry.sentDay)))continue;
  if(state.entries.some(item=>item.fingerprint===entry.fingerprint))continue;
  state.entries.push({fingerprint:entry.fingerprint,...report,count:entry.count,firstSeen:entry.firstSeen,sentCount:entry.sentCount,sentDay:entry.sentDay,sentAt:entry.sentAt});
 }
 if(value.lastSent&&typeof value.lastSent.day==='string'&&patterns.day.test(value.lastSent.day)&&validProblemPayload(value.lastSent.payload))state.lastSent={day:value.lastSent.day,payload:value.lastSent.payload};
 return state;
}
async function applicationVersion(){
 try{return JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;}catch{return null;}
}

export class ProblemReports{
 constructor({directory=null,enabled,fetch=globalThis.fetch,url=PROBLEM_REPORTS_URL,now=Date.now,version,platform=process.platform,arch=process.arch,setTimer=setTimeout,clearTimer=clearTimeout}={}){
  Object.assign(this,{directory,fetch,url,now,platform,arch,setTimer,clearTimer});
  this.file=directory?path.join(directory,'problem-reports.json'):null;
  // Without a stated choice, nothing is kept or cleared until setEnabled gives it.
  this.enabled=enabled===true;this.chosen=typeof enabled==='boolean';this.version=null;this.state=emptyState(null);this.incoming=[];this.loaded=false;this.saving=false;
  this.work=Promise.resolve();this.timer=null;this.inflight=null;this.generation=0;this.closed=false;
  this.ready=this.run(()=>this.load(version));
 }
 // Every change runs in turn. A failure is kept to the reports: it never reaches the app.
 run(task){const next=this.work.then(task).catch(()=>{});this.work=next;return next;}
 async load(version){
  version=version===undefined?await applicationVersion():version;
  this.version=typeof version==='string'&&patterns.version.test(version)?version:null;
  let value=null;
  if(this.file)try{const stat=await lstat(this.file);if(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=stateBytes)value=JSON.parse(await readFile(this.file,'utf8'));}catch{}
  this.state=readState(value,this.version);
  let changed=false;
  if(this.chosen&&!this.enabled&&this.state.entries.length){this.state.entries=[];changed=true;}
  // Problems seen while the file was read join it now.
  const day=reportDay(this.now());for(const report of this.incoming.splice(0))if(this.enabled)changed=this.add(report,day)||changed;
  this.loaded=true;
  if(changed)await this.save();
  this.schedule();
 }
 // Reports are sent only from a device that keeps their limits in its own file.
 get available(){return !!(this.file&&this.version&&platforms.has(this.platform)&&architectures.has(this.arch)&&typeof this.fetch==='function');}
 observe(value){
  if(this.closed||!this.enabled)return;
  const report=problemReport(value);if(!report)return;
  if(!this.loaded){if(this.incoming.length<incomingLimit)this.incoming.push(report);return;}
  // Counts change at once; the file follows in turn.
  if(this.add(report,reportDay(this.now())))this.persist();
 }
 persist(){
  if(this.saving)return;this.saving=true;
  this.run(async()=>{this.saving=false;await this.save();this.schedule();});
 }
 add(report,day){
  const fingerprint=problemFingerprint(report),entries=this.state.entries,existing=entries.find(entry=>entry.fingerprint===fingerprint);
  if(existing){if(existing.count>=problemReportLimits.maxCount)return false;existing.count++;return true;}
  if(entries.length>=problemReportLimits.fingerprints){
   // Make room only by forgetting a problem whose occurrences were all sent.
   const sent=entries.filter(entry=>entry.sentCount>=entry.count).sort((a,b)=>a.sentAt-b.sentAt)[0];
   if(!sent)return false;entries.splice(entries.indexOf(sent),1);
  }
  entries.push({fingerprint,...report,count:1,firstSeen:day,sentCount:0,sentDay:null,sentAt:0});return true;
 }
 // A problem is sent when first seen in this version, then again only once its count grew and a day has passed.
 due(entry,now){return entry.count>entry.sentCount&&(entry.sentCount===0||now-entry.sentAt>=problemReportLimits.resend);}
 budget(now){return problemReportLimits.perDay-(this.state.sentDay===reportDay(now)?this.state.sentToday:0);}
 nextAttemptAt(now){
  const pending=this.state.entries.filter(entry=>entry.count>entry.sentCount);if(!pending.length)return null;
  let at=Math.max(now,this.state.lastRequestAt+problemReportLimits.interval,this.state.retryAt);
  // A resend waits until its day has passed, and a full day's allowance until the next day.
  if(!pending.some(entry=>this.due(entry,at)))at=Math.max(at,Math.min(...pending.map(entry=>entry.sentAt+problemReportLimits.resend)));
  if(this.budget(at)<=0)at=Date.parse(reportDay(at)+'T00:00:00.000Z')+DAY;
  return at;
 }
 payload(now){
  if(!this.available)return null;
  const limit=Math.min(problemReportLimits.perRequest,this.budget(now));if(limit<=0)return null;
  const chosen=this.state.entries.filter(entry=>this.due(entry,now)).sort((a,b)=>(a.sentCount?1:0)-(b.sentCount?1:0)||b.count-a.count);
  const payload={format:1,version:this.version,platform:this.platform,arch:this.arch,reports:[]},sent=[];
  for(const entry of chosen){
   if(payload.reports.length===limit)break;
   const report={event:entry.event,code:entry.code};
   for(const key of optional)if(entry[key]!==undefined)report[key]=entry[key];
   Object.assign(report,{origin:[...entry.origin],count:entry.count,firstSeen:entry.firstSeen});
   payload.reports.push(report);
   if(Buffer.byteLength(JSON.stringify(payload))>problemReportLimits.maxBytes){payload.reports.pop();continue;}
   sent.push([entry,entry.count]);
  }
  return sent.length&&validProblemPayload(payload)?{payload,sent}:null;
 }
 schedule(){
  if(this.closed||!this.enabled||!this.available||this.timer||this.inflight)return;
  const now=this.now(),at=this.nextAttemptAt(now);if(at===null)return;
  this.timer=this.setTimer(()=>{this.timer=null;this.run(()=>this.attempt());},Math.min(Math.max(0,at-now),DAY));
  this.timer?.unref?.();
 }
 async attempt(){
  if(this.closed||!this.enabled||!this.available||this.inflight)return;
  const now=this.now(),at=this.nextAttemptAt(now);
  if(at===null)return;if(at>now){this.schedule();return;}
  const prepared=this.payload(now);if(!prepared){this.schedule();return;}
  this.state.lastRequestAt=now;await this.save();
  const generation=this.generation,controller=new AbortController();this.inflight=controller;
  let status=0,retryAfter=null;
  try{
   const response=await this.fetch(this.url,{method:'POST',headers:{'Content-Type':'application/json','User-Agent':'Observanda'},body:JSON.stringify(prepared.payload),redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(problemReportLimits.timeout)])});
   status=response.status;try{retryAfter=response.headers?.get?.('retry-after')??null;}catch{}
   try{await response.body?.cancel?.();}catch{}
  }catch{status=0;}
  finally{this.inflight=null;}
  if(generation!==this.generation||!this.enabled||this.closed)return;
  const finished=this.now(),day=reportDay(finished);
  if(status>=200&&status<300||status===400){
   // A report the service refuses as invalid is not repeated.
   for(const [entry,sentCount] of prepared.sent){entry.sentCount=Math.max(entry.sentCount,sentCount);entry.sentAt=finished;entry.sentDay=day;}
   if(this.state.sentDay!==day){this.state.sentDay=day;this.state.sentToday=0;}
   this.state.sentToday+=prepared.sent.length;this.state.failures=0;this.state.retryAt=0;
   if(status!==400)this.state.lastSent={day,payload:prepared.payload};
  }else{
   this.state.failures=Math.min(this.state.failures+1,32);
   const seconds=/^\d{1,6}$/.test(retryAfter??'')?Number(retryAfter)*1000:0;
   this.state.retryAt=finished+Math.min(problemReportLimits.maxBackoff,Math.max(seconds,problemReportLimits.interval*2**(this.state.failures-1)));
  }
  await this.save();this.schedule();
 }
 async save(){
  if(!this.file)return;
  await mkdir(this.directory,{recursive:true,mode:0o700});
  const temporary=path.join(this.directory,temporaryWriteName());let handle;
  try{
   handle=await open(temporary,'wx',0o600);await handle.writeFile(JSON.stringify(this.state)+'\n','utf8');await handle.sync();await handle.close();handle=null;
   await atomicReplace(temporary,this.file);
  }finally{await handle?.close();await unlink(temporary).catch(()=>{});}
 }
 cancel(){if(this.timer){this.clearTimer(this.timer);this.timer=null;}this.inflight?.abort();}
 // Turning reports off clears everything waiting to be sent; the limits stay.
 async setEnabled(enabled){
  enabled=enabled===true;this.chosen=true;
  if(!enabled){this.generation++;this.cancel();this.incoming.length=0;if(this.loaded&&this.state.entries.length){this.state.entries=[];this.persist();}}
  this.enabled=enabled;
  await this.ready;
  if(enabled)this.schedule();
  // The cleared file is written before this returns.
  await this.run(()=>{});
 }
 // Reading never waits for a request in flight.
 async status(){
  await this.ready;
  return {enabled:this.enabled,available:this.available,waiting:this.state.entries.filter(entry=>entry.count>entry.sentCount).length,lastSent:this.state.lastSent?.day??null};
 }
 // What is waiting is shown exactly as its next request will send it.
 async content(){
  await this.ready;
  const at=this.enabled?this.nextAttemptAt(this.now()):null,next=at===null?null:this.payload(at);
  return {waiting:next?.payload??null,lastSent:this.state.lastSent};
 }
 async close(){this.closed=true;this.cancel();await this.work;}
}
