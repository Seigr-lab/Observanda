import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,stat,writeFile,symlink,mkdir} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {OperationalDiagnostics,diagnosticEvent,withDiagnostics,diagnostic,diagnosticPhase,diagnosticMeasurement,diagnosticDatabaseResult,diagnosticCount,independentDiagnostics,measuredJobPhase,serviceFailure,databaseState,diagnosticRoute,refusalOrigin,requestAbandoned} from '../src/operational-diagnostics.js';
import {CatalogueReadCache} from '../src/catalogue-read-cache.js';
import {EvaluationPageCache} from '../src/evaluation-page-cache.js';
import {operationWork} from '../src/operation-progress.js';
import {ObjectIndex} from '../src/object-index.js';

test('an unexpected database refusal keeps its SQLSTATE and route, never its message or detail',()=>{
 const refusal=Object.assign(new Error('could not serialize access for /private/path'),{name:'error',code:'40001',severity:'ERROR',detail:'Key (id)=(secret) already exists.'});
 assert.equal(databaseState(refusal),'40001');
 assert.equal(databaseState(Object.assign(new Error('x'),{code:'ENOENT'})),undefined,'a system error is not a database state');
 assert.equal(databaseState({code:'40001'}),undefined,'only a value the database raised carries a state');
 const row=diagnosticEvent('unexpected-error',{route:diagnosticRoute('/api/modules/drafts/write'),method:'POST',error:refusal,errorType:refusal.name,databaseState:databaseState(refusal)});
 assert.equal(row.route,'modules');assert.equal(row.code,'IO');assert.equal(row.databaseState,'40001');assert.equal(row.errorType,undefined);
 assert.doesNotMatch(JSON.stringify(row),/serialize|private|secret|Key/);
 assert.equal(diagnosticEvent('unexpected-error',{error:refusal,databaseState:'40001; DROP'}).databaseState,undefined);
});

test('work stopped by a closed connection is not an unexpected error',()=>{
 const abort=new DOMException('This operation was aborted','AbortError'),closed={destroyed:true,writableFinished:false},open={destroyed:false,writableFinished:false};
 assert.equal(requestAbandoned(closed,abort),true);assert.equal(requestAbandoned(open,abort),false,'an abort with the requester present is still reported');
 assert.equal(requestAbandoned(closed,new Error('disk')),false,'a real failure is reported even when nobody waits for it');assert.equal(requestAbandoned({destroyed:true,writableFinished:true},abort),false);
 assert.equal(diagnosticEvent('request',{method:'POST',error:{code:'ABORT_ERR'}}).code,'ABORT_ERR');
});

test('authenticated index visits count cached traversal as logical work',async()=>{
 const sink=new OperationalDiagnostics(),index=new ObjectIndex({}),root=index.make('synthetic-key','a'.repeat(64));
 await withDiagnostics(sink,async()=>{assert.equal((await index.node(root)).id,'synthetic-key');assert.equal((await index.find({root},'synthetic-key')).id,'synthetic-key');diagnostic('request');});
 const {entries}=await sink.snapshot();assert.equal(entries[0].indexNodeVisits,2);assert.doesNotMatch(JSON.stringify(entries),/synthetic-key/);
});

test('work counters isolate concurrent scopes and never retain private metric labels or values',async()=>{
 const sink=new OperationalDiagnostics(),started=Promise.withResolvers(),resume=Promise.withResolvers();
 const first=withDiagnostics(sink,async()=>{
  await diagnosticPhase('read-record-bases',async()=>{diagnosticCount('recordQueryReads',25);started.resolve();await resume.promise;diagnosticCount('recordQueryReads');});
  diagnosticCount('private-record-name',4);diagnosticCount('recordQueryReads','private-content');
  for(const value of [-1,NaN,Infinity,0.5,Number.MAX_SAFE_INTEGER+1])diagnosticCount('recordQueryReads',value);
  diagnostic('request',{route:'records'});diagnosticCount('recordQueryReads',1000);
 });
 await started.promise;
 await withDiagnostics(sink,async()=>{diagnosticCount('recordQueryReads',5);diagnosticCount('logicalBytes',Number.MAX_SAFE_INTEGER);diagnosticCount('logicalBytes',1);diagnostic('request',{route:'research'});});
 resume.resolve();await first;
 const {entries}=await sink.snapshot(),records=entries.find(row=>row.route==='records'),research=entries.find(row=>row.route==='research');
 assert.equal(records.recordQueryReads,26);assert.equal(entries.find(row=>row.phase).recordQueryReads,26);assert.equal(research.recordQueryReads,5);assert.equal(research.logicalBytes,Number.MAX_SAFE_INTEGER);assert.equal(records.logicalBytes,undefined);assert.doesNotMatch(JSON.stringify(entries),/private-/);
});

