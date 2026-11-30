import {test,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,access} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {ProjectStorage} from '../../src/project-storage.js';
import {ProjectRegistry} from '../../src/project-registry.js';
import {Workspace} from '../../src/storage.js';
import {catalogueBinding} from '../../src/postgres-activation.js';
import fs from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {assertOwnersInCluster} from '../owner-workspace-fixture.js';
import {workspaceCommands} from './preferences-helper.js';
// The server decides between a folder move and a copy by the volumes of the
// workspace and of the destination's parent. Report another volume for that parent.
function acrossVolumes(parent){
 const original=fs.stat;
 fs.stat=async(target,...args)=>{const value=await original(target,...args);return path.resolve(String(target))===parent?Object.assign(Object.create(Object.getPrototypeOf(value)),value,{dev:value.dev+1}):value;};
 syncBuiltinESMExports();return ()=>{fs.stat=original;syncBuiltinESMExports();};
}

// The same volume moves the folder with its cluster; another volume copies the
// workspace and its projects into a new cluster, then deletes the original.
for(const across of [false,true])test((across?'Across volumes, ':'')+'Move workspace includes independent projects and retains password-unlocked access after switching',async({page})=>{
 test.setTimeout(240000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-bundle-move-ui-')),restoreStat=across?acrossVolumes(path.resolve(directory)):()=>{},owner=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(owner);let app,f;
 try{
  // Two projects in their own stores: "Original project" is protected by a username and password and holds a
  // lab book with records; "Second project" holds the fixture's lab book.
  f=await labBookWorkspace(path.join(directory,'workspace'),{database:false,projectTitle:'Second project'});const book=f.metadata;
  const source=await f.addProject('Original project',{username:'Teacher',password:'Project password'}),sourceBook=await f.addLabBook(source,'Observations',{records:sampleRecords});
  const child=f.project,childBook=(await child.storage.read()).book;
  // On the same volume the stopped workspace moves as one folder: its cluster,
  // cluster identity and every project binding are kept.
  const cluster=(await catalogueBinding(f.workspace.root)).cluster,bindings=new Map([[source.id,await catalogueBinding(source.root)],[child.id,await catalogueBinding(child.root)]]);
  const destination=path.join(directory,'Research Workspace 1');app=await startServer({root:f.workspace.root,port:0,headless:true,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences')});await page.goto(app.url);await workspaceCommands(page);
  const unlocked=await page.evaluate(async id=>{const storage=await fetch('/api/storage').then(r=>r.json());const response=await fetch('/api/projects/'+id+'/access/unlock',{method:'POST',headers:{'Content-Type':'application/json','X-Observanda-Workspace':storage.contextId},body:JSON.stringify({username:'Teacher',password:'Project password',recovery:''})});return {status:response.status,body:await response.text()};},source.id);expect(unlocked.status,unlocked.body).toBe(200);
  await page.getByRole('button',{name:'Move workspace to another folder',exact:true}).click();const form=page.locator('#storage-move-form');await form.getByLabel('Workspace folder',{exact:true}).fill(destination);let settleMove;const moveResponse=new Promise(resolve=>settleMove=resolve);await page.context().route('**/api/storage/move',async route=>{let response;try{response=await route.fetch({timeout:120000});const body=await response.body();settleMove(body.toString('utf8').trim().split('\n').at(-1));await route.fulfill({response,body});}catch(error){settleMove(String(error));if(!response)await route.abort().catch(()=>{});}},{times:1});await form.getByRole('button',{name:'Move and use this folder',exact:true}).click();let moveStatus;await expect.poll(async()=>moveStatus=await form.isVisible()?await form.locator('[data-transfer-error]').textContent()||'running':'complete',{timeout:120000}).not.toBe('running');
  // An IO failure hides its cause from the page; the move's own final line names its code
  // (a native storage code such as EBUSY shares the IO text), and the server's diagnostics
  // keep an unexpected error's type and source positions, and a native refusal's
  // operation and the source positions that requested it.
  const unexpected=moveStatus==='complete'?'':(await Promise.race([moveResponse,new Promise(resolve=>setTimeout(()=>resolve('no move response'),5000))]))+' '+await page.evaluate(()=>fetch('/api/diagnostics').then(r=>r.json()).then(report=>JSON.stringify((report.entries??[]).filter(entry=>['unexpected-error','native-storage-error','state-refusal'].includes(entry.event)||entry.event==='request'&&entry.code)),error=>String(error)));
  expect(moveStatus,unexpected).toBe('complete');
  await expect(page.locator('.notice')).toContainText('Workspace moved and verified');await expect(page.locator('.workspace-name')).toHaveText('Research Workspace 1');await expect(access(f.workspace.root)).rejects.toMatchObject({code:'ENOENT'});await expect(access(source.root)).rejects.toMatchObject({code:'ENOENT'});
  const entries=(await new ProjectRegistry(new Workspace(destination,f.vault),book.id).read()).value.projects;expect(entries).toHaveLength(2);for(const entry of entries)expect(entry.root.startsWith(destination+path.sep)).toBe(true);
  if(across)await assertOwnersInCluster(destination,entries.map(entry=>entry.root),{notCluster:cluster});
  else{expect((await catalogueBinding(destination)).cluster).toBe(cluster);for(const entry of entries)expect(await catalogueBinding(entry.root)).toEqual(bindings.get(entry.projectId));}
  await page.goto(app.origin+'/#/owners/'+source.id+'/projects/'+source.id);await expect(page.locator('[data-project-storage="'+source.id+'"]')).toContainText(entries.find(entry=>entry.projectId===source.id).root);await expect(page.locator('#project-unlock-form')).toHaveCount(0);await expect(page.locator('#project-recent-records')).toContainText(sourceBook.records[0].title);
  assert.deepEqual((await new ProjectStorage(entries.find(entry=>entry.projectId===child.id).root,child.id,child.key).read()).book,childBook);
 }finally{restoreStat();await page.close();await app?.close();await f?.close();await owner.close();detach();assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-bundle-move-ui-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
