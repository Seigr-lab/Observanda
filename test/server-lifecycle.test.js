import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Client} from 'pg';
import {testServer as startServer,TestDeviceStore} from './device-fixture.js';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {clearVault} from '../src/encryption.js';
import {initializeLocation} from '../src/locations.js';
import {sampleNotebook} from '../src/sample.js';
import {Workspace} from '../src/storage.js';
test('authenticated readiness is redacted and shutdown drains an in-flight database save before clearing keys',async t=>{
 const parent=await mkdtemp(path.join(os.tmpdir(),'observanda-drain-')),root=path.join(parent,'workspace'),password='synthetic lifecycle password',deviceStore=new TestDeviceStore({file:path.join(parent,'device.key')}),a=await createWorkspaceAccess('',password,deviceStore),vault=takeCreatedVault(a);
 await initializeLocation(root,sampleNotebook(),a,vault);const ws=new Workspace(root,vault),app=await startServer({root,port:0,deviceStore});
 t.after(async()=>{await app.close();await clearVault(vault);await rm(parent,{recursive:true,force:true});});
 assert.equal(app.server.address().address,'127.0.0.1');assert.equal((await fetch(app.origin+'/api/health')).status,401);
 const session=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})}),cookie=session.headers.get('x-observanda-session').split(';')[0];
 const request=(route,data)=>fetch(app.origin+route,{headers:{'X-Observanda-Session':cookie,Origin:app.origin,'Content-Type':'application/json'},...(data?{method:'POST',body:JSON.stringify(data)}:{})});
 const health=await request('/api/health'),healthText=await health.text();assert.equal(health.status,200);assert.equal(JSON.parse(healthText).ready,true);assert.equal(healthText.includes(process.env.OBSERVANDA_DATABASE_URL),false);assert.equal(healthText.includes(root),false);
 assert.equal((await request('/api/access/unlock',{username:'',password})).status,200);
 const readiness=await (await request('/api/health')).json();assert.equal(readiness.selectedWorkspace.ready,true,JSON.stringify(readiness.selectedWorkspace));assert.equal(readiness.selectedWorkspace.catalogueIntegrity,'selected-metadata-verified');assert.equal(readiness.selectedWorkspace.retainedContent,'not-checked');
 const current=await ws.read();
 let entered,release;const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve),query=Client.prototype.query;
 Client.prototype.query=async function(sql,...args){const result=await query.call(this,sql,...args);if(typeof sql==='string'&&sql.startsWith('INSERT INTO snapshots')){entered();await gate;}return result;};
 try{
  const saving=request('/api/workspace/save',{workspaceId:current.book.id,baseEtag:current.etag,metadata:{description:'Saved during shutdown'}});let timer;
  try{await Promise.race([reached,saving.then(async response=>{throw Error('Save finished before the held commit: '+response.status+' '+await response.text());}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Save did not reach its commit checkpoint')),15000);})]);}finally{clearTimeout(timer);}
  assert.equal(app.shutdownStatus().busy,true);
  // The status names what is running by its route and step only, for the desktop window's close question.
  {const {work}=app.shutdownStatus();assert.ok(Array.isArray(work));for(const item of work){assert.deepEqual(Object.keys(item).sort(),['kind','stage']);assert.equal(typeof item.kind,'string');}assert.doesNotMatch(JSON.stringify(work),/Saved during shutdown/);}
  let closed=false;const closing=app.close().then(()=>{closed=true;});
  await new Promise(resolve=>setTimeout(resolve,80));assert.equal(closed,false);release();
  assert.equal((await saving).status,200);await closing;assert.equal((await ws.read()).book.description,'Saved during shutdown');
 }finally{release();Client.prototype.query=query;}
 const restarted=await startServer({root,port:0,deviceStore});await restarted.close();
});
