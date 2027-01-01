import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {mkdir,copyFile} from 'node:fs/promises';
import {moduleDashboardFixture} from './module-dashboard-fixture.js';
import {projectTreeFixture} from './project-tree-fixture.js';
import {seedModuleCurrent} from './module-current-fixture.js';
import {ProjectApplication,projectRequest} from '../src/project-application.js';
import {ModuleCatalogue} from '../src/modules/catalogue.js';
import {ModuleReader} from '../src/modules/reader.js';
import {moduleReferenceIncoming} from '../src/module-reference-incoming.js';
import {projectRecordCollection} from '../src/project-record-collection.js';
import {projectCollectionReader} from '../src/project-collection-reader.js';
import {RecordCollectionPages} from '../src/record-collection-pages.js';
import {ProjectDomains} from '../src/project-domains.js';
import {ProjectModuleCommands} from '../src/project-module-commands.js';
import {RecordOwnerTransfer} from '../src/record-owner-transfer.js';
import {LabBookDirectory} from '../src/lab-book-directory.js';
import {LabBookCreation} from '../src/lab-book-creation.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import {readAccess,verifyAccess} from '../src/access.js';
import {clearVault} from '../src/encryption.js';
import {sampleRecords} from './lab-book-fixture.js';
import {workspaceFile} from '../src/storage.js';
import {backupCatalogue} from '../src/postgres.js';
import {verifyCatalogueArchive} from '../src/research-catalogue.js';
import {ProjectStorage} from '../src/project-storage.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {ProjectSessionOwner} from '../src/project-session-owner.js';
import {defaultStructuredCalculationPolicy} from '../src/web/tools/calculation-policy.js';
const task=(id,links,title='Linked task')=>({id,type:'task',revision:1,createdAt:'2026-10-01T00:00:00.000Z',updatedAt:'2026-10-01T00:00:00.000Z',data:{title,description:'Related work',status:'todo',priority:'normal',dueOn:null,assignees:[],checklist:[],dependencies:[],links}});
const calculation=(id,links,name='Linked calculation')=>({id,type:'calculation',revision:1,createdAt:'2026-10-01T00:00:00.000Z',updatedAt:'2026-10-01T00:00:00.000Z',data:{name,links,engine:4,policy:defaultStructuredCalculationPolicy(),mode:'expression',angle:'rad',expression:'2+3',digits:'',fromBase:10,toBase:16}});

