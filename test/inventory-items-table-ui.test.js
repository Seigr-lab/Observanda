import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activateLanguage,t} from '../src/web/i18n/index.js';
import {createResourcesUI} from '../src/web/modules/resources-ui.js';
import {formatMoney} from '../src/web/modules/inventory-purchases-ui.js';

// The inventory's tabs list their items as rows of one data table, the way inventory
// tools compare many similar items: the Items tab shows each item's category, kind,
// stock, where it is held, its costs and supplier in one row, with the name opening it.
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inv=(key,values)=>t('inventoryData',key,values),me=(key,values)=>t('moduleEditors',key,values),pu=(key,values)=>t('inventoryPurchases',key,values),mv=(key,values)=>t('inventoryMoves',key,values);
const settle=async(ms=0)=>{for(let i=0;i<8;i++)await new Promise(resolve=>setTimeout(resolve,ms));};
const W='workspace',summary=(id,title,extra={})=>({id,openId:id,openType:extra.type??'resource',type:extra.type??'resource',revision:1,title,description:'',createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',status:null,projectId:null,...extra});
const page=(items,extra={})=>({workspaceId:W,revision:3,items,offset:0,total:items.length,cursor:null,nextCursor:null,previousCursor:null,...extra});
const row=(projectId,physical,reserved='0')=>({projectId,physical,reserved,available:String(Number(physical)-Number(reserved)),used:'0',scrapped:'0'});
function harness(){
 const studio=randomUUID(),bench=randomUUID(),category=randomUUID(),ids={resistor:randomUUID(),solder:randomUUID(),scope:randomUUID()},calls=[];
 const data={
  [ids.resistor]:{name:'Resistor 10k',kind:'material',unit:'pcs',categoryId:category,projectId:null,tags:[]},
  [ids.solder]:{name:'Solder wire',kind:'material',unit:'m',categoryId:null,projectId:null,tags:[]},
  [ids.scope]:{name:'Oscilloscope',kind:'equipment',unit:'',categoryId:null,projectId:null,placementId:bench,tags:[]}
 };
 const locations={[ids.resistor]:[row(null,'1200','200')],[ids.solder]:[row(null,'12.5'),row(studio,'3')],[ids.scope]:[]};
 const api=async(route,body={})=>{
  calls.push({route,body:structuredClone(body)});
  if(route.endsWith('/drafts/list'))return {workspaceId:W,drafts:[],nextCursor:null,previousCursor:null};
  if(route==='/api/modules/inventory/stock')return {workspaceId:W,revision:3,items:body.ids.map(id=>({id,revision:1,data:data[id],locations:locations[id],usage:{builds:0,used:'0',scrapped:'0'}}))};
  if(route==='/api/modules/inventory/costs')return {workspaceId:W,items:body.ids.map(id=>id===ids.resistor?{id,revision:1,costs:[{currency:'NOK',quantity:'1200',amount:'63.9',average:'0.05325'}],last:{unitPrice:'0.05',currency:'NOK'},suppliers:[{id:randomUUID(),title:'Parts shop'}],supplierCount:1,purchases:1,recent:[]}:{id,revision:1,costs:[],last:null,suppliers:[],supplierCount:0,purchases:0,recent:[]})};
  if(route!=='/api/modules/items')throw Error('Unexpected request '+route);
  if(body.type==='category')return page([summary(category,'Electronic components',{type:'category'})]);
  if(body.type==='supplier')return page([]);
  if(body.type==='resource')return page([summary(ids.resistor,'Resistor 10k',{tags:['E12']}),summary(ids.solder,'Solder wire',{description:'Lead-free, 0.8 mm'}),summary(ids.scope,'Oscilloscope')],{total:57,nextCursor:'second'});
  throw Error('Unexpected list '+body.type);
 };
 const state={page:'module',moduleId:'resources',modulePath:'scope/workspace/resource',projectOwner:{projectId:studio},book:{id:W,title:'Workshop',projects:[{id:studio,title:'Studio',parentId:null,tools:['resources']},{id:bench,title:'Bench',parentId:null,tools:['resources']}],notebooks:[],entries:[]},storage:{contextId:'session'}};
 const services={state,api,esc,render:()=>{},notify:()=>{},field:(label,control)=>'<div class="field"><label>'+label+'</label>'+control+'</div>',option:(id,label,current)=>'<option value="'+esc(id)+'"'+(String(id)===String(current??'')?' selected':'')+'>'+esc(label)+'</option>',documents:{field:()=>''}};
 return {studio,bench,ids,calls,state,services};
}
function withDocument(t){
 const previous={document:globalThis.document,frame:globalThis.requestAnimationFrame};
 globalThis.document={querySelector:()=>null,querySelectorAll:()=>[],activeElement:null};globalThis.requestAnimationFrame=callback=>setTimeout(callback,0);
 t.after(()=>{globalThis.document=previous.document;globalThis.requestAnimationFrame=previous.frame;activateLanguage('en');});
}
async function opened(h,context){
 const resources=await createResourcesUI(h.services);context.after(()=>resources.dispose());
 resources.view(h.state.modulePath);await settle();resources.bind();await settle();resources.view(h.state.modulePath);await settle();
 return resources;
}
const rows=html=>html.match(/<tr data-module-row="[^"]+">[\s\S]*?<\/tr>/g)??[];
const rowOf=(html,id)=>rows(html).find(value=>value.includes('data-module-row="'+id+'"'));
const cell=(value,column)=>value.match(new RegExp('<td[^>]*data-column="'+column+'"[^>]*>([\\s\\S]*?)</td>'))?.[1];

test('the Items tab is one table: a caption, column headers and one row per item',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness(),resources=await opened(h,context),html=resources.view(h.state.modulePath);
 assert.ok(html.includes('<table class="records-table module-table">'),'the items are a real table');
 assert.ok(html.includes('role="region" tabindex="0" aria-labelledby="inventory-items-table"'),'the table scrolls in its own named region');
 assert.ok(html.includes('<caption id="inventory-items-table" class="module-visually-hidden">'+esc(inv('itemsTable'))+'</caption>'));
 const head=html.slice(html.indexOf('<thead>'),html.indexOf('</thead>'));
 for(const label of [mv('select'),inv('columnItem'),inv('categoryFilter'),inv('kindFilter'),me('totalOnHand'),me('available'),me('reserved'),me('heldAt'),pu('lastPrice'),pu('averageCost'),pu('supplier')])assert.ok(head.includes('>'+esc(label)+'</'),label);
 assert.equal((head.match(/<th scope="col"/g)??[]).length,11);
 assert.equal(rows(html).length,3,'one row per listed item');
 // The name opens the item; no card, Open button or per-item location table remains in the list.
 assert.ok(rowOf(html,h.ids.solder).includes('<th scope="row"><button type="button" class="text-button module-open-link" data-action="module-command" data-command="edit" data-id="'+h.ids.solder+'" data-type="resource">Solder wire</button>'));
 assert.ok(rowOf(html,h.ids.solder).includes('<small class="module-table-note">Lead-free, 0.8 mm</small>'));
 assert.ok(rowOf(html,h.ids.resistor).includes('E12'),'tags stay beside the name');
 assert.ok(!html.includes('module-item"'));assert.ok(!html.includes(esc(t('moduleCurrent','open',{name:me('itemName')}))));assert.ok(!html.includes(esc(me('stockHeld'))));
 // Paging stays: the range above the table and the page buttons below it.
 assert.ok(html.includes(esc(t('moduleCurrent','range',{first:1,last:3,total:57}))));
 assert.ok(html.includes('data-command="items-next"'));assert.ok(html.indexOf('data-command="items-next"')>html.indexOf('</table>'));
});

test('each row shows its category, kind, stock, place and costs, numbers right-aligned and whole',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness(),resources=await opened(h,context),html=resources.view(h.state.modulePath),book=h.state.book;
 const resistor=rowOf(html,h.ids.resistor),solder=rowOf(html,h.ids.solder),scope=rowOf(html,h.ids.scope);
 assert.equal(cell(resistor,'category'),'Electronic components');assert.equal(cell(solder,'category'),esc(inv('noCategory')));
 assert.equal(cell(resistor,'kind'),esc(me('materialConsumable')));assert.equal(cell(scope,'kind'),esc(me('equipment')));
 assert.match(resistor,/<td data-column="onHand" class="module-number-cell"[^>]*><span class="module-number">1200 pcs<\/span><\/td>/);
 assert.equal(cell(resistor,'available'),'<span class="module-number">1000 pcs</span>');assert.equal(cell(resistor,'reserved'),'<span class="module-number">200 pcs</span>');
 assert.equal(cell(solder,'onHand'),'<span class="module-number">15.5 m</span>','the whole inventory counts every location');
 // Where the stock is held, in short: one place by name, several as a count; an untracked asset names its place.
 assert.equal(cell(resistor,'held'),esc(t('moduleEditors','centralStockShort')));
 assert.equal(cell(solder,'held'),esc(me('locationCount',{count:2})));
 assert.equal(cell(scope,'held'),'Bench');
 assert.ok(cell(scope,'onHand').includes(esc(me('notCounted'))),'an asset is not counted as stock');
 // Costs: the last price and the average cost as whole amounts, and the supplier.
 assert.ok(cell(resistor,'lastPrice').includes(esc(formatMoney('0.05','NOK',{unit:true}))));
 assert.ok(cell(resistor,'averageCost').includes('<span class="module-number">'+esc(formatMoney('0.05325','NOK',{unit:true}))+'</span>'));
 assert.equal(cell(resistor,'supplier'),'Parts shop');
 assert.ok(cell(solder,'lastPrice').includes(esc(pu('noPurchases'))));
 for(const column of ['onHand','available','reserved','lastPrice','averageCost'])assert.match(resistor,new RegExp('<td[^>]*class="module-number-cell"[^>]*data-column="'+column+'"|<td data-column="'+column+'" class="module-number-cell"'),column);
});

