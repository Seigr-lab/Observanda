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
