import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,readdir,rmdir} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {defaultPreferences,preferencesSnapshot,readPreferences,rememberInterface,rememberLocation,rememberProblemReports,resetPreferences} from '../src/preferences.js';
import {ProblemReports} from '../src/problem-reports.js';
import {OperationalDiagnostics} from '../src/operational-diagnostics.js';
import {testServer as startServer,TestDeviceStore} from './device-fixture.js';
import {initializeLocation} from '../src/locations.js';
import {workspaceManifest} from './workspace-copy-helpers.js';
import {createNotebook} from '../src/model.js';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {clearVault} from '../src/encryption.js';

async function fixture(){const parent=await mkdtemp(path.join(os.tmpdir(),'observanda-reset-'));return {parent,root:path.join(parent,'research'),file:path.join(parent,'preferences.json')};}
// The server and the CLI keep their device store next to the preferences file.
async function create(root,book,file,{username='',password=''}={}){
 const access=await createWorkspaceAccess(username,password,new TestDeviceStore({file:file+'.device-key'})),vault=takeCreatedVault(access);
 try{await initializeLocation(root,book,access,vault);}finally{clearVault(vault);}
}
async function client(app){
 const auth=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});
 const cookie=auth.headers.get('x-observanda-session').split(';')[0];
 const c={context:null,request:(route,data,overrides={})=>fetch(app.origin+route,{...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)}),headers:{Origin:app.origin,'X-Observanda-Session':cookie,'Content-Type':'application/json',...(c.context?{'X-Observanda-Workspace':c.context}:{}),...overrides}})};
 c.context=(await (await c.request('/api/storage')).json()).contextId;return c;
}

test('reset backs up exact preferences bytes and refuses concurrent or malformed changes',async()=>{
 const {parent,root,file}=await fixture();await rememberLocation(file,root);await rememberInterface(file,{fontSize:24,lineHeight:1.9});
 const snapshot=await preferencesSnapshot(file);await rememberInterface(file,{fontSize:20,lineHeight:1.8});
 await assert.rejects(resetPreferences(file,snapshot.etag),{code:'PREFERENCES_CHANGED'});
 const current=await preferencesSnapshot(file),{workspaceDatabaseLease}=await import('../src/workspace-database-lease.js'),lease=await workspaceDatabaseLease(null,{file:file+'.lock'});
 try{await assert.rejects(resetPreferences(file,current.etag),{code:'LOCKED'});}finally{await lease.close();}
 assert.deepEqual(await readFile(file),current.raw);
 const result=await resetPreferences(file,current.etag);assert.deepEqual(await readFile(result.backup),current.raw);assert.deepEqual(await readPreferences(file),defaultPreferences());
 assert.equal((await readdir(parent)).filter(name=>name.includes('before-reset')).length,1);
 await writeFile(file,'broken preferences');await assert.rejects(resetPreferences(file,'none'),{code:'PREFERENCES_FORMAT'});assert.equal(await readFile(file,'utf8'),'broken preferences');
});

test('a detached session never implicitly selects a folder and requires a chosen location to create',async t=>{
 const {root,file}=await fixture();await create(root,createNotebook('Existing work'),file);await rememberLocation(file,root);
 const before=await workspaceManifest(root),prefs=await readFile(file);
 const app=await startServer({root:null,port:0,preferencesFile:file});t.after(()=>app.close());const c=await client(app);
 const storage=await (await c.request('/api/storage')).json();assert.equal(storage.root,null);assert.equal(storage.expectedExisting,false);assert.ok(path.isAbsolute(storage.suggestedLocation));
 assert.deepEqual(await (await c.request('/api/workspace/read/start',{})).json(),{book:null});
 assert.equal((await c.request('/api/notebook/create',{title:'No location'})).status,422);
 for(const route of ['/api/workspace/save','/api/laboratory/change','/api/access/change','/api/storage/copy/preview'])assert.equal((await c.request(route,{})).status,404,route);
 assert.deepEqual(await readFile(file),prefs);assert.deepEqual(await workspaceManifest(root),before);
 const opened=await (await c.request('/api/storage/open',{path:root})).json();c.context=opened.contextId;
 assert.equal((await (await c.request('/api/workspace/read/start',{})).json()).metadata.title,path.basename(root));
});