test('real cache and operation work counters distinguish reuse from loads without progress listeners',async()=>{
 const sink=new OperationalDiagnostics(),rows=new CatalogueReadCache(),pages=new EvaluationPageCache();
 await withDiagnostics(sink,async()=>{
  const load=()=>({payload:Buffer.from('private payload')});
  await rows.row('private-row',load);await rows.row('private-row',()=>assert.fail('cached'));
  await rows.proof('private-proof',()=>{});await rows.proof('private-proof',()=>assert.fail('cached'));
  assert.equal(pages.get('private-page'),undefined);pages.set('private-page',[1,2]);assert.deepEqual(pages.get('private-page'),[1,2]);
  operationWork({objects:2,bytes:123});diagnostic('request',{route:'research'});
 });
 rows.clear();pages.clear();const {entries}=await sink.snapshot();assert.equal(entries.length,1);const row=entries[0];
 for(const name of ['catalogueRowCacheHits','catalogueRowCacheMisses','catalogueProofCacheHits','catalogueProofCacheMisses','evaluationPageCacheHits','evaluationPageCacheMisses'])assert.equal(row[name],1,name);
 assert.equal(row.logicalObjects,2);assert.equal(row.logicalBytes,123);assert.doesNotMatch(JSON.stringify(entries),/private-/);
});

test('one aggregate event cannot exceed the configured diagnostic file budget',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-diagnostics-wide-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const sink=new OperationalDiagnostics({directory,maxBytes:1024,files:1});
 const fields=['durationMs','queued','active','pendingRequests','activeRequests','activeWrites','queuedRequests','queuedWriters','requestBytes','rssBytes','heapBytes','externalBytes','cpuUserUs','cpuSystemUs','bytes','attempt','delayMs','dropped','exitCode','status','databaseReturnedRows','databaseBufferBytes','databaseTextBytes','databaseAdmissions','databaseAdmissionMs','databaseConnections','databaseConnectMs','databaseQueries','databaseQueryMs','databaseQueueEntries','databaseQueueMs','databaseCursorBatches','databaseCursorMs','catalogueRowCacheHits','catalogueRowCacheMisses','catalogueProofCacheHits','catalogueProofCacheMisses','evaluationPageCacheHits','evaluationPageCacheMisses','indexNodeVisits','moduleHeadChecks','moduleViewReads','recordQueryReads','logicalObjects','logicalBytes'];
 sink.record('request',Object.fromEntries(fields.map(name=>[name,Number.MAX_SAFE_INTEGER])));await sink.flush();assert.equal(sink.status().dropped,1);
 sink.record('resource',{rssBytes:123});await sink.flush();const report=await sink.snapshot();assert.equal(report.status.available,true);assert.ok(report.entries.some(row=>row.event==='dropped'&&row.dropped===1));assert.ok((await stat(path.join(directory,'operations-0.jsonl'))).size<=1024);await sink.close();
});

test('save phases retain separate nested and concurrent query counts without duplicating request totals',async()=>{
 const sink=new OperationalDiagnostics(),started=Promise.withResolvers(),resume=Promise.withResolvers();let late;
 await withDiagnostics(sink,async()=>{
  const writing=diagnosticPhase('write-records',async()=>{
   diagnosticMeasurement('database-query')();
   await diagnosticPhase('write-record-blocks',async()=>{
    const end=diagnosticMeasurement('database-query');started.resolve();await resume.promise;end();end();
    diagnosticDatabaseResult({rows:[{payload:Buffer.from('private'),text:'secret'}]});late=diagnosticMeasurement('database-query');
   });
  });
  await started.promise;
  await diagnosticPhase('index-records',async()=>{for(let i=0;i<3;i++)diagnosticMeasurement('database-query')();});
  resume.resolve();await writing;late();diagnostic('request',{route:'records'});
 });
 const {entries}=await sink.snapshot(),by=phase=>entries.find(row=>row.phase===phase);
 assert.equal(by('write-records').databaseQueries,2);assert.equal(by('write-record-blocks').databaseQueries,1);assert.equal(by('index-records').databaseQueries,3);
 const request=entries.find(row=>row.event==='request');assert.equal(request.databaseQueries,5);assert.equal(request.databaseReturnedRows,1);assert.equal(request.databaseBufferBytes,7);assert.equal(request.databaseTextBytes,6);
 assert.equal(new Set(entries.map(row=>row.correlation)).size,1);assert.doesNotMatch(JSON.stringify(entries),/private|secret/);
});

