// Persist one prepared module event inside the caller's existing owner transaction.
import {moduleEventHash} from './project-module-identities.js';
import {moduleDomain} from './modules/domains.js';
import {admitModuleChanges} from './modules/command-capacity.js';
import {AppError} from './errors.js';
export async function replayProjectModuleEvent({owner,identities,federation,plan,command,fingerprint,receipt}){
 const events=await identities.fragments(receipt),baseRevisions=Object.fromEntries([...federation.owners].map(([domain,o])=>[domain,o.head.revision]));
 if(receipt.primary!==plan.primary||receipt.write.join()!==plan.write.join())throw new AppError('MODULE_REPLAY');
 // Every receipt written since alpha.29 carries no conversion origin.
 if(receipt.fingerprint!==fingerprint)throw new AppError(receipt.originHash===null?'MODULE_REPLAY':'CATALOGUE_DAMAGED');
 if(receipt.read.join()!==plan.read.join())throw new AppError('MODULE_REPLAY');
 // An item the command changed and a later command deleted is reported as removed.
 const entities=[],removedIds=[];for(const {event} of events){owner.validateEvent(event);for(const e of event.changes){const current=await federation.selected(federation.head,e.id);if(!current){if(!await identities.removed(e.id))throw new AppError('CATALOGUE_DAMAGED');removedIds.push(e.id);continue;}owner.validateEntity(current);entities.push(current);}for(const r of event.removed??[]){if(!await identities.removed(r.id))throw new AppError('CATALOGUE_DAMAGED');removedIds.push(r.id);}}
 return {workspaceId:command.workspaceId,baseRevisions,revisions:{...baseRevisions},entities,changedIds:entities.map(e=>e.id),removedIds,replayed:true};
}
export async function writeProjectModuleEvent({owner,identities,federation,plan,command,fingerprint,event}){
 owner.validateEvent(event);const changes=new Map(),removals=new Map(),baseRevisions=Object.fromEntries([...federation.owners].map(([domain,o])=>[domain,o.head.revision]));
 const domainOf=entity=>{const domain=moduleDomain(entity.type);if(!plan.write.includes(domain))throw new AppError('MODULE_FORMAT');if(!changes.has(domain)){changes.set(domain,[]);removals.set(domain,[]);}return domain;};
 for(const entity of event.changes)changes.get(domainOf(entity)).push(entity);
 for(const removal of event.removed??[])removals.get(domainOf(removal)).push(removal);
 if([...changes.keys()].sort().join()!==plan.write.join())throw new AppError('MODULE_FORMAT');const events=[],fragments=[],revisions={...baseRevisions};
 for(const domain of [...changes.keys()].sort()){
  const entities=changes.get(domain),removed=removals.get(domain),{removed:_all,...base}=event,fragment={...base,changes:entities,...(removed.length?{removed}:{})},current=federation.owners.get(domain);void _all;admitModuleChanges(entities,fragment);
  // A deleted item's identity stays with its tool, so its id is never used again.
  for(const entity of entities){const existing=await identities.locate('entity',entity.id);if(!existing&&await identities.read('entity',entity.id)||existing&&existing.domain!==domain)throw new AppError('MODULE_CHANGED');await identities.claim('entity',entity.id,{domain});}
  for(const removal of removed){const existing=await identities.locate('entity',removal.id);if(existing?.domain!==domain)throw new AppError('MODULE_CHANGED');}
  events.push({domain,event:fragment});fragments.push({domain,ordinal:current.head.revision+1,hash:moduleEventHash(fragment)});
 }
 await identities.claim('command',command.commandId,{primary:plan.primary,fingerprint,originHash:null,action:event.action,eventId:event.id,at:event.at,read:plan.read,write:plan.write,fragments});
 for(const {domain,event:fragment} of events){const current=federation.owners.get(domain);await current.catalogue.writeChanges(current.head,fragment.changes,fragment);revisions[domain]++;}
 return {workspaceId:command.workspaceId,baseRevisions,revisions,entities:event.changes,changedIds:event.changes.map(e=>e.id),removedIds:(event.removed??[]).map(r=>r.id),replayed:false};
}
