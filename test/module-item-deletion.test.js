import './postgres-fixture.js';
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
import {clearVault} from '../src/encryption.js';
import {createNotebook} from '../src/model.js';
import {startServer} from '../src/server.js';
import {TestDeviceStore} from './device-fixture.js';
import {workspaceModules} from '../src/modules/index.js';
import {ProjectModuleQueries} from '../src/project-module-queries.js';
import {ProjectModuleReader} from '../src/project-module-reader.js';
import {CATALOGUE_EXTENSION_FEATURES} from '../src/catalogue-extensions.js';
import {catalogueFormat,catalogueRequiresExtension} from '../src/catalogue-format.js';

// Deleting module items entered by mistake, in the workspace inventory: an item
// goes with its own stock history in one command, and anything that still uses
// it keeps it. Projects are created the way the app creates them.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.local','probes','work');
const item=(overrides={})=>({projectId:null,placementId:null,name:'Solder wire',code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'g',capacity:1,status:'available',links:[],...overrides});
const supplier=(overrides={})=>({name:'Parts shop',website:'https://parts.example',country:'Norway',currency:'NOK',pricesIncludeVat:true,notes:'',links:[],...overrides});
const line=(resourceId,quantity,unitPrice)=>({id:randomUUID(),resourceId,partNumber:'',quantity,unitPrice,received:'0'});
const purchase=(supplierId,lines)=>({supplierId,orderNumber:'',invoiceNumber:'',orderDate:'2026-12-01',currency:'NOK',pricesIncludeVat:true,vatRate:'25',lines,charges:[],status:'ordered',cancelled:false,notes:'',links:[]});
async function result(response,status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}
let s;
test.before(async()=>{
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'module-item-deletion-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider);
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
 const entities=async()=>(await store.current()).entities;
 const get=async id=>(await entities()).find(e=>e.id===id);
 const create=async(data=item(),quantity='0',projectId=null)=>{const id=randomUUID();await cmd('resource.create',{id,data,openingStock:{quantity,projectId}});return id;};
 const save=async(action,data,id=randomUUID())=>{await cmd(action,{id,expectedRevision:(await get(id))?.revision??null,data});return id;};
 const remove=async(id,commandId=randomUUID())=>{const entity=await get(id);return cmd('item.delete',{id,type:entity.type,expectedRevision:entity.revision},commandId);};
 const queries=()=>new ProjectModuleQueries(ws,book.id),reader=()=>new ProjectModuleReader(ws,book.id);
 const stock=async id=>Object.fromEntries((await queries().run('inventory','stock',{workspaceId:book.id,ids:[id],scopeIds:null})).items[0].locations.map(row=>[row.projectId??'central',[Number(row.physical),Number(row.reserved)]]));
 const extended=()=>ws.catalogue(async catalogue=>catalogueRequiresExtension(await catalogueFormat(catalogue.db),'moduleItemRemovals'));
 const audit=()=>ws.catalogue(catalogue=>store.verifyCatalogue(catalogue,book.id));
 s={owner,studio,directory,provider,detach,vault,app,ws,book,store,cmd,entities,get,create,save,remove,queries,reader,stock,extended,audit,a:studio.projectId,b:field.projectId};
});
test.after(async()=>{if(!s)return;await s.app.close();await s.provider.close();s.detach();await clearVault(s.vault);await rm(s.directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});

test('the first deletion admits the catalogue feature, and an earlier app then refuses the workspace as newer',async()=>{
 const id=await s.create(item({name:'Typo item'}));
 assert.equal(await s.extended(),false,'creating and changing items needs no deletion feature');
 const deleted=await s.remove(id);
 assert.deepEqual([deleted.entities,deleted.changedIds,deleted.removedIds,deleted.replayed],[[],[],[id],false]);
 assert.equal(await s.extended(),true);
 const index=CATALOGUE_EXTENSION_FEATURES.indexOf('moduleItemRemovals');assert.ok(index>=0);
 CATALOGUE_EXTENSION_FEATURES.splice(index,1);
 try{await assert.rejects(s.ws.catalogue(catalogue=>catalogueFormat(catalogue.db)),{code:'CATALOGUE_NEWER'});}
 finally{CATALOGUE_EXTENSION_FEATURES.splice(index,0,'moduleItemRemovals');}
 await s.audit();
});

test('a deleted item cannot be read, saved, deleted again or created again under its id; its replay answers the same',async()=>{
 const id=await s.create(item({name:'Wrong entry'})),entity=await s.get(id),commandId=randomUUID();
 const first=await s.cmd('item.delete',{id,type:'resource',expectedRevision:entity.revision},commandId);
 assert.equal(await s.get(id),undefined);
 await assert.rejects(s.reader().selected({workspaceId:s.book.id,id}),{code:'NOT_FOUND'});
 const replay=await s.cmd('item.delete',{id,type:'resource',expectedRevision:entity.revision},commandId);
 assert.equal(replay.replayed,true);assert.deepEqual([replay.entities,replay.removedIds,replay.revisions],[[],first.removedIds,first.revisions]);
 await assert.rejects(s.cmd('item.delete',{id,type:'resource',expectedRevision:entity.revision}),{code:'MODULE_CHANGED'});
 await assert.rejects(s.cmd('resource.save',{id,expectedRevision:entity.revision,data:entity.data}),{code:'MODULE_CHANGED'});
 // A client that never saw the deletion cannot bring the item back with its id: identities are never reused.
 await assert.rejects(s.cmd('resource.save',{id,expectedRevision:null,data:entity.data}),{code:'MODULE_CHANGED'});
 assert.equal(await s.get(id),undefined);
 await s.audit();
});

test('a stock item goes with its movements, transfers and finished reservations; other stock is unchanged',async()=>{
 const id=await s.create(item({name:'Flux paste'}),'20'),other=await s.create(item({name:'Desolder braid',unit:'m'}),'7',s.a);
 let r=await s.get(id);
 await s.cmd('stock.transfer',{resourceId:id,expectedRevision:r.revision,fromProjectId:null,toProjectId:s.a,quantity:'5',reason:'Bench',links:[]});
 r=await s.get(id);await s.cmd('stock.move',{resourceId:id,expectedRevision:r.revision,projectId:s.a,delta:'-2',reason:'Used',links:[]});
 r=await s.get(id);await s.cmd('stock.reserve',{resourceId:id,expectedRevision:r.revision,projectId:null,quantity:'3',reason:'Next build',links:[]});
 const reservation=(await s.entities()).find(e=>e.type==='reservation'&&e.data.resourceId===id);
 // Reserved stock keeps the item until the reservation is settled.
 await assert.rejects(s.remove(id),{code:'MODULE_ITEM_IN_USE'});
 await s.cmd('stock.resolve',{id:reservation.id,expectedRevision:reservation.revision,decision:'release'});
 const history=(await s.entities()).filter(e=>['movement','reservation','stock-transfer'].includes(e.type)&&e.data.resourceId===id).map(e=>e.id).sort();
 assert.equal(history.length,4,'opening stock, use, transfer and the released reservation');
 // History is never deleted on its own.
 const movement=(await s.entities()).find(e=>e.type==='movement'&&e.data.resourceId===id);
 await assert.rejects(s.cmd('item.delete',{id:movement.id,type:'movement',expectedRevision:movement.revision}),{code:'MODULE_ITEM_HISTORY'});
 const before=await s.stock(other),deleted=await s.remove(id);
 assert.deepEqual([...deleted.removedIds].sort(),[...history,id].sort());
 assert.equal((await s.entities()).some(e=>e.id===id||e.data.resourceId===id),false);
 assert.deepEqual(await s.stock(other),before);assert.deepEqual(before,{[s.a]:[7,0],central:[0,0]},'the stock read also lists the item\u2019s own location');
 const page=await s.reader().list({workspaceId:s.book.id,moduleId:'resources',type:'resource',query:'',limit:25});
 assert.equal(page.items.some(value=>value.id===id),false);assert.ok(page.items.some(value=>value.id===other));
 const movements=await s.reader().list({workspaceId:s.book.id,type:'movement',query:'',limit:25});
 assert.equal(movements.items.some(value=>value.openId===id),false);
 await s.audit();
});

test('an individual item goes with its placement history',async()=>{
 const id=await s.create(item({name:'Bench oscilloscope',kind:'equipment',unit:''}));
 const r=await s.get(id);await s.cmd('resource.assign',{resourceId:id,expectedRevision:r.revision,toProjectId:s.b,reason:'Lent',links:[]});
 const deleted=await s.remove(id);assert.equal(deleted.removedIds.length,2);
 assert.equal((await s.entities()).some(e=>e.type==='asset-transfer'&&e.data.resourceId===id),false);
 await s.audit();
});

test('what still uses an item keeps it: categories, suppliers, purchase lines and links',async()=>{
 const category=await s.save('category.save',{name:'Chemicals',description:'',fields:[],archived:false}),categoryRevision=(await s.get(category)).revision;
 const id=await s.create(item({name:'Isopropanol',unit:'ml',categoryId:category,schemaRevision:categoryRevision}),'500');
 await assert.rejects(s.remove(category),{code:'MODULE_ITEM_IN_USE'},'a category stays while items use it');
 // Another item linking to this one keeps it.
 const linker=await s.create(item({name:'Cleaning kit',kind:'object',unit:'',links:[{workspaceId:s.book.id,type:'resource',id}]}));
 await assert.rejects(s.remove(id),{code:'MODULE_ITEM_IN_USE'});
 await s.remove(linker);
 // A purchase line keeps the item, and the purchase keeps its supplier.
 const shop=await s.save('supplier.save',supplier()),order=await s.save('purchase.save',purchase(shop,[line(id,'2','10')]));
 await assert.rejects(s.remove(id),{code:'MODULE_ITEM_IN_USE'});
 await assert.rejects(s.remove(shop),{code:'MODULE_ITEM_IN_USE'});
 // A purchase that received nothing can be deleted; then its supplier and item can go.
 await s.remove(order);await s.remove(shop);await s.remove(id);await s.remove(category);
 assert.equal((await s.entities()).some(e=>[category,id,shop,order].includes(e.id)),false);
 await s.audit();
});

test('a purchase that received stock stays, and so do its item and supplier',async()=>{
 const id=await s.create(item({name:'Solder wire 0.5'})),shop=await s.save('supplier.save',supplier({name:'Wire shop'}));
 const ordered=line(id,'4','3'),order=await s.save('purchase.save',purchase(shop,[ordered]));
 await s.cmd('purchase.receive',{id:order,expectedRevision:(await s.get(order)).revision,lineId:ordered.id,quantity:'4',projectId:null,reason:'Delivered'});
 await assert.rejects(s.remove(order),{code:'MODULE_ITEM_IN_USE'});
 await assert.rejects(s.remove(id),{code:'MODULE_ITEM_IN_USE'});
 await assert.rejects(s.remove(shop),{code:'MODULE_ITEM_IN_USE'});
 assert.deepEqual(await s.stock(id),{central:[4,0]});
});

test('a deletion of an outdated revision is refused and changes nothing',async()=>{
 const id=await s.create(item({name:'Heat sink'}),'3'),r=await s.get(id);
 await s.cmd('stock.move',{resourceId:id,expectedRevision:r.revision,projectId:null,delta:'1',reason:'Found one',links:[]});
 await assert.rejects(s.cmd('item.delete',{id,type:'resource',expectedRevision:r.revision}),{code:'MODULE_CHANGED'});
 await assert.rejects(s.cmd('item.delete',{id,type:'category',expectedRevision:(await s.get(id)).revision}),{code:'MODULE_INVALID'},'the type must be the item\'s own');
 assert.deepEqual(await s.stock(id),{central:[4,0]});
 await s.remove(id);await s.audit();
});

// A project keeps its own inventory, stored per tool; deleting there goes through the same route the app uses.
test('an item in a project\u2019s own inventory is deleted with its stock history',async()=>{
 const base='/api/projects/'+s.studio.projectId+'/modules/',workspaceId=s.studio.namespaceId,id=randomUUID();
 const run=async(action,payload)=>result(await s.owner(base+'command',{workspaceId,commandId:randomUUID(),action,payload}));
 const read=async()=>(await result(await s.owner(base+'item',{workspaceId,id}))).entity;
 const category=randomUUID(),fields=[{key:'maker',label:'Maker',type:'text',unit:'',required:false,choices:[]}];
 await run('category.save',{id:category,expectedRevision:null,data:{name:'Parts',description:'',fields,archived:false}});
 await run('resource.create',{id,data:item({name:'Project resistor',categoryId:category,schemaRevision:1,fieldSchema:fields,values:{maker:'Acme'}}),openingStock:{quantity:'5',projectId:null}});
 await run('resource.save',{id,expectedRevision:(await read()).revision,data:{...(await read()).data,description:'Bought as part 1'}});
 await run('stock.move',{resourceId:id,expectedRevision:(await read()).revision,projectId:null,delta:'10',reason:'Received',links:[]});
 const deleted=await run('item.delete',{id,type:'resource',expectedRevision:(await read()).revision});
 assert.ok(deleted.removedIds.includes(id));
 const left=await result(await s.owner(base+'items',{workspaceId,moduleId:'resources',type:'movement',query:'',limit:25}));
 assert.equal(left.items.length,0,'its movements go with it');
});