test('job phase timings survive request completion without recording private failure details',async()=>{
 const sink=new OperationalDiagnostics(),secret='private-job-path-and-token';let late;
 await withDiagnostics(sink,async()=>{
  diagnosticMeasurement('database-connect')();diagnostic('request',{route:'publication-jobs'});
  assert.equal(await measuredJobPhase('prepare-job',async()=>{
   diagnosticMeasurement('database-connect')();diagnosticMeasurement('database-query')();
   late=diagnosticMeasurement('database-query');return 'prepared';
  }),'prepared');late();
  await assert.rejects(measuredJobPhase('complete-job',async()=>{
   diagnosticMeasurement('database-query')();throw Object.assign(new Error(secret),{code:'ENOSPC',path:secret});
  }),{code:'ENOSPC'});
 });
 const {entries}=await sink.snapshot();assert.equal(entries.length,3);
 assert.deepEqual(entries.map(row=>row.databaseConnections),[1,1,undefined]);
 assert.deepEqual(entries.map(row=>row.databaseQueries),[undefined,1,1]);
 assert.equal(entries[1].phase,'prepare-job');assert.equal(entries[2].phase,'complete-job');assert.equal(entries[2].code,'ENOSPC');
 assert.equal(new Set(entries.map(row=>row.correlation)).size,3);assert.doesNotMatch(JSON.stringify(entries),new RegExp(secret));
});

test('database timings aggregate once per request without crossing concurrent or completed requests',async()=>{
 const sink=new OperationalDiagnostics(),a=Promise.withResolvers(),b=Promise.withResolvers();
 const first=withDiagnostics(sink,async()=>{const end=diagnosticMeasurement('database-query');a.resolve();await b.promise;end();end();diagnostic('request',{route:'records'});});
 await a.promise;
 await withDiagnostics(sink,async()=>{for(let i=0;i<3;i++)diagnosticMeasurement('database-connect')();const late=diagnosticMeasurement('database-query');diagnostic('request',{route:'websites'});late();});
 b.resolve();await first;
 const {entries}=await sink.snapshot(),web=entries.find(row=>row.route==='websites'),record=entries.find(row=>row.route==='records');
 assert.equal(entries.length,2);assert.equal(web.databaseConnections,3);assert.equal(web.databaseQueries,undefined);assert.equal(record.databaseQueries,1);assert.equal(record.databaseConnections,undefined);assert.notEqual(web.correlation,record.correlation);assert.ok(record.databaseQueryMs>=0);
});

test('independent worker diagnostics retain the recorder without inheriting request measurements',async()=>{
 const sink=new OperationalDiagnostics();
 await withDiagnostics(sink,async()=>{
  diagnosticMeasurement('database-connect')();
  await independentDiagnostics(async()=>{diagnosticMeasurement('database-query')();diagnostic('request',{route:'publication-jobs'});});
  diagnostic('request',{route:'websites'});
 });
 const {entries}=await sink.snapshot();assert.equal(entries.length,2);assert.notEqual(entries[0].correlation,entries[1].correlation);assert.equal(entries[0].databaseQueries,1);assert.equal(entries[0].databaseConnections,undefined);assert.equal(entries[1].databaseConnections,1);assert.equal(entries[1].databaseQueries,undefined);
});

