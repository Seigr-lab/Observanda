import {verifyProjectDomains} from '../project-domain-verification.js';
import {moduleDomainContext,moduleDomainRoute} from '../module-domain-context.js';
import {ProjectModuleCommands} from '../project-module-commands.js';
import {serialize} from '../storage.js';
import {AppError} from '../errors.js';
import {exact,uuid,instant,requireValue,object} from './validation.js';
import {ModuleCatalogue,moduleEntityBytes} from './catalogue.js';
import {MODULE_BYTES} from './capacity.js';

// A deleted item is named in its deleting event: its type, its last revision and
// the facts its history needs. An event names no item twice, and it changes or
// removes at least one item.
export const validModuleRemoval=r=>exact(r,['id','type','revision','createdAt','historyFrom','hash'])&&uuid(r.id)&&typeof r.type==='string'&&Number.isSafeInteger(r.revision)&&r.revision>0&&instant(r.createdAt)&&Number.isSafeInteger(r.historyFrom)&&r.historyFrom>=0&&r.historyFrom<=r.revision&&/^[a-f0-9]{64}$/.test(r.hash);
export function validateModuleEvent(event){
 const removing=Object.hasOwn(event??{},'removed');
 if(!exact(event,['id','commandId','fingerprint','action','at','changes',...(removing?['removed']:[])])||!uuid(event.id)||!uuid(event.commandId)||!/^[a-f0-9]{64}$/.test(event.fingerprint)||typeof event.action!=='string'||!instant(event.at)||!Array.isArray(event.changes)||!event.changes.every(e=>uuid(e.id)&&Number.isSafeInteger(e.revision)&&e.revision>0&&object(e.data))||removing&&(!Array.isArray(event.removed)||!event.removed.length||!event.removed.every(validModuleRemoval))||!event.changes.length&&!removing)throw new AppError('MODULE_FORMAT');
 const ids=[...event.changes,...(event.removed??[])].map(e=>e.id);if(new Set(ids).size!==ids.length)throw new AppError('MODULE_FORMAT');
 return event;
}
// Validators are shared by dedicated domain owners and the catalogue reader.
export class ModuleStore{
 constructor(workspace,definitions){this.workspace=workspace;this.definitions=definitions;}
 validateEntity(e){
  if(!exact(e,['id','type','revision','createdAt','updatedAt','data'])||!uuid(e.id)||!Number.isSafeInteger(e.revision)||e.revision<1||!instant(e.createdAt)||!instant(e.updatedAt)||!this.definitions.types[e.type])throw new AppError('MODULE_FORMAT');
  this.definitions.types[e.type](e.data);return e;
 }
 validateEvent(event){validateModuleEvent(event);for(const entity of event.changes)this.validateEntity(entity);for(const removal of event.removed??[])if(!this.definitions.types[removal.type])throw new AppError('MODULE_FORMAT');return event;}
 async validateSource(source,types=null){
  for(const {accepts,validate} of this.definitions.sourceValidators)if(!types||accepts.some(type=>types.has(type)))await validate(source);
 }
 validate(data,{history=true}={}){
  if(!exact(data,['formatVersion','workspaceId','revision','entities',...(history?['events']:[])])||data.formatVersion!==1||!uuid(data.workspaceId)||!Number.isSafeInteger(data.revision)||data.revision<0||!Array.isArray(data.entities)||history&&!Array.isArray(data.events))throw new AppError('MODULE_FORMAT');
  const ids=new Set();
  for(const e of data.entities){
   this.validateEntity(e);if(ids.has(e.id))throw new AppError('MODULE_FORMAT');ids.add(e.id);
  }
  const commands=new Set();
  for(const event of data.events??[]){
   this.validateEvent(event);if(commands.has(event.commandId))throw new AppError('MODULE_FORMAT');
   commands.add(event.commandId);
  }
  if(history&&data.revision!==data.events.length)throw new AppError('MODULE_FORMAT');
  for(const validate of this.definitions.validate??[])validate(data.entities,{workspaceId:data.workspaceId});
  return data;
 }
 async current(book){
  book??=(await this.workspace.outline()).metadata;
  return this.workspace.catalogue(async store=>{
   return moduleDomainContext(store,async c=>{
    const entities=[];let bytes=Buffer.byteLength(serialize({formatVersion:1,workspaceId:book.id,revision:c.head.revision,revisions:c.revisions,entities:[]}));
    for await(const member of c.members()){
     const entity=await c.selected(member.id);bytes+=moduleEntityBytes(entity)+4;
     if(bytes>MODULE_BYTES)throw new AppError('LIMIT');
     entities.push(entity);
    }
    return {formatVersion:1,workspaceId:book.id,revision:c.head.revision,revisions:c.revisions,entities};
   },{scoped:false});
  });
 }
 async version(){
  const {metadata:book}=await this.workspace.outline();
  return this.workspace.catalogue(async store=>{
   return moduleDomainContext(store,c=>({workspaceId:book.id,revision:c.head.revision,revisions:c.revisions}),{scoped:false});
  });
 }
 async verifyCatalogue(store,workspaceId){
  await new ModuleCatalogue(store).verify(workspaceId,{entity:entity=>this.validateEntity(entity),constraints:source=>this.validateSource(source),event:event=>this.validateEvent(event)});
  await verifyProjectDomains(store);
 }
 async execute(command){
  if(Buffer.byteLength(JSON.stringify(command))>MODULE_BYTES)throw new AppError('LIMIT');
  requireValue(exact(command,['workspaceId','commandId','action','payload'])&&uuid(command.workspaceId)&&uuid(command.commandId)&&typeof command.action==='string'&&object(command.payload),'command');
  const handler=this.definitions.commands[command.action];requireValue(typeof handler==='function','command');
  const namespaceId=await moduleDomainRoute(this.workspace);if(command.workspaceId!==namespaceId)throw new AppError('WORKSPACE_CHANGED');
  return new ProjectModuleCommands(this.workspace,namespaceId).execute(command);
 }
}