test('incoming links compose qualified summaries, preserve source independence and fail on revoked admitted grants',{timeout:240000},async t=>{
 const f=await moduleDashboardFixture(t),app=new ProjectApplication(f.workspace,{deviceStore:f.deviceStore}),client={},pages=new RecordCollectionPages();t.after(()=>app.close());t.after(()=>pages.clear());
 for(const p of f.projects)await app.unlock(client,p.projectId,{});
 const bookAction=(book,action)=>app.run(client,projectRequest('/api/projects/'+book.projectId+'/lab-books/'+book.labBookId+'/access/'+action,'POST'),action==='unlock'?{password:'Protected observations 456!'}:{});
 for(const b of f.books)await bookAction(b,'unlock');
 // Each project uses Planning, so its own and its lab books' tasks are linked from the record.
 for(const owner of f.owners.filter(owner=>owner.projectId&&!owner.labBookId)){const current=await owner.storage.outline();await app.renames.save(client,owner.projectId,{id:randomUUID(),etag:current.etag,project:{...current.metadata.projects[0],tools:['planning']}});}
 const target={workspaceId:f.books[0].namespaceId,type:'record',id:f.books[0].before.book.entries[0].id},taskId=randomUUID(),entities=[];
 for(const owner of f.owners){const entity=task(taskId,[target]);entities.push(entity);await seedModuleCurrent(owner.storage,owner.workspaceId,[entity]);}
 const base={workspaceId:f.workspaceId,target,types:['task'],query:'',cursor:null,limit:2},visit=projectRecordCollection(app,client,async()=>{});
 const read=async(values={},who=client,visitor=projectRecordCollection(app,who,async()=>{}))=>{
  const reader=projectCollectionReader(app,who,async()=>{});
  try{const result=await moduleReferenceIncoming(pages,who,{...base,...values},{collectionWorkspaceId:f.workspaceId,visit:visitor,resolveTarget:(_target,consume)=>reader.use({workspaceId:target.workspaceId,projectId:f.books[0].projectId,labBookId:f.books[0].labBookId},null,async(store,snapshot,{storage})=>{assert.ok(await store.member(snapshot,target.id));return consume(storage,target,{store,snapshot});})});await reader.verify();return result;}finally{await reader.close();}
 };
 t.mock.method(ModuleCatalogue.prototype,'selected',()=>{throw Error('Incoming lookup opened an original');});t.mock.method(ResearchCatalogue.prototype,'record',()=>{throw Error('Incoming lookup opened a research body');});
 const first=await read();assert.equal(first.total,5);assert.equal(first.items.length,2);assert.equal(first.partial,false);assert.equal(first.unavailableTotal,0);
 const rows=[...first.items];let next=first;
 while(next.nextCursor){const previous=next;next=await read({cursor:next.nextCursor});rows.push(...next.items);assert.deepEqual((await read({cursor:next.previousCursor})).items,previous.items);}
 assert.equal(new Set(rows.map(row=>row.key)).size,5);assert.deepEqual(new Set(rows.map(row=>row.reference.workspaceId)),new Set(f.owners.map(owner=>owner.workspaceId)));assert.ok(rows.every(row=>row.reference.id===taskId&&row.reference.type==='task'&&row.owner.workspaceId===row.reference.workspaceId&&row.openType==='task'&&row.openId===taskId));
 const other={};for(const p of f.projects)await app.unlock(other,p.projectId,{});await app.run(other,projectRequest('/api/projects/'+f.books[0].projectId+'/lab-books/'+f.books[0].labBookId+'/access/unlock','POST'),{password:'Protected observations 456!'});
 await assert.rejects(read({cursor:first.nextCursor},other),{code:'RECORD_QUERY_CURSOR'});
 assert.equal((await read({types:null,limit:25})).total,5);
 await assert.rejects(read({query:'different',cursor:first.nextCursor}),{code:'RECORD_QUERY_CURSOR'});
 const local=new ModuleReader(f.owners[0].storage);assert.ok((await local.list({workspaceId:f.workspaceId,types:['movement'],reference:{workspaceId:f.workspaceId,type:'resource',id:f.resourceId}})).total>0);
 assert.equal((await local.list({workspaceId:f.workspaceId,types:['movement'],reference:{workspaceId:randomUUID(),type:'resource',id:f.resourceId}})).total,0);
 t.mock.restoreAll();
 let release,started;const gate=new Promise(resolve=>release=resolve),ready=new Promise(resolve=>started=resolve),source=f.owners[1];
 const held=new ProjectDomains(source.storage,source.workspaceId).run(['calculator'],async()=>source.storage.withLock(async()=>{started();await gate;}),{write:['calculator']});await ready;
 try{assert.equal((await read({cursor:first.nextCursor})).total,5);}finally{release();await held;}
 await source.command('calculation.save',{id:randomUUID(),expectedRevision:null,data:calculation(randomUUID(),[]).data});assert.equal((await read({cursor:first.nextCursor})).total,5);
 await bookAction(f.books[1],'lock');const partial=await read();assert.equal(partial.total,4);assert.equal(partial.partial,true);assert.equal(partial.unavailableTotal,1);assert.deepEqual(partial.unavailable,[{workspaceId:f.books[1].namespaceId,projectId:f.books[1].projectId,labBookId:f.books[1].labBookId,code:'ACCESS_LOCKED'}]);
 // A project that no longer uses Planning is passed over: its locked lab book is not opened, so it is not reported.
 const lockedProject=f.owners.find(owner=>owner.projectId===f.books[1].projectId&&!owner.labBookId),useTools=async tools=>{const current=await lockedProject.storage.outline();await app.renames.save(client,lockedProject.projectId,{id:randomUUID(),etag:current.etag,project:{...current.metadata.projects[0],tools}});};
 await useTools([]);const passed=await read();assert.equal(passed.partial,false);assert.equal(passed.unavailableTotal,0);assert.ok(passed.total<partial.total);await useTools(['planning']);
 await assert.rejects(visit(async()=>{},{workspaceId:f.workspaceId,scope:null}),error=>error.code==='ACCESS_LOCKED'&&error.labBookId===f.books[1].labBookId);
 await assert.rejects(read({cursor:first.nextCursor}),{code:'RECORD_QUERY_CURSOR'});
 await bookAction(f.books[1],'unlock');await assert.rejects(read({cursor:partial.nextCursor}),{code:'RECORD_QUERY_CURSOR'});
 await app.lock(client,f.projects[1].projectId);const projectPartial=await read();assert.equal(projectPartial.total,3);assert.deepEqual(projectPartial.unavailable,[{workspaceId:f.projects[1].namespaceId,projectId:f.projects[1].projectId,labBookId:null,code:'ACCESS_LOCKED'}]);await app.unlock(client,f.projects[1].projectId,{});await bookAction(f.books[1],'unlock');
 // The first admitted project grant is revoked only after a later owner has
 // been consumed. Its retained verification must reject the whole response.
 let previous=null,revoked=false,locking;
 await assert.rejects(read({},client,async(consume,options)=>visit(async(storage,owner)=>{
  await consume(storage,owner);
  if(previous&&owner.projectId&&owner.projectId!==previous&&!revoked){revoked=true;locking=app.lock(client,previous);assert.equal(app.session(client).get(previous).locked,true);}
  if(owner.projectId&&!previous)previous=owner.projectId;
 },options)),{code:'ACCESS_LOCKED'});await locking;assert.equal(revoked,true);
 for(const p of f.projects)await app.unlock(client,p.projectId,{});for(const b of f.books)await bookAction(b,'unlock');
 const fresh=await read();await source.command('task.save',{id:taskId,expectedRevision:1,data:{...entities[1].data,title:'Changed source title'}});
 await assert.rejects(read({cursor:fresh.nextCursor}),{code:'RECORD_QUERY_CURSOR'});
 for(const code of ['CATALOGUE_DAMAGED','EIO']){t.mock.method(ProjectSessionOwner.prototype,'use',async()=>{throw Object.assign(Error('Synthetic source failure'),{code});});await assert.rejects(read(),{code});t.mock.restoreAll();}
});

