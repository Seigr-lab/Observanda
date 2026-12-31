import {timelineDefaults,timelineQuery} from '../src/web/tools/timeline-model.js';
import {validateTimelinePage} from '../src/web/tools/timeline-page.js';
import {defaultPanelConfig} from '../src/web/dashboard-model.js';
import {templateFrom} from '../src/web/notebook-schema.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {LabBookDirectory} from '../src/lab-book-directory.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';
import {sampleRecords,projectContent} from './lab-book-fixture.js';
import {WorkspaceDatabases} from '../src/workspace-databases.js';
import {installDatabaseProvider} from '../src/workspace-database-context.js';
import {initializeProjectLocation} from '../src/project-storage.js';
import {ProjectRegistry} from '../src/project-registry.js';
import {ProjectApplication,projectRequest} from '../src/project-application.js';
import {LabBookCreation} from '../src/lab-book-creation.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import {ResearchRecords} from '../src/research.js';
import {MediaStore} from '../src/media.js';
import {createWorkspaceAccess,takeCreatedVault,readAccess,verifyAccess} from '../src/access.js';
import {clearVault} from '../src/encryption.js';
import {viewQuery} from '../src/web/record-view-model.js';
import {projectRecordCollection} from '../src/project-record-collection.js';
import {attachAsEarlierVersion} from './fixtures/earlier-nested-project.js';
test('project collection reads nested owners, authenticates each book and keeps pinned pages across writes',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-collection-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime),keys=[];let application;const originalRecord=ResearchCatalogue.prototype.record;
 try{
  const root=createNotebook('A closer look'),f=await encryptedFixture(directory,root);keys.push(f.vault);const registry=new ProjectRegistry(f.workspace,root.id);
  // Each project keeps three records in a lab book of its own.
  const create=async(name,parent=null)=>{const book=projectContent(name);const access=await createWorkspaceAccess('','',f.deviceStore),vault=takeCreatedVault(access);keys.push(vault);const storage=await initializeProjectLocation(path.join(parent?.root??f.workspace.root,name),book.projects[0].id,book,access,vault);await attachAsEarlierVersion(registry,storage,{expected:(await registry.read()).revision,parentId:parent?.projectId??null});
   const journalId=randomUUID(),journal=await new LabBookCreation(storage,f.deviceStore,{publish:entry=>new LabBookDirectory(registry).register(storage.projectId,entry)}).create({id:randomUUID(),username:'',password:'',book:{id:journalId,projectId:storage.projectId,title:name+' journal'}}),journalKey=await verifyAccess(await readAccess(journal.book.root),'','',{deviceStore:f.deviceStore});keys.push(journalKey);
   const journalStorage=new LabBookStorage(journal.book.root,journalId,journalKey),entries=sampleRecords(journalId);await new ResearchRecords(journalStorage,new MediaStore(journalStorage)).save({workspaceId:journal.book.namespaceId,changes:entries.map(value=>({id:value.id,expectedRevision:null,record:value}))});
   return {book,storage,journal:journal.book};};
  // The nested project is one an earlier version placed inside another project.
  const project=await create('Research Project'),child=await create('Nested Project',project.storage),sibling=await create('Other Project');
  const section={id:randomUUID(),profileId:null,key:'field-template',label:'Field template',description:'',fields:[],enabled:true};
  const created=await new LabBookCreation(project.storage,f.deviceStore,{publish:entry=>new LabBookDirectory(registry).register(project.storage.projectId,entry)}).create({id:randomUUID(),username:'',password:'Independent book password',book:{id:randomUUID(),projectId:project.storage.projectId,title:'Observations Book',configuration:{profiles:[],sections:[section]}}}),key=await verifyAccess(await readAccess(created.book.root),'','Independent book password',{deviceStore:f.deviceStore});keys.push(key);
  const storage=new LabBookStorage(created.book.root,created.book.labBookId,key),metadata=(await storage.outline()).metadata,record={...sampleRecords()[0],id:randomUUID(),notebookId:storage.labBookId,title:'Dedicated observation',sections:[{id:randomUUID(),title:'Measured conditions',body:'Retained conditions'}],template:templateFrom(section),updatedAt:'2026-10-15T12:00:00.000Z'};
  await new ResearchRecords(storage,new MediaStore(storage)).save({workspaceId:metadata.id,changes:[{id:record.id,expectedRevision:null,record}]});
  application=new ProjectApplication(f.workspace,{deviceStore:f.deviceStore});const client={},route='/api/projects/'+project.storage.projectId+'/record-collection/query',selected=projectRequest(route,'POST'),command={workspaceId:project.book.id,query:viewQuery({project:project.storage.projectId,recordBrowse:{sort:'title'}}),mode:'browse',cursor:null,limit:2},read=data=>application.run(client,selected,data??command);
  await assert.rejects(read(),error=>['ACCESS_LOCKED','DEVICE_UNKNOWN'].includes(error.code)&&error.projectId===project.storage.projectId&&error.labBookId===storage.labBookId);
  await application.run(client,projectRequest('/api/projects/'+project.storage.projectId+'/lab-books/'+storage.labBookId+'/access/unlock','POST'),{password:'Independent book password'});
  const first=await read();assert.equal(first.total,7);assert.equal(first.records.some(r=>r.title==='Dedicated observation'&&r.owner.labBookId===storage.labBookId&&r.owner.notebookTitle==='Observations Book'),true);
  const additional={...record,id:randomUUID(),sections:record.sections.map(section=>({...section,id:randomUUID()})),title:'Additional observation'};await new ResearchRecords(storage,new MediaStore(storage)).save({workspaceId:metadata.id,changes:[{id:additional.id,expectedRevision:null,record:additional}]});
  const records=[...first.records];let page=first;while(page.nextCursor){page=await read({...command,cursor:page.nextCursor});records.push(...page.records);}assert.equal(records.length,7);assert.deepEqual(new Set(records.map(r=>r.owner.workspaceId)),new Set([project.journal.namespaceId,child.journal.namespaceId,metadata.id]));
  assert.equal(records.some(r=>r.owner.workspaceId===sibling.journal.namespaceId),false);
  const cardCommand={workspaceId:root.id,etag:await f.workspace.catalogue(store=>store.head()),provider:'records',config:defaultPanelConfig(),options:{scopeMode:'selected',projectIds:[project.storage.projectId,child.storage.projectId],includeWorkspace:false},limit:3,key:null,cursor:null};
  const cards=data=>application.run(client,projectRequest('/api/projects/dashboard-collection/records','POST'),data??cardCommand);
  const measured=async(label,operation,max=3)=>{
   const open=f.workspace.openCatalogue;let opened=0,closed=0;const start=performance.now();
   f.workspace.openCatalogue=async function(...args){const db=await open.apply(this,args);opened++;const close=db.close.bind(db);let done=false;db.close=async()=>{try{return await close();}finally{if(!done){done=true;closed++;}}};return db;};
   try{return await operation();}finally{f.workspace.openCatalogue=open;t.diagnostic(JSON.stringify({label,opened,closed,durationMs:Math.round(performance.now()-start)}));assert.equal(closed,opened);assert.ok(opened<=max,'Workspace connections must be bounded across repeated owner checks');}
  };
  // A record card also opens its independent selected-record reader.
  const card=await measured('record card',()=>cards(),4);assert.equal(card.total,8);assert.equal(card.records.length,3);assert.ok(card.records.every(row=>row.collectionKey===row.owner.workspaceId+'/'+row.id));
  const following=await cards({...cardCommand,cursor:card.nextCursor});assert.equal(following.offset,3);assert.deepEqual((await cards({...cardCommand,cursor:following.previousCursor})).records,card.records);
  const pinned=await cards({...cardCommand,key:metadata.id+'/'+record.id});assert.equal(pinned.total,1);assert.equal(pinned.records[0].owner.labBookId,storage.labBookId);
  const onlyBook=await cards({...cardCommand,options:{...cardCommand.options,notebookMode:'selected',notebookIds:[storage.labBookId]}});assert.equal(onlyBook.total,2);
  const discoverCommand={workspaceId:root.id,etag:cardCommand.etag,provider:'records',search:'Dedicated observation',offset:0,limit:12,cursor:null};
  const discovery=await application.run(client,projectRequest('/api/projects/dashboard-collection/discovery','POST'),discoverCommand);assert.equal(discovery.total,1);assert.equal(discovery.items[0].key,metadata.id+'/'+record.id);
  const cardTypes=await application.run(client,projectRequest('/api/projects/dashboard-collection/types','POST'),{workspaceId:root.id,etag:cardCommand.etag,config:cardCommand.config,options:cardCommand.options,search:'Field',limit:25,cursor:null});assert.equal(cardTypes.total,1);assert.equal(cardTypes.items[0].label,'Field template');
  const bodies=ResearchCatalogue.prototype.record;ResearchCatalogue.prototype.record=()=>{throw Error('Nested card loaded a whole record body');};
  try{const sections=await cards({...cardCommand,provider:'sections',key:metadata.id+'/'+record.id+':'+record.sections[0].id});assert.equal(sections.total,1);assert.equal(sections.items[0].data.body,record.sections[0].body);assert.equal(sections.items[0].action.data.workspaceId,metadata.id);}finally{ResearchCatalogue.prototype.record=bodies;}
  ResearchCatalogue.prototype.record=()=>{throw Error('Collection read loaded an original record body');};
  const structural=data=>application.run(client,projectRequest('/api/projects/dashboard-collection/structure','POST'),{...cardCommand,...data});
  const projectCards=await measured('project card',()=>structural({provider:'projects'}));assert.equal(projectCards.total,2);assert.ok(projectCards.items.find(item=>item.data.id===project.storage.projectId).data.notebooks.some(book=>book.id===storage.labBookId));
  const bookCards=await structural({provider:'notebooks',limit:100});assert.equal(bookCards.total,3,'The two lab books of the project and the one of the project nested in it, chosen on its own');assert.equal(bookCards.items.find(item=>item.owner.labBookId===storage.labBookId).data.count,2);
  const workspaceCard=await structural({provider:'workspace',options:{}});assert.equal(workspaceCard.items[0].data.entries,11);
  const choices=data=>application.run(client,projectRequest('/api/projects/dashboard-collection/choices','POST'),{workspaceId:root.id,etag:cardCommand.etag,config:cardCommand.config,options:cardCommand.options,kind:'projects',search:'',limit:2,cursor:null,...data});
  const projectChoices=await choices({});assert.ok(projectChoices.total>2);assert.ok((await choices({cursor:projectChoices.nextCursor})).offset===2);
  const bookChoices=await choices({kind:'notebooks',search:'Observations',limit:25,options:{...cardCommand.options,notebookMode:'selected',notebookIds:[storage.labBookId]}});assert.equal(bookChoices.total,1);assert.equal(bookChoices.selected[0].value,storage.labBookId);
  const structureDiscovery=await application.run(client,projectRequest('/api/projects/dashboard-collection/discovery','POST'),{...discoverCommand,provider:'notebooks',search:'Observations Book'});assert.equal(structureDiscovery.total,1);assert.equal(structureDiscovery.items[0].key,metadata.id+'/'+storage.labBookId);
  const recent=await read({...command,mode:'recent',query:viewQuery({project:project.storage.projectId}),limit:10});assert.equal(recent.total,8);assert.equal(recent.records.some(r=>r.owner.labBookId===storage.labBookId),true);
  const all=await application.run(client,projectRequest('/api/projects/record-collection/query','POST'),{...command,workspaceId:root.id,query:viewQuery({}),limit:100});assert.equal(all.total,11);
  const typeCommand={workspaceId:project.book.id,etag:await project.storage.catalogue(store=>store.head()),projectId:project.storage.projectId,notebookId:null,selected:'template:'+record.template.id,search:'Field',limit:25,cursor:null};const types=await application.run(client,projectRequest(route.replace(/query$/,'types'),'POST'),typeCommand);assert.equal(types.total,1);assert.equal(types.items[0].label,'Field template');assert.equal(types.selected.value,typeCommand.selected);

  const timelineCommand={workspaceId:root.id,query:timelineQuery(timelineDefaults()),cursor:null,limit:4};
  const timeline=data=>application.run(client,projectRequest('/api/projects/timeline-collection/query','POST'),{...timelineCommand,...data});
  const firstTimeline=await timeline({});validateTimelinePage(firstTimeline,{...timelineCommand,collection:true});assert.equal(firstTimeline.total,11);
  const nextTimeline=await timeline({cursor:firstTimeline.nextCursor});assert.deepEqual((await timeline({cursor:nextTimeline.previousCursor})).records,firstTimeline.records);
  const selectedTimeline=await timeline({query:{...timelineCommand.query,projects:[project.book.id+'/'+project.storage.projectId],books:[metadata.id+'/'+storage.labBookId]},limit:100});assert.equal(selectedTimeline.total,5,'A chosen project shows its own records; the project nested in it is shown on its own');assert.equal(selectedTimeline.missingSources,0);
  const bothTimeline=await timeline({query:{...timelineCommand.query,projects:[project.book.id+'/'+project.storage.projectId,child.book.id+'/'+child.storage.projectId]},limit:100});assert.equal(bothTimeline.total,8);
  const selectedBook=await timeline({query:{...timelineCommand.query,books:[metadata.id+'/'+storage.labBookId]}});assert.equal(selectedBook.total,2);assert.ok(selectedBook.records.every(record=>record.owner.workspaceId===metadata.id));
  const stale=await timeline({query:{...timelineCommand.query,books:[randomUUID()+'/'+randomUUID()]}});assert.equal(stale.total,0);assert.equal(stale.missingSources,1);
  const bookSources=await application.run(client,projectRequest('/api/projects/timeline-collection/choices','POST'),{workspaceId:root.id,kind:'books',selected:[],search:'Observations Book',limit:25,cursor:null});assert.equal(bookSources.items[0].value,metadata.id+'/'+storage.labBookId);
  const timelineProjects=await application.run(client,projectRequest('/api/projects/timeline-collection/choices','POST'),{workspaceId:root.id,kind:'projects',selected:[],search:'Research Project',limit:25,cursor:null});assert.ok(timelineProjects.items.some(item=>item.value===project.book.id+'/'+project.storage.projectId));
  const location=await application.run(client,projectRequest('/api/projects/reference-location','POST'),{workspaceId:metadata.id,kind:'record',id:record.id});assert.equal(location.labBookId,storage.labBookId);
  // Lab books may be read a few at once: the same books are read, and one book's failure still refuses the walk.
  {
   const walk=projectRecordCollection(application,client,async()=>{}),wide={workspaceId:project.book.id,scope:project.storage.projectId,query:viewQuery({project:project.storage.projectId})};
   // Each book waits a moment for another one to arrive, so books read together are seen together.
   const visited=async concurrentBooks=>{
    const seen=[],together=Promise.withResolvers();let open=0,most=0;
    await walk(async(_storage,address)=>{
     if(!address.labBookId)return;open++;most=Math.max(most,open);if(open>1)together.resolve();
     await Promise.race([together.promise,new Promise(resolve=>setTimeout(resolve,concurrentBooks>1?3000:20))]);seen.push(address.labBookId);open--;
    },{...wide,concurrentBooks});
    return {seen:seen.sort(),most};
   };
   const one=await visited(1),several=await visited(4);
   assert.ok(one.seen.length>=2&&one.seen.includes(storage.labBookId));assert.equal(one.most,1);
   assert.deepEqual(several.seen,one.seen);assert.ok(several.most>1,'Lab books of one project are read together');
   const failure=Error('One lab book failed');
   await assert.rejects(walk(async(_storage,address)=>{if(address.labBookId===storage.labBookId)throw failure;},{...wide,concurrentBooks:4}),error=>error===failure);
   await assert.rejects(walk(async()=>{},{...wide,concurrentBooks:0}),{code:'INVALID'});
   // Several projects at once: the whole workspace is read the same, with books of different projects read together.
   const everywhere={workspaceId:root.id,scope:null,query:viewQuery({})};
   const across=async options=>{
    const seen=[],together=Promise.withResolvers(),open=new Map();let most=0;
    await walk(async(_storage,address)=>{
     seen.push(address.workspaceId);if(!address.labBookId)return;
     open.set(address.projectId,(open.get(address.projectId)??0)+1);most=Math.max(most,open.size);if(open.size>1)together.resolve();
     await Promise.race([together.promise,new Promise(resolve=>setTimeout(resolve,options.concurrentProjects>1?3000:20))]);
     const left=open.get(address.projectId)-1;if(left)open.set(address.projectId,left);else open.delete(address.projectId);
    },{...everywhere,...options});
    return {seen:seen.sort(),most};
   };
   const sequential=await across({}),parallel=await across({concurrentBooks:4,concurrentProjects:2});
   assert.equal(sequential.most,1);assert.deepEqual(parallel.seen,sequential.seen);assert.ok(parallel.most>1,'Lab books of different projects are read together');
   await assert.rejects(walk(async()=>{},{...everywhere,concurrentBooks:4,concurrentProjects:4}),{code:'INVALID'});
  }
  await application.run(client,projectRequest('/api/projects/'+project.storage.projectId+'/lab-books/'+storage.labBookId+'/access/lock','POST'),{});await assert.rejects(read({...command,cursor:first.nextCursor}),error=>error.code==='ACCESS_LOCKED'&&error.labBookId===storage.labBookId);
  await assert.rejects(timeline({cursor:firstTimeline.nextCursor}),error=>error.code==='ACCESS_LOCKED'&&error.labBookId===storage.labBookId);
  const unrelated=await timeline({query:{...timelineCommand.query,projects:[sibling.book.id+'/'+sibling.storage.projectId]}});assert.equal(unrelated.total,3);
  await assert.rejects(application.run({},selected,command),error=>['ACCESS_LOCKED','DEVICE_UNKNOWN'].includes(error.code));
  const visit=projectRecordCollection(application,client,async()=>{}),selection={workspaceId:sibling.book.id,scope:sibling.storage.projectId,query:viewQuery({project:sibling.storage.projectId})};
  const entered=Promise.withResolvers(),changed=Promise.withResolvers();
  // The writer starts outside the collection's pinned read context. Access
  // checks must keep fresh transactions while the directory remains pinned.
  const writer=(async()=>{await entered.promise;try{await registry.refreshSummary(sibling.storage.projectId,{...sibling.book,projects:sibling.book.projects.map(p=>({...p,title:'Changed project summary'}))});changed.resolve();}catch(error){changed.reject(error);throw error;}})();
  try{await assert.rejects(visit(owner=>owner.catalogue(async store=>{await store.head();entered.resolve();await changed.promise;}),selection),{code:'RECORD_QUERY_CURSOR'});}
  finally{entered.resolve();await writer;}
  const controller=new AbortController(),reason=Error('Interrupted collection');
  await measured('interrupted collection',()=>assert.rejects(visit(async()=>{controller.abort(reason);},{...selection,signal:controller.signal}),error=>error===reason));
 }finally{ResearchCatalogue.prototype.record=originalRecord;await application?.close();await runtime.close();detach();await Promise.all(keys.map(clearVault));assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-record-collection-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
