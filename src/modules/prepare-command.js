// Build and validate a command against its declared transaction participants.
// Persistence and replay belong to the calling legacy or domain command owner.
import {randomUUID} from 'node:crypto';
import {AppError} from '../errors.js';
import {uuid,requireValue} from './validation.js';
import {moduleCommandOriginals} from './constraints.js';
import {moduleConstraintSource} from './constraint-source.js';
import {withScratch} from '../scratch-work.js';
export async function prepareModuleCommand(owner,catalogue,head,research,command,fingerprint){
 const {book}=research;
 const originals=await moduleCommandOriginals(catalogue,head,command),changed=new Map(),created=new Set(),removed=new Map(),now=new Date().toISOString();
 for(const entity of originals.values())if(entity)owner.validateEntity(entity);
 return withScratch(async work=>{
 const source=moduleConstraintSource(catalogue,head,changed,{work,originals,removed});
 const get=id=>{
  if(removed.has(id))return null;
  if(changed.has(id))return changed.get(id);
  if(originals.has(id))return originals.get(id)??undefined;
  throw new AppError('MODULE_FORMAT');
 };
 const tx={workspace:owner.workspace,book,hasRecord:research.hasRecord,recordSummary:research.recordSummary,externalReference:research.externalReference,referencedRecord:research.referencedRecord,referenceStore:research.referenceStore,taskPrerequisites:research.taskPrerequisites,bomResources:research.bomResources,inventoryPlaces:research.inventoryPlaces??null,now,get,
  some:source.some,has:source.has,balance:source.balance,all:source.all,references:source.references,
  expect(id,revision){if((get(id)?.revision??null)!==revision)throw new AppError('MODULE_CHANGED',[{field:id}]);},
  put(type,id,data){
   requireValue(uuid(id)&&!!owner.definitions.types[type]&&!removed.has(id),'item');const old=changed.get(id)??originals.get(id);requireValue(!old||old.type===type,'item type');
   if(!originals.has(id)){originals.set(id,null);created.add(id);}
   const entity={id,type,revision:old?(changed.has(id)?old.revision:old.revision+1):1,createdAt:old?.createdAt??now,updatedAt:now,data:structuredClone(data)};
   owner.validateEntity(entity);changed.set(id,entity);return entity;
  },
  // Deletes one current item in this command. An item this command changed, or
  // one already gone, cannot be deleted; the event names the deleted item.
  async remove(id){
   requireValue(uuid(id)&&!changed.has(id)&&!removed.has(id),'item');
   const entity=originals.has(id)?originals.get(id):await catalogue.selected(head,id);
   if(!entity)throw new AppError('MODULE_CHANGED',[{field:id}]);
   const value=await catalogue.removalFacts(head,id);if(!value)throw new AppError('MODULE_CHANGED',[{field:id}]);
   if(value.revision!==entity.revision||value.type!==entity.type)throw new AppError('MODULE_CHANGED',[{field:id}]);
   removed.set(id,{...value,createdAt:entity.createdAt});
  }
 };
 await owner.definitions.commands[command.action](tx,command.payload);
 requireValue(changed.size>0||removed.size>0,'No changes');
 for(const id of created)if(await catalogue.member(head,id))throw new AppError('MODULE_CHANGED');
 const types=new Set([...changed.values(),...removed.values()].map(e=>e.type));
 await owner.validateSource(source,types);
 return owner.validateEvent({id:randomUUID(),commandId:command.commandId,fingerprint,action:command.action,at:now,changes:[...changed.values()],...(removed.size?{removed:[...removed.values()].map(({id,type,revision,createdAt,historyFrom,hash})=>({id,type,revision,createdAt,historyFrom,hash}))}:{})});
 });
}