test('reset preserves all research files, invalidates stale writes, and supports a fresh persisted setup',async t=>{
 const {parent,root,file}=await fixture(),deviceStore=new TestDeviceStore({file:file+'.device-key'}),access=await createWorkspaceAccess('','',deviceStore),vault=takeCreatedVault(access);
 try{await initializeLocation(root,createNotebook(path.basename(root)),access,vault);}finally{clearVault(vault);}
 await rememberLocation(file,root);await rememberInterface(file,{fontSize:22,lineHeight:1.8});
 const app=await startServer({root,port:0,preferencesFile:file,expectedExisting:true});t.after(()=>app.close());const c=await client(app),old=await client(app);
 const book=await (await c.request('/api/workspace/read/start',{})).json();
 await prepared(c);
 const before=await workspaceManifest(root),prefs=await readFile(file),setting=await (await c.request('/api/preferences')).json();assert.equal(setting.file,file);
 assert.equal((await c.request('/api/preferences/reset',{etag:setting.etag})).status,422);
 assert.equal((await c.request('/api/preferences/reset',{etag:setting.etag,confirmed:true},{Origin:'https://foreign.invalid'})).status,403);
 assert.equal((await fetch(app.origin+'/api/preferences/reset',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({etag:setting.etag,confirmed:true})})).status,401);
 assert.equal((await c.request('/api/preferences/reset',{etag:'old',confirmed:true})).status,409);
 const response=await c.request('/api/preferences/reset',{etag:setting.etag,confirmed:true});assert.equal(response.status,200);const reset=await response.json();c.context=reset.storage.contextId;
 assert.equal(reset.storage.root,null);assert.deepEqual(await readFile(reset.backup),prefs);assert.deepEqual(await workspaceManifest(root),before);assert.deepEqual(await readPreferences(file),defaultPreferences());
 assert.equal((await old.request('/api/workspace/save',{workspaceId:book.metadata.id,baseEtag:book.etag,metadata:{}})).status,409);assert.equal((await old.request('/api/interface',{fontSize:20,lineHeight:1.8})).status,409);
 assert.deepEqual(await (await c.request('/api/workspace/read/start',{})).json(),{book:null});
 const destination=path.join(parent,'New work');const created=await c.request('/api/notebook/create',{title:'New work',storagePath:destination});assert.equal(created.status,201);c.context=(await created.json()).storage.contextId;
 const preferences=await readPreferences(file);assert.equal(preferences.workspace,destination);assert.deepEqual(preferences.recent.map(item=>item.path),[destination]);assert.deepEqual(await workspaceManifest(root),before);
 const restarted=await startServer({root:preferences.workspace,port:0,preferencesFile:file,expectedExisting:true});t.after(()=>restarted.close());const next=await client(restarted);assert.equal((await (await next.request('/api/workspace/read/start',{})).json()).metadata.title,'New work');
});

test('locked workspaces reject preference reset without modifying protection or stored settings',async t=>{
 const {root,file}=await fixture();await create(root,createNotebook('Protected'),file,{username:'Owner',password:'synthetic protected password'});await rememberLocation(file,root);
 const before=await workspaceManifest(root),prefs=await preferencesSnapshot(file);const app=await startServer({root,port:0,preferencesFile:file});t.after(()=>app.close());const c=await client(app);
 assert.equal((await c.request('/api/preferences/reset',{etag:prefs.etag,confirmed:true})).status,401);assert.deepEqual(await readFile(file),prefs.raw);assert.deepEqual(await workspaceManifest(root),before);
});

