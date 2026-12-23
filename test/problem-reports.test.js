import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {OperationalDiagnostics,withDiagnostics,unexpectedError,nativeStorageError,diagnosticEvent} from '../src/operational-diagnostics.js';
import {ProblemReports,PROBLEM_REPORTS_URL,problemReportLimits,problemFingerprint,problemReport,validProblemPayload,windowErrorReport,WindowErrorAdmission,reportDay} from '../src/problem-reports.js';
import {windowErrorFrames,windowErrorDetails} from '../src/web/window-error-reports.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const MINUTE=60_000,DAY=24*60*MINUTE,start=Date.parse('2026-03-04T10:00:00.000Z');
async function directory(t){const value=await mkdtemp(path.join(os.tmpdir(),'observanda-problem-reports-'));t.after(()=>rm(value,{recursive:true,force:true}));return value;}
// A fake report service: it records every request and answers with the given statuses in turn.
function service(...statuses){
 const requests=[];
 const fetch=async(url,options)=>{requests.push({url,options,body:JSON.parse(options.body)});const status=statuses.length>1?statuses.shift():statuses[0]??202;return {status,headers:new Headers(status===429?{'Retry-After':'1200'}:{}),body:null};};
 return {fetch,requests};
}
function reporter(dir,{enabled=true,statuses=[202],clock={time:start}}={}){
 const fake=service(...statuses);
 const value=new ProblemReports({directory:dir,enabled,fetch:fake.fetch,now:()=>clock.time,version:'0.3.0-alpha.30',platform:'win32',arch:'x64',setTimer:()=>null,clearTimer:()=>{}});
 return {value,requests:fake.requests,clock};
}
const settle=reports=>reports.run(()=>{});
const attempt=reports=>reports.run(()=>reports.attempt());
const event=(line=1,{code='IO',errorType='TypeError',event:name='unexpected-error'}={})=>diagnosticEvent(name,{error:{code},errorType,origin:['src/server.js:'+line+':3','src/errors.js:25:5']});

test('no message, path or user text reaches a report, even when the error message and stack hold them',async t=>{
 const dir=await directory(t),{value:reports,requests}=reporter(dir),diagnostics=new OperationalDiagnostics();
 diagnostics.observe(value=>reports.observe(value));await reports.ready;
 const secret='C:\\Users\\private-person\\research\\secret-record.txt';
 const error=new TypeError('Cannot read '+secret+' for private-workspace-name');
 error.stack='TypeError: Cannot read '+secret+'\n    at read ('+secret+':4:2)\n    at /home/private-person/notes.js:9:1\n    at run ('+path.join(root,'src','server.js')+':120:7)\n    at '+pathToFileURL(path.join(root,'src','errors.js')).href+':25:5\n    at node:internal/process:1:1';
 withDiagnostics(diagnostics,()=>unexpectedError(error));
 const storage=Object.assign(new Error('EBUSY: '+secret),{code:'EBUSY'});storage.stack='Error: EBUSY: '+secret+'\n    at lease ('+path.join(root,'src','writer-lease.js')+':40:9)';
 withDiagnostics(diagnostics,()=>nativeStorageError(storage,'file-rename'));
 await settle(reports);await attempt(reports);
 assert.equal(requests.length,1);
 const text=requests[0].options.body;
 for(const value of ['private-person','secret-record','private-workspace-name','Cannot read','research','Users','home','correlation','time',root.replaceAll('\\','\\\\')])assert.ok(!text.includes(value),value);
 assert.ok(validProblemPayload(requests[0].body));
 const [first,second]=requests[0].body.reports;
 assert.deepEqual(first.origin,['src/server.js:120:7','src/errors.js:25:5']);assert.equal(first.errorType,'TypeError');assert.equal(first.code,'IO');
 assert.deepEqual(second,{event:'native-storage-error',code:'EBUSY',nativeOperation:'file-rename',origin:['src/writer-lease.js:40:9'],count:1,firstSeen:'2026-03-04'});
 // The kept state holds the same fields only.
 const state=await readFile(path.join(dir,'problem-reports.json'),'utf8');for(const value of ['private-person','secret-record','Cannot read'])assert.ok(!state.includes(value),value);
 await reports.close();
});

