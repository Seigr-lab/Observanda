import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ProjectDomains} from '../src/project-domains.js';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {clearVault} from '../src/encryption.js';
import {TestDeviceStore} from './device-fixture.js';
import {labBookWorkspace} from './lab-book-fixture.js';
import {ProjectApplication} from '../src/project-application.js';
import {moduleReferenceFactory} from '../src/module-reference-access.js';
import {defaultStructuredCalculationPolicy} from '../src/web/tools/calculation-policy.js';
// A project named `project` in an open workspace, with one lab book holding the sample
// records. `storage` is the project's own store and `book` its stored content (its details,
// no records); `labBook` and `records` are the lab book that keeps the project's records.
// `records(labBookId)` and `configuration` replace the lab book's sample records and settings;
// `addProject(title)` adds another project to the same workspace. `bomRecord(record)` gives the BOM fields
// naming a lab book record, `referenceAccess` the command option that resolves it
// and `referencedRecord` the inventory coordinator's option.
export async function fixture(t,{records,configuration=null}={}){
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-project-domains-')),vaults=[];
 const f=await labBookWorkspace(root,{projectTitle:'project',...(records?{records}:{}),configuration});
 let app=null,closeReferences=async()=>{};const client={},services=new Set();
 t.after(async()=>{try{await closeReferences();await f.close();}finally{for(const vault of vaults)await clearVault(vault);}assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('observanda-project-domains-'));await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const storage=f.project.storage,book=(await storage.read()).book,domains=new ProjectDomains(storage,book.id);
 // A copy under fresh keys is received by another open workspace: one project's
 // catalogue role belongs to one key per workspace cluster.
 let receiver=null;
 const receivingWorkspace=async()=>{if(!receiver){const {initializeLocation}=await import('../src/locations.js'),{createNotebook}=await import('../src/model.js'),{Workspace}=await import('../src/storage.js');const receiverAccess=await createWorkspaceAccess('','',new TestDeviceStore({file:path.join(root,'receiver-device')})),receiverVault=takeCreatedVault(receiverAccess);vaults.push(receiverVault);const receiverRoot=path.join(root,'Receiving workspace');await initializeLocation(receiverRoot,createNotebook('Receiving workspace',''),receiverAccess,receiverVault);receiver=new Workspace(receiverRoot,receiverVault);}await receiver.outline();return receiver.root;};
 // A module command that names a record of the project's lab book (a BOM) resolves it through the reference
 // access the app gives module commands, with the project open as in the app.
 // Every reference service opened here is closed after the test, even when a command failed before closing it.
 const referenceAccess=async(namespace,options)=>{
  if(!app){app=new ProjectApplication(f.workspace,{deviceStore:f.deviceStore});await app.unlock(client,f.project.id,{});}
  const service=await moduleReferenceFactory(app,client,{scope:f.project.id})(namespace,options),close=service.close;
  services.add(service);return Object.assign(service,{close:async()=>{services.delete(service);return close();}});
 };
 // The inventory coordinator's option: one read through its own reference service, closed at once.
 const referencedRecord=async ref=>{const service=await referenceAccess(book.id);try{return await service.recordSummary(ref);}finally{await service.close();}};
 const bomRecord=(record=f.records[0])=>({recordId:record.id,links:[{workspaceId:f.book.workspaceId,type:'record',id:record.id}]});
 // Closes the project application that reference access opened, so the workspace's databases can drain.
 closeReferences=async()=>{for(const service of [...services])await service.close().catch(()=>{});const open=app;app=null;await open?.close();};
 return {root,runtime:f.provider,referenceAccess,referencedRecord,bomRecord,closeReferences,book,projectId:f.project.id,project:f.project,vault:f.project.key,storage,domains,workspace:f.workspace,labBook:f.book,records:f.records,addProject:f.addProject,addLabBook:f.addLabBook,deviceStore:f.deviceStore,receivingWorkspace};
}
export const calculation=f=>({workspaceId:f.book.id,commandId:randomUUID(),action:'calculation.save',payload:{id:randomUUID(),expectedRevision:null,data:{name:'Independent calculation',links:[],engine:4,policy:defaultStructuredCalculationPolicy(),mode:'expression',angle:'rad',expression:'2+3',digits:'',fromBase:10,toBase:16}}});
export const calendar=f=>({workspaceId:f.book.id,commandId:randomUUID(),action:'calendar.save',payload:{id:randomUUID(),expectedRevision:null,data:{name:'Independent calendar',projectId:f.projectId,color:'#123456',archived:false}}});
