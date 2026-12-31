// Moving inventory items to where they belong: to another place of the same
// inventory, or to another inventory (a project's or lab book's own inventory
// into the workspace inventory, one workspace into another on this device, and
// any other pair the app can reach). A move leaves nothing behind: the items
// arrive with their details, category fields, stock history (each entry keeping
// its date), purchases and suppliers, and then leave their source.
//
// Every write goes through the module command path of its store. The
// destination is written first, one command per group of items that share
// purchases; the source last, in one command that removes the moved items, their
// history and their purchases together. Each step's command id is derived from
// the move's own command id, so sending the same move again resumes it: a step a
// store already holds a receipt for is not repeated, and nothing is duplicated.
import {ProjectModuleCommands} from './project-module-commands.js';
import {ProjectModuleReader} from './project-module-reader.js';
import {workspaceInventoryPlaces} from './inventory-places.js';
import {derivedId} from './record-draft-edit-values.js';
import {INVENTORY_HISTORY_TYPES} from './inventory-moves-format.js';
import {moduleItemDomains} from './modules/domains.js';
import {exact,uuid,text,requireValue} from './modules/validation.js';
import {AppError} from './errors.js';

export const INVENTORY_MOVE_LIMIT=200;
const norm=value=>String(value??'').trim().toLowerCase();
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const moveError=(code,details)=>{const error=new AppError(code,details);return error;};