test('the request matches the report service contract exactly',async t=>{
 const dir=await directory(t),{value:reports,requests}=reporter(dir);await reports.ready;
 reports.observe({...event(7),phase:'request',route:'records'});reports.observe(event(7));
 reports.observe(diagnosticEvent('window-error',{error:{code:'IO'},errorType:'RangeError',origin:['src/web/app.js:10:4']}));
 await settle(reports);await attempt(reports);
 assert.equal(requests.length,1);const [{url,options,body}]=requests;
 assert.equal(url,PROBLEM_REPORTS_URL);assert.equal(url,'https://reports.seigr.net/v1/reports');
 assert.equal(options.method,'POST');assert.deepEqual(options.headers,{'Content-Type':'application/json','User-Agent':'Observanda'});
 assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);assert.equal(Object.keys(options).sort().join(),'body,headers,method,redirect,signal');
 assert.ok(Buffer.byteLength(options.body)<=16384);
 assert.deepEqual(body,{format:1,version:'0.3.0-alpha.30',platform:'win32',arch:'x64',reports:[
  {event:'unexpected-error',code:'IO',errorType:'TypeError',phase:'request',route:'records',origin:['src/server.js:7:3','src/errors.js:25:5'],count:2,firstSeen:'2026-03-04'},
  {event:'window-error',code:'IO',errorType:'RangeError',origin:['src/web/app.js:10:4'],count:1,firstSeen:'2026-03-04'}
 ]});
 assert.deepEqual(Object.keys(body),['format','version','platform','arch','reports']);
 assert.deepEqual((await reports.content()).lastSent,{day:'2026-03-04',payload:body});
 assert.deepEqual(await reports.status(),{enabled:true,available:true,waiting:0,lastSent:'2026-03-04'});
 // The contract check refuses anything outside it.
 for(const change of [value=>{value.reports[0].message='x';},value=>{value.time='10:00';},value=>{value.reports[0].origin=['C:/Users/x.js:1:1'];},value=>{value.reports[0].origin=['src/../x.js:1:1'];},value=>{value.reports=[];},value=>{value.reports[0].count=0;},value=>{value.version='a b';},value=>{value.platform='android';}]){
  const copy=structuredClone(body);change(copy);assert.equal(validProblemPayload(copy),false);
 }
 await reports.close();
});

test('occurrences are grouped by event, code, type, native operation and origin',()=>{
 const base=problemReport(event(1));
 assert.equal(problemFingerprint(base),problemFingerprint(problemReport({...event(1),phase:'request',route:'records'})));
 for(const other of [event(2),event(1,{code:'EBUSY'}),event(1,{errorType:'RangeError'}),event(1,{event:'state-refusal'})])assert.notEqual(problemFingerprint(problemReport(other)),problemFingerprint(base));
 assert.notEqual(problemFingerprint(problemReport(diagnosticEvent('native-storage-error',{error:{code:'IO'},nativeOperation:'file-write',origin:['src/a.js:1:1']}))),problemFingerprint(problemReport(diagnosticEvent('native-storage-error',{error:{code:'IO'},nativeOperation:'file-read',origin:['src/a.js:1:1']}))));
 // Events other than errors never become reports.
 assert.equal(problemReport(diagnosticEvent('request',{error:{code:'IO'}})),null);
});

test('one request per ten minutes, ten reports per request and twenty a day',async t=>{
 const dir=await directory(t),clock={time:start},{value:reports,requests}=reporter(dir,{clock});await reports.ready;
 for(let line=1;line<=25;line++)reports.observe(event(line));
 await settle(reports);await attempt(reports);
 assert.equal(requests.length,1);assert.equal(requests[0].body.reports.length,10);
 clock.time+=5*MINUTE;await attempt(reports);assert.equal(requests.length,1,'Ten minutes pass between requests');
 clock.time+=5*MINUTE;await attempt(reports);assert.equal(requests.length,2);assert.equal(requests[1].body.reports.length,10);
 clock.time+=10*MINUTE;await attempt(reports);assert.equal(requests.length,2,'Twenty reports a day');
 assert.equal((await reports.status()).waiting,5);
 assert.equal(reports.nextAttemptAt(clock.time),Date.parse('2026-03-05T00:00:00.000Z'));
 clock.time=Date.parse('2026-03-05T00:00:00.000Z');await attempt(reports);
 assert.equal(requests.length,3);assert.equal(requests[2].body.reports.length,5);
 const sent=new Set(requests.flatMap(request=>request.body.reports.map(report=>report.origin[0])));assert.equal(sent.size,25,'Each problem is sent once');
 await reports.close();
});

