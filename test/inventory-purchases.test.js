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
import {validatePurchase,validateSupplier} from '../src/modules/purchases.js';
import {purchaseStatus,purchaseTotals} from '../src/web/modules/purchase-model.js';
import {divide,multiply} from '../src/web/modules/quantities.js';

// Suppliers and purchases in the workspace inventory: what was bought where, at
// what price, and the stock each received line added. Projects are created the
// way the app creates them, each in its own storage, listed in the project registry.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.local','probes','work');
const item=(overrides={})=>({projectId:null,placementId:null,name:'Solder wire',code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'g',capacity:1,status:'available',links:[],...overrides});
const supplier=(overrides={})=>({name:'Parts shop',website:'https://parts.example',country:'Norway',currency:'NOK',pricesIncludeVat:true,notes:'',links:[],...overrides});
const line=(resourceId,quantity,unitPrice,overrides={})=>({id:randomUUID(),resourceId,partNumber:'',quantity,unitPrice,received:'0',...overrides});
const purchase=(supplierId,lines,overrides={})=>({supplierId,orderNumber:'',invoiceNumber:'',orderDate:'2026-12-01',currency:'NOK',pricesIncludeVat:true,vatRate:'25',lines,charges:[],status:'ordered',cancelled:false,notes:'',links:[],...overrides});
async function result(response,status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}
let s;
test.before(async()=>{
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'inventory-purchases-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider);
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
 const create=async(data=item(),quantity='0',projectId=null)=>{const id=randomUUID();await cmd('resource.create',{id,data,openingStock:{quantity,projectId}});return id;};
 const saveSupplier=async(data=supplier(),id=randomUUID())=>{await cmd('supplier.save',{id,expectedRevision:(await get(id))?.revision??null,data});return id;};
 const savePurchase=async(data,id=randomUUID())=>{await cmd('purchase.save',{id,expectedRevision:(await get(id))?.revision??null,data});return id;};
 const receive=async(id,lineId,quantity,projectId=null,commandId=randomUUID())=>cmd('purchase.receive',{id,expectedRevision:(await get(id)).revision,lineId,quantity,projectId,reason:'Delivered'},commandId);
 const queries=()=>new ProjectModuleQueries(ws,book.id),reader=()=>new ProjectModuleReader(ws,book.id);
 const stock=async id=>Object.fromEntries((await queries().run('inventory','stock',{workspaceId:book.id,ids:[id],scopeIds:null})).items[0].locations.map(row=>[row.projectId??'central',Number(row.physical)]));
 const extended=()=>ws.catalogue(async catalogue=>catalogueRequiresExtension(await catalogueFormat(catalogue.db),'inventoryPurchases'));
 s={directory,provider,detach,vault,app,root,ws,book,store,cmd,get,create,saveSupplier,savePurchase,receive,queries,reader,stock,extended,a:studio.projectId,b:field.projectId};
});
test.after(async()=>{if(!s)return;await s.app.close();await s.provider.close();s.detach();await clearVault(s.vault);await rm(s.directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});

test('a workspace without purchases keeps its catalogue until the first supplier, and an earlier app then refuses it as newer',async()=>{
 const id=await s.create(item({name:'Flux'}),'10');
 assert.equal(await s.extended(),false,'items and stock alone do not need the purchases feature');
 const [costs]=(await s.queries().run('inventory','costs',{workspaceId:s.book.id,ids:[id]})).items;
 assert.deepEqual([costs.costs,costs.last,costs.suppliers,costs.purchases],[[],null,[],0]);
 await s.saveSupplier();
 assert.equal(await s.extended(),true);
 // An app that does not know the feature finds an extension it cannot read.
 const index=CATALOGUE_EXTENSION_FEATURES.indexOf('inventoryPurchases');assert.ok(index>=0);
 CATALOGUE_EXTENSION_FEATURES.splice(index,1);
 try{await assert.rejects(s.ws.catalogue(catalogue=>catalogueFormat(catalogue.db)),{code:'CATALOGUE_NEWER'});}
 finally{CATALOGUE_EXTENSION_FEATURES.splice(index,0,'inventoryPurchases');}
 assert.equal(await s.extended(),true);
});

test('suppliers and purchases are checked strictly on input',async()=>{
 const id=await s.create(item({name:'Heat shrink'})),supplierId=await s.saveSupplier(supplier({name:'Cable shop'}));
 for(const data of [supplier({currency:'nok'}),supplier({website:'ftp://parts.example'}),supplier({name:''}),{...supplier(),extra:true}])await assert.rejects(s.saveSupplier(data),{code:'MODULE_INVALID'});
 const invalid=[
  purchase(supplierId,[line(id,'10','1',{received:'2'})]),            // received only changes through Receive
  purchase(supplierId,[line(id,'0','1')]),                             // nothing ordered
  purchase(supplierId,[line(id,'1','1.1234567')]),                     // more than six decimals
  purchase(supplierId,[line(id,'1','1')],{vatRate:'101'}),
  purchase(supplierId,[line(id,'1','1')],{currency:'EURO'}),
  purchase(supplierId,[line(id,'1','1')],{status:'received'}),         // the status follows the lines
  purchase(supplierId,[line(id,'1','1')],{charges:[{id:randomUUID(),kind:'freight',label:'',amount:'5'}]}),
  purchase(supplierId,[line(id,'1','1')],{charges:[{id:randomUUID(),kind:'other',label:'',amount:'5'}]}),
  purchase(supplierId,[line(id,'1','1')],{orderDate:'2026-13-01'})
 ];
 for(const data of invalid)await assert.rejects(s.savePurchase(data),{code:'MODULE_INVALID'},JSON.stringify(data));
 await assert.rejects(s.savePurchase(purchase(randomUUID(),[line(id,'1','1')])),{code:'MODULE_REFERENCE'});
 await assert.rejects(s.savePurchase(purchase(supplierId,[line(randomUUID(),'1','1')])),{code:'MODULE_REFERENCE'});
 const one=line(id,'1','1'),twice=purchase(supplierId,[one,{...one}]);await assert.rejects(s.savePurchase(twice),{code:'MODULE_INVALID'});
 // A discount is a negative charge; a purchase with nothing received can be cancelled.
 const pid=await s.savePurchase(purchase(supplierId,[line(id,'4','2.5')],{charges:[{id:randomUUID(),kind:'service',label:'',amount:'-1'}]}));
 const saved=await s.get(pid),totals=purchaseTotals(saved.data);assert.deepEqual(Object.values(totals).map(Number),[10,0,-1,9]);
 await s.savePurchase({...saved.data,cancelled:true,status:'cancelled'},pid);
 assert.equal((await s.get(pid)).data.status,'cancelled');
 await assert.rejects(s.receive(pid,saved.data.lines[0].id,'1'),{code:'MODULE_INVALID'});
});

test('stored suppliers and purchases are read tolerantly, and a newer value survives a save',async()=>{
 const id=await s.create(item({name:'Wire'})),supplierId=await s.saveSupplier(supplier({name:'Newer shop'}));
 const base=purchase(supplierId,[line(id,'5','2')]);
 // Data of a newer version: an extra field, a charge kind and a status this version does not know.
 validatePurchase({...base,arrivalWindow:'weekly',status:'on-hold',charges:[{id:randomUUID(),kind:'freight',label:'',amount:'3',carrier:'post'}]});
 validateSupplier({...supplier(),accountNumber:'A-1'});
 assert.throws(()=>validatePurchase({...base,vatRate:25}),{code:'MODULE_INVALID'},'a malformed known field is damage');
 // A newer version writes them; this version saves the purchase again with them unchanged.
 const commands=s.store.definitions.commands,original=commands['purchase.save'];
 const newer={...base,arrivalWindow:'weekly',charges:[{id:randomUUID(),kind:'freight',label:'',amount:'3'}]},pid=randomUUID();
 commands['purchase.save']=async(tx,p)=>{tx.put('purchase',p.id,p.data);};
 try{await s.cmd('purchase.save',{id:pid,expectedRevision:null,data:newer});}finally{commands['purchase.save']=original;}
 const stored=await s.get(pid);assert.equal(stored.data.arrivalWindow,'weekly');
 await s.savePurchase({...stored.data,orderNumber:'N-7'},pid);
 const resaved=await s.get(pid);assert.deepEqual([resaved.data.orderNumber,resaved.data.arrivalWindow,resaved.data.charges[0].kind],['N-7','weekly','freight']);
 await assert.rejects(s.savePurchase({...resaved.data,arrivalWindow:'daily'},pid),{code:'MODULE_INVALID'},'input never invents a value this version does not know');
 // The line can still be received, and the charge counts in the spending.
 await s.receive(pid,resaved.data.lines[0].id,'5');
 const spent=await s.queries().run('inventory','spending',{workspaceId:s.book.id,supplierId});
 assert.deepEqual(spent.totals.map(row=>[row.currency,Number(row.lines),Number(row.charges),Number(row.total)]),[['NOK',10,3,13]]);
});

test('receiving a line adds its stock in the same change, once, and equipment changes no stock',async()=>{
 const id=await s.create(item({name:'Resin'}),'2'),tool=await s.create(item({name:'Hot air station',kind:'equipment',unit:''}));
 const supplierId=await s.saveSupplier(supplier({name:'Workshop supplies'}));
 const resin=line(id,'10','4'),station=line(tool,'1','900');
 const pid=await s.savePurchase(purchase(supplierId,[resin,station]));
 const commandId=randomUUID(),first=await s.receive(pid,resin.id,'6',s.a,commandId);
 const movement=first.entities.find(e=>e.type==='movement');
 assert.deepEqual([movement.data.delta,movement.data.projectId,movement.data.receipt],['6',s.a,{purchaseId:pid,lineId:resin.id}]);
 assert.deepEqual(movement.data.links,[{workspaceId:s.book.id,type:'purchase',id:pid}]);
 const after=await s.get(pid);assert.deepEqual([after.data.lines[0].received,after.data.status],['6','partly-received']);
 assert.deepEqual(await s.stock(id),{central:2,[s.a]:6});
 // The same command again is applied once.
 const replay=await s.cmd('purchase.receive',{id:pid,expectedRevision:after.revision-1,lineId:resin.id,quantity:'6',projectId:s.a,reason:'Delivered'},commandId);
 assert.equal(replay.replayed,true);assert.deepEqual(await s.stock(id),{central:2,[s.a]:6});assert.equal((await s.get(pid)).revision,after.revision);
 // A stale revision and more than is still open are refused.
 await assert.rejects(s.cmd('purchase.receive',{id:pid,expectedRevision:after.revision-1,lineId:resin.id,quantity:'1',projectId:null,reason:'Delivered'}),{code:'MODULE_CHANGED'});
 await assert.rejects(s.receive(pid,resin.id,'5'),{code:'MODULE_INVALID'});
 await assert.rejects(s.receive(pid,resin.id,'1',randomUUID()),{code:'MODULE_REFERENCE'});
 // Equipment records what was received and changes no stock count.
 const equipment=await s.receive(pid,station.id,'1',s.b);
 assert.deepEqual(equipment.entities.map(e=>e.type),['purchase']);
 assert.equal((await s.get(tool)).revision,1);
 await s.receive(pid,resin.id,'4');
 const done=await s.get(pid);assert.equal(done.data.status,'received');assert.equal(purchaseStatus(done.data),'received');
 assert.deepEqual(await s.stock(id),{central:6,[s.a]:6});
 // A received line cannot be removed, change its item or its received quantity.
 for(const lines of [[done.data.lines[1]],[{...done.data.lines[0],resourceId:tool},done.data.lines[1]],[{...done.data.lines[0],received:'1'},done.data.lines[1]]])
  await assert.rejects(s.savePurchase({...done.data,lines},pid),{code:'MODULE_INVALID'});
 await assert.rejects(s.savePurchase({...done.data,cancelled:true,status:'cancelled'},pid),{code:'MODULE_INVALID'});
});

test('costs come from received lines: last price, average, spending per supplier and month, and stock costs per place',async()=>{
 const id=await s.create(item({name:'Copper tape'})),a=await s.saveSupplier(supplier({name:'Alpha parts'})),b=await s.saveSupplier(supplier({name:'Beta parts',pricesIncludeVat:false}));
 const l1=line(id,'10','2',{partNumber:'A-CT'}),l2=line(id,'10','4',{partNumber:'B-CT'}),l3=line(id,'5','1.5',{partNumber:'B-CT-EU'});
 const p1=await s.savePurchase(purchase(a,[l1],{orderDate:'2026-11-05'}));
 // Prices without VAT count with it: 4 at 25% is 5 a unit, and the shipping 40 is 50.
 const p2=await s.savePurchase(purchase(b,[l2],{orderDate:'2026-12-01',pricesIncludeVat:false,charges:[{id:randomUUID(),kind:'shipping',label:'',amount:'40'}]}));
 const p3=await s.savePurchase(purchase(b,[l3],{orderDate:'2026-12-20',currency:'EUR'}));
 await s.receive(p1,l1.id,'10',s.a);await s.receive(p2,l2.id,'4');await s.receive(p3,l3.id,'5',s.a);
 const [costs]=(await s.queries().run('inventory','costs',{workspaceId:s.book.id,ids:[id],history:10})).items;
 assert.deepEqual(costs.costs.map(row=>[row.currency,Number(row.quantity),Number(row.amount),row.average]),[['EUR',5,7.5,divide('7.5','5')],['NOK',14,40,divide('40','14')]]);
 assert.deepEqual([costs.last.purchaseId,costs.last.unitPrice,costs.last.currency,costs.last.partNumber,costs.last.supplier],[p3,'1.5','EUR','B-CT-EU','Beta parts']);
 assert.deepEqual(costs.suppliers.map(row=>row.title).sort(),['Alpha parts','Beta parts']);assert.equal(costs.purchases,3);
 assert.deepEqual(costs.recent.map(row=>row.purchaseId),[p3,p2,p1]);
 const spending=await s.queries().run('inventory','spending',{workspaceId:s.book.id,supplierId:b});
 assert.deepEqual(spending.periods.map(row=>[row.period,row.currency,Number(row.lines),Number(row.charges),Number(row.total)]),[['2026-12','EUR',7.5,0,7.5],['2026-12','NOK',20,50,70]]);
 const months=await s.queries().run('inventory','spending',{workspaceId:s.book.id,supplierId:null,from:'2026-11',to:'2026-11'});
 assert.deepEqual(months.suppliers.filter(row=>row.supplierId===a).map(row=>[row.supplier,Number(row.total)]),[['Alpha parts',20]]);
 assert.ok(months.periods.every(row=>row.period==='2026-11'));
 const page=await s.queries().run('inventory','supplier',{workspaceId:s.book.id,supplierId:b});
 assert.deepEqual(page.items.map(row=>[row.title,row.costs.map(cost=>cost.currency)]),[['Copper tape',['EUR','NOK']]]);assert.equal(page.purchases,2);
 // 3 moved to Field work and 2 used there, valued at each currency's share of a unit's cost.
 const r=await s.get(id);
 await s.cmd('stock.transfer',{resourceId:id,expectedRevision:r.revision,fromProjectId:s.a,toProjectId:s.b,quantity:'3',reason:'Field kit',links:[]});
 await s.cmd('stock.move',{resourceId:id,expectedRevision:(await s.get(id)).revision,projectId:s.b,delta:'-2',reason:'Used',links:[]});
 const place=await s.queries().run('inventory','placeCosts',{workspaceId:s.book.id,projectId:s.b});
 const row=place.items.find(value=>value.id===id),valued=(amount,quantity)=>divide(multiply(quantity,divide(amount,'19')),'1');
 assert.deepEqual([Number(row.in),Number(row.used),row.priced],[3,2,true]);
 assert.deepEqual(row.values.map(value=>[value.currency,value.in,value.used]),[['EUR',valued('7.5','3'),valued('7.5','2')],['NOK',valued('40','3'),valued('40','2')]]);
});

test('the item list filters by supplier through the projection, a page at a time',async()=>{
 const supplierA=await s.saveSupplier(supplier({name:'Bulk parts'})),supplierB=await s.saveSupplier(supplier({name:'Small orders'}));
 const ids=[];for(let i=0;i<120;i++)ids.push(await s.create(item({name:'Part '+String(i).padStart(3,'0')})));
 await s.savePurchase(purchase(supplierA,ids.slice(0,100).map(id=>line(id,'1','1'))));
 const small=await s.savePurchase(purchase(supplierB,ids.slice(90,110).map(id=>line(id,'1','1'))));
 const list=async(supplierId,extra={})=>{const seen=[];let cursor=null,total;do{const page=await s.reader().list({workspaceId:s.book.id,moduleId:'resources',type:'resource',supplierId,query:'',limit:25,cursor,...extra});total=page.total;seen.push(...page.items.map(value=>value.id));cursor=page.nextCursor;}while(cursor);return {seen,total};};
 const bulk=await list(supplierA);assert.equal(bulk.total,100);assert.deepEqual(bulk.seen,ids.slice(0,100));
 const few=await list(supplierB);assert.equal(few.total,20);assert.deepEqual(few.seen,ids.slice(90,110));
 assert.deepEqual((await list(supplierB,{query:'Part 105'})).seen,[ids[105]]);
 assert.deepEqual((await list(supplierB,{projectId:s.a})).seen,[],'nothing of it is held at Studio');
 const purchases=await s.reader().list({workspaceId:s.book.id,type:'purchase',supplierId:supplierB,query:'',limit:25});assert.deepEqual(purchases.items.map(value=>value.id),[small]);
 // A cancelled purchase no longer names its items for the supplier.
 const cancelled=await s.get(small);await s.savePurchase({...cancelled.data,cancelled:true,status:'cancelled'},small);
 assert.equal((await list(supplierB)).total,0);
 await assert.rejects(s.reader().list({workspaceId:s.book.id,type:'category',supplierId:supplierA,query:'',limit:25}),{code:'INVALID'});
});