// Opening a workspace prepares its default website in the background; its files are
// written once, so snapshots of the workspace are taken after preparation settles.
async function prepared(c){for(let i=0;i<600;i++){const value=await (await c.request('/api/website-files/preparation')).json();if(['failed','cancelled'].includes(value.preparation?.state)||value.preparation?.state==='ready'&&value.preparation.library&&value.preparation.library.state!=='preparing')return value.preparation;await new Promise(resolve=>setTimeout(resolve,100));}throw new Error('Website preparation did not settle');}
async function launchCLI(t,file,args=[]){
 const child=spawn(process.execPath,['src/cli.js','open','--no-browser','--port','0','--preferences',file,...args],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe']});
 t.after(async()=>{if(child.exitCode===null){const done=once(child,'exit');child.kill();await done;}});
 const url=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(new Error('CLI startup timed out')),15000);timer.unref();child.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/open ([0-9a-f-]+\.html) in the browser-launch folder/);if(match){clearTimeout(timer);
  // The CLI never prints the launch token; it writes a one-use launch page beside the preferences file.
  readFile(path.join(path.dirname(file),'browser-launch',match[1]),'utf8').then(page=>{const url=page.match(/http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{64}/);if(url)resolve(url[0]);else reject(new Error('Launch page has no address'));},reject);}});child.on('error',error=>{clearTimeout(timer);reject(error);});child.on('exit',code=>{clearTimeout(timer);reject(new Error('CLI exited before ready: '+code));});});
 return {origin:new URL(url).origin,launchToken:new URL(url).hash.slice(1)};
}

test('CLI --setup bypasses remembered work without rewriting preferences; reset remains fresh across a normal launch',async t=>{
 const {root,file}=await fixture();await create(root,createNotebook('Retained'),file);await rememberLocation(file,root);const before=await preferencesSnapshot(file),manifest=await workspaceManifest(root);
 const forced=await launchCLI(t,file,['--setup']),c=await client(forced);assert.deepEqual(await (await c.request('/api/workspace/read/start',{})).json(),{book:null});assert.deepEqual(await readFile(file),before.raw);
 await resetPreferences(file,before.etag);const resetBytes=await readFile(file);const normal=await launchCLI(t,file),fresh=await client(normal);
 assert.deepEqual(await (await fresh.request('/api/workspace/read/start',{})).json(),{book:null});assert.equal((await (await fresh.request('/api/storage')).json()).root,null);
 assert.deepEqual(await readFile(file),resetBytes);assert.deepEqual(await workspaceManifest(root),manifest);
});

test('language changes are authenticated, origin checked and independent of locked research',async t=>{
 const {root,file}=await fixture();
 await create(root,createNotebook('Locked research'),file,{username:'Owner',password:'synthetic language password'});await rememberLocation(file,root);
 const before=await workspaceManifest(root),app=await startServer({root,port:0,preferencesFile:file});t.after(()=>app.close());
 const c=await client(app);
 assert.equal((await fetch(app.origin+'/api/language')).status,401);
 assert.equal((await c.request('/api/language',{language:'nn'},{Origin:'https://foreign.invalid'})).status,403);
 assert.equal((await c.request('/api/language',{language:'nn',workspace:'unexpected'})).status,422);
 assert.equal((await c.request('/api/language',{language:'../../vault'})).status,422);
 const changed=await c.request('/api/language',{language:'nn'});assert.equal(changed.status,200);
 assert.deepEqual(await changed.json(),{language:'nn'});assert.equal((await readPreferences(file)).language,'nn');
 assert.deepEqual(await workspaceManifest(root),before);assert.equal((await c.request('/api/workspace/read/start',{})).status,401);
 const doc=await fetch(app.origin+'/locales/nn/guide.json');assert.equal(doc.status,200);assert.match(doc.headers.get('content-type'),/application\/json/);assert.ok((await doc.json()).topics.length>0);
});

test('problem reports are off by default, a per-device choice, and strictly validated',async()=>{
 const {file}=await fixture();
 assert.equal(defaultPreferences().problemReports,false);assert.equal((await readPreferences(file)).problemReports,false);
 await rememberProblemReports(file,true);assert.equal((await readPreferences(file)).problemReports,true);
 await assert.rejects(rememberProblemReports(file,'yes'),{code:'INVALID'});assert.equal((await readPreferences(file)).problemReports,true);
 await rememberProblemReports(file,false);assert.equal((await readPreferences(file)).problemReports,false);
 await writeFile(file,JSON.stringify({formatVersion:1,workspace:null,problemReports:'on'}));
 await assert.rejects(readPreferences(file),{code:'PREFERENCES_FORMAT'});
 await writeFile(file,JSON.stringify({formatVersion:1,workspace:null}));assert.equal((await readPreferences(file)).problemReports,false);
});

