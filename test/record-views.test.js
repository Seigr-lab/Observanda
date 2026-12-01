import {assertPrivateCatalogue} from './postgres-fixture.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {Workspace} from '../src/storage.js';
import {RecordViews} from '../src/record-views.js';
import {viewQuery,validViewQuery,viewScopeIssue,viewScopeLabel} from '../src/web/record-view-model.js';
import {queryRecords} from './record-query-helpers.js';
import {labBookContent,sampleRecords} from './lab-book-fixture.js';
import {createWorkspaceAccess,takeCreatedVault,verifyAccess,readAccess} from '../src/access.js';
import {initializeLocation,copyPlan,copyWorkspace} from '../src/locations.js';
import {clearVault} from '../src/encryption.js';
import {recordCopies,copiesText} from './fixtures/record-copies.js';
import {testServer,TestDeviceStore} from './device-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';

// The query records in memory, in one book content holding three projects and three lab books (the stored
// form these checks were written for): Field journal (Field visit, Untyped summer note), Session book in
// "Music studies" (the three takes) and Other book in "Separate team" (Summer elsewhere).
function scopeBook(){
 const book=labBookContent('Field journal'),project=book.projects[0],notebook=book.notebooks[0],source=sampleRecords(notebook.id)[0];
 const child={...project,id:randomUUID(),title:'Music studies',parentId:project.id},outside={...project,id:randomUUID(),title:'Separate team'};
 book.projects.push(child,outside);
 const second={...notebook,id:randomUUID(),projectId:child.id,title:'Session book'},third={...notebook,id:randomUUID(),projectId:outside.id,title:'Other book'};book.notebooks.push(second,third);
 const template=id=>({id:randomUUID(),profileId:id,label:'Study',description:'',fields:[],values:{}});
 const record=(title,date,tags,extra={})=>({...structuredClone(source),id:randomUUID(),title,occurredOn:date,tags,figures:[],sections:[],body:'Shared measurement notes',status:'completed',...extra});
 book.entries=[
  record('Summer take 1','2026-06-01',['sound','summer'],{notebookId:second.id,template:template('arts-creative'),share:false}),
  record('Summer take 2','2026-06-30',['sound','summer'],{notebookId:second.id,template:template('arts-creative'),status:'incomplete',outcome:'Recorder stopped early'}),
  record('Field visit','2026-06-15',['summer','wildlife'],{template:template('environmental-agricultural')}),
  record('Winter take','2026-01-10',['sound'],{notebookId:second.id,template:template('arts-creative')}),
  record('Summer elsewhere','2026-06-15',['sound','summer'],{notebookId:third.id,template:template('arts-creative')}),
  record('Untyped summer note','2026-06-20',['summer'],{type:'note'})
 ];
 return book;
}
const baseQuery=()=>viewQuery({filter:'all',recordBrowse:{tags:'sound,summer',sort:'date-asc',from:'2026-06-01',to:'2026-06-30'}});
const view=(name='Summer takes',query=baseQuery())=>({id:randomUUID(),name,query});
const command=(book,value,expectedRevision=null)=>({workspaceId:book.id,view:value,expectedRevision});
async function fixture(t){
 const parent=await mkdtemp(path.join(os.tmpdir(),'observanda-views-')),book=scopeBook(),{workspace:ws,vault}=await encryptedFixture(parent,book);
 t.after(async()=>{await clearVault(vault);await rm(parent,{recursive:true,force:true});});return {root:ws.root,book,ws,store:new RecordViews(ws)};
}