test('incoming research links from transferred former addresses require per-record witnesses and survive archive reopening',{timeout:360000},async t=>{
 // Former addresses come only from completed record-owner transfers: the record
 // moves from the first lab book through a third one into the selected book, and a
 // sibling record moves in from a fourth book that never held the target record.
 const f=await projectTreeFixture(t),directory=new LabBookDirectory(f.registry),[origin,selected]=f.books,project=f.projects[0],parent=new ProjectStorage(project.root,project.projectId,project.key);
 for(const book of f.books)await directory.register(book.projectId,book);
 const book=async title=>{
  const {book:value}=await new LabBookCreation(parent,f.deviceStore).create({id:randomUUID(),username:'',password:'Protected observations 456!',book:{id:randomUUID(),projectId:project.projectId,title}});
  const key=await verifyAccess(await readAccess(value.root),'','Protected observations 456!',{deviceStore:f.deviceStore});t.after(()=>clearVault(key));
  await directory.register(project.projectId,value);return {...value,projectId:project.projectId,key};
 };
 const [through,elsewhere]=[await book('Intermediate observations'),await book('Unrelated observations')];
 const open=value=>new LabBookStorage(value.root,value.labBookId,value.key),owner=value=>({projectId:value.projectId,labBookId:value.labBookId,workspaceId:value.namespaceId});
 const move=async(from,to,id)=>{
  const source=open(from),member=await source.catalogue(async store=>store.member(await store.snapshot(),id));
  const result=await new RecordOwnerTransfer(source,open(to),{registry:f.registry,sourceOwner:owner(from),targetOwner:owner(to)}).start({id:randomUUID(),workspaceId:from.namespaceId,recordId:id,sourceNotebookId:from.labBookId,expectedStorageRevision:member.revision,targetWorkspaceId:to.namespaceId,targetNotebookId:to.labBookId});
  assert.equal(result.phase,'complete');
 };
 const recordId=origin.before.book.entries[0].id,sibling={...sampleRecords()[0],id:randomUUID(),notebookId:elsewhere.labBookId,title:'Unrelated sibling'};
 await open(elsewhere).update(value=>{value.entries=[sibling];return value;});
 await move(origin,through,recordId);await move(through,selected,recordId);await move(elsewhere,selected,sibling.id);
 const storage=open(selected),prior=origin.namespaceId,former=through.namespaceId,foreign=elsewhere.namespaceId,target={workspaceId:selected.namespaceId,type:'record',id:recordId};
 await new ProjectModuleCommands(storage,selected.namespaceId).initialize();
 const original={...target,workspaceId:prior},both=calculation(randomUUID(),[target,original]),retained=calculation(randomUUID(),[original],'Retained calculation'),transferred=calculation(randomUUID(),[{...target,workspaceId:former}],'Transferred calculation');
 // The fourth book's namespace is a former address of the sibling only.
 const unrelated=calculation(randomUUID(),[{...target,workspaceId:foreign}],'Unrelated calculation');
 await seedModuleCurrent(storage,selected.namespaceId,[both,retained,transferred,unrelated]);
 const pages=new RecordCollectionPages(),client={};t.after(()=>pages.clear());
 const read=(from=storage,values={},options={})=>moduleReferenceIncoming(pages,client,{workspaceId:selected.namespaceId,target,types:['calculation'],limit:1,cursor:null,...values},{collectionWorkspaceId:selected.namespaceId,visit:(consume)=>consume(from,{workspaceId:selected.namespaceId,projectId:selected.projectId,labBookId:selected.labBookId}),resolveTarget:(_target,consume)=>from.catalogue(store=>consume(from,target,{store})),...options});
 const first=await read(),linked=[...first.items];let current=first;assert.equal(first.total,3);
 while(current.nextCursor){current=await read(storage,{cursor:current.nextCursor});linked.push(...current.items);}
 assert.deepEqual(new Set(linked.map(row=>row.reference.id)),new Set([both.id,retained.id,transferred.id]));assert.equal(linked.length,3);
 assert.equal((await read(storage,{target:original})).total,3);
 await assert.rejects(read(storage,{query:'Transferred',cursor:first.nextCursor}),{code:'RECORD_QUERY_CURSOR'});
 const descriptor=await storage.readFile(await workspaceFile(storage.root),'utf8'),root=path.join(f.root,'archive','book');await mkdir(path.join(root,'.observanda'),{recursive:true});
 for(const file of [path.basename(await workspaceFile(storage.root)),'.observanda/access.json'])await copyFile(path.join(storage.root,file),path.join(root,file));
 const db=await storage.openCatalogue();try{await backupCatalogue(storage.root,root,{connection:db});}finally{await db.close();}
 const copied=new LabBookStorage(root,selected.labBookId,selected.key);await verifyCatalogueArchive(copied,JSON.parse(descriptor));await copied.outline();
 t.mock.method(storage,'catalogue',()=>{throw Error('Portable query consulted original storage');});t.mock.method(ModuleCatalogue.prototype,'selected',()=>{throw Error('Incoming portable query read originals');});
 assert.equal((await read(copied)).total,3);t.mock.restoreAll();
 // Losing one identity witness removes only that former address.
 await storage.withLock(()=>storage.catalogue(store=>store.deleteObject('record:reference-origin:record:'+recordId+':'+prior)));
 await assert.rejects(read(storage,{cursor:first.nextCursor}),{code:'RECORD_QUERY_CURSOR'});assert.equal((await read()).total,2);
 const abort=new AbortController(),references=ModuleCatalogue.prototype.references,count=pages.sessions.size;let observed=false;
 t.mock.method(ModuleCatalogue.prototype,'references',async function(...args){const result=await references.apply(this,args);observed=true;abort.abort();return result;});
 t.mock.method(ModuleCatalogue.prototype,'selected',()=>{throw Error('Cancelled lookup opened an original');});t.mock.method(ResearchCatalogue.prototype,'record',()=>{throw Error('Cancelled lookup opened a research body');});
 await assert.rejects(read(storage,{}, {signal:abort.signal}),{name:'AbortError'});assert.equal(observed,true);assert.equal(pages.sessions.size,count);
});

