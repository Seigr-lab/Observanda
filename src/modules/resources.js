import {validResourceQuality} from '../web/modules/resource-quality.js';
import {verifyResourceQuality,observedResourceQuality,validObservedQuality} from './resource-quality.js';
import {validateManagedReservation,validateManagedReservationLedger} from './bom-integrity.js';
import {validResourceTags} from '../web/modules/resource-tags.js';
import {AppError} from '../errors.js';
import {stockTracked,assetPlacement,inventoryLocations} from '../web/modules/inventory-model.js';
import {ownedShape,inventoryPlace} from './ownership.js';
import {prose} from './validation.js';
import {randomUUID} from 'node:crypto';
import {exact,object,text,uuid,instant,linksValid,linkCheck,requireValue,unique,saved} from './validation.js';
import {decimal,add,compare,negate,balance} from '../web/modules/quantities.js';
import {schemaValid,validateValues} from './fields.js';
import {resourceConstraintTypes,validateResourceSource} from './resource-constraints.js';
import {validReceipt,validateSupplier,validatePurchase} from './purchases.js';
// A stock history entry moved from another inventory keeps the time it first happened (inventory-moves-format.js).
const dated=d=>Object.hasOwn(d,'occurredAt')?['occurredAt']:[];
const validDate=d=>!Object.hasOwn(d,'occurredAt')||instant(d.occurredAt);
export function validateCategory(d){requireValue(exact(d,['name','description','fields','archived'])&&text(d.name,160,true)&&prose(d.description,10000)&&schemaValid(d.fields)&&typeof d.archived==='boolean','Category and field definitions');}
export function validateResource(d){
 if(d&&Object.hasOwn(d,'quality'))requireValue(validResourceQuality(d.quality,d.kind),'Resource qualification details');
 if(d&&Object.hasOwn(d,'tags')&&!validResourceTags(d.tags))throw new AppError('RESOURCE_TAGS');
 requireValue(ownedShape(d,['name','code','kind','description','categoryId','schemaRevision','fieldSchema','values','location','unit','capacity','status','links',...(Object.hasOwn(d,'quality')?['quality']:[]),...(Object.hasOwn(d,'tags')?['tags']:[]),...(Object.hasOwn(d,'placementId')?['placementId']:[])])&&text(d.name,240,true)&&text(d.code,160)&&['object','material','equipment','software'].includes(d.kind)&&prose(d.description,100000)&&text(d.location,500)&&text(d.unit,80,stockTracked(d))&&Number.isSafeInteger(d.capacity)&&d.capacity>0&&['available','hold','retired'].includes(d.status)&&linksValid(d.links)&&schemaValid(d.fieldSchema)&&object(d.values)&&(!Object.hasOwn(d,'placementId')||d.placementId===null||uuid(d.placementId)),'Resource details');
 requireValue(d.categoryId===null?d.schemaRevision===null&&!d.fieldSchema.length:uuid(d.categoryId)&&Number.isSafeInteger(d.schemaRevision)&&d.schemaRevision>0,'Resource category');
 validateValues(d.fieldSchema,d.values);
}
function validateMovement(d){requireValue(validDate(d)&&ownedShape(d,['resourceId','delta','unit','reason','links','reservationId',...dated(d),...(Object.hasOwn(d,'qualityAtUse')?['qualityAtUse','useKind']:[]),...(Object.hasOwn(d,'receipt')?['receipt']:[])])&&(!Object.hasOwn(d,'receipt')||validReceipt(d.receipt)&&compare(d.delta,'0')>0&&d.reservationId===null)&&(!Object.hasOwn(d,'qualityAtUse')||['used','scrapped','adjusted'].includes(d.useKind)&&decimal(d.delta)&&compare(d.delta,'0')<0)&&(!Object.hasOwn(d,'qualityAtUse')||validObservedQuality(d.qualityAtUse,d.resourceId)&&d.qualityAtUse.workflow==='use')&&uuid(d.resourceId)&&decimal(d.delta)&&compare(d.delta,'0')!==0&&text(d.unit,80,true)&&text(d.reason,2000,true)&&linksValid(d.links)&&(d.reservationId===null||uuid(d.reservationId)),'Stock movement');}
function validateReservation(d){requireValue(validDate(d)&&ownedShape(d,['resourceId','quantity','unit','reason','status','links',...dated(d),...(Object.hasOwn(d,'qualityAtUse')?['qualityAtUse']:[]),...(Object.hasOwn(d,'managed')?['managed']:[])])&&uuid(d.resourceId)&&decimal(d.quantity)&&compare(d.quantity,'0')>0&&text(d.unit,80,true)&&text(d.reason,2000,true)&&['active','released','consumed','settled'].includes(d.status)&&linksValid(d.links)&&(!Object.hasOwn(d,'qualityAtUse')||validObservedQuality(d.qualityAtUse,d.resourceId)&&d.qualityAtUse.workflow==='reserve'),'Stock reservation');validateManagedReservation(d);}
function validateTransfer(d){
 requireValue(validDate(d)&&exact(d,['resourceId','fromProjectId','toProjectId','quantity','unit','reason','links',...dated(d)])&&uuid(d.resourceId)&&[d.fromProjectId,d.toProjectId].every(id=>id===null||uuid(id))&&d.fromProjectId!==d.toProjectId&&decimal(d.quantity)&&compare(d.quantity,'0')>0&&text(d.unit,80,true)&&text(d.reason,2000,true)&&linksValid(d.links),'Stock transfer');
}
function validateAssignment(d){
 requireValue(validDate(d)&&exact(d,['resourceId','fromProjectId','toProjectId','reason','links',...dated(d)])&&uuid(d.resourceId)&&[d.fromProjectId,d.toProjectId].every(id=>id===null||uuid(id))&&d.fromProjectId!==d.toProjectId&&text(d.reason,2000,true)&&linksValid(d.links),'Item placement');
}
const hasPlace=p=>Object.hasOwn(p,'projectId');
const place=(r,p)=>hasPlace(p)?p.projectId:(r.data.projectId??null);
function checkPlace(tx,id){requireValue(id===null||uuid(id)&&inventoryPlace(tx,id),'Choose an existing inventory location','MODULE_REFERENCE');}
// In the workspace inventory, stock still held at a project that was deleted or
// moved out of the workspace can always be transferred out; the available
// stock check that follows proves the place still holds it.
function checkSource(tx,id){if(tx.inventoryPlaces&&uuid(id))return;checkPlace(tx,id);}
// An item kept at such a project can still be edited while its place is unchanged.
const keptPlace=(tx,old,d,key)=>Boolean(tx.inventoryPlaces&&old&&Object.hasOwn(d,key)&&(old.data[key]??null)===(d[key]??null));
async function checkAvailable(tx,r,projectId,quantity){
 const b=await tx.balance(r.id,new Set([projectId]));
 requireValue(compare(b.available,quantity)>=0,'Not enough available stock at the selected location','STOCK_UNAVAILABLE');
}
export function validateResources(entities){
 const resources=entities.filter(e=>e.type==='resource'),codes=resources.filter(e=>e.data.code.trim()).map(e=>(e.data.projectId??'workspace')+':'+e.data.code.trim().toLowerCase());
 requireValue(unique(codes),'Resource codes must be unique within their owner location');
 for(const r of resources){
  const b=balance(entities,r.id);requireValue(compare(b.physical,'0')>=0&&compare(b.available,'0')>=0,'Stock balance','STOCK_UNAVAILABLE');
  for(const row of inventoryLocations(entities,r.id))requireValue(compare(row.physical,'0')>=0&&compare(row.available,'0')>=0,'A location cannot use or transfer more than its available stock','STOCK_UNAVAILABLE');
  if(r.data.categoryId)requireValue(entities.some(c=>c.id===r.data.categoryId&&c.type==='category'),'Resource category');
 }
 for(const e of entities.filter(e=>e.type==='asset-transfer'))requireValue(resources.some(r=>r.id===e.data.resourceId&&!stockTracked(r.data)),'Transferred individual item');
 for(const e of entities.filter(e=>['movement','reservation','stock-transfer'].includes(e.type))){
  const r=resources.find(r=>r.id===e.data.resourceId);requireValue(r&&stockTracked(r.data)&&r.data.unit===e.data.unit,'Stock resource and unit');
  if(e.type==='reservation'&&e.data.managed){const used=entities.filter(value=>value.type==='movement'&&value.data.reservationId===e.id).reduce((total,value)=>add(total,negate(value.data.delta)),'0');validateManagedReservationLedger(e,r,used);}
 }
}
function stockResource(tx,p){
 const r=tx.get(p.resourceId);requireValue(r?.type==='resource'&&stockTracked(r.data),'Stock item');
 tx.expect(r.id,p.expectedRevision);return r;
}
const HISTORY=['movement','reservation','stock-transfer','asset-transfer'];
// Moves items wholly to one place of this inventory: all their stock goes there
// as stock transfers, and their owner location (and an individual item's
// placement) becomes that place, so nothing of them stays behind. Their history
// keeps where each entry happened. Reserved stock keeps an item where it is.
async function relocateItems(tx,resources,toProjectId,reason){
 const items=new Map(resources.map(r=>[r.id,r])),held=new Map(resources.map(r=>[r.id,new Map()]));
 for await(const value of tx.all(['movement','reservation','stock-transfer'])){
  const d=value.data,places=held.get(d.resourceId);if(!places)continue;
  if(value.type==='reservation'){if(d.status==='active')throw new AppError('INVENTORY_MOVE_RESERVED');continue;}
  const adjust=(place,quantity)=>places.set(place,add(places.get(place)??'0',quantity));
  if(value.type==='stock-transfer'){adjust(d.fromProjectId,negate(d.quantity));adjust(d.toProjectId,d.quantity);}
  // An entry that names no place counts at the item's owner location, which becomes the destination.
  else adjust(Object.hasOwn(d,'projectId')?d.projectId??null:toProjectId,d.delta);
 }
 for(const r of items.values()){
  const data={...r.data,projectId:toProjectId};
  if(stockTracked(r.data)){
   for(const [place,quantity] of held.get(r.id)){
    const sign=compare(quantity,'0');if(place===toProjectId||sign===0)continue;
    requireValue(sign>0,'A location cannot use or transfer more than its available stock','STOCK_UNAVAILABLE');
    tx.put('stock-transfer',randomUUID(),{resourceId:r.id,fromProjectId:place,toProjectId,quantity:add(quantity,'0'),unit:r.data.unit,reason,links:[]});
   }
  }else{
   const from=assetPlacement(r);if(from!==toProjectId)tx.put('asset-transfer',randomUUID(),{resourceId:r.id,fromProjectId:from,toProjectId,reason,links:[]});
   data.placementId=toProjectId;
  }
  tx.put('resource',r.id,data);
 }
}
// Writes items moved here from another inventory, with their stock history
// (each entry keeping when it happened), the purchases that name them and the
// categories and suppliers they need, then gathers them at the chosen place.
// The mover prepared every identity and reference for this inventory.
async function moveIn(tx,p){
 requireValue(exact(p,['categories','suppliers','entities','toProjectId','reason'])&&[p.categories,p.suppliers,p.entities].every(Array.isArray)&&p.entities.length>0&&text(p.reason,2000,true),'Move command');
 checkPlace(tx,p.toProjectId);
 const ids=[...p.categories,...p.suppliers,...p.entities].map(v=>v?.id);requireValue(ids.every(uuid)&&unique(ids),'Moved items');
 const known=new Map();
 for(const [type,list,validate] of [['category',p.categories,validateCategory],['supplier',p.suppliers,validateSupplier]])for(const v of list){
  requireValue(exact(v,['id','expectedRevision','data'])&&(v.expectedRevision===null?object(v.data):Number.isSafeInteger(v.expectedRevision)&&(v.data===null||object(v.data))),'Moved '+type);
  const old=tx.get(v.id);
  if(v.expectedRevision===null)requireValue(old===undefined,'Moved '+type,'MODULE_CHANGED');
  else{requireValue(old?.type===type,'Choose an existing '+type,'MODULE_REFERENCE');tx.expect(v.id,v.expectedRevision);}
  if(v.data)validate(v.data);
  known.set(v.id,v.data?tx.put(type,v.id,v.data):old);
 }
 const of=type=>p.entities.filter(e=>e.type===type);
 requireValue(p.entities.every(e=>exact(e,['id','type','data'])&&object(e.data)&&['resource','purchase',...HISTORY].includes(e.type)),'Moved items');
 const resources=new Map();
 for(const e of of('resource')){
  const d=e.data,category=d.categoryId===null?null:known.get(d.categoryId);
  requireValue(d.categoryId===null||category?.type==='category'&&category.revision===d.schemaRevision,'Resource category','MODULE_REFERENCE');
  resources.set(e.id,tx.put('resource',e.id,d));
 }
 const purchases=new Set();
 for(const e of of('purchase')){
  validatePurchase(e.data);requireValue(known.get(e.data.supplierId)?.type==='supplier'&&e.data.lines.every(line=>resources.has(line.resourceId)),'A purchase moves with its supplier and all its items','MODULE_REFERENCE');
  purchases.add(e.id);tx.put('purchase',e.id,e.data);
 }
 const reservations=new Set(of('reservation').map(e=>e.id));
 for(const e of p.entities.filter(e=>HISTORY.includes(e.type))){
  const d=e.data;
  requireValue(resources.has(d.resourceId)&&Object.hasOwn(d,'occurredAt')&&(e.type!=='reservation'||d.status!=='active'&&!d.managed)&&(e.type!=='movement'||(d.reservationId===null||reservations.has(d.reservationId))&&(!d.receipt||purchases.has(d.receipt.purchaseId))),'Moved stock history');
  tx.put(e.type,e.id,d);
 }
 await relocateItems(tx,[...resources.values()].map(r=>tx.get(r.id)),p.toProjectId,p.reason);
}
export const resourceDefinitions={
 types:{category:validateCategory,resource:validateResource,movement:validateMovement,reservation:validateReservation,'stock-transfer':validateTransfer,'asset-transfer':validateAssignment},
 validate:[validateResources],
 constraintTypes:resourceConstraintTypes,validateSource:validateResourceSource,
 // An item's movements, transfers and finished reservations are its own stock
 // history and mean nothing without it: they are deleted with it. Stock that is
 // still reserved, or a reservation a bill of materials manages, keeps the item.
 // History is never deleted on its own; it goes with its item.
 deletion:{
  resource:{async cascade(tx,e){return this.cascadeAll(tx,[e]);},
  // The history of several items in one pass, for a move out of this inventory.
  async cascadeAll(tx,entities){
   const ids=new Set(entities.map(e=>e.id)),history=[];
   for await(const value of tx.all(['movement','reservation','stock-transfer','asset-transfer'])){
    if(!ids.has(value.data.resourceId))continue;
    if(value.type==='reservation'&&(value.data.status==='active'||value.data.managed))throw new AppError('MODULE_ITEM_IN_USE');
    history.push({id:value.id,type:value.type});
   }
   return history;
  }},
  ...Object.fromEntries(['movement','reservation','stock-transfer','asset-transfer'].map(type=>[type,{refuse(){throw new AppError('MODULE_ITEM_HISTORY');}}]))
 },
 commands:{
  async 'resource.create'(tx,p){
   requireValue(exact(p,['id','data','openingStock'])&&exact(p.openingStock,['quantity','projectId'])&&decimal(p.openingStock.quantity)&&compare(p.openingStock.quantity,'0')>=0,'Opening inventory');
   await resourceDefinitions.commands['resource.save'](tx,{id:p.id,expectedRevision:null,data:p.data});
   const r=tx.get(p.id);checkPlace(tx,p.openingStock.projectId);
   if(stockTracked(r.data)){
    if(compare(p.openingStock.quantity,'0')>0)await resourceDefinitions.commands['stock.move'](tx,{resourceId:r.id,expectedRevision:r.revision,projectId:p.openingStock.projectId,delta:p.openingStock.quantity,reason:'Opening stock',links:r.data.links});
   }else requireValue(compare(p.openingStock.quantity,'0')===0,'Individual items do not have an opening stock quantity');
  },
  'category.save'(tx,p){saved(tx,p,'category');validateCategory(p.data);tx.put('category',p.id,p.data);},
  async 'resource.save'(tx,p){
   const old=saved(tx,p,'resource'),d=p.data;validateResource(d);if(!keptPlace(tx,old,d,'projectId'))requireValue(d.projectId==null||inventoryPlace(tx,d.projectId),'Choose an existing owner location','MODULE_REFERENCE');if(Object.hasOwn(d,'placementId')&&!keptPlace(tx,old,d,'placementId'))checkPlace(tx,d.placementId);
   await verifyResourceQuality(tx.workspace,d.quality,old?.data.quality);
   if(old?.data.quality){
    const previous=old.data.quality;
    requireValue(d.quality?.kind===previous.kind&&d.kind===old.data.kind,'Qualified inventory retains its item type and history');
    if(previous.kind==='lot')requireValue(d.quality.number===previous.number,'A recorded lot number identifies one stock ledger');
   }
   if(old)requireValue(assetPlacement({data:d})===assetPlacement(old)||stockTracked(d),'Use Move item to change its placement');await linkCheck(tx,d.links,old?.data.links);
   if(d.categoryId&&(!old||old.data.categoryId!==d.categoryId||old.data.schemaRevision!==d.schemaRevision)){
    const c=tx.get(d.categoryId);requireValue(c?.type==='category'&&!c.data.archived&&c.revision===d.schemaRevision&&JSON.stringify(c.data.fields)===JSON.stringify(d.fieldSchema),'Reload the category before applying its fields','MODULE_REFERENCE');
   }else if(old)requireValue(JSON.stringify(d.fieldSchema)===JSON.stringify(old.data.fieldSchema),'Saved field schema');
   if(old&&await tx.some(['movement','reservation','stock-transfer'],e=>e.data.resourceId===p.id))requireValue(d.kind===old.data.kind&&d.unit===old.data.unit&&(d.projectId??null)===(old.data.projectId??null),'An item with stock history retains its owner, unit and kind; use Transfer stock to change its placement');
   if(old&&d.status!==old.data.status)requireValue(!await tx.some('reservation',e=>e.data.resourceId===p.id&&e.data.status==='active'&&e.data.managed),'Finish the managed BOM reservation before changing item status');
   if(old&&await tx.some('booking',e=>e.data.resourceId===p.id&&e.data.status==='confirmed'))requireValue(d.kind==='equipment','Booked equipment must remain equipment');
   tx.put('resource',p.id,d);
  },
  async 'stock.move'(tx,p){
   requireValue(exact(p,['resourceId','expectedRevision','delta','reason','links',...(Object.hasOwn(p,'useKind')?['useKind']:[]),...(hasPlace(p)?['projectId']:[])]),'Stock command');const r=stockResource(tx,p);
   requireValue(decimal(p.delta)&&compare(p.delta,'0')!==0,'Quantity');
   requireValue(r.data.status!=='retired'&&(compare(p.delta,'0')>0||r.data.status==='available'),'Release a held material before consuming it','STOCK_UNAVAILABLE');
   await linkCheck(tx,p.links);const projectId=place(r,p);checkPlace(tx,projectId);
   if(r.data.quality&&compare(p.delta,'0')<0)requireValue(['used','adjusted'].includes(p.useKind),'Select actual use or reconciliation');
   else requireValue(!Object.hasOwn(p,'useKind'),'Stock use or adjustment');
   const use=p.useKind==='used'?{...observedResourceQuality(r,'use',tx.now),useKind:'used'}:{};
   if(compare(p.delta,'0')<0)await checkAvailable(tx,r,projectId,negate(p.delta));
   tx.put('movement',randomUUID(),{resourceId:r.id,projectId,delta:add(p.delta,'0'),reason:p.reason,unit:r.data.unit,links:p.links,reservationId:null,...use});tx.put('resource',r.id,r.data);
  },
  async 'stock.reserve'(tx,p){
   requireValue(exact(p,['resourceId','expectedRevision','quantity','reason','links',...(hasPlace(p)?['projectId']:[])]),'Reservation command');const r=stockResource(tx,p);
   requireValue(r.data.status==='available','Material is not available','STOCK_UNAVAILABLE');await linkCheck(tx,p.links);const projectId=place(r,p);checkPlace(tx,projectId);
   requireValue(decimal(p.quantity)&&compare(p.quantity,'0')>0,'Quantity');await checkAvailable(tx,r,projectId,p.quantity);
   const reservation=tx.put('reservation',randomUUID(),{resourceId:r.id,projectId,quantity:p.quantity,reason:p.reason,unit:r.data.unit,status:'active',links:p.links,...observedResourceQuality(r,'reserve',tx.now)});tx.put('resource',r.id,r.data);return reservation;
  },
  async 'stock.transfer'(tx,p){
   requireValue(exact(p,['resourceId','expectedRevision','fromProjectId','toProjectId','quantity','reason','links']),'Transfer command');
   const r=stockResource(tx,p);checkSource(tx,p.fromProjectId);checkPlace(tx,p.toProjectId);
   requireValue(r.data.status==='available','Item is not available','STOCK_UNAVAILABLE');
   const data={resourceId:r.id,fromProjectId:p.fromProjectId,toProjectId:p.toProjectId,quantity:p.quantity,unit:r.data.unit,reason:p.reason,links:p.links};
   validateTransfer(data);await linkCheck(tx,p.links);await checkAvailable(tx,r,p.fromProjectId,p.quantity);
   tx.put('stock-transfer',randomUUID(),data);tx.put('resource',r.id,r.data);
  },
  async 'resource.assign'(tx,p){
   requireValue(exact(p,['resourceId','expectedRevision','toProjectId','reason','links']),'Placement command');
   const r=tx.get(p.resourceId);requireValue(r?.type==='resource'&&!stockTracked(r.data),'Individual item');tx.expect(r.id,p.expectedRevision);
   checkPlace(tx,p.toProjectId);await linkCheck(tx,p.links);
   const data={resourceId:r.id,fromProjectId:assetPlacement(r),toProjectId:p.toProjectId,reason:p.reason,links:p.links};
   validateAssignment(data);tx.put('asset-transfer',randomUUID(),data);tx.put('resource',r.id,{...r.data,placementId:p.toProjectId});
  },
  // Moves an item wholly to another place of this inventory, with all its stock.
  async 'resource.relocate'(tx,p){
   requireValue(exact(p,['resourceId','expectedRevision','toProjectId','reason'])&&text(p.reason,2000,true),'Move command');
   const r=tx.get(p.resourceId);requireValue(r?.type==='resource','Inventory item');tx.expect(r.id,p.expectedRevision);
   checkPlace(tx,p.toProjectId);await relocateItems(tx,[r],p.toProjectId,p.reason);
  },
  'inventory.move-in':moveIn,
  async 'stock.resolve'(tx,p){
   requireValue(exact(p,['id','expectedRevision','decision'])&&['release','consume'].includes(p.decision),'Reservation command');const e=tx.get(p.id);
   requireValue(e?.type==='reservation'&&e.data.status==='active','Active reservation');tx.expect(e.id,p.expectedRevision);
   requireValue(!e.data.managed&&!await tx.some('bom',b=>!b.data.externalStock&&b.data.allocations.some(a=>a.reservationId===e.id)),'Use the linked BOM to record actual use or release its reservation');
   const r=tx.get(e.data.resourceId);
   if(p.decision==='consume'){
    requireValue(r.data.status==='available','Material is not available','STOCK_UNAVAILABLE');
    tx.put('movement',randomUUID(),{resourceId:r.id,projectId:place(r,e.data),delta:negate(e.data.quantity),unit:r.data.unit,reason:e.data.reason,links:e.data.links,reservationId:e.id,...(r.data.quality?{useKind:'used',...observedResourceQuality(r,'use',tx.now)}:{})});
   }
   tx.put('reservation',e.id,{...e.data,status:p.decision==='consume'?'consumed':'released'});tx.put('resource',r.id,r.data);
  }
 }
};