test('saved queries retain declared filters, reject malformed scopes and ranges, and query current records',()=>{
 const q=baseQuery();assert.equal(validViewQuery(q),true);
 const book=scopeBook(),before=JSON.stringify(book);
 assert.equal(queryRecords(book.entries,{browse:q.browse}).length,3);
 const bookQuery=viewQuery({notebook:book.notebooks[1].id,project:book.projects[0].id});
 assert.equal(bookQuery.projectId,null);assert.equal(bookQuery.notebookId,book.notebooks[1].id);
 const oldLabel=viewScopeLabel(book,bookQuery);book.notebooks[1].title='Renamed sessions';assert.notEqual(viewScopeLabel(book,bookQuery),oldLabel);
 assert.equal(viewScopeIssue(book,bookQuery),'');book.notebooks.splice(1,1);assert.match(viewScopeIssue(book,bookQuery),/no longer/);
 for(const invalid of [{...q,projectId:'all'},{...q,notebookId:randomUUID(),projectId:randomUUID()},{...q,search:'x'.repeat(513)},{...q,extra:true},{...q,browse:{...q.browse,from:'2026-99-01'}},{...q,browse:{...q.browse,status:'anything'}},{...q,browse:{...q.browse,dateKnowledge:'unknown'}},{...q,filter:'bad'}])assert.equal(Boolean(validViewQuery(invalid)),false);
 const fresh=JSON.parse(before);fresh.entries.push({...fresh.entries[0],id:randomUUID(),title:'Later take'});
 assert.equal(queryRecords(fresh.entries,{browse:q.browse}).length,4);
 assert.equal(validViewQuery({...q,filter:'template:'+randomUUID()}),true); // Missing types remain restrictive.
});

test('saved view edits are explicit, retryable, conflict guarded and independent of record revisions',async t=>{
 const {book,ws,store}=await fixture(t),etag=(await ws.read()).etag,a=view(),b=view('Another view');
 const first=(await store.save(command(book,a))).view;
 assert.deepEqual((await store.save(command(book,a))).view,first);
 const second=(await store.save(command(book,b))).view;
 const renamed={...a,name:'Renamed takes'},next=(await store.save(command(book,renamed,first.revision))).view;
 await assert.rejects(store.save(command(book,{...a,name:'Stale edit'},first.revision)),{code:'RECORD_VIEW_CHANGED'});
 await assert.rejects(store.remove({workspaceId:book.id,id:a.id,expectedRevision:first.revision}),{code:'RECORD_VIEW_CHANGED'});
 await assert.rejects(store.save(command(book,{...b,name:'renamed takes'},second.revision)),{code:'RECORD_VIEW_NAME'});
 await store.save(command(book,{...b,name:'Unrelated update'},second.revision));
 assert.equal((await store.list({workspaceId:book.id})).views.length,2);
 await assert.rejects(store.list({workspaceId:randomUUID()}),{code:'WORKSPACE_CHANGED'});
 const missing=view('Missing scope',{...baseQuery(),projectId:randomUUID()});
 await assert.rejects(store.save(command(book,missing)),{code:'RECORD_VIEW_SCOPE'});
 await store.remove({workspaceId:book.id,id:a.id,expectedRevision:next.revision});
 await store.remove({workspaceId:book.id,id:a.id,expectedRevision:next.revision}); // Lost acknowledgement.
 assert.equal((await ws.read()).etag,etag);
});

test('missing scope is retained without broadening; malformed catalogs are preserved on failed reads and writes',async t=>{
 const {book,ws,store}=await fixture(t),query={...baseQuery(),projectId:book.projects.at(-1).id},original=view('Departed team',query);
 const saved=(await store.save(command(book,original))).view;
 const snapshot=await ws.read();snapshot.book.projects.pop();const removed=snapshot.book.notebooks.pop();snapshot.book.entries=snapshot.book.entries.filter(e=>e.notebookId!==removed.id);
 await ws.save(snapshot.book,snapshot.etag);
 const listed=(await store.list({workspaceId:book.id})).views[0];assert.deepEqual(listed.query,query);
 assert.match(viewScopeIssue((await ws.read()).book,listed.query),/no longer/);
 await store.save(command(book,{...original,name:'Archived scope'},saved.revision));
 // Saved views live in the workspace catalogue; plant the unreadable catalog there.
 const file='.observanda/record-views.json',raw=JSON.stringify({formatVersion:999,workspaceId:book.id,views:[]});await ws.withLock(()=>ws.writeMetadata(file,raw));
 await assert.rejects(store.list({workspaceId:book.id}),{code:'RECORD_VIEW_FORMAT'});
 await assert.rejects(store.save(command(book,view())),{code:'RECORD_VIEW_FORMAT'});
 assert.equal(await ws.readMetadata(file,65536),raw);
});