test('foreign resource identities cannot acquire implicit local movement or BOM backlinks',async()=>{
 const workspaceId=randomUUID(),foreign=randomUUID(),resourceId=randomUUID(),members=[{id:randomUUID(),type:'movement'},{id:randomUUID(),type:'bom'},{id:randomUUID(),type:'calculation'}],views=members.map(m=>({...m,title:m.type}));
 const context={book:{id:workspaceId,projects:[],notebooks:[]},head:{revision:1},members:()=>members,view:async m=>views.find(v=>v.id===m.id),references:async m=>({links:m.type==='calculation'?[{workspaceId:foreign,type:'resource',id:resourceId}]:[]}),constraint:async m=>({type:m.type,data:m.type==='bom'?{lines:[{resourceId}]}:m.type==='movement'?{resourceId}:{}}),encode:value=>JSON.stringify(value),decode:value=>JSON.parse(value)};
 const reader=new ModuleReader({root:'.'}, {context:async(_id,consume)=>consume(context)});
 assert.deepEqual(new Set((await reader.list({workspaceId,reference:{workspaceId,type:'resource',id:resourceId}})).items.map(row=>row.type)),new Set(['movement','bom']));
 assert.deepEqual((await reader.list({workspaceId,reference:{workspaceId:foreign,type:'resource',id:resourceId}})).items.map(row=>row.type),['calculation']);
 await assert.rejects(reader.list({workspaceId,reference:{workspaceId:'invalid',type:'resource',id:resourceId}}),{code:'INVALID'});
});

