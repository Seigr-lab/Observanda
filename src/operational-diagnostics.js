import {mkdir,lstat,open,rename,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import errors from './web/locales/en/errors.json' with {type:'json'};

const current=new AsyncLocalStorage();
const events=new Set(['service-start','service-ready','service-stop','service-failed','service-exit','service-output','request','worker-claim','worker-release','worker-idle','resource','phase','dropped','unexpected-error','native-storage-error','state-refusal','format-refusal','window-error']);
const phases=new Set(['startup','shutdown','http-drain','database-stop','request','waiting-writer','database-inventory','activate','claim','release','idle','probe-media','convert-media','validate-pdf','prepare-job','complete-job','session-access','session-device','session-workers','workspace-identity','session-location']);
for(const stage of ['startup-modules','runtime-permissions','runtime-version','runtime-status','runtime-start','runtime-connect','website-source-selections','website-source-owners','website-source-counts'])phases.add(stage);
for(const stage of ['runtime-upgrade-copy','runtime-upgrade-verify'])phases.add(stage);
for(const stage of ['website-source-entry','website-source-find','website-source-describe','website-source-neighbours','website-source-body','website-source-references'])phases.add(stage);
for(const stage of ['read-record-bases','prepare-record-edits','validate-records','write-records','write-record-blocks','index-records','read-saved-records'])phases.add(stage);
for(const stage of ['website-open','website-checkpoint','website-save','website-history','website-read','website-preview','website-preview-source','website-preview-render','website-validation','website-persist','website-library-discovery'])phases.add(stage);
// The database guard's own operations (src/windows-postgres-runtime-guard.js), named when one refuses.
const guardOperations=new Set(['admit','cancel','close','inspect','inspect-source','local-stop-witness','probe-create','run','source-fence',...['apply','describe','inspect','read','remove','remove-tree','rename','stat','unlink','write'].map(action=>'file-'+action)]);
const routes=new Set(['session','access','health','intake','media','modules','projects','publication-jobs','records','research','storage','notebook','websites','website-editor','website-files']);
const websiteRoutes=new Set(['website-version','website-open','website-canvas','website-asset','website-save']);
export function diagnosticRoute(url){
 const path=url?.split('?')[0]??'';
 if(path.startsWith('/api/website-files/preview/'))return /[?&]canvas=1(?:&|$)/.test(url)?'website-canvas':'website-asset';
 const group=path.split('/')[2];
 if(group==='website-files'){
  const action=path.slice('/api/website-files/'.length);
  if(['version','open','save'].includes(action))return 'website-'+action;
 }
 return group;
}
for(const stage of ['edition-capture','edition-clean','edition-input','edition-permissions','edition-pin','edition-directory','edition-render','edition-finish'])phases.add(stage);
const measures=Object.freeze({'database-admission':['databaseAdmissions','databaseAdmissionMs'],'database-connect':['databaseConnections','databaseConnectMs'],'database-query':['databaseQueries','databaseQueryMs'],'database-queue':['databaseQueueEntries','databaseQueueMs'],'database-cursor':['databaseCursorBatches','databaseCursorMs']});
// Logical work, including cache uses, is distinct from physical I/O and RSS.
// Fixed names prevent caller data or identifiers from becoming metric labels.
const workCounters=new Set(['catalogueRowCacheHits','catalogueRowCacheMisses','catalogueProofCacheHits','catalogueProofCacheMisses','evaluationPageCacheHits','evaluationPageCacheMisses','indexNodeVisits','moduleHeadChecks','moduleViewReads','recordQueryReads','nativeFilesystemStarts','nativeFilesystemRequests','nativeDirectoryRequests','logicalObjects','logicalBytes']);
workCounters.add('windowCountSummaryMembers');
const counters=new Set(['durationMs','queued','active','pendingRequests','activeRequests','activeWrites','queuedRequests','queuedWriters','requestBytes','rssBytes','heapBytes','externalBytes','cpuUserUs','cpuSystemUs','bytes','attempt','delayMs','dropped','exitCode','status','databaseReturnedRows','databaseBufferBytes','databaseTextBytes',...Object.values(measures).flat()]);
for(const name of workCounters)counters.add(name);
const systemCodes=new Set(['EACCES','EBUSY','EPERM','ENOSPC','ENOENT','EIO','EMFILE','ENFILE','ECONNRESET','ECONNREFUSED','ETIMEDOUT','ABORT_ERR']);
const codeOf=error=>{let code;try{code=error?.code;}catch{}return typeof code==='string'&&(Object.hasOwn(errors,code)||systemCodes.has(code))?code:'IO';};
// An unexpected error is reported as IO to its caller. Diagnostics keep where
// it came from: its built-in type and the application's own source positions,
// never its message, which can name user paths or content.
export const diagnosticErrorTypes=new Set(['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError','EvalError','AggregateError','AbortError','SystemError','DOMException']);
const applicationFrame=/^src\/[A-Za-z0-9_./-]{1,200}\.js:\d{1,7}:\d{1,7}$/,maxFrames=8;
const applicationRoot=fileURLToPath(new URL('..',import.meta.url));
function applicationFrames(error){
 let stack;try{stack=error?.stack;}catch{return [];}if(typeof stack!=='string')return [];
 const frames=[];
 for(const line of stack.split('\n')){
  const match=/^\s+at (?:.*?\()?((?:file:\/\/)?[^()]+?):(\d+):(\d+)\)?\s*$/.exec(line);if(!match)continue;
  let file;try{file=match[1].startsWith('file:')?fileURLToPath(match[1]):match[1];}catch{continue;}
  const relative=path.relative(applicationRoot,file).split(path.sep).join('/'),frame=relative+':'+match[2]+':'+match[3];
  if(applicationFrame.test(frame)&&!relative.includes('/node_modules/')){frames.push(frame);if(frames.length===maxFrames)break;}
 }
 return frames;
}
// A journalled operation that refuses to continue because its saved state no
// longer matches (a *_STATE code) records where it refused: only the code and
// the application's own source positions, never the message.
export function stateRefusal(error){diagnostic('state-refusal',{error,origin:applicationFrames(error)});}
// A request refused because stored data, or a value the app built itself, failed a format check (a *_FORMAT or
// *_DAMAGED code) records which check refused it: the code and the application's own source positions, never the message.
export const refusalOrigin=error=>({error,origin:applicationFrames(error)});
export function formatRefusal(error){diagnostic('format-refusal',refusalOrigin(error));}
// A failed service start or stop records the step, the error's type and where it was raised.
export function serviceFailure(error,phase){
 let type,operation;try{type=error?.name;operation=error?.nativeOperation;}catch{}
 return {phase,error,errorType:type,nativeOperation:operation,origin:applicationFrames(error)};
}
// A database refusal carries a five-character SQLSTATE (for example 40001, a serialization failure), a fixed
// class from the PostgreSQL standard that names the cause without any user data.
export const databaseState=error=>{let code,severity;try{code=error?.code;severity=error?.severity;}catch{}return typeof severity==='string'&&typeof code==='string'&&/^[0-9A-Z]{5}$/.test(code)?code:undefined;};
export function unexpectedError(error){
 let type;try{type=error?.name;}catch{}
 diagnostic('unexpected-error',{error,errorType:type,databaseState:databaseState(error),origin:applicationFrames(error)});
}
// Work stopped only because its requester closed the connection. An abort while the connection is open stays unexpected.
export const requestAbandoned=(response,error)=>response.destroyed===true&&!response.writableFinished&&error?.name==='AbortError';
// A native storage refusal (a file in use, access denied) reaches its caller
// with the IO text. Keep the native operation's fixed name and the application
// positions that requested it, so the holder can be traced; never the path.
// Lease waits retry on a refusal; one entry per site and second is enough.
const nativeStorageSites=new Map();
export function nativeStorageError(error,operation){
 const origin=applicationFrames(error),site=operation+' '+origin.join(' '),now=Date.now();
 if(now-(nativeStorageSites.get(site)??-Infinity)<1000)return;nativeStorageSites.set(site,now);if(nativeStorageSites.size>256)nativeStorageSites.delete(nativeStorageSites.keys().next().value);
 diagnostic('native-storage-error',{error,nativeOperation:operation,origin});
}
// Error events, including an error in the app's window (only its built-in type
// and the positions of the app's own scripts). Problem reports observe these.
export const errorEvents=new Set(['unexpected-error','native-storage-error','state-refusal','format-refusal','service-failed','window-error']);
const correlation=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);

