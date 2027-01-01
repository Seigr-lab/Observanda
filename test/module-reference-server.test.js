import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {WorkspaceDatabases} from '../src/workspace-databases.js';
import {installDatabaseProvider} from '../src/workspace-database-context.js';
import {createWorkspaceAccess,takeCreatedVault,readAccess,verifyAccess} from '../src/access.js';
import {initializeLocation} from '../src/locations.js';
import {createNotebook} from '../src/model.js';
import {sampleRecords} from './lab-book-fixture.js';
import {clearVault} from '../src/encryption.js';
import {startServer} from '../src/server.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import {ProjectStorage} from '../src/project-storage.js';
import {Workspace} from '../src/storage.js';
import {ProjectRegistry} from '../src/project-registry.js';
import {ModuleCatalogue} from '../src/modules/catalogue.js';
import {TestDeviceStore} from './device-fixture.js';
import {defaultStructuredCalculationPolicy} from '../src/web/tools/calculation-policy.js';
import {blankBOM,bomLine} from '../src/web/modules/bom-model.js';
import {recordRevision} from '../src/research.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {suggestedBOMMapping,mapBOMTable} from '../src/web/modules/bom-import-model.js';
async function result(response,status=200){const value=await response.json();assert.equal(response.status,status,JSON.stringify(value));return value;}
const calculation=(workspaceId,id,name,links=[])=>({workspaceId,commandId:randomUUID(),action:'calculation.save',payload:{id,expectedRevision:null,data:{name,links,engine:4,policy:defaultStructuredCalculationPolicy(),mode:'expression',angle:'rad',expression:'2+3',digits:'',fromBase:10,toBase:16}}});
async function fixture(t){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-module-reference-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider),vaults=[];let app;
 t.after(async()=>{await app?.close();await provider.close();detach();for(const vault of vaults)await clearVault(vault);assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-module-reference-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const device=new TestDeviceStore({file:path.join(directory,'device.key')}),access=await createWorkspaceAccess('','',device),vault=takeCreatedVault(access);vaults.push(vault);
 const root=path.join(directory,'Research Workspace'),initial=createNotebook('Research Workspace');await initializeLocation(root,initial,access,vault);const workspace=new Workspace(root,vault),registry=new ProjectRegistry(workspace,initial.id);
 app=await startServer({root,port:0,headless:true,deviceStore:device});
 async function client(){
  const session=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});assert.equal(session.status,200);const cookie=session.headers.get('x-observanda-session').split(';')[0],context=(await result(await fetch(app.origin+'/api/storage',{headers:{'X-Observanda-Session':cookie}}))).contextId;
  const headers={Origin:app.origin,'X-Observanda-Session':cookie,'X-Observanda-Workspace':context};
  return (route,data)=>fetch(app.origin+route,{signal:AbortSignal.timeout(30000),method:data===undefined?'GET':'POST',headers:{...headers,'Content-Type':'application/json','X-Observanda-Wait':'1'},...(data===undefined?{}:{body:JSON.stringify(data)})});
 }
 const call=await client(),projectId=randomUUID(),base='/api/projects/'+projectId;
 const project=(await result(await call('/api/projects/create',{id:randomUUID(),username:'',password:'',project:{id:projectId,title:'Field Project',description:'',share:false,logoId:null}}))).project;
 const book=async title=>(await result(await call(base+'/lab-books/create',{id:randomUUID(),username:'',password:'',book:{id:randomUUID(),projectId,title}}))).book;
 const a=await book('Measurements'),b=await book('Calculations');
 async function storage(entry,Class,id){const key=await verifyAccess(await readAccess(entry.root),'','',{deviceStore:device});vaults.push(key);return new Class(entry.root,id,key);}
 // The modules this project uses, saved in its settings as the project dialog does.
 const useModules=async tools=>{const start=await result(await call(base+'/workspace/read/start',{}));await result(await call(base+'/settings/save',{id:randomUUID(),etag:start.etag,project:{...start.metadata.projects[0],tools}}));};
 return {useModules,directory,app,call,client,initial,workspace,registry,project,projectId,base,a,b,own:base+'/lab-books/'+a.labBookId,other:base+'/lab-books/'+b.labBookId,parent:await storage(project,ProjectStorage,projectId),selected:await storage(a,LabBookStorage,a.labBookId),sibling:await storage(b,LabBookStorage,b.labBookId)};
}
test('module reference APIs discover and resolve owner summaries, save links, isolate grants and preserve unavailable targets',{timeout:180000},async t=>{
 const f=await fixture(t),id=randomUUID(),ref={workspaceId:f.a.namespaceId,type:'calculation',id},foreignRecord={workspaceId:f.a.namespaceId,type:'record',id:randomUUID()},prefix=f.other+'/modules/references/',host=f.b.namespaceId;
 const record={...sampleRecords()[0],id:foreignRecord.id,notebookId:f.a.labBookId,title:'Measured observation'};
 await result(await f.call(f.own+'/research/records/save',{workspaceId:f.a.namespaceId,changes:[{id:record.id,expectedRevision:null,record}]}));
 await result(await f.call(f.own+'/modules/command',calculation(f.a.namespaceId,id,'Target calculation')));
 await result(await f.call(f.other+'/modules/command',calculation(host,id,'Same identity, different owner')));
 const parentTarget=calculation(f.project.namespaceId,randomUUID(),'Project calculation');await result(await f.call(f.base+'/modules/command',parentTarget));
 const owners=await result(await f.call(prefix+'owners',{workspaceId:host,projectId:null,search:'',offset:0,limit:25,revision:null}));assert.ok(owners.items.some(row=>row.workspaceId===f.initial.id));assert.ok(owners.items.some(row=>row.workspaceId===f.project.namespaceId));
 const books=await result(await f.call(prefix+'owners',{workspaceId:host,projectId:f.projectId,search:'',offset:0,limit:25,revision:null}));assert.deepEqual(new Set(books.items.map(row=>row.workspaceId)),new Set([f.a.namespaceId,host,f.project.namespaceId]));
 const original=ModuleCatalogue.prototype.selected;ModuleCatalogue.prototype.selected=()=>{throw Error('Labels and discovery cannot load module originals');};
 try{
  const page=await result(await f.call(prefix+'query',{workspaceId:host,sourceId:f.a.namespaceId,types:['record','calculation'],query:'',cursor:null,limit:1}));assert.equal(page.items.length,1);assert.equal(page.total,2);assert.match(page.revision,/^[a-f0-9]{64}$/);
  const next=await result(await f.call(prefix+'query',{workspaceId:host,sourceId:f.a.namespaceId,types:['record','calculation'],query:'',cursor:page.nextCursor,limit:1}));assert.equal(next.offset,1);assert.notEqual(next.items[0].reference.type,page.items[0].reference.type);
  const back=await result(await f.call(prefix+'query',{workspaceId:host,sourceId:f.a.namespaceId,types:['record','calculation'],query:'',cursor:next.previousCursor,limit:1}));assert.deepEqual(back.items,page.items);
  const labels=await result(await f.call(prefix+'labels',{workspaceId:host,references:[ref,{...ref,workspaceId:host},foreignRecord,{workspaceId:f.project.namespaceId,type:'calculation',id:parentTarget.payload.id}]}));assert.deepEqual(labels.items.map(item=>item.title),['Target calculation','Same identity, different owner','Measured observation','Project calculation']);
  const opened=await result(await f.call(prefix+'resolve',{workspaceId:host,target:ref}));assert.equal(opened.owner.labBookId,f.a.labBookId);assert.equal(opened.openType,'calculation');
 }finally{ModuleCatalogue.prototype.selected=original;}
 const source=calculation(host,randomUUID(),'Linked calculation',[ref,foreignRecord]);const saved=await result(await f.call(f.other+'/modules/command',source));assert.deepEqual(saved.entities[0].data.links,[ref,foreignRecord]);
 // A project's lab books show links only from the modules the project uses.
 const linkedFrom=async()=>(await result(await f.call(f.own+'/modules/references/incoming',{workspaceId:f.a.namespaceId,target:foreignRecord,types:['calculation'],query:'',cursor:null,limit:25}))).items.some(item=>item.reference.workspaceId===host&&item.reference.id===source.payload.id);
 assert.equal(await linkedFrom(),false);
 await f.useModules(['scientific-calculator']);assert.equal(await linkedFrom(),true);
 // An occupied source research writer and unrelated sibling writer do not block summaries.
 let release,entered;const gate=new Promise(resolve=>entered=resolve),hold=new Promise(resolve=>release=resolve),busy=f.workspace.withLock(()=>f.parent.withLock(()=>f.sibling.withLock(async()=>{entered();await hold;})));await gate;
 try{assert.equal((await f.call(prefix+'resolve',{workspaceId:host,target:ref})).status,200);}finally{release();await busy;}
 const second=await f.client();await result(await f.call(f.own+'/access/lock',{}));
 const denied=await result(await f.call(prefix+'resolve',{workspaceId:host,target:ref}),401);assert.equal(denied.projectId,f.projectId);assert.equal(denied.labBookId,f.a.labBookId);
 assert.equal((await result(await f.call(prefix+'labels',{workspaceId:host,references:[ref]}))).items[0].status,'unavailable');
 // Another client may authorize independently; it cannot lend its grant to the locked caller.
 await result(await second(f.own+'/access/unlock',{}));assert.equal((await second(prefix+'resolve',{workspaceId:host,target:ref})).status,200);assert.equal((await f.call(prefix+'resolve',{workspaceId:host,target:ref})).status,401);
 const retained={...source,commandId:randomUUID(),payload:{...source.payload,expectedRevision:1,data:{...source.payload.data,name:'Retained link'}}};await result(await f.call(f.other+'/modules/command',retained));
 await result(await f.call(f.other+'/modules/command',calculation(host,randomUUID(),'Denied new link',[ref])),401);
 await result(await f.call(f.own+'/access/unlock',{}));
 await result(await f.call(f.own+'/storage/rename',{id:randomUUID(),expectedName:f.a.directory,name:'Measurements Renamed'}));assert.equal((await result(await f.call(prefix+'resolve',{workspaceId:host,target:ref}))).title,'Target calculation');
 await result(await f.call(f.own+'/storage/delete',{id:randomUUID(),expectedName:'Measurements Renamed'}));const gone=await result(await f.call(prefix+'labels',{workspaceId:host,references:[ref]}));assert.equal(gone.items[0].status,'unavailable');assert.equal(Object.hasOwn(gone.items[0],'title'),false);
 const removed={...retained,commandId:randomUUID(),payload:{...retained.payload,expectedRevision:2,data:{...retained.payload.data,links:[]}}};await result(await f.call(f.other+'/modules/command',removed));
 const operations=(await result(await f.call('/api/activity'))).operations;assert.equal(operations.some(row=>row.kind.includes('/modules/references/')),false);
});
test('the first structured calculation saved in a workspace may link a record in a project lab book in the same request',{timeout:120000},async t=>{
 const f=await fixture(t),record={...sampleRecords()[0],id:randomUUID(),notebookId:f.a.labBookId,title:'Linked target'},ref={workspaceId:f.a.namespaceId,type:'record',id:record.id};
 await result(await f.call(f.own+'/research/records/save',{workspaceId:f.a.namespaceId,changes:[{id:record.id,expectedRevision:null,record}]}));
 // No calculator exists in the workspace yet: this save also upgrades its catalogue features,
 // while the link is admitted through the project registry on another connection.
 const started=Date.now(),saved=await result(await f.call('/api/modules/command',calculation(f.initial.id,randomUUID(),'First linked calculation',[ref])));
 assert.deepEqual(saved.entities[0].data.links,[ref]);assert.ok(Date.now()-started<20000,'The first linked save does not wait on its own catalogue upgrade');
 const route=f.other+'/modules/references/resolve',host=f.b.namespaceId,opened=await result(await f.call(route,{workspaceId:host,target:ref}));assert.deepEqual(opened.reference,ref);assert.equal(opened.owner.labBookId,f.a.labBookId);assert.equal(opened.title,record.title);
 await result(await f.call(f.own+'/access/lock',{}));
 await result(await f.call('/api/modules/command',calculation(f.initial.id,randomUUID(),'Locked target must not grant access',[ref])),401);
 await result(await f.call(f.own+'/access/unlock',{}));
 await result(await f.call(route,{workspaceId:host,target:{...ref,id:randomUUID()}}),404);
});
test('a BOM in a workspace or project tool pins a lab book record through reference access and refuses unavailable records',{timeout:180000},async t=>{
 const f=await fixture(t),record={...sampleRecords()[0],id:randomUUID(),notebookId:f.a.labBookId,title:'Prototype run'},ref={workspaceId:f.a.namespaceId,type:'record',id:record.id};
 await result(await f.call(f.own+'/research/records/save',{workspaceId:f.a.namespaceId,changes:[{id:record.id,expectedRevision:null,record}]}));
 const bom=(workspaceId,id,links=[ref],recordId=ref.id)=>({workspaceId,commandId:randomUUID(),action:'bom.save',payload:{id,expectedRevision:null,data:{...blankBOM(),title:'Linked build',recordId,lines:[{...bomLine(),references:'R1',value:'Resistor'}],links}}});
 const owners=[['/api/modules/command',f.initial.id],[f.base+'/modules/command',f.project.namespaceId]],ids=[];
 for(const [route,workspaceId] of owners){
  const id=randomUUID(),saved=(await result(await f.call(route,bom(workspaceId,id)))).entities.find(e=>e.id===id).data;ids.push(id);
  // The record's own lab book store is kept with the BOM; the project comes from that lab book.
  assert.deepEqual(saved.links,[ref]);assert.equal(saved.projectId,f.projectId);assert.equal(saved.recordTitle,'Prototype run');assert.match(saved.recordRevision,/^[a-f0-9]{64}$/);
  // Reserving rechecks the pinned revision in the lab book before it asks for stock.
  const reserve=await result(await f.call(route,{workspaceId,commandId:randomUUID(),action:'bom.reserve',payload:{id,expectedRevision:1,resources:[]}}),422);
  assert.equal(reserve.code,'MODULE_INVALID');assert.match(reserve.details[0].field,/Link every populated line/);
  // A record that is not in the chosen lab book, or a link without the record's store, is refused.
  const absent=randomUUID(),missing=await result(await f.call(route,bom(workspaceId,randomUUID(),[{...ref,id:absent}],absent)),422);
  assert.equal(missing.code,'MODULE_INVALID');assert.equal(missing.details[0].field,'Choose a saved record for this BOM');
  const local=await result(await f.call(route,bom(workspaceId,randomUUID(),[])),422);assert.equal(local.code,'MODULE_INVALID');assert.equal(local.details[0].field,'Choose a saved record for this BOM');
 }
 const current=(await f.selected.read()).book.entries.find(e=>e.id===record.id);
 await result(await f.call(f.own+'/research/records/save',{workspaceId:f.a.namespaceId,changes:[{id:record.id,expectedRevision:recordRevision(current),record:{...current,title:'Prototype run, revised'}}]}));
 for(const [[route,workspaceId],id] of owners.map((owner,i)=>[owner,ids[i]])){
  const changed=await result(await f.call(route,{workspaceId,commandId:randomUUID(),action:'bom.reserve',payload:{id,expectedRevision:1,resources:[]}}),422);
  assert.match(changed.details[0].field,/The linked record changed/);
 }
 await result(await f.call(f.own+'/access/lock',{}));
 await result(await f.call('/api/modules/command',bom(f.initial.id,randomUUID())),401);
 await result(await f.call(f.own+'/access/unlock',{}));
 await result(await f.call(f.own+'/storage/delete',{id:randomUUID(),expectedName:f.a.directory}));
 const removed=await result(await f.call(f.base+'/modules/command',bom(f.project.namespaceId,randomUUID())),422);assert.equal(removed.details[0].field,'Choose a saved record for this BOM');
});
test('a workspace or project Laboratory result binds a record, material and dataset cell kept in a lab book and refuses unavailable ones',{timeout:180000},async t=>{
 const f=await fixture(t),record={...sampleRecords()[0],id:randomUUID(),notebookId:f.a.labBookId,title:'Calibration procedure'};
 await result(await f.call(f.own+'/research/records/save',{workspaceId:f.a.namespaceId,changes:[{id:record.id,expectedRevision:null,record}]}));
 const materials=new ResearchMaterials(f.selected),bytes=Buffer.from('Reading\n0.1\n0'),upload=await materials.startImport({name:'readings.csv',recordId:record.id,size:bytes.length});
 await materials.appendImport(upload.id,0,[bytes]);const artifact=await materials.finishImport(upload.id);
 const dataset=await materials.dataset({recordId:record.id,title:'Retained sensor dataset',artifact,columns:[{name:'Reading',representation:'radix-fraction',radix:6,unit:'',missing:[],time:{kind:'none',reference:'',resolution:'',uncertainty:''}}]});
 // A chosen record is pinned at its current revision in the lab book that holds it.
 const pinned=await result(await f.call(f.own+'/research/materials/pin',{id:record.id}));assert.equal(pinned.workspaceId,f.a.namespaceId);assert.equal(pinned.kind,'record');
 const ref=value=>({workspaceId:f.a.namespaceId,kind:value.kind,id:value.id,revision:value.revision}),exact={spelling:'0.1',representation:'radix-fraction',radix:6,precision:'exact'},bounds={spelling:'1/6',representation:'rational',radix:10,precision:'exact'};
 const provenance={method:{ref:ref(pinned)},calibration:{ref:ref(artifact)},evidence:{ref:ref(pinned)},reading:{ref:ref(dataset),cell:{page:0,row:0,column:0}}};
 const resultValue={method:'Instrument method',analyte:'Signal',numericVersion:2,kind:'numeric',value:exact,unit:'',lower:bounds,upper:bounds,notes:'',provenance};
 const refused=async(response,code)=>{const value=await response.json();assert.notEqual(response.status,200,JSON.stringify(value));assert.equal(value.code,code,JSON.stringify(value));};
 for(const [prefix,workspaceId] of [['/api/laboratory',f.initial.id],[f.base+'/laboratory',f.project.namespaceId]]){
  const read=(role,source)=>f.call(prefix+'/read/result-source',{workspaceId,role,source});
  assert.equal((await result(await read('method',provenance.method))).title,'Calibration procedure');
  assert.equal((await result(await read('calibration',provenance.calibration))).title,'readings.csv');
  assert.deepEqual(await result(await read('reading',provenance.reading)),{title:'Retained sensor dataset',unit:'',value:exact});
  // Saving rechecks every source in the lab book; the saved reference keeps the lab book's store.
  const sample=await result(await f.call(prefix+'/change?compact=1',{etag:'new',action:'create-sample',sample:{code:'S1',material:'Sample',source:'',receivedOn:'2026-01-01',collectedOn:'2026-01-01'}}));
  const analysis={code:'R1',sampleId:sample.selectedId,result:resultValue};
  await refused(await f.call(prefix+'/change?compact=1',{etag:sample.etag,action:'create-analysis',analysis:{...analysis,result:{...resultValue,value:{...exact,spelling:'0'}}}}),'LAB_INVALID');
  const saved=await result(await f.call(prefix+'/change?compact=1',{etag:sample.etag,action:'create-analysis',analysis}));
  const selected=await result(await f.call(prefix+'/read/selected',{workspaceId,kind:'analysis',id:saved.selectedId,etag:saved.etag}));
  assert.deepEqual(selected.record.result.provenance,provenance);
 }
 await result(await f.call(f.own+'/access/lock',{}));
 await result(await f.call('/api/laboratory/read/result-source',{workspaceId:f.initial.id,role:'method',source:provenance.method}),401);
 await result(await f.call(f.own+'/access/unlock',{}));
 await result(await f.call(f.own+'/storage/delete',{id:randomUUID(),expectedName:f.a.directory}));
 await refused(await f.call('/api/laboratory/read/result-source',{workspaceId:f.initial.id,role:'calibration',source:provenance.calibration}),'MATERIAL_MISSING');
});
test('a BOM in a workspace or project tool imports its original from a file kept in the record\'s lab book and refuses a changed or missing one',{timeout:180000},async t=>{
 const f=await fixture(t),record={...sampleRecords()[0],id:randomUUID(),notebookId:f.a.labBookId,title:'Board build'},ref={workspaceId:f.a.namespaceId,type:'record',id:record.id};
 await result(await f.call(f.own+'/research/records/save',{workspaceId:f.a.namespaceId,changes:[{id:record.id,expectedRevision:null,record}]}));
 const materials=new ResearchMaterials(f.selected),bytes=Buffer.from('Reference,Value,Qty\n"R1,R2",4k7,2\nU1,TL072,1\n'),upload=await materials.startImport({name:'board-bom.csv',recordId:record.id,size:bytes.length});
 await materials.appendImport(upload.id,0,[bytes]);const artifact=await materials.finishImport(upload.id),file={kind:'artifact',id:artifact.id,revision:artifact.revision};
 // The import reads the file in the lab book that holds the record; the tools' own stores do not hold it.
 const read=await result(await f.call(f.own+'/modules/bom-source',{artifact:file}));assert.equal(read.name,'board-bom.csv');
 for(const route of ['/api/modules/bom-source',f.base+'/modules/bom-source'])assert.notEqual((await f.call(route,{artifact:file})).status,200);
 const {table,...meta}=read,mapping=suggestedBOMMapping(table),lines=mapBOMTable(table,mapping).lines.map(({row,...line})=>({...bomLine(),...line}));
 const source={version:1,...meta,delimiter:table.delimiter,mapping,referenceSeparator:','};
 const bom=(workspaceId,value)=>({workspaceId,commandId:randomUUID(),action:'bom.save',payload:{id:randomUUID(),expectedRevision:null,data:{...blankBOM(),title:'Imported build',recordId:ref.id,lines,links:[ref],source:value}}});
 for(const [route,workspaceId] of [['/api/modules/command',f.initial.id],[f.base+'/modules/command',f.project.namespaceId]]){
  // Saving verifies the original in the record's lab book through the request's reference access.
  const command=bom(workspaceId,source),saved=(await result(await f.call(route,command))).entities.find(e=>e.id===command.payload.id).data;
  assert.deepEqual(saved.source,source);assert.deepEqual(saved.links,[ref]);assert.deepEqual(saved.lines.map(l=>l.references),['R1, R2','U1']);
  const changed=await result(await f.call(route,bom(workspaceId,{...source,sha256:'0'.repeat(64)})),422);assert.equal(changed.code,'MODULE_INVALID');
  assert.notEqual((await f.call(route,bom(workspaceId,{...source,artifact:{...file,id:randomUUID()}}))).status,200);
 }
});