test('encrypted saved views survive verified copies and never enter publication output',async()=>{
 const parent=await mkdtemp(path.join(os.tmpdir(),'observanda-view-copy-')),root=path.join(parent,'source'),book=scopeBook(),deviceStore=new TestDeviceStore({file:path.join(parent,'device.key')}),access=await createWorkspaceAccess('','synthetic view password',deviceStore),vault=takeCreatedVault(access);
 let restoredVault;
 try{
  await initializeLocation(root,book,access,vault);const ws=new Workspace(root,vault),store=new RecordViews(ws),value=view('PRIVATE VIEW SENTINEL',{...baseQuery(),search:'PRIVATE SEARCH SENTINEL'});
  const etag=(await ws.read()).etag,saved=(await store.save(command(book,value))).view;
  await assertPrivateCatalogue(root,value.name,value.query.search);
  const destination=path.join(parent,'restored');await copyWorkspace(await copyPlan(root,destination,{vault}),{vault});
  restoredVault=await verifyAccess(await readAccess(destination),'','synthetic view password',{deviceStore});
  const restored=new Workspace(destination,restoredVault);
  assert.deepEqual((await new RecordViews(restored).list({workspaceId:book.id})).views,[saved]);
  assert.equal((await ws.read()).etag,etag);assert.equal((await restored.read()).etag,etag);
  const text=copiesText(await recordCopies((await restored.read()).book,restored));
  assert.ok(!text.includes(value.name));assert.ok(!text.includes(value.query.search));assert.ok(!text.includes('record-views'));
 }finally{await clearVault(vault);if(restoredVault)await clearVault(restoredVault);await rm(parent,{recursive:true,force:true});}
});

test('saved-view endpoints use authenticated workspace context, reject conflicts, and stop while locked',async t=>{
 const parent=await mkdtemp(path.join(os.tmpdir(),'observanda-view-service-')),root=path.join(parent,'source'),book=scopeBook(),password='synthetic service password',deviceStore=new TestDeviceStore({file:path.join(parent,'device.key')}),access=await createWorkspaceAccess('',password,deviceStore),vault=takeCreatedVault(access);
 await initializeLocation(root,book,access,vault);const app=await testServer({root,port:0,headless:true,deviceStore});t.after(async()=>{await app.close();await clearVault(vault);await rm(parent,{recursive:true,force:true});});
 const auth=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});
 const headers={Origin:app.origin,'X-Observanda-Session':auth.headers.get('x-observanda-session').split(';')[0],'Content-Type':'application/json'};
 const post=(route,data,extra={})=>fetch(app.origin+route,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)});
 assert.equal((await fetch(app.origin+'/api/research/views/list',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({workspaceId:book.id})})).status,401);
 assert.equal((await post('/api/access/unlock',{password})).status,200);
 assert.equal((await post('/api/storage/open',{path:root,password})).status,200);
 const current=await (await fetch(app.origin+'/api/storage',{headers})).json();
 headers['X-Observanda-Workspace']=current.contextId;
 assert.equal((await post('/api/research/views/list',{workspaceId:book.id},{'X-Observanda-Workspace':randomUUID()})).status,409);
 const value=view(),saved=await (await post('/api/research/views/save',command(book,value))).json();
 assert.equal(saved.view.name,value.name);
 assert.equal((await post('/api/research/views/save',command(book,{...value,name:'Conflict'},'a'.repeat(64)))).status,409);
 assert.equal((await post('/api/access/lock',{})).status,200);
 assert.equal((await post('/api/research/views/list',{workspaceId:book.id})).status,401);
});