test('operational diagnostics accept only categorized fields and correlated timings',async()=>{
 const sink=new OperationalDiagnostics(),secret='private-sentinel-password';
 await withDiagnostics(sink,async()=>{
  diagnostic('request',{route:'records',method:'POST',durationMs:12.8,path:secret,message:secret,error:{code:'ENOSPC',message:secret,stack:secret},queued:Infinity});
  await assert.rejects(diagnosticPhase('waiting-writer',async()=>{throw {code:'LOCKED',message:secret};}),{code:'LOCKED'});
 });
 const report=await sink.snapshot();assert.equal(report.entries.length,2);assert.equal(report.entries[0].code,'ENOSPC');assert.equal(report.entries[0].durationMs,13);assert.equal(report.entries[0].correlation,report.entries[1].correlation);
 assert.doesNotMatch(JSON.stringify(report),new RegExp(secret+'|Infinity|stack|message'));
 assert.equal(diagnosticEvent(secret),null);assert.equal(diagnosticEvent('request',{error:{code:secret},phase:secret,route:secret,method:secret}).code,'IO');
});
// A failed stop names its step, the guard operation that refused and the application lines that
// raised it, never the message, which can hold a path.
test('a failed service stop records its step, refused operation and origin without private text',()=>{
 const secret='private-runtime-path',error=Object.assign(new Error(secret),{code:'UNSAFE',nativeOperation:'file-stat'});
 error.stack=['Error: '+secret,'    at request (file:///'+process.cwd().split(path.sep).join('/')+'/src/windows-postgres-runtime-guard.js:31:12)','    at '+secret+' (C:/'+secret+'/x.js:1:1)'].join(String.fromCharCode(10));
 const row=diagnosticEvent('service-failed',serviceFailure(error,'database-stop'));
 assert.equal(row.phase,'database-stop');assert.equal(row.code,'UNSAFE');assert.equal(row.nativeOperation,'file-stat');assert.equal(row.errorType,'Error');
 assert.deepEqual(row.origin,['src/windows-postgres-runtime-guard.js:31:12']);assert.doesNotMatch(JSON.stringify(row),new RegExp(secret));
 assert.equal(diagnosticEvent('service-failed',serviceFailure(Object.assign(new Error(secret),{nativeOperation:secret}),'http-drain')).nativeOperation,undefined);
});
test('diagnostic floods have bounded pending memory and rotate within a fixed disk budget',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-diagnostics-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const sink=new OperationalDiagnostics({directory,maxBytes:1024,files:3,maxPending:8});
 for(let i=0;i<10000;i++)sink.record('request',{durationMs:i});
 assert.equal(sink.pending.length,8);assert.equal(sink.recent.length,8);assert.equal(sink.dropped,9992);await sink.flush();
 for(let i=0;i<70;i++){sink.record('resource',{rssBytes:1234});await sink.flush();}
 const files=await readdir(directory);assert.equal(files.length,3);let bytes=0;for(const file of files){const size=(await stat(path.join(directory,file))).size;assert.ok(size<=1024);bytes+=size;}assert.ok(bytes<=3072);
 const report=await sink.snapshot();assert.ok(report.entries.length>0);assert.equal(report.status.available,true);await sink.close();sink.record('request');assert.equal(sink.pending.length,0);
});
test('export sanitizes disk records again and refuses files outside the diagnostic directory',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-diagnostic-export-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const directory=path.join(root,'logs');await mkdir(directory);
 await writeFile(path.join(directory,'operations-0.jsonl'),JSON.stringify({event:'request',time:'private-time',path:'private-path',code:'ENOSPC',message:'private-body'})+'\n');
 const sink=new OperationalDiagnostics({directory});const report=await sink.snapshot();assert.equal(report.entries[0].code,'ENOSPC');assert.doesNotMatch(JSON.stringify(report),/private-/);
 const outside=path.join(root,'outside');await mkdir(outside);const linked=path.join(root,'linked');await symlink(outside,linked,process.platform==='win32'?'junction':'dir');
 const invalid=new OperationalDiagnostics({directory:linked});invalid.record('request');await invalid.flush();assert.equal(invalid.status().available,false);assert.deepEqual(await readdir(outside),[]);
});

test('a format refusal records which check refused, never its message',()=>{
 const secret='private-item-name',error=Object.assign(new Error(secret),{code:'MODULE_FORMAT'});
 error.stack=['Error: '+secret,'    at validateModuleEvent (file:///'+process.cwd().split(path.sep).join('/')+'/src/modules/store.js:16:12)','    at '+secret+' (C:/'+secret+'/x.js:1:1)'].join(String.fromCharCode(10));
 const row=diagnosticEvent('format-refusal',refusalOrigin(error));
 assert.equal(row.event,'format-refusal');assert.equal(row.code,'MODULE_FORMAT');
 assert.deepEqual(row.origin,['src/modules/store.js:16:12']);assert.doesNotMatch(JSON.stringify(row),new RegExp(secret));
});
