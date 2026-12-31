import {localBOMResource} from '../web/modules/bom-model.js';
// Only the facts consumed by cross-entity invariants belong here. Authored
// prose, spreadsheet cells, imported originals and field values stay in the
// selected entity. This is never an editable or complete entity response.
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>Object.hasOwn(value,key)).map(key=>[key,value[key]]));
export function moduleConstraint(entity){
 const d=entity.data;let data={};
 switch(entity.type){
  case 'resource':data=pick(d,['code','kind','unit','projectId','placementId','capacity','categoryId','status']);break;
  case 'movement':data=pick(d,['resourceId','projectId','delta','unit','reservationId','receipt']);break;
  case 'supplier':data=pick(d,['currency']);break;
  case 'purchase':data={...pick(d,['supplierId','orderDate','currency','pricesIncludeVat','vatRate','status']),lines:d.lines.map(line=>pick(line,['id','resourceId','partNumber','quantity','unitPrice','received'])),charges:d.charges.map(charge=>pick(charge,['amount']))};break;
  case 'reservation':data=pick(d,['resourceId','projectId','quantity','unit','status','links','managed']);break;
  case 'stock-transfer':data=pick(d,['resourceId','fromProjectId','toProjectId','quantity','unit']);break;
  case 'asset-transfer':data=pick(d,['resourceId']);break;
  case 'task':data={...pick(d,['dependencies','status']),checklist:d.checklist.map(c=>({done:c.done})),...pick(d,['prerequisiteObservations'])};break;
  case 'booking':data=pick(d,['resourceId','status','kind','places','startsAt','endsAt']);break;
  case 'bom':data={...pick(d,['status','buildCount','allocations','usage','externalStock']),lines:d.lines.map(line=>pick(line,['id','resourceId','sourceProjectId','unit','quantity','dnp']))};break;
  case 'lab-space':data={scope:{notebookIds:d.scope?.notebookIds??[]},sections:d.sections.map(s=>({id:s.id}))};break;
  case 'lab-entry':data=pick(d,['labId','sectionId']);break;
  case 'event':data=pick(d,['calendarId']);break;
  case 'subscription':case 'calendar-connection':data=pick(d,['enabled']);break;
 }
 return {id:entity.id,type:entity.type,data};
}

// Domain handlers remain synchronous over their declared read set. An
// undeclared original lookup fails rather than returning an incomplete object.
export async function moduleCommandOriginals(catalogue,head,command){
 const entities=new Map(),pending=new Set(),p=command.payload;
 const add=id=>{if(typeof id==='string'&&!entities.has(id))pending.add(id);};
 add(p.id);add(p.resourceId);
 for(const key of ['categoryId','calendarId','labId','resourceId','supplierId'])add(p.data?.[key]);
 // Moving inventory items reads the categories and suppliers they join, and the items and purchases they leave.
 for(const list of [p.categories,p.suppliers,p.resources,p.purchases])if(Array.isArray(list))for(const value of list)add(value?.id);
 if(Array.isArray(p.data?.lines))for(const line of p.data.lines)add(localBOMResource(line,command.workspaceId));
 if(Array.isArray(p.resources))for(const resource of p.resources)add(localBOMResource({resourceId:resource?.id},command.workspaceId));
 while(pending.size){
  const id=pending.values().next().value;pending.delete(id);
  const entity=await catalogue.selected(head,id);entities.set(id,entity);
  if(!entity)continue;
  if(entity.type==='bom'){
   for(const line of entity.data.lines)add(localBOMResource(line,command.workspaceId));
   for(const allocation of entity.data.allocations)if(!allocation.workspaceId||allocation.workspaceId===command.workspaceId)add(allocation.reservationId);
  }
  if(entity.type==='reservation')add(entity.data.resourceId);
  // Receiving a purchase line reads the line's item and the purchase's supplier.
  if(entity.type==='purchase'){add(entity.data.supplierId);for(const line of entity.data.lines)add(line.resourceId);}
 }
 return entities;
}