// Deliberately no free-text field: error messages, paths, URLs, query strings,
// headers, record/job IDs and SQL parameters cannot enter ordinary diagnostics.
export function diagnosticEvent(event,data={}){
 if(!events.has(event))return null;
 const value={time:new Date().toISOString(),event};
 if(correlation(data.correlation))value.correlation=data.correlation;
 if(phases.has(data.phase))value.phase=data.phase;
 if(routes.has(data.route)||websiteRoutes.has(data.route))value.route=data.route;
 if(['GET','POST'].includes(data.method))value.method=data.method;
 if(data.error)value.code=codeOf(data.error);
 if(event==='native-storage-error'&&typeof data.nativeOperation==='string'&&/^[a-z][a-z-]{0,31}$/.test(data.nativeOperation))value.nativeOperation=data.nativeOperation;
 if(event==='service-failed'&&guardOperations.has(data.nativeOperation))value.nativeOperation=data.nativeOperation;
 if(errorEvents.has(event)){
  if(diagnosticErrorTypes.has(data.errorType))value.errorType=data.errorType;
  if(typeof data.databaseState==='string'&&/^[0-9A-Z]{5}$/.test(data.databaseState))value.databaseState=data.databaseState;
  if(Array.isArray(data.origin)){const origin=data.origin.filter(frame=>typeof frame==='string'&&applicationFrame.test(frame)).slice(0,maxFrames);if(origin.length)value.origin=origin;}
 }
 for(const key of counters)if(Number.isFinite(data[key])&&data[key]>=0&&data[key]<=Number.MAX_SAFE_INTEGER)value[key]=Math.round(data[key]);
 return value;
}

