// Suppliers and purchases of the inventory. A purchase is the record of what
// was bought where and at what price; receiving one of its lines adds the stock
// in the same command, so stock and spending always agree. Costs are derived
// from received lines (inventory-projection.js), never typed twice.
import {randomUUID} from 'node:crypto';
import {object,uuid,text,date,linksValid,linkCheck,requireValue,unique,saved,prose,exact} from './validation.js';
import {inventoryPlace} from './ownership.js';
import {stockTracked} from '../web/modules/inventory-model.js';
import {add,compare,negate} from '../web/modules/quantities.js';
import {withScratch} from '../scratch-work.js';
import {CHARGE_KINDS,PURCHASE_STATUSES,PURCHASE_LIMITS,purchaseQuantity,purchaseAmount,vatRate,currencyCode,supplierWebsite,purchaseStatus,purchaseReceived} from '../web/modules/purchase-model.js';

const SUPPLIER=['name','website','country','currency','pricesIncludeVat','notes','links'];
const PURCHASE=['supplierId','orderNumber','invoiceNumber','orderDate','currency','pricesIncludeVat','vatRate','lines','charges','status','cancelled','notes','links'];
const LINE=['id','resourceId','partNumber','quantity','unitPrice','received'];
const CHARGE=['id','kind','label','amount'];
const word=/^[a-z][a-z-]{0,39}$/;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Stored data is read tolerantly: the known keys must be valid, and keys a newer
// version added are kept and ignored. Input stays exact: only the known keys, and
// keys a newer version saved that this edit leaves unchanged.
const storedShape=(value,keys)=>object(value)&&keys.every(key=>Object.hasOwn(value,key))&&Object.keys(value).every(key=>keys.includes(key)||/^[a-z][A-Za-z0-9]{0,63}$/.test(key));
const inputShape=(value,keys,old)=>object(value)&&keys.every(key=>Object.hasOwn(value,key))&&Object.keys(value).every(key=>keys.includes(key)||object(old)&&Object.hasOwn(old,key)&&same(old[key],value[key]));

export function validateSupplier(d){
 requireValue(storedShape(d,SUPPLIER)&&text(d.name,240,true)&&supplierWebsite(d.website)&&text(d.country,120)&&currencyCode(d.currency)&&typeof d.pricesIncludeVat==='boolean'&&prose(d.notes,100000)&&linksValid(d.links),'Supplier details');
}
const validLine=line=>storedShape(line,LINE)&&uuid(line.id)&&uuid(line.resourceId)&&text(line.partNumber,160)&&purchaseQuantity(line.quantity)&&compare(line.quantity,'0')>0&&purchaseAmount(line.unitPrice)&&purchaseQuantity(line.received)&&compare(line.received,line.quantity)<=0;
const validCharge=charge=>storedShape(charge,CHARGE)&&uuid(charge.id)&&typeof charge.kind==='string'&&word.test(charge.kind)&&text(charge.label,160,charge.kind==='other')&&purchaseAmount(charge.amount,{negative:true});
export function validatePurchase(d){
 requireValue(storedShape(d,PURCHASE)&&uuid(d.supplierId)&&text(d.orderNumber,160)&&text(d.invoiceNumber,160)&&date(d.orderDate)&&currencyCode(d.currency)&&typeof d.pricesIncludeVat==='boolean'&&vatRate(d.vatRate)&&prose(d.notes,100000)&&linksValid(d.links)&&typeof d.cancelled==='boolean','Purchase details');
 requireValue(Array.isArray(d.lines)&&d.lines.length<=PURCHASE_LIMITS.lines&&d.lines.every(validLine)&&unique(d.lines.map(line=>line.id)),'Purchase lines');
 requireValue(Array.isArray(d.charges)&&d.charges.length<=PURCHASE_LIMITS.charges&&d.charges.every(validCharge)&&unique(d.charges.map(charge=>charge.id)),'Purchase charges');
 requireValue(!d.cancelled||!purchaseReceived(d),'A purchase with received lines cannot be cancelled');
 // A status a newer version added is kept; the known ones follow the lines.
 requireValue(typeof d.status==='string'&&word.test(d.status)&&(!PURCHASE_STATUSES.includes(d.status)||d.status===purchaseStatus(d)),'Purchase status');
}
// Whole-collection check for module data that is validated in one piece.
export function validatePurchases(entities){
 const has=(type,id)=>entities.some(e=>e.type===type&&e.id===id);
 for(const e of entities.filter(e=>e.type==='purchase')){
  requireValue(has('supplier',e.data.supplierId),'Choose an existing supplier','MODULE_REFERENCE');
  for(const line of e.data.lines){
   const r=entities.find(x=>x.type==='resource'&&x.id===line.resourceId);requireValue(r,'Choose an existing inventory item','MODULE_REFERENCE');
   const receipts=entities.filter(x=>x.type==='movement'&&x.data.receipt?.purchaseId===e.id&&x.data.receipt.lineId===line.id).reduce((sum,x)=>add(sum,x.data.delta),'0');
   requireValue(compare(receipts,stockTracked(r.data)?line.received:'0')===0,'Received stock and purchase lines must agree');
  }
 }
 for(const m of entities.filter(e=>e.type==='movement'&&e.data.receipt))requireValue(entities.some(e=>e.type==='purchase'&&e.id===m.data.receipt.purchaseId&&e.data.lines.some(line=>line.id===m.data.receipt.lineId&&line.resourceId===m.data.resourceId)),'Stock receipt purchase line');
}
export const validReceipt=receipt=>exact(receipt,['purchaseId','lineId'])&&uuid(receipt.purchaseId)&&uuid(receipt.lineId);

