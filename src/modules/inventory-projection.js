import {ObjectIndex,validIndexRef} from '../object-index.js';
import {writeCatalogueRows} from '../catalogue-writes.js';
import {withScratch} from '../scratch-work.js';
import {digest,serialize} from '../storage-format.js';
import {AppError} from '../errors.js';
import {add,negate,compare} from '../web/modules/quantities.js';
import {stockTracked,assetPlacement} from '../web/modules/inventory-model.js';
import {localBOMResource} from '../web/modules/bom-model.js';
import {lineAmount,chargeAmount} from '../web/modules/purchase-model.js';
import {moduleStateRow} from './read-state.js';
const fail=()=>{throw new AppError('CATALOGUE_DAMAGED');};
const hash=value=>digest(serialize(value));
const placeKey=place=>place===undefined?'~':place===null?'-':place;
export const inventoryPlace=key=>key==='~'?undefined:key==='-'?null:key;
const quantity=()=>({stockRefs:0,usageRefs:0,physical:'0',reserved:'0',used:'0',scrapped:'0',builds:0});
const total=()=>({usageRefs:0,used:'0',scrapped:'0',builds:0});
const empty=value=>Object.values(value).every(value=>value===0||value==='0');
const count=(value,delta)=>{const next=value+delta;if(!Number.isSafeInteger(next)||next<0)fail();return next;};

// Legacy stock facts without projectId follow the resource's current owner.
// Keep that lane symbolic so an ownership edit never rewrites its ledger.
export function* inventoryContributions(entity,workspaceId){
 const {type,id,data:d}=entity;
 if(type==='resource'){yield {resource:id,place:stockTracked(d)?d.projectId??null:assetPlacement(entity),scope:true};return;}
 if(type==='stock-transfer'){
  yield {resource:d.resourceId,place:d.fromProjectId,scope:true,stock:true,physical:negate(d.quantity)};
  yield {resource:d.resourceId,place:d.toProjectId,scope:true,stock:true,physical:d.quantity};return;
 }
 if(type==='movement'||type==='reservation'){
  yield {resource:d.resourceId,place:d.projectId,scope:Object.hasOwn(d,'projectId'),stock:true,physical:type==='movement'?d.delta:'0',reserved:type==='reservation'&&d.status==='active'?d.quantity:'0'};
  if(type==='reservation'&&d.managed?.settlement?.action==='finish')yield {resource:d.resourceId,place:d.projectId,usage:true,used:d.managed.settlement.used,scrapped:d.managed.settlement.scrapped,build:'managed:'+d.managed.bom.workspaceId+':'+d.managed.bom.id};
 }
 if(type==='purchase'){yield* purchaseContributions(id,d);return;}
 if(type==='bom'&&d.status==='finished'&&!d.externalStock){
  const lines=new Map(d.lines.map(line=>[line.id,line]));
  for(const usage of d.usage){const line=lines.get(usage.lineId),resource=localBOMResource(line,workspaceId);if(resource)yield {resource,place:line.sourceProjectId,usage:true,used:usage.used,scrapped:usage.scrapped,build:'local:'+id};}
 }
}

// What a purchase adds: which items each supplier sells (any line of a purchase
// that is not cancelled), and from received lines the item's cost and price
// history and the supplier's spending per month, with charges. Totals keep
// their currency; amounts are counted with VAT (purchase-model.js).
export function* purchaseContributions(id,d){
 const supplier=d.supplierId,currency=d.currency;
 yield {ref:'supplier-purchase:'+supplier+':'+id};
 if(d.status==='cancelled')return;
 let lines='0',received=false;
 for(const line of d.lines){
  yield {ref:'supplier:'+supplier+':'+line.resourceId};yield {ref:'item-supplier:'+line.resourceId+':'+supplier};
  if(compare(line.received,'0')<=0)continue;
  const amount=lineAmount(line,d);received=true;lines=add(lines,amount);
  yield {sum:'cost:'+line.resourceId+':'+currency,values:{quantity:line.received,amount}};
  yield {sum:'supplier-item:'+supplier+':'+line.resourceId+':'+currency,values:{quantity:line.received,amount}};
  yield {point:'price:'+line.resourceId+':'+d.orderDate+':'+id+':'+line.id,value:{purchaseId:id,lineId:line.id,supplierId:supplier,partNumber:line.partNumber,orderDate:d.orderDate,currency,unitPrice:line.unitPrice,pricesIncludeVat:d.pricesIncludeVat,vatRate:d.vatRate,quantity:line.quantity,received:line.received}};
 }
 if(received)yield {sum:'spend:'+supplier+':'+d.orderDate.slice(0,7)+':'+currency,values:{lines,charges:d.charges.reduce((total,charge)=>add(total,chargeAmount(charge,d)),'0')}};
}