export class OperationalDiagnostics{
 constructor({directory=null,maxBytes=256*1024,files=4,maxPending=64}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>1024*1024||!Number.isSafeInteger(files)||files<1||files>8||!Number.isSafeInteger(maxPending)||maxPending<1||maxPending>256)throw new RangeError('Invalid diagnostic limits');
  this.directory=directory;this.maxBytes=maxBytes;this.files=files;this.maxPending=maxPending;this.pending=[];this.recent=[];this.dropped=0;this.failed=false;this.closed=false;this.running=null;this.bytes=0;this.ready=false;this.retryAt=0;this.observers=new Set();
 }
 // An observer receives each error event as recorded: the same value, already free of personal data.
 observe(observer){this.observers.add(observer);return ()=>this.observers.delete(observer);}
 record(event,data){
  if(this.closed)return;
  const value=diagnosticEvent(event,data);if(!value)return;
  this.recent.push(value);if(this.recent.length>this.maxPending)this.recent.shift();
  if(errorEvents.has(event))for(const observer of this.observers)try{observer(value);}catch{}
  if(!this.directory)return;
  if(this.pending.length===this.maxPending){this.dropped++;return;}
  this.pending.push(value);this.schedule();
 }
 schedule(){
  if(this.running||Date.now()<this.retryAt)return;
  this.running=Promise.resolve().then(()=>this.drain()).catch(()=>{this.failed=true;this.retryAt=Date.now()+5000;this.dropped+=this.pending.length;this.pending.length=0;}).finally(()=>{this.running=null;if(this.pending.length&&!this.failed)this.schedule();});
 }
 file(index=0){return path.join(this.directory,'operations-'+index+'.jsonl');}
 async prepare(){
  if(this.ready)return;
  await mkdir(this.directory,{recursive:true,mode:0o700});
  if(!(await lstat(this.directory)).isDirectory())throw Error('Invalid diagnostic directory');
  for(let i=0;i<this.files;i++){
   try{const stat=await lstat(this.file(i));if(!stat.isFile()||stat.isSymbolicLink()||stat.size>this.maxBytes)throw Error('Invalid diagnostic file');if(i===0)this.bytes=stat.size;}
   catch(error){if(error.code!=='ENOENT')throw error;}
  }
  this.ready=true;
 }
 async rotate(){
  await rm(this.file(this.files-1),{force:true});
  for(let i=this.files-2;i>=0;i--)try{await rename(this.file(i),this.file(i+1));}catch(error){if(error.code!=='ENOENT')throw error;}
  this.bytes=0;
 }
 async drain(){
  await this.prepare();
  while(this.pending.length){
   const rows=this.pending.splice(0),dropped=this.dropped;this.dropped=0;
   if(dropped)rows.unshift(diagnosticEvent('dropped',{dropped}));
   let batch='',batchBytes=0;
   const write=async()=>{if(!batch)return;const file=await open(this.file(),'a',0o600);try{await file.writeFile(batch);}finally{await file.close();}this.bytes+=batchBytes;batch='';batchBytes=0;};
   for(const row of rows){
    const line=JSON.stringify(row)+'\n',bytes=Buffer.byteLength(line);
    if(bytes>this.maxBytes){this.dropped++;continue;}
    if(this.bytes+batchBytes+bytes>this.maxBytes){await write();await this.rotate();}
    batch+=line;batchBytes+=bytes;
   }
   await write();
  }
 }
 status(){return {available:!this.failed,queued:this.pending.length,dropped:this.dropped,retainedLimitBytes:this.directory?this.files*this.maxBytes:0};}
 async snapshot(){
  await this.flush();const entries=[];
  if(this.directory&&!this.failed){
   for(let i=this.files-1;i>=0;i--){
    let raw;try{const stat=await lstat(this.file(i));if(!stat.isFile()||stat.isSymbolicLink()||stat.size>this.maxBytes)throw Error('Invalid diagnostic file');raw=await readFile(this.file(i),'utf8');}catch(error){if(error.code==='ENOENT')continue;this.failed=true;break;}
    // Re-validate on export: never trust another process's file contents.
    for(const line of raw.split('\n'))if(line)try{const parsed=JSON.parse(line),entry=diagnosticEvent(parsed.event,{...parsed,error:parsed.code?{code:parsed.code}:undefined});if(entry){if(typeof parsed.time==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(parsed.time))entry.time=parsed.time;entries.push(entry);}}catch{}
   }
  }else entries.push(...this.recent);
  return {format:1,status:this.status(),entries};
 }
 async flush(){while(this.running)await this.running;}
 async close(){this.closed=true;await this.flush();}
}

