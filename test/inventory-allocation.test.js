import {assertPrivateCatalogue} from './postgres-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Workspace} from '../src/storage.js';
import {WorkspaceDatabases} from '../src/workspace-databases.js';
import {installDatabaseProvider} from '../src/workspace-database-context.js';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {initializeLocation} from '../src/locations.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {clearVault} from '../src/encryption.js';
import {createNotebook} from '../src/model.js';
import {startServer} from '../src/server.js';
import {TestDeviceStore} from './device-fixture.js';
import {workspaceModules} from '../src/modules/index.js';
import {balance} from '../src/web/modules/quantities.js';
import {inventoryItems,inventoryQuantity,assetPlacement} from '../src/web/modules/inventory-model.js';
import {registerResources} from '../src/web/modules/operations-data.js';
import {InventoryReader} from '../src/modules/inventory-reader.js';
import {ProjectModuleQueries} from '../src/project-module-queries.js';
import {withInventoryPlaces} from '../src/inventory-places.js';

// One workspace inventory holds the stock of every project in the workspace. Projects are
// created the way the app creates them: each in its own storage, listed in the project registry.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.local','probes','work');
const details=(overrides={})=>({projectId:null,placementId:null,name:'Apples',code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'apples',capacity:1,status:'available',links:[],...overrides});
async function result(response,status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}
let s;
test.before(async()=>{
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'inventory-allocation-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider);
 const device=new TestDeviceStore({file:path.join(directory,'device.key')}),access=await createWorkspaceAccess('','',device),vault=takeCreatedVault(access),root=path.join(directory,'Shared workshop');
 await initializeLocation(root,createNotebook('Shared workshop'),access,vault);
 const app=await startServer({root,port:0,headless:true,deviceStore:device});
 const opened=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});assert.equal(opened.status,200);
 const session=opened.headers.get('x-observanda-session').split(';')[0],contextId=(await result(await fetch(app.origin+'/api/storage',{headers:{'X-Observanda-Session':session}}))).contextId;
 const owner=(route,data={})=>fetch(app.origin+route,{signal:AbortSignal.timeout(45000),method:'POST',headers:{Origin:app.origin,'X-Observanda-Session':session,'Content-Type':'application/json','X-Observanda-Workspace':contextId,'X-Observanda-Wait':'1'},body:JSON.stringify(data)});
 const project=async title=>(await result(await owner('/api/projects/create',{id:randomUUID(),username:'',password:'',project:{id:randomUUID(),title,description:'',share:false,logoId:null}}))).project;
 const studio=await project('Studio'),field=await project('Field work');
 const ws=new Workspace(root,vault),book=(await ws.outline()).metadata,store=workspaceModules(ws);
 const cmd=(action,payload,commandId=randomUUID())=>store.execute({workspaceId:book.id,commandId,action,payload});
 const get=async id=>(await store.current()).entities.find(e=>e.id===id);
 const create=async(data=details(),quantity='100',projectId=null)=>{const id=randomUUID();await cmd('resource.create',{id,data,openingStock:{quantity,projectId}});return id;};
 const transfer=async(id,from,to,quantity)=>cmd('stock.transfer',{resourceId:id,expectedRevision:(await get(id)).revision,fromProjectId:from,toProjectId:to,quantity,reason:'Allocation',links:[]});
 const queries=()=>new ProjectModuleQueries(ws,book.id);
 s={directory,provider,detach,vault,app,owner,project,root,ws,book,store,cmd,get,create,transfer,queries,a:studio.projectId,b:field.projectId,studio,field};
});
test.after(async()=>{if(!s)return;await s.app.close();await s.provider.close();s.detach();await clearVault(s.vault);await rm(s.directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});

test('the workspace inventory places stock at the workspace\'s projects and names them',async()=>{
 // The workspace's own book lists no projects: they are in the project registry.
 assert.deepEqual(s.book.projects,[]);
 const places=await s.queries().run('inventory','places',{workspaceId:s.book.id});
 assert.equal(places.workspace,true);
 assert.deepEqual(places.places.filter(place=>[s.a,s.b].includes(place.id)).sort((x,y)=>x.title.localeCompare(y.title)),[{id:s.b,title:'Field work',parentId:null},{id:s.a,title:'Studio',parentId:null}]);
 const id=await s.create(details({name:'Copper wire',unit:'m'}),'20',s.a);
 await s.transfer(id,s.a,s.b,'5');
 const [stock]=(await s.queries().run('inventory','stock',{workspaceId:s.book.id,ids:[id],scopeIds:null})).items;
 // The item's own place, central stock, is always listed, here with nothing held.
 assert.deepEqual(Object.fromEntries(stock.locations.map(row=>[row.projectId,row.physical])),{null:'0',[s.a]:'15',[s.b]:'5'});
 const page=await s.queries().run('inventory','page',{workspaceId:s.book.id,type:'resource',scopeIds:null,limit:25}),item=page.items.find(row=>row.key===id);
 assert.deepEqual(Object.fromEntries(item.holdings.filter(row=>row.projectId).map(row=>[row.projectId,row.label])),{[s.a]:'Studio',[s.b]:'Field work'});
 const discovered=await s.queries().run('inventory','discover',{workspaceId:s.book.id,type:'resource',search:'Copper wire'});
 assert.deepEqual(discovered.items.map(row=>row.key),[id]);
 // An id that is no project of this workspace is never a place.
 for(const projectId of [randomUUID(),s.book.id])await assert.rejects(s.create(details({name:'Nowhere'}),'1',projectId),{code:'MODULE_REFERENCE'});
 await assert.rejects(s.transfer(id,s.a,randomUUID(),'1'),{code:'MODULE_REFERENCE'});
 await assert.rejects(s.cmd('resource.save',{id:randomUUID(),expectedRevision:null,data:details({name:'Unknown owner',projectId:randomUUID()})}),{code:'MODULE_REFERENCE'});
});
test('workspace inventory distributes 100 apples without duplication and branch consumption reduces the shared total',async()=>{
 const id=await s.create();
 await s.transfer(id,null,s.a,'40');await s.transfer(id,null,s.b,'35');
 let entities=(await s.store.current()).entities;
 assert.deepEqual(balance(entities,id),{physical:'100',reserved:'0',available:'100'});
 assert.equal(inventoryQuantity(s.book,entities,id,null,false).physical,'25');
 assert.equal(inventoryQuantity(s.book,entities,id,s.a).physical,'40');
 assert.equal(inventoryQuantity(s.book,entities,id,s.b).physical,'35');
 assert.equal(entities.filter(e=>e.type==='resource'&&e.id===id).length,1);
 assert.equal((await s.get(id)).data.projectId,null);
 await s.cmd('stock.move',{resourceId:id,expectedRevision:(await s.get(id)).revision,projectId:s.a,delta:'-5',reason:'Used',links:[]});
 entities=(await s.store.current()).entities;
 assert.equal(balance(entities,id).physical,'95');
 assert.equal(inventoryQuantity(s.book,entities,id,s.a).physical,'35');
 assert.equal(inventoryQuantity(s.book,entities,id,s.b).physical,'35');
 assert.equal((await s.ws.read()).book.entries.length,0);
 await assertPrivateCatalogue(s.root,'Apples');
 assert.equal(balance((await workspaceModules(new Workspace(s.root,s.vault)).current()).entities,id).physical,'95');
});
test('local reservations and atomic transfers prevent overdraw, stale writes and duplicate retries',async()=>{
 const id=await s.create();await s.transfer(id,null,s.a,'40');
 await s.cmd('stock.reserve',{resourceId:id,expectedRevision:(await s.get(id)).revision,projectId:s.a,quantity:'30',reason:'Planned work',links:[]});
 const before=await s.store.current();
 await assert.rejects(s.transfer(id,s.a,s.b,'11'),{code:'STOCK_UNAVAILABLE'});
 assert.deepEqual(await s.store.current(),before);
 const revision=(await s.get(id)).revision,request={resourceId:id,expectedRevision:revision,fromProjectId:s.a,toProjectId:s.b,quantity:'10',reason:'Move spare stock',links:[]},commandId=randomUUID();
 await s.cmd('stock.transfer',request,commandId);await s.cmd('stock.transfer',request,commandId);
 assert.equal(inventoryQuantity(s.book,(await s.store.current()).entities,id,s.b).physical,'10');
 await assert.rejects(s.cmd('stock.transfer',{...request,toProjectId:null}),{code:'MODULE_CHANGED'});
 const reservation=(await s.store.current()).entities.find(e=>e.type==='reservation'&&e.data.resourceId===id);
 await s.cmd('stock.resolve',{id:reservation.id,expectedRevision:reservation.revision,decision:'consume'});
 const entities=(await s.store.current()).entities;
 assert.equal(balance(entities,id).physical,'70');assert.equal(inventoryQuantity(s.book,entities,id,s.a).physical,'0');
 assert.equal(inventoryQuantity(s.book,entities,id,s.b).physical,'10');
 assert.equal(inventoryItems(s.book,entities,s.a).filter(e=>e.type==='resource'&&e.id===id).length,1,'Keep zero-stock items visible for their ledger history');
});
test('invalid opening stock or transfers create no partial item or ledger entries',async()=>{
 const before=await s.store.current();
 await assert.rejects(s.create(details(),'-1'));assert.deepEqual(await s.store.current(),before);
 const id=await s.create(),current=await s.store.current();
 for(const [from,to,quantity] of [[null,s.a,'101'],[null,null,'1'],[null,randomUUID(),'1'],[null,s.a,'0']]){
  await assert.rejects(s.transfer(id,from,to,quantity));assert.deepEqual(await s.store.current(),current);
 }
 const r=await s.get(id);
 await assert.rejects(s.cmd('resource.save',{id,expectedRevision:r.revision,data:{...r.data,projectId:s.a}}));
 assert.deepEqual(await s.store.current(),current);
});
test('fractional allocations and dashboard totals derive from the same ledger',async()=>{
 const id=await s.create(details({name:'Solder',unit:'g'}),'1.25');
 await s.transfer(id,null,s.b,'0.2');
 const entities=(await s.store.current()).entities,providers=[];registerResources({register:p=>providers.push(p)});
 const provider=providers.find(p=>p.id==='resources');
 // A dashboard names the workspace's projects as its locations, as the app's navigation does.
 const book=withInventoryPlaces(s.book,(await s.queries().run('inventory','places',{workspaceId:s.book.id})).places);
 const reader=new InventoryReader(s.ws),read=async(options={})=>(await provider.items({book},await provider.load({context:{book},options:{search:'Solder',...options},api:(route,command)=>reader.page(command)}))).filter(item=>item.key===id);
 assert.equal((await read())[0].data.physical,'1.25');
 assert.equal((await read({projectId:s.b}))[0].data.physical,'0.2');
 assert.equal((await read({projectId:s.a})).length,0);
 assert.equal(inventoryItems(s.book,entities,s.a).filter(e=>e.type==='resource'&&e.id===id).length,0);
 assert.equal(inventoryQuantity(s.book,entities,id,null,false).physical,'1.05');
});
test('individual equipment changes placement without changing ownership; software licences use allocated stock',async()=>{
 const id=await s.create(details({name:'Synthesizer',kind:'equipment',unit:'',code:'SYN'}),'0');
 const r=await s.get(id);
 await s.cmd('resource.assign',{resourceId:id,expectedRevision:r.revision,toProjectId:s.a,reason:'Studio session',links:[]});
 const moved=await s.get(id);assert.equal(moved.data.projectId,null);assert.equal(assetPlacement(moved),s.a);
 assert.equal(inventoryItems(s.book,(await s.store.current()).entities,s.a).filter(e=>e.type==='resource'&&e.id===id).length,1);
 await assert.rejects(s.cmd('resource.save',{id,expectedRevision:moved.revision,data:{...moved.data,placementId:s.b}}));
 const software=await s.create(details({name:'Audio software licences',code:'LIC',kind:'software',unit:'licences'}),'3');
 await s.transfer(software,null,s.a,'2');
 const entities=(await s.store.current()).entities;
 assert.equal(balance(entities,software).physical,'3');assert.equal(inventoryQuantity(s.book,entities,software,s.a).physical,'2');
});
test('old unlocated stock keeps its original owner placement and gains explicit locations on new transactions',async()=>{
 const id=randomUUID(),data=details({projectId:s.a,name:'Varnish',unit:'ml'});delete data.placementId;
 await s.cmd('resource.save',{id,expectedRevision:null,data});
 await s.cmd('stock.move',{resourceId:id,expectedRevision:1,delta:'12',reason:'Existing opening',links:[]});
 const original=(await s.store.current()).entities;
 // Old format movements omit a location. Pure projections preserve their meaning.
 const legacy=structuredClone(original);delete legacy.find(e=>e.type==='movement'&&e.data.resourceId===id).data.projectId;
 assert.deepEqual(balance(original,id),balance(legacy,id));
 assert.equal(inventoryQuantity(s.book,legacy,id,s.a).physical,'12');
 await s.transfer(id,s.a,s.b,'4');
 const entities=(await s.store.current()).entities;
 assert.equal(inventoryQuantity(s.book,entities,id,s.a).physical,'8');assert.equal(inventoryQuantity(s.book,entities,id,s.b).physical,'4');
});
test('adding a project to the workspace writes no inventory transactions and leaves central stock central',async()=>{
 const id=await s.create(details({name:'Posters',unit:'posters'}),'1000'),before=await s.store.current();
 const added=await s.project('Print shop');
 const after=await s.store.current();
 assert.deepEqual(after,before,'Creating a project must not write inventory transactions');
 assert.equal(balance(after.entities,id).physical,'1000');
 assert.equal(inventoryQuantity(s.book,after.entities,id,null,false).physical,'1000');
 for(const projectId of [s.a,s.b,added.projectId]){
  assert.equal(inventoryQuantity(s.book,after.entities,id,projectId).physical,'0');
  assert.equal(inventoryItems(s.book,after.entities,projectId).filter(e=>e.type==='resource'&&e.id===id).length,0);
 }
 assert.ok((await s.queries().run('inventory','places',{workspaceId:s.book.id})).places.some(place=>place.id===added.projectId&&place.title==='Print shop'));
});
test('stock at a project that was deleted stays readable and can be transferred out, and nothing new goes there',async()=>{
 const gone=await s.project('Closed bench'),id=await s.create(details({name:'Flux',unit:'g'}),'10');
 await s.transfer(id,null,gone.projectId,'6');
 const equipment=await s.create(details({name:'Microscope',kind:'equipment',unit:'',code:'MIC'}),'0');
 await s.cmd('resource.assign',{resourceId:equipment,expectedRevision:(await s.get(equipment)).revision,toProjectId:gone.projectId,reason:'Bench work',links:[]});
 assert.equal((await result(await s.owner('/api/projects/'+gone.projectId+'/storage/delete',{id:randomUUID(),expectedRoot:gone.root}))).complete,true);
 assert.equal((await s.queries().run('inventory','places',{workspaceId:s.book.id})).places.some(place=>place.id===gone.projectId),false);
 // The store stays readable: the place is named as removed, its stock still counted.
 const page=await s.queries().run('inventory','page',{workspaceId:s.book.id,type:'resource',scopeIds:null,limit:25}),item=page.items.find(row=>row.key===id);
 assert.deepEqual(Object.fromEntries(item.holdings.map(row=>[row.projectId??'central',[row.physical,row.label]])),{central:['4','Shared workshop / Central stock'],[gone.projectId]:['6','Removed location']});
 assert.equal(balance((await s.store.current()).entities,id).physical,'10');
 // Nothing new is placed there; its stock can leave.
 await assert.rejects(s.cmd('stock.move',{resourceId:id,expectedRevision:(await s.get(id)).revision,projectId:gone.projectId,delta:'1',reason:'Late delivery',links:[]}),{code:'MODULE_REFERENCE'});
 await assert.rejects(s.transfer(id,null,gone.projectId,'1'),{code:'MODULE_REFERENCE'});
 await assert.rejects(s.transfer(id,gone.projectId,s.a,'7'),{code:'STOCK_UNAVAILABLE'});
 await s.transfer(id,gone.projectId,s.a,'6');
 const entities=(await s.store.current()).entities;
 assert.equal(inventoryQuantity(s.book,entities,id,gone.projectId).physical,'0');assert.equal(inventoryQuantity(s.book,entities,id,s.a).physical,'6');
 // An item kept there can still be edited while its place is unchanged, and moved to a project.
 const kept=await s.get(equipment);
 await s.cmd('resource.save',{id:equipment,expectedRevision:kept.revision,data:{...kept.data,location:'Cabinet 4'}});
 await s.cmd('resource.assign',{resourceId:equipment,expectedRevision:(await s.get(equipment)).revision,toProjectId:s.b,reason:'Bench closed',links:[]});
 assert.equal(assetPlacement(await s.get(equipment)),s.b);
});

test('workspace inventory can be created and received without any projects or lab books',async t=>{
 const directory=await mkdtemp(path.join(work,'inventory-central-')),book=createNotebook('Independent artist'),{workspace:ws,vault}=await encryptedFixture(directory,book);
 t.after(async()=>{await s.provider.closeWorkspace(ws.root);await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const store=workspaceModules(ws),id=randomUUID();
 await store.execute({workspaceId:book.id,commandId:randomUUID(),action:'resource.create',payload:{id,data:details({name:'Strings',unit:'sets'}),openingStock:{quantity:'12',projectId:null}}});
 // A current workspace reads inventory through its reader, not as one module document.
 const [stock]=(await new InventoryReader(ws).stock({workspaceId:book.id,ids:[id]})).items,central=stock.locations.find(location=>location.projectId===null);
 assert.deepEqual({physical:central.physical,reserved:central.reserved,available:central.available},{physical:'12',reserved:'0',available:'12'});assert.equal(stock.locations.length,1);
 assert.deepEqual((await new ProjectModuleQueries(ws,book.id).run('inventory','places',{workspaceId:book.id})).places,[]);
 const saved=(await ws.read()).book;assert.equal(saved.projects.length,0);assert.equal(saved.notebooks.length,0);assert.equal(saved.entries.length,0);
});