test('the search comes first and the filters share one bar; the selection bar sits with the table',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness(),resources=await opened(h,context);let html=resources.view(h.state.modulePath);
 const bar=html.slice(html.indexOf('<div class="module-list-bar">'),html.indexOf('data-inventory-move-bar'));
 const order=['data-module-search','data-module-filter','data-inventory-category-filter','data-inventory-kind-filter','data-resource-tag-query','data-resource-tag-mode','data-supplier-filter','data-supplier-filter-search'].map(key=>bar.indexOf(key));
 assert.ok(order.every(index=>index>0),'every filter is in the bar');assert.deepEqual([...order].sort((a,b)=>a-b),order,'the search is first');
 assert.ok(!bar.includes('form-grid'),'the filters are not stacked in rows of their own');
 assert.ok(html.indexOf('data-inventory-move-bar')<html.indexOf('<table'),'the selection actions sit just above the table');
 // Choosing an item in its row updates the selection actions.
 const box=rowOf(html,h.ids.solder);assert.ok(box.includes('data-inventory-select="'+h.ids.solder+'"'));assert.ok(box.includes('aria-label="'+esc(mv('selectItem',{name:'Solder wire'}))+'"'));
 resources.input({checked:true,dataset:{inventorySelect:h.ids.solder,inventoryName:'Solder wire'},matches:selector=>selector==='[data-inventory-select]',hasAttribute:()=>false});
 html=resources.view(h.state.modulePath);
 assert.ok(html.includes(esc(mv('moveSelectedOne',{count:1}))));assert.ok(rowOf(html,h.ids.solder).includes('checked'));
});

test('a chosen location names its own stock columns, and the other tabs are tables too',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness();h.state.modulePath='scope/'+h.studio+'/resource';
 const resources=await opened(h,context);let html=resources.view(h.state.modulePath);
 const head=html.slice(html.indexOf('<thead>'),html.indexOf('</thead>'));
 assert.ok(head.includes('>'+esc(me('atLocation'))+'</'));assert.ok(head.includes('>'+esc(me('acrossLocations'))+'</'));
 assert.equal(cell(rowOf(html,h.ids.solder),'onHand'),'<span class="module-number">3 m</span>');assert.equal(cell(rowOf(html,h.ids.solder),'reserved'),'<span class="module-number">15.5 m</span>');
 h.state.modulePath='scope/workspace/category';html=resources.view(h.state.modulePath);await settle();html=resources.view(h.state.modulePath);
 assert.ok(html.includes('aria-labelledby="inventory-categories-table"'));assert.ok(html.includes('>Electronic components</button>'));
});