test('module reference pages admit all authenticated namespace aliases while binding cursors and rejecting invalid lists',async()=>{
 const workspaceId=randomUUID(),historical=Array.from({length:3},()=>randomUUID()),foreign=randomUUID(),recordId=randomUUID(),reference={workspaceId,type:'record',id:recordId};
 const namespaces=[workspaceId,...historical],entities=[...namespaces,foreign].map((namespace,index)=>calculation(randomUUID(),[{...reference,workspaceId:namespace}],'Calculation '+index));
 const context={book:{id:workspaceId,projects:[],notebooks:[]},head:{revision:1},members:()=>entities,view:async member=>({id:member.id,type:member.type,title:member.data.name,createdAt:member.createdAt}),references:async member=>({links:member.data.links}),search:async member=>member.data.name.toLowerCase(),encode:value=>JSON.stringify(value),decode:value=>JSON.parse(value)};
 const reader=new ModuleReader({root:'.'},{context:async(_id,consume)=>consume(context)}),command={workspaceId,reference,limit:2},options={referenceNamespaces:namespaces};
 const first=await reader.list(command,options),second=await reader.list({...command,cursor:first.nextCursor},options);
 assert.equal(first.total,4);assert.deepEqual([...first.items,...second.items].map(row=>row.id),entities.slice(0,4).map(row=>row.id));assert.equal(second.nextCursor,null);
 assert.deepEqual((await reader.list({...command,cursor:second.previousCursor},options)).items,first.items);
 assert.equal((await reader.list(command)).total,1,'A caller without authenticated aliases sees only the exact namespace');
 assert.equal((await reader.list({...command,referenceNamespaces:[foreign]})).total,1,'Request fields cannot replace internally authenticated aliases');
 for(const referenceNamespaces of [[],[workspaceId,workspaceId],[workspaceId,'not-a-uuid'],'invalid',[workspaceId,null]])await assert.rejects(reader.list(command,{referenceNamespaces}),{code:'INVALID'});
 await assert.rejects(reader.list({...command,reference:null},options),{code:'INVALID'});
 for(const changed of [{query:'Calculation 1'},{reference:{...reference,workspaceId:historical[0]}},{limit:1}])await assert.rejects(reader.list({...command,...changed,cursor:first.nextCursor},options),{code:'MODULE_QUERY_CURSOR'});
 await assert.rejects(reader.list({...command,cursor:first.nextCursor},{referenceNamespaces:namespaces.slice(0,3)}),{code:'MODULE_QUERY_CURSOR'});
 context.head.revision++;await assert.rejects(reader.list({...command,cursor:first.nextCursor},options),{code:'MODULE_QUERY_CURSOR'});
});