test('the problem reports setting and window errors are authenticated, origin checked and strictly validated',async t=>{
 const {root,file}=await fixture();
 await create(root,createNotebook('Locked research'),file,{username:'Owner',password:'synthetic report password'});await rememberLocation(file,root);
 const requests=[],diagnostics=new OperationalDiagnostics();
 const problemReports=new ProblemReports({directory:path.join(path.dirname(file),'diagnostics'),fetch:async(url,options)=>{requests.push(options.body);return {status:202,headers:new Headers()};},version:'0.3.0-alpha.30',platform:'win32',arch:'x64',setTimer:()=>null});
 diagnostics.observe(value=>problemReports.observe(value));
 const before=await workspaceManifest(root),app=await startServer({root,port:0,preferencesFile:file,diagnostics,problemReports});t.after(async()=>{await app.close();await problemReports.close();});
 const c=await client(app);
 for(const route of ['/api/problem-reports','/api/problem-reports/content'])assert.equal((await fetch(app.origin+route)).status,401);
 assert.equal((await fetch(app.origin+'/api/diagnostics/window-error',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:'{"errorType":"Error","origin":[]}'})).status,401);
 assert.deepEqual(await (await c.request('/api/problem-reports')).json(),{enabled:false,available:true,waiting:0,lastSent:null});
 assert.equal((await c.request('/api/problem-reports',{enabled:true},{Origin:'https://foreign.invalid'})).status,403);
 for(const data of [{enabled:'true'},{enabled:true,workspace:'unexpected'},{},null])assert.equal((await c.request('/api/problem-reports',data)).status,422,JSON.stringify(data));
 assert.equal((await readPreferences(file)).problemReports,false);
 // While off, a window error stays in the local diagnostics only.
 const error={errorType:'TypeError',origin:['src/web/app.js:12:5']};
 assert.deepEqual(await (await c.request('/api/diagnostics/window-error',error)).json(),{ok:true});
 // The request's own timing entry is logged after it, so find the window error by its event.
 {const recorded=diagnostics.recent.filter(item=>item.event==='window-error');assert.equal(recorded.length,1);assert.deepEqual(recorded[0].origin,['src/web/app.js:12:5']);}
 assert.equal((await problemReports.status()).waiting,0);
 const changed=await c.request('/api/problem-reports',{enabled:true});assert.equal(changed.status,200);
 assert.deepEqual(await changed.json(),{enabled:true,available:true,waiting:0,lastSent:null});assert.equal((await readPreferences(file)).problemReports,true);
 assert.deepEqual(await workspaceManifest(root),before);
 for(const data of [{errorType:'TypeError',origin:['src/web/not-served.js:1:1']},{errorType:'TypeError',origin:['C:/Users/private/app.js:1:1']},{errorType:'TypeError',origin:['src/web/../server.js:1:1']},
  {errorType:'PrivateError',origin:[]},{errorType:'TypeError',origin:[],message:'private message'},{errorType:'TypeError',origin:Array(9).fill('src/web/app.js:1:1')},[],null])
  assert.equal((await c.request('/api/diagnostics/window-error',data)).status,422,JSON.stringify(data));
 assert.equal((await c.request('/api/diagnostics/window-error',error,{Origin:'https://foreign.invalid'})).status,403);
 assert.deepEqual(await (await c.request('/api/diagnostics/window-error',error)).json(),{ok:true});
 const content=await (await c.request('/api/problem-reports/content')).json();
 assert.deepEqual(content,{waiting:{format:1,version:'0.3.0-alpha.30',platform:'win32',arch:'x64',reports:[{event:'window-error',code:'IO',errorType:'TypeError',origin:['src/web/app.js:12:5'],count:1,firstSeen:new Date().toISOString().slice(0,10)}]},lastSent:null});
 // At most ten window errors a minute are kept: one came while reports were off and one after, so eight more are counted.
 for(let i=0;i<12;i++)assert.equal((await c.request('/api/diagnostics/window-error',error)).status,200);
 assert.equal((await (await c.request('/api/problem-reports/content')).json()).waiting.reports[0].count,9);
 // Turning off clears what is waiting, and nothing was ever sent.
 assert.deepEqual(await (await c.request('/api/problem-reports',{enabled:false})).json(),{enabled:false,available:true,waiting:0,lastSent:null});
 assert.deepEqual(await (await c.request('/api/problem-reports/content')).json(),{waiting:null,lastSent:null});
 assert.equal((await readPreferences(file)).problemReports,false);assert.deepEqual(requests,[]);
});