// What an item is and does, read from the source store in one snapshot: the
// items (with every item that shares a purchase with them), their stock history,
// their purchases, categories and suppliers, and anything that refuses the move.
async function readSource(storage,owner,ids,{signal}={}){
 const ns=owner.workspaceId;
 return new ProjectModuleReader(storage,ns).context(ns,async ctx=>{
  const typed=async member=>member.type?member:{...member,type:(await ctx.selected(member.id))?.type};
  const resources=new Map();
  for(const id of ids){const e=await ctx.selected(id);requireValue(e?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');resources.set(id,e);}
  // A purchase moves whole, with every item on it; those items bring their own purchases.
  const allPurchases=[];
  for await(const member of ctx.members({types:['purchase']})){signal?.throwIfAborted();const e=await ctx.selected(member.id);if(e?.type==='purchase')allPurchases.push(e);}
  const purchases=new Map();
  for(let grew=true;grew;){
   grew=false;
   for(const p of allPurchases)if(!purchases.has(p.id)&&p.data.lines.some(line=>resources.has(line.resourceId))){
    purchases.set(p.id,p);
    for(const line of p.data.lines)if(!resources.has(line.resourceId)){const e=await ctx.selected(line.resourceId);requireValue(e?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');resources.set(e.id,e);grew=true;}
   }
  }
  const targets=new Map([...[...resources.keys()].map(id=>[id,'resource']),...[...purchases.keys()].map(id=>[id,'purchase'])]);
  const names=value=>typeof value==='string'?targets.has(value):Array.isArray(value)?value.some(names):value!==null&&typeof value==='object'&&Object.values(value).some(names);
  const history=[],blocked=[],reserved=new Set();
  for await(const raw of ctx.members()){
   signal?.throwIfAborted();
   if(targets.has(raw.id))continue;
   const member=await typed(raw);if(!member.type)continue;
   const constraint=await ctx.constraint(member);
   if(INVENTORY_HISTORY_TYPES.includes(constraint.type)&&resources.has(constraint.data.resourceId)){
    if(constraint.type==='reservation'&&constraint.data.status==='active'){reserved.add(constraint.data.resourceId);continue;}
    if(constraint.type==='reservation'&&constraint.data.managed){blocked.push({id:member.id,type:member.type,title:(await ctx.view(member)).title});continue;}
    history.push(await ctx.selected(member.id));continue;
   }
   const facts=await ctx.references(member);
   if(names(constraint.data)||facts.links.some(link=>targets.get(link.id)===link.type)||targets.has(facts.ownerId))blocked.push({id:member.id,type:member.type,title:(await ctx.view(member)).title});
  }
  const categories=new Map(),suppliers=new Map();
  for(const r of resources.values())if(r.data.categoryId&&!categories.has(r.data.categoryId)){const c=await ctx.selected(r.data.categoryId);requireValue(c?.type==='category','Resource category','MODULE_REFERENCE');categories.set(c.id,c);}
  for(const p of purchases.values())if(!suppliers.has(p.data.supplierId)){const s=await ctx.selected(p.data.supplierId);requireValue(s?.type==='supplier','Choose an existing supplier','MODULE_REFERENCE');suppliers.set(s.id,s);}
  return {book:ctx.book,resources,purchases,history,categories,suppliers,blocked,reserved:[...reserved]};
 },{domains:[...moduleItemDomains],scoped:false,signal});
}

// What the person is told before a move: everything that moves along with the
// chosen items, and what would refuse it.
function planSummary(source,ids){
 const chosen=new Set(ids),title=e=>e.data.name??e.data.orderNumber??'';
 return {
  items:[...source.resources.values()].map(e=>({id:e.id,name:e.data.name,added:!chosen.has(e.id)})),
  purchases:[...source.purchases.values()].map(e=>({id:e.id,title:e.data.orderNumber||e.data.invoiceNumber||e.data.orderDate,supplier:source.suppliers.get(e.data.supplierId)?.data.name??'',itemIds:[...new Set(e.data.lines.map(line=>line.resourceId))]})),
  history:source.history.length,
  blocked:source.blocked,
  reserved:source.reserved.map(id=>({id,name:title(source.resources.get(id))}))
 };
}
function refusals(source,ids){
 if(source.reserved.length)throw moveError('INVENTORY_MOVE_RESERVED',source.reserved.map(id=>({field:id})));
 if(source.blocked.length)throw moveError('INVENTORY_MOVE_IN_USE',source.blocked.map(item=>({field:item.id})));
 const chosen=new Set(ids),missing=[...source.resources.keys()].filter(id=>!chosen.has(id));
 if(missing.length)throw moveError('INVENTORY_MOVE_PURCHASE_ITEMS',missing.map(id=>({field:id})));
}

// Items that share a purchase move in the same destination command, since a
// purchase is written with the stock it received.
function moveGroups(source){
 const parent=new Map([...source.resources.keys()].map(id=>[id,id]));
 const root=id=>{while(parent.get(id)!==id)id=parent.get(id);return id;};
 const join=(x,y)=>{const a=root(x),b=root(y);if(a!==b)parent.set(a<b?b:a,a<b?a:b);};
 for(const p of source.purchases.values()){const [first,...rest]=p.data.lines.map(line=>line.resourceId);for(const id of rest)join(first,id);}
 // Items that link to each other move in one step, so each link can name the other's new id.
 for(const r of source.resources.values())for(const link of r.data.links)if(link.type==='resource'&&link.id!==r.id&&source.resources.has(link.id))join(r.id,link.id);
 for(const e of source.history)for(const link of e.data.links??[])if(link.type==='resource'&&source.resources.has(link.id)&&source.resources.has(e.data.resourceId))join(e.data.resourceId,link.id);
 const groups=new Map();
 for(const id of [...parent.keys()].sort()){const key=root(id);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(id);}
 return [...groups.entries()].map(([key,resourceIds])=>{
  const set=new Set(resourceIds);
  return {key,resourceIds,purchases:[...source.purchases.values()].filter(p=>p.data.lines.some(line=>set.has(line.resourceId))).sort(byId),history:source.history.filter(e=>set.has(e.data.resourceId)).sort(byId)};
 });
}

// The destination's categories, suppliers and places, read just before each of its steps.
async function readDestination(storage,owner,{signal}={}){
 const ns=owner.workspaceId,places=await workspaceInventoryPlaces(storage);
 return new ProjectModuleReader(storage,ns).context(ns,async ctx=>{
  const categories=[],suppliers=[];
  for await(const member of ctx.members({types:['category','supplier']})){signal?.throwIfAborted();const e=await ctx.selected(member.id);if(e?.type==='category')categories.push(e);else if(e?.type==='supplier')suppliers.push(e);}
  return {book:ctx.book,workspace:places!==null,places:new Set([...(places??[]).map(place=>place.id),...ctx.book.projects.map(project=>project.id)]),categories:categories.sort(byId),suppliers:suppliers.sort(byId)};
 },{domains:['inventory'],scoped:false,signal});
}

// A source field joins the destination category's field with the same label
// that holds the same kind of value (type, unit, format, number rules and, for
// a choice, every choice); otherwise it is added there, under its own key when
// that is free, so no value is lost.
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const valueKind=({key:_key,label:_label,required:_required,choices:_choices,private:_private,...rest})=>JSON.stringify(canonical(rest));
function joinFields(fields,source){
 const keys={};let added=false;
 for(const f of source){
  const match=fields.find(g=>norm(g.label)===norm(f.label)&&valueKind(g)===valueKind(f)&&(f.type!=='select'||f.choices.every(choice=>g.choices.includes(choice))));
  if(match){keys[f.key]=match.key;continue;}
  let key=f.key,n=2;while(fields.some(g=>g.key===key))key=f.key.slice(0,58)+'_'+n++;
  fields.push({...structuredClone(f),key});keys[f.key]=key;added=true;
 }
 return {keys,added};
}

// The destination command of one group: every identity and reference rewritten for the destination.
export function moveInPayload({group,source,destination,sourceOwner,sourceRef=null,destinationId,commandId,used,toProjectId,reason}){
 // A link may name the source store by its own id or by the id the move was asked for.
 const sourceIds=new Set([sourceOwner.workspaceId,sourceRef].filter(Boolean)),ids=new Map();
 // An item and a purchase keep their ids where they are free; history entries
 // always take ids of this move, so a resumed move can tell what it wrote.
 const keep=id=>used.has(id)?derivedId(commandId,'id',id):id;
 for(const id of group.resourceIds)ids.set(id,keep(id));
 for(const p of group.purchases)ids.set(p.id,keep(p.id));
 for(const e of group.history)ids.set(e.id,derivedId(commandId,'id',e.id));
 // An entry at a place the destination has keeps it. Otherwise, and for central
 // stock, it goes to the project the source inventory belongs to when the
 // destination holds that project's stock, or else to the destination's central stock.
 const home=sourceOwner.projectId&&destination.places.has(sourceOwner.projectId)?sourceOwner.projectId:null;
 const place=id=>id!==null&&id!==undefined&&destination.places.has(id)?id:home;
 // Categories: one this move already created, or one of the same name, or a new one.
 const categories=new Map(),categoryEntries=new Map();
 const resources=group.resourceIds.map(id=>source.resources.get(id));
 for(const r of resources){
  const sourceCategory=r.data.categoryId?source.categories.get(r.data.categoryId):null;if(!sourceCategory)continue;
  let entry=categoryEntries.get(sourceCategory.id);
  if(!entry){
   // The same category (by identity) is used even when archived; one of the same name only when it is in use.
   const derived=derivedId(commandId,'id',sourceCategory.id);
   const existing=destination.categories.find(c=>c.id===derived||c.id===sourceCategory.id)??destination.categories.find(c=>!c.data.archived&&norm(c.data.name)===norm(sourceCategory.data.name));
   entry=existing?{id:existing.id,expectedRevision:existing.revision,data:structuredClone(existing.data),changed:false}:{id:keep(sourceCategory.id),expectedRevision:null,data:{...structuredClone(sourceCategory.data),fields:[]},changed:true};
   // Two source categories of one name share one destination category.
   const shared=[...categoryEntries.values()].find(value=>value.id===entry.id);if(shared)entry=shared;
   if(joinFields(entry.data.fields,sourceCategory.data.fields).added)entry.changed=true;
   categoryEntries.set(sourceCategory.id,entry);
   if(!existing)destination.categories.push({id:entry.id,revision:0,data:entry.data});
  }
  const {keys,added}=joinFields(entry.data.fields,r.data.fieldSchema);if(added)entry.changed=true;
  categories.set(r.id,{entry,keys});
 }
 for(const [sourceCategoryId,entry] of categoryEntries)ids.set(sourceCategoryId,entry.id);
 const entries=[...new Map([...categoryEntries.values()].map(entry=>[entry.id,entry])).values()];
 const revision=entry=>entry.expectedRevision===null?1:entry.expectedRevision+(entry.changed?1:0);
 // Suppliers: one this move already created, or one of the same name, or a new one.
 const supplierEntries=new Map();
 for(const p of group.purchases){
  const s=source.suppliers.get(p.data.supplierId);if(supplierEntries.has(s.id))continue;
  const created=[s.id,derivedId(commandId,'id',s.id)];
  const existing=destination.suppliers.find(value=>created.includes(value.id))??destination.suppliers.find(value=>norm(value.data.name)===norm(s.data.name));
  supplierEntries.set(s.id,existing?{id:existing.id,expectedRevision:existing.revision,data:null}:{id:keep(s.id),expectedRevision:null,data:structuredClone(s.data)});
  if(!existing)destination.suppliers.push({id:supplierEntries.get(s.id).id,revision:1,data:s.data});
  ids.set(s.id,supplierEntries.get(s.id).id);
 }
 const relink=links=>links.map(link=>sourceIds.has(link.workspaceId)&&ids.has(link.id)?{workspaceId:destinationId,type:link.type,id:ids.get(link.id)}:link);
 const entities=[];
 for(const r of resources){
  const d=structuredClone(r.data),joined=categories.get(r.id),data={...d,projectId:place(d.projectId??null),links:relink(d.links)};
  if(Object.hasOwn(d,'placementId'))data.placementId=place(d.placementId);
  if(joined){
   const values=Object.fromEntries(Object.entries(d.values).map(([key,value])=>[joined.keys[key]??key,value]));
   // A destination field this item has no value for does not become required of it.
   const fieldSchema=joined.entry.data.fields.map(field=>field.required&&(values[field.key]===undefined||values[field.key]===null||values[field.key]===''||Array.isArray(values[field.key])&&!values[field.key].length)?{...field,required:false}:field);
   Object.assign(data,{categoryId:joined.entry.id,schemaRevision:revision(joined.entry),fieldSchema:structuredClone(fieldSchema),values});
  }
  entities.push({id:ids.get(r.id),type:'resource',data});
 }
 for(const p of group.purchases){
  const d=structuredClone(p.data);
  entities.push({id:ids.get(p.id),type:'purchase',data:{...d,supplierId:ids.get(d.supplierId),lines:d.lines.map(line=>({...line,resourceId:ids.get(line.resourceId)})),links:relink(d.links)}});
 }
 for(const e of group.history){
  const d=structuredClone(e.data),r=source.resources.get(d.resourceId),resourceId=ids.get(d.resourceId);
  const data={...d,resourceId,links:relink(d.links),occurredAt:typeof d.occurredAt==='string'?d.occurredAt:e.createdAt};
  if(d.qualityAtUse)data.qualityAtUse={...d.qualityAtUse,resourceId};
  if(e.type==='stock-transfer'||e.type==='asset-transfer'){
   data.fromProjectId=place(d.fromProjectId);data.toProjectId=place(d.toProjectId);
   // Two source places that are one place here leave nothing to record.
   if(data.fromProjectId===data.toProjectId)continue;
  }else data.projectId=place(Object.hasOwn(d,'projectId')?d.projectId:r.data.projectId??null);
  if(e.type==='movement'){
   if(d.reservationId!==null)data.reservationId=ids.get(d.reservationId)??null;
   if(d.receipt)data.receipt={purchaseId:ids.get(d.receipt.purchaseId),lineId:d.receipt.lineId};
  }
  entities.push({id:ids.get(e.id),type:e.type,data});
 }
 return {
  ids,
  payload:{
   categories:entries.map(entry=>({id:entry.id,expectedRevision:entry.expectedRevision,data:entry.changed?entry.data:null})),
   suppliers:[...new Map([...supplierEntries.values()].map(entry=>[entry.id,entry])).values()],
   entities,toProjectId,reason
  }
 };
}

const validRequest=(data,keys)=>exact(data,keys)&&uuid(data.workspaceId);
const validIds=ids=>Array.isArray(ids)&&ids.length>0&&ids.length<=INVENTORY_MOVE_LIMIT&&ids.every(uuid)&&new Set(ids).size===ids.length;
async function withAccess(sourceAccess,workspaceId,signal,operation){
 if(typeof sourceAccess!=='function')throw new AppError('ACCESS_UPGRADE');
 const access=await sourceAccess(workspaceId,{signal});
 try{const value=await operation(access);await access.verify();return value;}finally{await access.close();}
}

// What moves along with the chosen items, and what would refuse the move.
export async function inventoryMovePlan(_storage,workspaceId,data,{sourceAccess,check,signal}={}){
 requireValue(validRequest(data,['workspaceId','sourceId','ids'])&&uuid(data.sourceId)&&validIds(data.ids),'Move request');
 return withAccess(sourceAccess,workspaceId,signal,async access=>{
  const source=await access.useOwner(data.sourceId,(storage,owner)=>readSource(storage,owner,data.ids,{signal}));
  await check?.();return {workspaceId,sourceId:data.sourceId,...planSummary(source,data.ids)};
 });
}

// The places of a destination inventory: its central stock and its projects.
export async function inventoryMovePlaces(_storage,workspaceId,data,{sourceAccess,check,signal}={}){
 requireValue(validRequest(data,['workspaceId','destinationId'])&&uuid(data.destinationId),'Move request');
 return withAccess(sourceAccess,workspaceId,signal,async access=>{
  const value=await access.useOwner(data.destinationId,async(storage,owner)=>{
   const places=await workspaceInventoryPlaces(storage),book=(await new ProjectModuleReader(storage,owner.workspaceId).context(owner.workspaceId,async ctx=>ctx.book,{domains:[],scoped:false,signal}));
   return {title:book.title,places:places??book.projects.map(project=>({id:project.id,title:project.title,parentId:project.parentId??null}))};
  });
  await check?.();return {workspaceId,destinationId:data.destinationId,...value};
 });
}

// The inventories a project still keeps of its own, from before the workspace
// had one inventory: its own and its lab books', with how many items each holds.
export async function inventoryMoveSources(_storage,workspaceId,data,{sourceAccess,check,signal}={}){
 requireValue(validRequest(data,['workspaceId','projectId'])&&uuid(data.projectId),'Move request');
 return withAccess(sourceAccess,workspaceId,signal,async access=>{
  const stores=[];
  for(const store of await access.ownStores(data.projectId)){
   try{stores.push(await access.useOwner(store.namespaceId,async(storage,owner)=>{
    const reader=new ProjectModuleReader(storage,owner.workspaceId),book=await reader.context(owner.workspaceId,async ctx=>ctx.book,{domains:[],scoped:false,signal});
    const page=await reader.list({workspaceId:owner.workspaceId,type:'resource',limit:1},{signal});
    return {sourceId:owner.workspaceId,labBookId:owner.labBookId,title:book.title,items:page.total};
   }));}
   catch(error){if(!['ACCESS_LOCKED','ACCESS_DENIED','AUTH','NOT_FOUND','ACCESS_UPGRADE'].includes(error.code))throw error;stores.push({sourceId:store.namespaceId,labBookId:store.labBookId,title:'',items:null,locked:true});}
  }
  await check?.();return {workspaceId,projectId:data.projectId,stores:stores.filter(store=>store.items!==0)};
 });
}

// One page of the items a source inventory holds, to choose what to move.
export async function inventoryMoveItems(_storage,workspaceId,data,{sourceAccess,check,signal}={}){
 requireValue(validRequest(data,['workspaceId','sourceId','query','cursor'])&&uuid(data.sourceId)&&text(data.query,256)&&(data.cursor===null||typeof data.cursor==='string'&&data.cursor.length<=8192),'Move request');
 return withAccess(sourceAccess,workspaceId,signal,async access=>{
  const page=await access.useOwner(data.sourceId,(storage,owner)=>new ProjectModuleReader(storage,owner.workspaceId).list({workspaceId:owner.workspaceId,type:'resource',query:data.query,cursor:data.cursor,limit:25},{signal}));
  await check?.();return {...page,workspaceId,sourceId:data.sourceId};
 });
}

// Moves items to another place, in the same inventory or another one.
export async function moveInventoryItems(_storage,workspaceId,data,{sourceAccess,check,signal}={}){
 requireValue(validRequest(data,['workspaceId','commandId','sourceId','destinationId','toProjectId','ids','reason'])&&uuid(data.commandId)&&uuid(data.sourceId)&&uuid(data.destinationId)&&(data.toProjectId===null||uuid(data.toProjectId))&&validIds(data.ids)&&text(data.reason,2000,true),'Move request');
 const {commandId,sourceId,destinationId,toProjectId,ids,reason}=data;
 return withAccess(sourceAccess,workspaceId,signal,async access=>{
  // Within one inventory each item moves in one command of its own.
  if(sourceId===destinationId)return access.useOwner(sourceId,async(storage,owner,{check:current})=>{
   const commands=new ProjectModuleCommands(storage,owner.workspaceId),reader=new ProjectModuleReader(storage,owner.workspaceId),steps=new Map(ids.map(id=>[id,derivedId(commandId,'relocate',id)]));
   const done=await commands.receipts([...steps.values()]);
   for(const id of ids){
    const stepId=steps.get(id);if(done.has(stepId))continue;
    const {entity}=await reader.selected({workspaceId:owner.workspaceId,id},{signal});requireValue(entity?.type==='resource','Choose an existing inventory item','MODULE_REFERENCE');
    await commands.execute({workspaceId:owner.workspaceId,commandId:stepId,action:'resource.relocate',payload:{resourceId:id,expectedRevision:entity.revision,toProjectId,reason}},{signal,check:current});
   }
   await check?.();return {workspaceId,commandId,sourceId,destinationId,toProjectId,moved:ids.map(id=>({sourceId:id,id})),purchases:[],complete:true};
  });
  const finalId=derivedId(commandId,'move-out');
  // The source step is the last one: once its receipt is there, the move is complete.
  const source=await access.useOwner(sourceId,async(storage,owner)=>{
   if((await new ProjectModuleCommands(storage,owner.workspaceId).receipts([finalId])).has(finalId))return null;
   return {owner,read:await readSource(storage,owner,ids,{signal})};
  });
  if(!source){await check?.();return {workspaceId,commandId,sourceId,destinationId,toProjectId,moved:null,purchases:null,complete:true,replayed:true};}
  refusals(source.read,ids);
  const moved=new Map();
  for(const group of moveGroups(source.read)){
   const stepId=derivedId(commandId,'move-in',group.key);
   await access.useOwner(destinationId,async(storage,owner,{check:current})=>{
    const commands=new ProjectModuleCommands(storage,owner.workspaceId),sourceIds=[...group.resourceIds,...group.purchases.map(p=>p.id)];
    if((await commands.receipts([stepId])).has(stepId)){
     // A resumed move: the destination already holds this group. Each of the
     // source's history entries must be there too, or the source changed since.
     const derived=new Map([...sourceIds,...group.history.map(e=>e.id)].map(id=>[id,derivedId(commandId,'id',id)])),present=await commands.usedIds([...derived.values()]);
     for(const id of sourceIds)moved.set(id,present.has(derived.get(id))?derived.get(id):id);
     const destination=await readDestination(storage,owner,{signal}),{payload}=moveInPayload({group,source:source.read,destination,sourceOwner:source.owner,sourceRef:sourceId,destinationId:owner.workspaceId,commandId,used:new Set(),toProjectId,reason});
     const expected=new Set(payload.entities.filter(e=>INVENTORY_HISTORY_TYPES.includes(e.type)).map(e=>e.id));
     for(const id of expected)if(!present.has(id))throw new AppError('INVENTORY_MOVE_CHANGED');
     return;
    }
    const destination=await readDestination(storage,owner,{signal});
    const used=await commands.usedIds([...sourceIds,...source.read.categories.keys(),...source.read.suppliers.keys()].filter((id,index,list)=>list.indexOf(id)===index));
    const {ids:mapped,payload}=moveInPayload({group,source:source.read,destination,sourceOwner:source.owner,sourceRef:sourceId,destinationId:owner.workspaceId,commandId,used,toProjectId,reason});
    await commands.execute({workspaceId:owner.workspaceId,commandId:stepId,action:'inventory.move-in',payload},{signal,check:current});
    for(const id of sourceIds)moved.set(id,mapped.get(id));
   });
  }
  await access.useOwner(sourceId,async(storage,owner,{check:current})=>{
   const read=source.read;
   await new ProjectModuleCommands(storage,owner.workspaceId).execute({workspaceId:owner.workspaceId,commandId:finalId,action:'inventory.move-out',payload:{
    resources:[...read.resources.values()].sort(byId).map(e=>({id:e.id,expectedRevision:e.revision})),
    purchases:[...read.purchases.values()].sort(byId).map(e=>({id:e.id,expectedRevision:e.revision}))
   }},{signal,check:current});
  });
  await check?.();
  return {workspaceId,commandId,sourceId,destinationId,toProjectId,moved:[...source.read.resources.keys()].map(id=>({sourceId:id,id:moved.get(id)})),purchases:[...source.read.purchases.keys()].map(id=>({sourceId:id,id:moved.get(id)})),complete:true};
 });
}