export function withDiagnostics(recorder,operation){const correlation=randomUUID();return current.run({recorder,correlation,measurements:{},finished:false},()=>operation(correlation));}
export function independentDiagnostics(operation){const recorder=current.getStore()?.recorder;return recorder?withDiagnostics(recorder,operation):current.exit(operation);}
// Long worker phases need their own aggregate timings. They cannot inherit a
// completed HTTP request or retain query text, job identities or file names.
export async function measuredJobPhase(phase,operation){
 const recorder=current.getStore()?.recorder;
 if(!recorder)return operation();
 if(!['prepare-job','complete-job'].includes(phase))throw new RangeError('Invalid job diagnostic phase');
 return withDiagnostics(recorder,async correlation=>{
  const scope=current.getStore(),start=performance.now();let error;
  try{return await operation();}catch(value){error=value;throw value;}
  finally{
   scope.finished=true;
   recorder.record('phase',{phase,correlation,durationMs:performance.now()-start,...scope.measurements,error});
  }
 });
}
export function diagnostic(event,data={}){const scope=current.getStore();if(!scope?.recorder)return;scope.recorder.record(event,{...data,...(event==='request'?scope.measurements:{}),correlation:scope.correlation});if(event==='request')scope.finished=true;}
const noMeasurement=()=>{};
function* measurementScopes(scope){for(let owner=scope;owner&&!owner.finished;owner=owner.parent)yield owner;}
export function diagnosticCount(name,value=1){
 const scope=current.getStore();
 if(!scope?.recorder||scope.finished||!workCounters.has(name)||!Number.isSafeInteger(value)||value<=0)return;
 for(const owner of measurementScopes(scope))owner.measurements[name]=Math.min(Number.MAX_SAFE_INTEGER,(owner.measurements[name]??0)+value);
}
// Count already-decoded scalar payloads without serializing or retaining their
// contents. These are Buffer/UTF-8 text bytes, not wire traffic, decoded object
// memory or PostgreSQL storage. Other column types are deliberately not guessed.
export function diagnosticDatabaseResult(result){
 const scope=current.getStore();if(!scope?.recorder||scope.finished)return;
 let rows=0,buffers=0,text=0;
 const count=value=>{
  if(!Array.isArray(value?.rows))return;
  rows+=value.rows.length;
  for(const row of value.rows)if(row&&typeof row==='object')for(const column of Object.values(row)){
   if(Buffer.isBuffer(column))buffers+=column.length;
   else if(typeof column==='string')text+=Buffer.byteLength(column);
  }
 };
 if(Array.isArray(result))for(const value of result)count(value);else count(result);
 for(const owner of measurementScopes(scope))for(const [key,value] of [['databaseReturnedRows',rows],['databaseBufferBytes',buffers],['databaseTextBytes',text]])owner.measurements[key]=(owner.measurements[key]??0)+value;
}
// Aggregate numeric timings in the current request, not one log row per SQL
// statement. Never retain SQL, parameters, connection addresses or owner IDs.
// Concurrent elapsed times are sums and are not exclusive wall-clock phases.
export function diagnosticMeasurement(kind){
 const scope=current.getStore(),keys=measures[kind];if(!scope?.recorder||scope.finished||!keys)return noMeasurement;
 const start=performance.now();let ended=false;
 return ()=>{if(ended)return;ended=true;const [count,duration]=keys,elapsed=performance.now()-start;for(const owner of measurementScopes(scope)){owner.measurements[count]=(owner.measurements[count]??0)+1;owner.measurements[duration]=(owner.measurements[duration]??0)+elapsed;}};
}
export async function diagnosticPhase(phase,operation){
 const parent=current.getStore();if(!parent?.recorder)return operation();
 // A phase owns its measurements, while each completed query contributes once
 // to its ancestors. Sibling phases cannot borrow one another's counters.
 const scope={recorder:parent.recorder,correlation:parent.correlation,parent,measurements:{},finished:false},start=performance.now();
 return current.run(scope,async()=>{
  let error;try{return await operation();}catch(value){error=value;throw value;}
  finally{scope.finished=true;scope.recorder.record('phase',{phase,correlation:scope.correlation,durationMs:performance.now()-start,...scope.measurements,error});}
 });
}
