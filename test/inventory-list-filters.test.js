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
import {ProjectModuleReader} from '../src/project-module-reader.js';

// The workspace inventory is browsed by category and kind: a category id, or
// 'none' for items without one, combined with search, kind and location.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.local','probes','work');
const item=(overrides={})=>({projectId:null,placementId:null,name:'Part',code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'pcs',capacity:1,status:'available',links:[],...overrides});
async function result(response,status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}
let s;
test.before(async()=>{
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'inventory-list-filters-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider);
 const device=new TestDeviceStore({file:path.join(directory,'device.key')}),access=await createWorkspaceAccess('','',device),vault=takeCreatedVault(access),root=path.join(directory,'Shared workshop');
 await initializeLocation(root,createNotebook('Shared workshop'),access,vault);
 const app=await startServer({root,port:0,headless:true,deviceStore:device});
 const opened=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});assert.equal(opened.status,200);
 const session=opened.headers.get('x-observanda-session').split(';')[0],contextId=(await result(await fetch(app.origin+'/api/storage',{headers:{'X-Observanda-Session':session}}))).contextId;
 const owner=(route,data={})=>fetch(app.origin+route,{signal:AbortSignal.timeout(45000),method:'POST',headers:{Origin:app.origin,'X-Observanda-Session':session,'Content-Type':'application/json','X-Observanda-Workspace':contextId,'X-Observanda-Wait':'1'},body:JSON.stringify(data)});
 const studio=(await result(await owner('/api/projects/create',{id:randomUUID(),username:'',password:'',project:{id:randomUUID(),title:'Studio',description:'',share:false,logoId:null}}))).project;
 const ws=new Workspace(root,vault),book=(await ws.outline()).metadata,store=workspaceModules(ws);
 const cmd=(action,payload)=>store.execute({workspaceId:book.id,commandId:randomUUID(),action,payload});
 const get=async id=>(await store.current()).entities.find(e=>e.id===id);
 const category=async name=>{const id=randomUUID();await cmd('category.save',{id,expectedRevision:null,data:{name,description:'',fields:[],archived:false}});return {id,revision:(await get(id)).revision};};
 const create=async(data,quantity='0',projectId=null)=>{const id=randomUUID();await cmd('resource.create',{id,data,openingStock:{quantity,projectId}});return id;};
 const electronics=await category('Electronic components'),benches=await category('Workbenches'),empty=await category('Inks');
 const inCategory=value=>({categoryId:value.id,schemaRevision:value.revision});
 const ids={
  small:await create(item({name:'Resistor 1k',...inCategory(electronics)}),'10',studio.projectId),
  large:await create(item({name:'Resistor 10k',...inCategory(electronics)}),'5'),
  bench:await create(item({name:'Solder bench',kind:'equipment',unit:'',...inCategory(benches)})),
  board:await create(item({name:'Breadboard'}),'3',studio.projectId),
  ink:await create(item({name:'Screen printing ink',unit:'ml'}),'200')
 };
 s={directory,provider,detach,vault,app,ws,book,reader:()=>new ProjectModuleReader(ws,book.id),electronics:electronics.id,benches:benches.id,inks:empty.id,ids,studio:studio.projectId};
});
test.after(async()=>{if(!s)return;await s.app.close();await s.provider.close();s.detach();await clearVault(s.vault);await rm(s.directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
const list=(extra={})=>s.reader().list({workspaceId:s.book.id,moduleId:'resources',type:'resource',query:'',limit:25,...extra});
const titles=async extra=>(await list(extra)).items.map(item=>item.title).sort();

test('the item list filters by category, or by having none, with exact totals',async()=>{
 const electronics=await list({categoryId:s.electronics});
 assert.equal(electronics.total,2);assert.deepEqual(electronics.items.map(item=>item.id).sort(),[s.ids.small,s.ids.large].sort());
 assert.deepEqual(await titles({categoryId:s.benches}),['Solder bench']);
 assert.deepEqual(await titles({categoryId:'none'}),['Breadboard','Screen printing ink']);
 assert.equal((await list({categoryId:s.inks})).total,0,'a category that holds nothing lists nothing');
 assert.equal((await list({categoryId:randomUUID()})).total,0,'an unknown category lists nothing');
 assert.equal((await list()).total,5,'without the filter every item is listed');
});

test('the category filter combines with search, kind and location',async()=>{
 assert.deepEqual(await titles({categoryId:s.electronics,query:'resistor 10k'}),['Resistor 10k']);
 assert.deepEqual(await titles({categoryId:s.electronics,kind:'material'}),['Resistor 10k','Resistor 1k']);
 assert.deepEqual(await titles({categoryId:s.electronics,kind:'equipment'}),[]);
 assert.deepEqual(await titles({categoryId:s.benches,kind:'equipment'}),['Solder bench']);
 assert.deepEqual(await titles({categoryId:'none',kind:'material',query:'ink'}),['Screen printing ink']);
 assert.deepEqual(await titles({categoryId:s.electronics,projectId:s.studio}),['Resistor 1k'],'only the resistor held at Studio');
 assert.deepEqual(await titles({categoryId:'none',projectId:s.studio}),['Breadboard']);
 assert.deepEqual(await titles({kind:'equipment'}),['Solder bench'],'the kind filter alone still lists by kind');
});

test('a category filter pages with its own cursor, and other filters cannot reuse it',async()=>{
 const first=await list({categoryId:s.electronics,limit:1});assert.equal(first.total,2);assert.ok(first.nextCursor);
 const second=await list({categoryId:s.electronics,limit:1,cursor:first.nextCursor});
 assert.deepEqual([...first.items,...second.items].map(item=>item.id).sort(),[s.ids.small,s.ids.large].sort());assert.equal(second.nextCursor,null);
 for(const other of [{},{categoryId:s.benches},{categoryId:'none'}])await assert.rejects(list({...other,limit:1,cursor:first.nextCursor}),{code:'MODULE_QUERY_CURSOR'});
 const whole=await list({limit:1});await assert.rejects(list({categoryId:s.electronics,limit:1,cursor:whole.nextCursor}),{code:'MODULE_QUERY_CURSOR'});
});

test('a category page can name how many items each category holds',async()=>{
 const counted=await s.reader().list({workspaceId:s.book.id,moduleId:'resources',type:'category',query:'',limit:25,itemCounts:true});
 assert.deepEqual(Object.fromEntries(counted.items.map(item=>[item.title,item.itemCount])),{'Electronic components':2,Workbenches:1,Inks:0});
 const plain=await s.reader().list({workspaceId:s.book.id,type:'category',query:'',limit:25});
 assert.ok(plain.items.every(item=>!Object.hasOwn(item,'itemCount')),'counts are read only when asked for');
});

test('category and count inputs are checked strictly',async()=>{
 for(const categoryId of ['','nothing',42,{id:s.electronics},s.electronics.toUpperCase()+'x'])await assert.rejects(list({categoryId}),{code:'INVALID'},String(categoryId));
 await assert.rejects(s.reader().list({workspaceId:s.book.id,type:'category',categoryId:s.electronics,query:'',limit:25}),{code:'INVALID'},'only items have a category');
 await assert.rejects(s.reader().list({workspaceId:s.book.id,type:'purchase',categoryId:'none',query:'',limit:25}),{code:'INVALID'});
 for(const itemCounts of ['yes',1,null])await assert.rejects(s.reader().list({workspaceId:s.book.id,type:'category',itemCounts,query:'',limit:25}),{code:'INVALID'});
 await assert.rejects(list({itemCounts:true}),{code:'INVALID'},'only categories count items');
});