// The same delta algebra serves transactional maintenance and the independent
// full-ledger reconciliation. Only the latter reads every retained fact.
export async function applyInventoryContribution(change,item,direction){
 const place=placeKey(item.place),q='quantity:'+item.resource+':'+place,t='total:'+item.resource;
 const adjust=(value,delta)=>add(value,direction===1?delta:negate(delta));
 const reference=async key=>{let transition;await change(key,previous=>{const before=previous?.count??0,after=count(before,direction);transition=Number(after>0)-Number(before>0);return after?{count:after}:null;});return transition;};
 if(item.ref){await reference(item.ref);return;}
 if(item.sum){await change(item.sum,previous=>{const value={refs:count(previous?.refs??0,direction)};for(const [key,amount] of Object.entries(item.values))value[key]=adjust(previous?.[key]??'0',amount);return value.refs?value:null;});return;}
 if(item.point){await change(item.point,previous=>{if(direction===1&&previous||direction===-1&&!previous)fail();return direction===1?item.value:null;});return;}
 if(item.scope)await reference('scope:'+place+':'+item.resource);
 if(item.stock||item.usage)await change(q,previous=>{
  const value=previous??quantity();value.stockRefs=count(value.stockRefs,item.stock?direction:0);value.usageRefs=count(value.usageRefs,item.usage?direction:0);
  for(const key of ['physical','reserved','used','scrapped'])value[key]=adjust(value[key],item[key]??'0');return empty(value)?null:value;
 });
 if(item.usage)await change(t,previous=>{const value=previous??total();value.usageRefs=count(value.usageRefs,direction);for(const key of ['used','scrapped'])value[key]=adjust(value[key],item[key]??'0');return empty(value)?null:value;});
 if(item.build){
  const local=await reference('build:'+item.resource+':'+place+':'+item.build),global=await reference('build-total:'+item.resource+':'+item.build);
  if(local)await change(q,previous=>{const value=previous??quantity();value.builds=count(value.builds,local);return empty(value)?null:value;});
  if(global)await change(t,previous=>{const value=previous??total();value.builds=count(value.builds,global);return empty(value)?null:value;});
 }
}

