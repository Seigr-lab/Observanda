// Deleting a module item that was entered by mistake. One command serves every
// tool: each module's definition may name, per item type, the dependent items
// that belong to the item and are deleted with it (`cascade`) and the states
// that refuse the deletion (`refuse`). Any other current item that still names
// the item, or one of its dependents, refuses it. The item, its dependents and
// their removal are one command and one event.
import {AppError} from '../errors.js';
import {exact,uuid,requireValue} from './validation.js';
export function moduleItemDeletion(rules){
 return async function deleteItem(tx,p){
  requireValue(exact(p,['id','type','expectedRevision'])&&uuid(p.id)&&typeof p.type==='string'&&Number.isSafeInteger(p.expectedRevision)&&p.expectedRevision>0,'Delete command');
  const entity=tx.get(p.id);tx.expect(p.id,p.expectedRevision);requireValue(entity.type===p.type,'item type');
  const rule=Object.hasOwn(rules,entity.type)?rules[entity.type]:{};
  await rule.refuse?.(tx,entity);
  const dependents=rule.cascade?await rule.cascade(tx,entity):[];
  const targets=new Map([[entity.id,entity.type],...dependents.map(value=>[value.id,value.type])]);
  if(await tx.references(targets,new Set(targets.keys())))throw new AppError('MODULE_ITEM_IN_USE');
  for(const value of dependents)await tx.remove(value.id);
  await tx.remove(entity.id);
 };
}
// Moving inventory items to another inventory ends here, once their copies are
// written there: the items, their own stock history and the purchases that name
// them leave this inventory together in one command and one event, with the
// same rules as a deletion. A purchase moves whole, so every item on it moves
// with it; unlike a deletion it may have received stock, since its receipts
// move with it. Anything else that still names a moving item refuses the move.
export function moduleItemsMoveOut(rules){
 const listed=list=>Array.isArray(list)&&list.length<=200&&list.every(v=>exact(v,['id','expectedRevision'])&&uuid(v.id)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>0);
 return async function moveOut(tx,p){
  requireValue(exact(p,['resources','purchases'])&&listed(p.resources)&&p.resources.length>0&&listed(p.purchases)&&new Set([...p.resources,...p.purchases].map(v=>v.id)).size===p.resources.length+p.purchases.length,'Move command');
  const take=(v,type)=>{const entity=tx.get(v.id);requireValue(entity?.type===type,'item type');tx.expect(v.id,v.expectedRevision);return entity;};
  const resources=p.resources.map(v=>take(v,'resource')),moving=new Set(resources.map(e=>e.id));
  const purchases=p.purchases.map(v=>take(v,'purchase'));
  requireValue(purchases.every(e=>e.data.lines.every(line=>moving.has(line.resourceId))),'A purchase moves with all its items','INVENTORY_MOVE_PURCHASE_ITEMS');
  const rule=Object.hasOwn(rules,'resource')?rules.resource:{},dependents=[];
  for(const e of resources)await rule.refuse?.(tx,e);
  if(rule.cascadeAll)dependents.push(...await rule.cascadeAll(tx,resources));
  else if(rule.cascade)for(const e of resources)dependents.push(...await rule.cascade(tx,e));
  const targets=new Map([...resources,...purchases,...dependents].map(value=>[value.id,value.type]));
  if(await tx.references(targets,new Set(targets.keys())))throw new AppError('MODULE_ITEM_IN_USE');
  for(const value of dependents)await tx.remove(value.id);
  for(const e of [...purchases,...resources])await tx.remove(e.id);
 };
}