test('a problem is sent again only when its count grew and a day has passed',async t=>{
 const dir=await directory(t),clock={time:start},{value:reports,requests}=reporter(dir,{clock});await reports.ready;
 reports.observe(event(1));await settle(reports);await attempt(reports);assert.equal(requests.length,1);
 clock.time+=DAY;await attempt(reports);assert.equal(requests.length,1,'No new occurrence, nothing to send');
 reports.observe(event(1));reports.observe(event(1));await settle(reports);
 clock.time=start+12*60*MINUTE;await attempt(reports);assert.equal(requests.length,1,'Less than a day after it was sent');
 clock.time=start+DAY;await attempt(reports);assert.equal(requests.length,2);
 assert.deepEqual(requests[1].body.reports.map(report=>[report.count,report.firstSeen]),[[3,'2026-03-04']]);
 await reports.close();
});

test('a failed or rate-limited request is retried later with a growing wait',async t=>{
 const dir=await directory(t),clock={time:start},{value:reports,requests}=reporter(dir,{clock,statuses:[503,429,0,202]});await reports.ready;
 reports.observe(event(1));await settle(reports);
 await attempt(reports);assert.equal(requests.length,1);assert.equal(reports.state.retryAt,start+10*MINUTE);
 clock.time+=10*MINUTE;await attempt(reports);assert.equal(requests.length,2);
 // 429 asks for twenty minutes; the wait is the longer of that and the backoff.
 assert.equal(reports.state.retryAt,clock.time+20*MINUTE);
 clock.time+=19*MINUTE;await attempt(reports);assert.equal(requests.length,2);
 clock.time+=MINUTE;await attempt(reports);assert.equal(requests.length,3);assert.equal(reports.state.retryAt,clock.time+40*MINUTE);
 clock.time+=40*MINUTE;await attempt(reports);assert.equal(requests.length,4);assert.equal(reports.state.retryAt,0);assert.equal(reports.state.failures,0);
 assert.equal((await reports.status()).waiting,0);
 // A thrown network error is kept to the reports.
 const failing=new ProblemReports({directory:dir,enabled:true,fetch:async()=>{throw new TypeError('fetch failed');},now:()=>clock.time+DAY,version:'0.3.0-alpha.30',platform:'linux',arch:'arm64',setTimer:()=>null});
 await failing.ready;failing.observe(event(9));await settle(failing);await assert.doesNotReject(attempt(failing));assert.equal(failing.state.failures,1);
 await reports.close();await failing.close();
});

test('off sends and keeps nothing, and turning off clears what is waiting',async t=>{
 const dir=await directory(t),{value:off,requests}=reporter(dir,{enabled:false});await off.ready;
 off.observe(event(1));await settle(off);await attempt(off);
 assert.equal(requests.length,0);assert.deepEqual(await off.content(),{waiting:null,lastSent:null});assert.equal((await off.status()).waiting,0);
 await off.close();
 const {value:reports,requests:sent,clock}=reporter(dir);await reports.ready;
 reports.observe(event(1));await settle(reports);await attempt(reports);assert.equal(sent.length,1);
 reports.observe(event(2));reports.observe(event(3));await settle(reports);
 assert.equal((await reports.content()).waiting.reports.length,2,'What waits is shown exactly');
 await reports.setEnabled(false);
 assert.equal((await reports.status()).waiting,0);assert.equal((await reports.content()).waiting,null);
 assert.deepEqual(JSON.parse(await readFile(path.join(dir,'problem-reports.json'),'utf8')).entries,[]);
 clock.time+=DAY;reports.observe(event(4));await settle(reports);await attempt(reports);assert.equal(sent.length,1);
 // Turning back on keeps the limits: no second request within ten minutes of the last.
 await reports.setEnabled(true);reports.observe(event(5));await settle(reports);
 clock.time=start+5*MINUTE;await attempt(reports);assert.equal(sent.length,1);
 await reports.close();
});