export class InventoryProjection{
 constructor(catalogue){this.catalogue=catalogue;this.store=catalogue.store;this.tree=new ObjectIndex(this.store,{namespace:'module-stock-index:',cacheReads:true});}
 static valid(value){return value?.version===1&&Object.keys(value).sort().join()==='root,version'&&validIndexRef(value.root);}
 check(head){if(head.stockIndex!==undefined&&!InventoryProjection.valid(head.stockIndex))fail();}
 available(head){this.check(head);return !!head.stockIndex||(head.memberVersion===1?head.root?.count??0:head.entities.length)===0;}
 async value(entry){
  if(!entry)return null;const slot='module-stock-value:'+digest(entry.id),row=await moduleStateRow(this.store,slot);if(!row)fail();
  const value=this.store.decode('state',slot,row.payload);if(value?.id!==entry.id||hash(value)!==entry.revision)fail();return value.value;
 }
 async get(head,id){this.check(head);return this.value(await this.tree.find(head.stockIndex??{root:null},id));}
 async *entries(head,prefix,{signal}={}){
  this.check(head);const index=head.stockIndex??{root:null},lower=await this.tree.rank(index,prefix),upper=await this.tree.rank(index,prefix+'\uffff');
  for(let at=lower;at<upper;at++){signal?.throwIfAborted();const entry=await this.tree.entryAt(index,at);if(!entry?.id.startsWith(prefix))fail();yield {id:entry.id,value:await this.value(entry)};}
 }
 // The last entry under a prefix, such as an item's latest purchase price.
 async last(head,prefix){
  this.check(head);const index=head.stockIndex??{root:null},lower=await this.tree.rank(index,prefix),upper=await this.tree.rank(index,prefix+'\uffff');
  if(upper<=lower)return null;const entry=await this.tree.entryAt(index,upper-1);if(!entry?.id.startsWith(prefix))fail();return {id:entry.id,value:await this.value(entry)};
 }
 async count(head,prefix){this.check(head);const index=head.stockIndex??{root:null};return await this.tree.rank(index,prefix+'\uffff')-await this.tree.rank(index,prefix);}
 // Entries under a prefix from a position, for paging a long list such as a supplier's items.
 async *entriesFrom(head,prefix,offset,{signal}={}){
  this.check(head);const index=head.stockIndex??{root:null},lower=await this.tree.rank(index,prefix),upper=await this.tree.rank(index,prefix+'\uffff');
  for(let at=lower+offset;at<upper;at++){signal?.throwIfAborted();const entry=await this.tree.entryAt(index,at);if(!entry?.id.startsWith(prefix))fail();yield {id:entry.id,value:await this.value(entry)};}
 }
 async flush(){
  await this.tree.writePending();
 }
 async replace(root,before,after,workspaceId){
  const change=async(id,update)=>{
   const prior=await this.value(await this.tree.find({root},id)),value=update(prior),slot='module-stock-value:'+digest(id),wrapped=value===null?null:{id,value};
   await writeCatalogueRows(this.store.db,'state',[[slot,wrapped===null?null:this.store.encode('state',slot,wrapped)]]);
   root=await this.tree.change(root,id,wrapped===null?null:hash(wrapped));await this.tree.writePending({whenLarge:true});
  };
  if(before)for(const item of inventoryContributions(before,workspaceId))await applyInventoryContribution(change,item,-1);
  if(after)for(const item of inventoryContributions(after,workspaceId))await applyInventoryContribution(change,item,1);
  await this.tree.writePending({whenLarge:true});return root;
 }
 async prepare(head){
  this.check(head);if(head.stockIndex)return head.stockIndex.root;
  let root=null;for await(const member of this.catalogue.members(head))root=await this.replace(root,null,await this.catalogue.constraint(head,member),head.workspaceId);await this.flush();return root;
 }
 async verify(head){
  this.check(head);if(!head.stockIndex)return;
  await withScratch(async work=>{
   let count=0;const change=async(id,update)=>{const prior=await work.get(id),value=update(prior?.value??null);count+=Number(value!==null)-Number(!!prior);if(value===null)await work.remove(id);else await work.put(id,{id,value});};
   for await(const member of this.catalogue.members(head))for(const item of inventoryContributions(await this.catalogue.constraint(head,member),head.workspaceId))await applyInventoryContribution(change,item,1);
   if(count!==(head.stockIndex.root?.count??0))fail();
   for await(const expected of work.items()){const actual=await this.get(head,expected.id);if(hash(actual)!==hash(expected.value))fail();}
  });
 }
}

export async function projectedStockBalance(plans,resourceId,owner,projects){
 let physical='0',reserved='0';
 for(const {index,head} of plans)for await(const {id,value} of index.entries(head,'quantity:'+resourceId+':')){
  const place=inventoryPlace(id.slice(('quantity:'+resourceId+':').length));if(projects&&!projects.has(place===undefined?owner:place))continue;
  physical=add(physical,value.physical);reserved=add(reserved,value.reserved);
 }
 return {physical,reserved,available:add(physical,negate(reserved))};
}

export async function mergeInventoryProjection(plans,resources,row,{work,scope,signal}={}){
 for(const item of resources.values())for(let owner=0;owner<plans.length;owner++){
  signal?.throwIfAborted();
  const {index,head}=plans[owner];
  for await(const {id,value} of index.entries(head,'quantity:'+item.id+':',{signal})){
   const key=inventoryPlace(id.slice(('quantity:'+item.id+':').length)),place=key===undefined?item.data.projectId??null:key;
   if(!stockTracked(item.data)&&!value.usageRefs)continue;const target=row(item,place);
   for(const field of ['used','scrapped'])target[field]=add(target[field],value[field]);target.builds+=value.builds;
   if(stockTracked(item.data))for(const field of ['physical','reserved'])target[field]=add(target[field],value[field]);
   if(scope?.has(place))for(const field of ['used','scrapped'])item.usage[field]=add(item.usage[field],value[field]);
  }
  if(!scope){const value=await index.get(head,'total:'+item.id);if(value){for(const field of ['used','scrapped'])item.usage[field]=add(item.usage[field],value[field]);item.usage.builds+=value.builds;}}
  else for(const place of scope){const prefix='build:'+item.id+':'+placeKey(place)+':';for await(const {id} of index.entries(head,prefix,{signal}))if(await work.add(JSON.stringify([owner,item.id,id.slice(prefix.length)])))item.usage.builds++;}
 }
 signal?.throwIfAborted();
}

