import '../i18n/catalogues/inventoryPurchases.js';
import {t} from '../i18n/index.js';
import {decimal} from './quantities.js';
import {researchId} from '../research-reference.js';
import {inventoryScope} from './inventory-model.js';
import {moduleItemPages} from './item-pages.js';
const tr=(key,values)=>t('inventoryPurchases',key,values);
const money=row=>row&&/^[A-Z]{3}$/.test(row.currency);
const validCosts=rows=>Array.isArray(rows)&&rows.every(row=>money(row)&&['quantity','amount','average'].every(key=>decimal(row[key])));
const validTotals=rows=>Array.isArray(rows)&&rows.every(row=>money(row)&&['lines','charges','total'].every(key=>decimal(row[key])));
// Costs, supplier pages, spending and location costs belong to the editor's
// lifetime. Each region paints its own read-only part of the page; no reply
// ever replaces a form being edited.
export function inventoryPurchasesClient(c,{views}){
 const {api,state}=c.services,regions=new Map();let generation=0;
 const active=()=>state.page==='module'&&state.moduleId==='resources'&&!state.access?.locked&&!state.storageUnavailable;
 const listed=()=>(c.itemsPage?.items??[]).filter(item=>item.type==='resource').map(item=>item.id);
 const current=()=>c.current&&c.current.expectedRevision!==null?c.current:null;
 const filters={spending:{from:'',to:''},supplierOffset:0,placeOffset:0};
 let supplierPages=null,supplierPagesKey=null;
 function wanted(){
  const list=[],d=current();
  if(!c.current){
   const ids=listed();if(ids.length)list.push(['cards',JSON.stringify(ids),signal=>costs(ids,0,signal)]);
   if(c.listType==='purchase')list.push(['spending',JSON.stringify(filters.spending),signal=>request('/api/modules/inventory/spending',{from:filters.spending.from||null,to:filters.spending.to||null},validSpending,signal)]);
   const scope=inventoryScope(c.locationBook,c.scopeId,c.recursive);
   if(c.listType==='resource'&&scope)list.push(['place',JSON.stringify([[...scope][0],filters.placeOffset]),signal=>request('/api/modules/inventory/place-costs',{projectId:[...scope][0],offset:filters.placeOffset,limit:25},validPlace,signal)]);
  }else if(d?.type==='resource')list.push(['item',d.id,signal=>costs([d.id],20,signal)]);
  else if(d?.type==='supplier'&&c.section==='supplier-report')list.push(['supplier',JSON.stringify([d.id,filters.supplierOffset]),signal=>request('/api/modules/inventory/supplier',{supplierId:d.id,offset:filters.supplierOffset,limit:25},validSupplier,signal)]);
  return list;
 }
 async function request(route,data,valid,signal){
  const reply=await api(route,{workspaceId:state.book.id,...data},{adopt:false,signal});
  if(reply?.workspaceId!==state.book.id||!valid(reply))throw Error(tr('costsInvalid'));return reply;
 }
 const validItem=item=>item&&researchId(item.id)&&validCosts(item.costs)&&Array.isArray(item.suppliers)&&Array.isArray(item.recent)&&Number.isSafeInteger(item.purchases)&&Number.isSafeInteger(item.supplierCount);
 async function costs(ids,history,signal){
  const result=new Map();
  for(let offset=0;offset<ids.length;offset+=25){
   const chunk=ids.slice(offset,offset+25),reply=await request('/api/modules/inventory/costs',{ids:chunk,history},value=>Array.isArray(value.items)&&value.items.length===chunk.length&&value.items.every(validItem),signal);
   for(const item of reply.items)result.set(item.id,item);
  }
  return result;
 }
 const validSpending=reply=>validTotals(reply.totals)&&validTotals(reply.suppliers)&&validTotals(reply.periods);
 const validSupplier=reply=>validSpending(reply)&&Array.isArray(reply.items)&&reply.items.every(item=>researchId(item.id)&&validCosts(item.costs))&&Number.isSafeInteger(reply.total)&&Number.isSafeInteger(reply.purchases);
 const validPlace=reply=>Array.isArray(reply.items)&&Array.isArray(reply.totals)&&Number.isSafeInteger(reply.total)&&reply.items.every(item=>researchId(item.id)&&Array.isArray(item.values));
 async function load(name,key,run){
  const previous=regions.get(name);previous?.controller?.abort();
  const region={key,controller:new AbortController(),loading:true,error:null,value:previous?.key===key?previous.value:null};generation++;regions.set(name,region);paint();
  try{const value=await run(region.controller.signal);if(regions.get(name)===region)region.value=value;}
  catch(e){if(regions.get(name)===region&&e.name!=='AbortError')region.error=e;}
  finally{if(regions.get(name)===region){region.loading=false;region.controller=null;if(active())paint();}}
 }
 const message=name=>{const region=regions.get(name);return region?.error?`<p role="alert">${c.esc(region.error.message)}</p>${c.button(tr('retryCosts'),'purchases-retry',`data-region="${name}"`)}`:region?.loading&&!region.value?`<p role="status">${c.esc(tr('loadingCosts'))}</p>`:'';};
 const value=name=>regions.get(name)?.value??null;
 function paint(){
  if(!active())return;
  const cards=value('cards');
  // The item list's cost cells, with one status line for the whole table while the costs load or fail.
  for(const node of document.querySelectorAll('[data-inventory-cost-cell]')){const item=cards?.get(node.dataset.inventoryCostCell);node.innerHTML=item?views.cell(item,node.dataset.inventoryColumn,c):'';}
  const status=document.querySelector('[data-inventory-costs-status]');if(status)status.innerHTML=message('cards');
  const paintRegion=(selector,name,view)=>{const node=document.querySelector(selector);if(node){const result=value(name);node.innerHTML=result?view(result,c):message(name);}};
  paintRegion('[data-item-costs]','item',result=>views.item(result.get(current()?.id),c));
  paintRegion('[data-supplier-report]','supplier',views.supplier);
  paintRegion('[data-spending-report]','spending',views.spending);
  paintRegion('[data-place-costs]','place',views.place);
  const purchases=document.querySelector('[data-supplier-purchases]');if(purchases&&supplierPages)purchases.innerHTML=supplierPages.view(views.purchase);
  void c.bindItemLabels();
 }
 function bind(){
  if(!active())return;
  for(const [name,key,run] of wanted()){const region=regions.get(name);if(region?.key!==key)void load(name,key,run);}
  const d=current();
  if(d?.type==='supplier'&&c.section==='supplier-report'){
   const key=JSON.stringify([state.storage?.contextId,d.id]);
   if(supplierPagesKey!==key){supplierPages?.clear();supplierPagesKey=key;supplierPages=moduleItemPages({api,workspaceId:state.book.id,esc:c.esc,draw:paint,prefix:'supplier-purchases'});void supplierPages.load({type:'purchase',query:'',status:'',supplierId:d.id});}
  }
  paint();
 }
 function invalidate(){for(const region of regions.values())region.controller?.abort();regions.clear();supplierPages?.clear();supplierPagesKey=null;}
 return {
  bind,paint,invalidate,stop:invalidate,filters,
  cell:(id,column)=>{const item=value('cards')?.get(id);return item?views.cell(item,column,c):'';},
  get:name=>value(name),
  message,
  async action(name,node){
   if(name==='purchases-retry'){regions.delete(node.dataset.region);bind();return true;}
   if(name.startsWith('supplier-purchases-')){await supplierPages?.action(name);return true;}
   if(name==='supplier-items-page'){const result=value('supplier');if(!result)return true;filters.supplierOffset=Math.max(0,result.offset+(node.dataset.direction==='next'?25:-25));bind();return true;}
   if(name==='place-costs-page'){const result=value('place');if(!result)return true;filters.placeOffset=Math.max(0,result.offset+(node.dataset.direction==='next'?25:-25));bind();return true;}
   return false;
  },
  spending(key,value){filters.spending[key]=value;bind();},
  resetPlace(){filters.placeOffset=0;},resetSupplier(){filters.supplierOffset=0;}
 };
}