test('the kept state is bounded, read tolerantly and starts again for a new version',async t=>{
 const dir=await directory(t),file=path.join(dir,'problem-reports.json');
 const {value:reports}=reporter(dir,{statuses:[503]});await reports.ready;
 for(let line=1;line<=70;line++)reports.observe(event(line));await settle(reports);
 assert.equal(reports.state.entries.length,problemReportLimits.fingerprints);await reports.close();
 const saved=JSON.parse(await readFile(file,'utf8'));assert.equal(saved.entries.length,64);
 saved.entries[0].origin=['C:/Users/private/x.js:1:1'];saved.entries[1].count=-1;saved.entries.push({message:'private'});await writeFile(file,JSON.stringify(saved));
 const again=new ProblemReports({directory:dir,enabled:true,version:'0.3.0-alpha.30',platform:'win32',arch:'x64',fetch:async()=>({status:202,headers:new Headers()}),setTimer:()=>null});await again.ready;
 assert.equal(again.state.entries.length,62,'Damaged entries are dropped');await again.close();
 const next=new ProblemReports({directory:dir,enabled:true,version:'0.3.0-alpha.31',platform:'win32',arch:'x64',fetch:async()=>({status:202,headers:new Headers()}),setTimer:()=>null});await next.ready;
 assert.equal(next.state.entries.length,0);assert.equal(next.state.lastRequestAt,saved.lastRequestAt);await next.close();
 await writeFile(file,'{not json');const damaged=new ProblemReports({directory:dir,enabled:true,version:'0.3.0-alpha.30',platform:'win32',arch:'x64',setTimer:()=>null});await damaged.ready;assert.deepEqual(damaged.state.entries,[]);await damaged.close();
 // Without its own file, or for an unknown platform, nothing is ever sent.
 for(const options of [{directory:null},{directory:dir,platform:'android'},{directory:dir,version:'not a version!'}]){
  const fake=service(),value=new ProblemReports({enabled:true,fetch:fake.fetch,now:()=>start,version:'0.3.0-alpha.30',platform:'win32',arch:'x64',setTimer:()=>null,...options});
  await value.ready;value.observe(event(1));await settle(value);await attempt(value);assert.equal(fake.requests.length,0);assert.equal((await value.status()).available,false);await value.close();
 }
 assert.equal(reportDay(start),'2026-03-04');
});

test('a window error is admitted only with a built-in type and the positions of served app scripts',()=>{
 const served=new Set(['app.js','i18n/index.js','assets/app-ABC123.js']),known=name=>served.has(name);
 assert.deepEqual(windowErrorReport({errorType:'TypeError',origin:['src/web/app.js:1:2','src/web/i18n/index.js:3:4','src/web-build/assets/app-ABC123.js:1:99']},{known}),{errorType:'TypeError',origin:['src/web/app.js:1:2','src/web/i18n/index.js:3:4','src/web-build/assets/app-ABC123.js:1:99']});
 assert.deepEqual(windowErrorReport({errorType:'Error',origin:[]},{known}),{errorType:'Error',origin:[]});
 for(const data of [null,[],'TypeError',{errorType:'TypeError'},{origin:[]},{errorType:'PrivateError',origin:[]},{errorType:'TypeError',origin:[],message:'C:\\Users\\private'},
  {errorType:'TypeError',origin:['src/web/missing.js:1:1']},{errorType:'TypeError',origin:['src/web/../server.js:1:1']},{errorType:'TypeError',origin:['src/server.js:1:1']},
  {errorType:'TypeError',origin:['C:/Users/private/app.js:1:1']},{errorType:'TypeError',origin:['src/web/app.js']},{errorType:'TypeError',origin:'src/web/app.js:1:1'},
  {errorType:'TypeError',origin:Array(9).fill('src/web/app.js:1:1')}])assert.equal(windowErrorReport(data,{known}),null,JSON.stringify(data));
 const clock={time:start},admission=new WindowErrorAdmission({now:()=>clock.time});
 for(let i=0;i<10;i++)assert.equal(admission.admit(),true);assert.equal(admission.admit(),false);
 clock.time+=MINUTE;assert.equal(admission.admit(),true);
});

test('the window keeps only its own script positions and never the message',()=>{
 const origin='http://127.0.0.1:4173';
 const error=new TypeError('Cannot open C:\\Users\\private\\file.txt\n    at http://127.0.0.1:4173/forged-private-name.js:1:1');
 error.stack='TypeError: Cannot open C:\\Users\\private\\file.txt\n    at http://127.0.0.1:4173/forged-private-name.js:1:1\n    at render (http://127.0.0.1:4173/app.js:12:5)\n    at http://127.0.0.1:4173/assets/chunk-ABC.js:1:2048\n    at https://elsewhere.invalid/private.js:3:3\n    at http://127.0.0.1:4173/notes/private name.js:1:1\n    at <anonymous>';
 const details=windowErrorDetails(error,{origin});
 assert.deepEqual(details,{errorType:'TypeError',origin:['src/web/app.js:12:5','src/web-build/assets/chunk-ABC.js:1:2048']});
 assert.ok(!JSON.stringify(details).includes('private'));
 assert.deepEqual(windowErrorDetails({name:'PrivateError',stack:'x'},{origin}),{errorType:'Error',origin:[]});
 assert.deepEqual(windowErrorFrames(null,{origin}),[]);
});