// Cross-entity invariants over authenticated constraint facts. A command checks
// what it changed; an audit (no changes) checks every purchase and receipt.
export const purchaseConstraintTypes=['supplier','purchase','movement','resource'];
export async function validatePurchaseSource(source){
 await withScratch(async work=>{
  const changes=source.changes;
  if(changes){
   const created=new Map();
   for(const entity of changes.values())if(entity.type==='movement'&&entity.data.receipt){
    const purchase=changes.get(entity.data.receipt.purchaseId);requireValue(purchase?.type==='purchase','A stock receipt is recorded with its purchase');
    const key=entity.data.receipt.lineId;created.set(key,add(created.get(key)??'0',entity.data.delta));
   }
   for(const entity of changes.values()){
    if(entity.type==='resource'){
     // An item's kind decides whether received purchase lines hold stock; it cannot change under them.
     const old=await source.previous(entity.id);
     if(old&&stockTracked(old.data)!==stockTracked(entity.data))requireValue(!await source.some('purchase',p=>p.data.lines.some(line=>line.resourceId===entity.id&&compare(line.received,'0')>0)),'An item with received purchases keeps whether it holds stock');
     continue;
    }
    if(entity.type!=='purchase')continue;
    const d=entity.data,old=await source.previous(entity.id);
    requireValue(await source.has('supplier',d.supplierId),'Choose an existing supplier','MODULE_REFERENCE');
    for(const line of d.lines){
     const resource=await source.get(line.resourceId);requireValue(resource?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');
     const before=old?.data.lines.find(value=>value.id===line.id)?.received??'0',added=add(line.received,negate(before));
     requireValue(compare(created.get(line.id)??'0',stockTracked(resource.data)?added:'0')===0,'Received stock and purchase lines must agree');
    }
   }
   return;
  }
  for await(const m of source.all('movement'))if(m.data.receipt){const key='receipt:'+m.data.receipt.purchaseId+':'+m.data.receipt.lineId,value=await work.get(key);await work.put(key,{resourceId:m.data.resourceId,quantity:add(value?.quantity??'0',m.data.delta)});}
  for await(const p of source.all('purchase')){
   requireValue(await source.has('supplier',p.data.supplierId),'Choose an existing supplier','MODULE_REFERENCE');
   for(const line of p.data.lines){
    const resource=await source.get(line.resourceId);requireValue(resource?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');
    const key='receipt:'+p.id+':'+line.id,value=await work.get(key);if(value)await work.remove(key);
    requireValue((!value||value.resourceId===line.resourceId)&&compare(value?.quantity??'0',stockTracked(resource.data)?line.received:'0')===0,'Received stock and purchase lines must agree');
   }
  }
  for await(const value of work.items())requireValue(!value,'Stock receipt purchase line');
 });
}

function checkLines(tx,d,old){
 const previous=new Map((old?.data.lines??[]).map(line=>[line.id,line]));
 for(const line of d.lines){
  const before=previous.get(line.id);
  requireValue(inputShape(line,LINE,before),'Purchase lines');
  if(!before){requireValue(compare(line.received,'0')===0,'Record received quantities with Receive');continue;}
  requireValue(compare(line.received,before.received)===0,'Record received quantities with Receive');
  if(compare(before.received,'0')>0)requireValue(line.resourceId===before.resourceId,'A received line keeps its item');
 }
 for(const before of previous.values())if(compare(before.received,'0')>0)requireValue(d.lines.some(line=>line.id===before.id),'A received line cannot be removed');
 const charges=new Map((old?.data.charges??[]).map(charge=>[charge.id,charge]));
 for(const charge of d.charges){const before=charges.get(charge.id);requireValue(inputShape(charge,CHARGE,before)&&(CHARGE_KINDS.includes(charge.kind)||before?.kind===charge.kind),'Purchase charges');}
 for(const line of d.lines){const r=tx.get(line.resourceId);requireValue(r?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');}
}

export const purchaseDefinitions={
 types:{supplier:validateSupplier,purchase:validatePurchase},
 validate:[validatePurchases],
 constraintTypes:purchaseConstraintTypes,validateSource:validatePurchaseSource,
 // A purchase that received stock is part of its items' stock history and stays;
 // one that received nothing can be deleted. A supplier stays while a purchase names it.
 deletion:{purchase:{refuse(tx,e){requireValue(!e.data.lines.some(line=>compare(line.received,'0')>0),'Received purchase','MODULE_ITEM_IN_USE');}}},
 commands:{
  async 'supplier.save'(tx,p){
   const old=saved(tx,p,'supplier'),d=p.data;
   requireValue(inputShape(d,SUPPLIER,old?.data),'Supplier details');validateSupplier(d);
   await linkCheck(tx,d.links,old?.data.links);tx.put('supplier',p.id,d);
  },
  async 'purchase.save'(tx,p){
   const old=saved(tx,p,'purchase'),d=p.data;
   requireValue(inputShape(d,PURCHASE,old?.data),'Purchase details');validatePurchase(d);
   requireValue(PURCHASE_STATUSES.includes(d.status),'Purchase status');
   const supplier=tx.get(d.supplierId);requireValue(supplier?.type==='supplier','Choose an existing supplier','MODULE_REFERENCE');
   checkLines(tx,d,old);
   await linkCheck(tx,d.links,old?.data.links);tx.put('purchase',p.id,d);
  },
  // Receives part or all of one line at a place. Material and software stock is
  // added there by a receipt movement in this command; equipment and other
  // individual items record what was received and change no stock count.
  async 'purchase.receive'(tx,p){
   requireValue(exact(p,['id','expectedRevision','lineId','quantity','projectId','reason']),'Receive command');
   const e=tx.get(p.id);requireValue(e?.type==='purchase','Purchase');tx.expect(e.id,p.expectedRevision);
   requireValue(!e.data.cancelled&&PURCHASE_STATUSES.includes(e.data.status),'A cancelled purchase receives nothing');
   const line=e.data.lines.find(value=>value.id===p.lineId);requireValue(line,'Purchase line');
   requireValue(purchaseQuantity(p.quantity)&&compare(p.quantity,'0')>0,'Quantity');
   const received=add(line.received,p.quantity);requireValue(compare(received,line.quantity)<=0,'Receive no more than was ordered');
   requireValue(text(p.reason,2000,true),'Reason');
   requireValue(p.projectId===null||uuid(p.projectId)&&inventoryPlace(tx,p.projectId),'Choose an existing inventory location','MODULE_REFERENCE');
   const r=tx.get(line.resourceId);requireValue(r?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');
   if(stockTracked(r.data)){
    requireValue(r.data.status!=='retired','A retired item receives no stock','STOCK_UNAVAILABLE');
    tx.put('movement',randomUUID(),{resourceId:r.id,projectId:p.projectId,delta:add(p.quantity,'0'),unit:r.data.unit,reason:p.reason,links:[{workspaceId:tx.book.id,type:'purchase',id:e.id}],reservationId:null,receipt:{purchaseId:e.id,lineId:line.id}});
    tx.put('resource',r.id,r.data);
   }
   const data={...e.data,lines:e.data.lines.map(value=>value.id===line.id?{...value,received}:value)};
   return tx.put('purchase',e.id,{...data,status:purchaseStatus(data)});
  }
 }
};
