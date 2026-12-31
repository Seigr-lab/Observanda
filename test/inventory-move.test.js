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
import {CATALOGUE_EXTENSION_FEATURES} from '../src/catalogue-extensions.js';
import {catalogueFormat,catalogueRequiresExtension} from '../src/catalogue-format.js';

// Moving inventory items to where they belong: to another place of the same
// inventory, and from a lab book's own inventory (kept from before the workspace
// had one) into the workspace inventory, with everything they carry. Projects
// and lab books are created the way the app creates them.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.local','probes','work');
const item=(overrides={})=>({projectId:null,placementId:null,name:'Solder wire',code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'g',capacity:1,status:'available',links:[],...overrides});
const supplier=(overrides={})=>({name:'Parts shop',website:'https://parts.example',country:'Norway',currency:'NOK',pricesIncludeVat:true,notes:'',links:[],...overrides});
const line=(resourceId,quantity,unitPrice)=>({id:randomUUID(),resourceId,partNumber:'',quantity,unitPrice,received:'0'});
const purchase=(supplierId,lines)=>({supplierId,orderNumber:'PO-7',invoiceNumber:'',orderDate:'2026-12-01',currency:'NOK',pricesIncludeVat:true,vatRate:'25',lines,charges:[],status:'ordered',cancelled:false,notes:'',links:[]});
const field=(key,label,extra={})=>({key,label,type:'text',unit:'',required:false,choices:[],...extra});
async function result(response,status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}
let s;
test.before(async()=>{
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'inventory-move-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider);
 const device=new TestDeviceStore({file:path.join(directory,'device.key')}),access=await createWorkspaceAccess('','',device),vault=takeCreatedVault(access),root=path.join(directory,'Shared workshop');
 await initializeLocation(root,createNotebook('Shared workshop'),access,vault);
 const app=await startServer({root,port:0,headless:true,deviceStore:device});
 const opened=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});assert.equal(opened.status,200);
 const session=opened.headers.get('x-observanda-session').split(';')[0],contextId=(await result(await fetch(app.origin+'/api/storage',{headers:{'X-Observanda-Session':session}}))).contextId;
 const call=(route,data={})=>fetch(app.origin+route,{signal:AbortSignal.timeout(45000),method:'POST',headers:{Origin:app.origin,'X-Observanda-Session':session,'Content-Type':'application/json','X-Observanda-Workspace':contextId,'X-Observanda-Wait':'1'},body:JSON.stringify(data)});
 const project=async title=>(await result(await call('/api/projects/create',{id:randomUUID(),username:'',password:'',project:{id:randomUUID(),title,description:'',share:false,logoId:null}}))).project;
 const studio=await project('Studio'),field=await project('Field work');
 const book=(await result(await call('/api/projects/'+studio.projectId+'/lab-books/create',{id:randomUUID(),username:'',password:'',book:{id:randomUUID(),projectId:studio.projectId,title:'Coil measurements'}}))).book;
 const ws=new Workspace(root,vault),root_=(await ws.outline()).metadata,store=workspaceModules(ws);
 // The workspace inventory and the lab book's own inventory, each through its own routes.
 const own='/api/projects/'+studio.projectId+'/lab-books/'+book.labBookId;
 const inventories={root:{route:'/api',id:root_.id},book:{route:own,id:book.namespaceId}};
 const cmd=async(where,action,payload)=>(await result(await call(inventories[where].route+'/modules/command',{workspaceId:inventories[where].id,commandId:randomUUID(),action,payload})));
 const get=async(where,id)=>{const response=await call(inventories[where].route+'/modules/item',{workspaceId:inventories[where].id,id});return response.status===404?undefined:(await result(response)).entity;};
 const create=async(where,data=item(),quantity='0',projectId=null)=>{const id=randomUUID();await cmd(where,'resource.create',{id,data,openingStock:{quantity,projectId}});return id;};
 const save=async(where,action,data,id=randomUUID())=>{await cmd(where,action,{id,expectedRevision:(await get(where,id))?.revision??null,data});return id;};
 const stock=async(where,id)=>Object.fromEntries((await result(await call(inventories[where].route+'/modules/inventory/stock',{workspaceId:inventories[where].id,ids:[id],scopeIds:null}))).items[0].locations.filter(row=>Number(row.physical)!==0).map(row=>[row.projectId??'central',[Number(row.physical),Number(row.reserved)]]));
 const ledger=async(where,id)=>(await result(await call(inventories[where].route+'/modules/inventory/ledger',{workspaceId:inventories[where].id,resourceId:id,kind:'movements',cursor:null,limit:25}))).items;
 // Every move is sent to the workspace inventory, which reaches the source and the destination.
 const move=(body,status=200)=>call('/api/modules/inventory/move',{workspaceId:root_.id,commandId:randomUUID(),sourceId:root_.id,destinationId:root_.id,toProjectId:null,reason:'Entered in the wrong place',...body}).then(response=>result(response,status));
 const entities=async()=>(await store.current()).entities;
 const extended=()=>ws.catalogue(async catalogue=>catalogueRequiresExtension(await catalogueFormat(catalogue.db),'inventoryMoves'));
 const audit=()=>ws.catalogue(catalogue=>store.verifyCatalogue(catalogue,root_.id));
 s={directory,provider,detach,vault,app,call,ws,root:root_,book,inventories,cmd,get,create,save,stock,ledger,move,entities,extended,audit,a:studio.projectId,b:field.projectId};
});
test.after(async()=>{if(!s)return;await s.app.close();await s.provider.close();s.detach();await clearVault(s.vault);await rm(s.directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});

test('within one inventory an item moves wholly to the chosen place, and the same move sent again changes nothing',async()=>{
 const id=await s.create('root',item({name:'Flux paste'}),'20');
 let r=await s.get('root',id);
 await s.cmd('root','stock.transfer',{resourceId:id,expectedRevision:r.revision,fromProjectId:null,toProjectId:s.a,quantity:'5',reason:'Bench',links:[]});
 const commandId=randomUUID(),body={commandId,ids:[id],toProjectId:s.b};
 const moved=await s.move(body);
 assert.deepEqual([moved.complete,moved.moved],[true,[{sourceId:id,id}]]);
 assert.deepEqual(await s.stock('root',id),{[s.b]:[20,0]},'all its stock is at the chosen place');
 r=await s.get('root',id);assert.equal(r.data.projectId,s.b,'the place becomes the item\u2019s owner location');
 // The history keeps where each entry happened: the opening stock, the first transfer and one transfer from each place.
 const history=await s.ledger('root',id);assert.equal(history.length,4);
 assert.deepEqual(history.filter(e=>e.type==='stock-transfer').map(e=>[e.data.fromProjectId,e.data.toProjectId,Number(e.data.quantity)]).sort(),[[null,s.a,5],[null,s.b,15],[s.a,s.b,5]].sort());
 const again=await s.move(body);assert.deepEqual(again.moved,moved.moved);
 assert.equal((await s.ledger('root',id)).length,4);assert.equal((await s.get('root',id)).revision,r.revision);
 // Opening stock still counts at the owner location when it names no place: the item stays whole.
 assert.deepEqual(await s.stock('root',id),{[s.b]:[20,0]});
 await s.audit();
});

test('an individual item moves with a placement change, and a changed owner location relocates a saved item',async()=>{
 const id=await s.create('root',item({name:'Bench oscilloscope',kind:'equipment',unit:''}));
 await s.move({ids:[id],toProjectId:s.a});
 let r=await s.get('root',id);assert.deepEqual([r.data.projectId,r.data.placementId],[s.a,s.a]);
 assert.deepEqual((await s.entities()).filter(e=>e.type==='asset-transfer'&&e.data.resourceId===id).map(e=>[e.data.fromProjectId,e.data.toProjectId]),[[null,s.a]]);
 // The command a form uses when its owner location changes on save.
 const material=await s.create('root',item({name:'Copper tape',unit:'m'}),'3',s.a);
 r=await s.get('root',material);
 await s.cmd('root','resource.relocate',{resourceId:material,expectedRevision:r.revision,toProjectId:null,reason:'Owner location changed'});
 r=await s.get('root',material);assert.equal(r.data.projectId,null);assert.deepEqual(await s.stock('root',material),{central:[3,0]});
 await s.audit();
});

test('reserved stock keeps an item where it is, and nothing changes',async()=>{
 const id=await s.create('root',item({name:'Isopropanol',unit:'ml'}),'500');
 let r=await s.get('root',id);
 await s.cmd('root','stock.reserve',{resourceId:id,expectedRevision:r.revision,projectId:null,quantity:'50',reason:'Next build',links:[]});
 r=await s.get('root',id);
 assert.equal((await s.move({ids:[id],toProjectId:s.a},409)).code,'INVENTORY_MOVE_RESERVED');
 assert.deepEqual([(await s.get('root',id)).revision,await s.stock('root',id)],[r.revision,{central:[500,50]}]);
});

test('from a lab book\u2019s own inventory, items arrive with their details, category, history dates, purchase and supplier, and leave nothing behind',async()=>{
 assert.ok(CATALOGUE_EXTENSION_FEATURES.includes('inventoryMoves'));
 // The source: a category with a field, an item with its value, stock used and a received purchase.
 const category=await s.save('book','category.save',{name:'Chemicals',description:'',fields:[field('purity','Purity')],archived:false});
 const categoryRevision=(await s.get('book',category)).revision;
 const id=await s.create('book',item({name:'Ethanol',unit:'ml',code:'ETH',categoryId:category,schemaRevision:categoryRevision,fieldSchema:[field('purity','Purity')],values:{purity:'96 %'}}),'250');
 let r=await s.get('book',id);
 await s.cmd('book','stock.move',{resourceId:id,expectedRevision:r.revision,projectId:null,delta:'-40',reason:'Cleaned the coil',links:[]});
 const shop=await s.save('book','supplier.save',supplier({name:'Lab supply'})),ordered=line(id,'500','0.2'),order=await s.save('book','purchase.save',purchase(shop,[ordered]));
 await s.cmd('book','purchase.receive',{id:order,expectedRevision:(await s.get('book',order)).revision,lineId:ordered.id,quantity:'500',projectId:null,reason:'Delivered'});
 const sourceHistory=await s.ledger('book',id);assert.equal(sourceHistory.length,3);
 // The workspace already has a supplier of that name and a category of that name without the field.
 const known=await s.save('root','supplier.save',supplier({name:'Lab Supply'}));
 const existing=await s.save('root','category.save',{name:'chemicals',description:'',fields:[field('hazard','Hazard')],archived:false});
 // The plan says what moves along.
 const plan=await result(await s.call('/api/modules/inventory/move/plan',{workspaceId:s.root.id,sourceId:s.book.namespaceId,ids:[id]}));
 assert.equal(JSON.stringify(plan).includes(order),true,'the purchase moves with its item');
 // The lab book's own inventory is listed for its project.
 const sources=await result(await s.call('/api/modules/inventory/move/sources',{workspaceId:s.root.id,projectId:s.a}));
 assert.deepEqual(sources.stores.map(store=>[store.sourceId,store.items]),[[s.book.namespaceId,1]]);
 const commandId=randomUUID(),body={commandId,sourceId:s.book.namespaceId,destinationId:s.root.id,ids:[id],toProjectId:s.a};
 const moved=await s.move(body);
 assert.deepEqual([moved.complete,moved.moved,moved.purchases],[true,[{sourceId:id,id}],[{sourceId:order,id:order}]],'free ids are kept');
 // At the destination: the item, in the category of the same name, which gained the field.
 const arrived=await s.get('root',id),joined=await s.get('root',existing);
 assert.deepEqual([arrived.data.name,arrived.data.code,arrived.data.categoryId,arrived.data.values,arrived.data.projectId],['Ethanol','ETH',existing,{purity:'96 %'},s.a]);
 assert.deepEqual(joined.data.fields.map(value=>value.key),['hazard','purity']);assert.equal(arrived.data.schemaRevision,joined.revision);
 assert.deepEqual(arrived.data.fieldSchema,joined.data.fields);
 // Each history entry keeps the time it happened; the stock is whole at the chosen place.
 const history=await s.ledger('root',id),original=new Set(sourceHistory.map(e=>e.createdAt));
 assert.equal(history.filter(e=>e.type==='movement').length,3);
 for(const e of history.filter(e=>e.type==='movement'))assert.ok(original.has(e.data.occurredAt),'a moved entry keeps its original date');
 assert.deepEqual(await s.stock('root',id),{[s.a]:[710,0]});
 // The purchase keeps its lines and receipt and names the supplier that was already there.
 const bought=await s.get('root',order);
 assert.deepEqual([bought.data.supplierId,bought.data.lines.map(value=>[value.id,value.resourceId,Number(value.received)])],[known,[[ordered.id,id,500]]]);
 assert.equal(history.find(e=>e.data.receipt)?.data.receipt.purchaseId,order);
 assert.equal((await s.entities()).filter(e=>e.type==='supplier'&&e.data.name.toLowerCase()==='lab supply').length,1);
 // The source keeps nothing of them, but its category and supplier stay there.
 assert.equal(await s.get('book',id),undefined);assert.equal(await s.get('book',order),undefined);
 assert.ok(await s.get('book',category));assert.ok(await s.get('book',shop));
 assert.equal(await s.extended(),true,'moved history admits the catalogue feature');
 // Sending the move again finds it complete.
 const again=await s.move(body);assert.deepEqual([again.complete,again.replayed],[true,true]);
 assert.equal((await s.ledger('root',id)).length,history.length);
 await s.audit();
});

test('an item whose id is taken at the destination arrives under a new id, with its stock',async()=>{
 const id=randomUUID();
 await s.cmd('book','resource.create',{id,data:item({name:'Cable ties',kind:'object',unit:''}),openingStock:{quantity:'0',projectId:null}});
 await s.cmd('root','resource.create',{id,data:item({name:'Workspace cable ties',unit:'pcs'}),openingStock:{quantity:'7',projectId:null}});
 const moved=await s.move({sourceId:s.book.namespaceId,destinationId:s.root.id,ids:[id],toProjectId:null});
 const [{id:arrived}]=moved.moved;assert.notEqual(arrived,id);
 assert.deepEqual([(await s.get('root',arrived)).data.name,(await s.get('root',id)).data.name],['Cable ties','Workspace cable ties']);
 assert.equal(await s.get('book',id),undefined);
 await s.audit();
});

test('a move is refused, and changes nothing, while an item of its purchase is left out or something else uses it',async()=>{
 const first=await s.create('book',item({name:'Resistor'}),'0'),second=await s.create('book',item({name:'Capacitor'}),'0');
 const shop=await s.save('book','supplier.save',supplier({name:'Component shop'})),order=await s.save('book','purchase.save',purchase(shop,[line(first,'10','1'),line(second,'10','1')]));
 const before=(await s.entities()).length;
 const refused=await s.move({sourceId:s.book.namespaceId,destinationId:s.root.id,ids:[first],toProjectId:null},409);
 assert.equal(refused.code,'INVENTORY_MOVE_PURCHASE_ITEMS');
 // Another item linking to one in the source keeps it there.
 const linker=await s.create('book',item({name:'Kit',kind:'object',unit:'',links:[{workspaceId:s.book.namespaceId,type:'resource',id:first}]}));
 assert.equal((await s.move({sourceId:s.book.namespaceId,destinationId:s.root.id,ids:[first,second],toProjectId:null},409)).code,'INVENTORY_MOVE_IN_USE');
 assert.equal((await s.entities()).length,before,'the destination is unchanged');
 assert.ok(await s.get('book',first));assert.ok(await s.get('book',order));assert.ok(await s.get('book',linker));
 // Moving the linking item too moves them together, with the link pointing at the moved item.
 const moved=await s.move({sourceId:s.book.namespaceId,destinationId:s.root.id,ids:[first,second,linker],toProjectId:null});
 assert.equal(moved.moved.length,3);
 const kit=await s.get('root',moved.moved.find(value=>value.sourceId===linker).id);
 assert.deepEqual(kit.data.links,[{workspaceId:s.root.id,type:'resource',id:moved.moved.find(value=>value.sourceId===first).id}]);
 await s.audit();
});

test('the places offered for a move are the destination inventory\u2019s central stock and every one of its projects',async()=>{
 const places=await result(await s.call('/api/modules/inventory/move/places',{workspaceId:s.root.id,destinationId:s.root.id}));
 assert.equal(places.destinationId,s.root.id);
 assert.deepEqual(places.places.map(place=>place.id).sort(),[s.a,s.b].sort());
});
