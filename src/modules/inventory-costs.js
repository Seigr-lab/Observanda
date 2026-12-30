// Costs read from received purchase lines, as the inventory projection keeps
// them (inventory-projection.js purchaseContributions). Every total keeps its
// currency: no exchange rate is ever applied. Averages are rounded to six
// decimals; the totals they come from are exact.
import {AppError} from '../errors.js';
import {withScratch} from '../scratch-work.js';
import {add,negate,compare,divide,multiply} from '../web/modules/quantities.js';
import {stockTracked,assetPlacement} from '../web/modules/inventory-model.js';
import {uuid} from './validation.js';

const plan=c=>c.inventoryProjection?.()??null;
async function title(c,id){const member=await c.member(id);return member?(await c.view(member)).title:null;}
async function* entries(c,prefix,{signal,offset=0}={}){const p=plan(c);if(p)yield* p.index.entriesFrom(p.head,prefix,offset,{signal});}
const count=async(c,prefix)=>{const p=plan(c);return p?p.index.count(p.head,prefix):0;};
const tail=(id,prefix)=>id.slice(prefix.length);

// An item's cost per currency: quantity received, amount spent and average unit cost.
export async function itemCostTotals(c,resourceId,{signal}={}){
 const rows=[];for await(const {id,value} of entries(c,'cost:'+resourceId+':',{signal}))rows.push({currency:tail(id,'cost:'+resourceId+':'),quantity:value.quantity,amount:value.amount,average:compare(value.quantity,'0')>0?divide(value.amount,value.quantity):'0'});
 return rows;
}
export async function itemCosts(c,ids,{history=10,signal}={}){
 if(!Array.isArray(ids)||ids.length>25||new Set(ids).size!==ids.length||!ids.every(uuid)||!Number.isSafeInteger(history)||history<0||history>100)throw new AppError('INVALID');
 const items=[];
 for(const resourceId of ids){
  signal?.throwIfAborted();const member=await c.member(resourceId);if(!member||member.type&&member.type!=='resource')throw new AppError('NOT_FOUND');
  const costs=await itemCostTotals(c,resourceId,{signal}),prefix='price:'+resourceId+':',purchases=await count(c,prefix),p=plan(c);
  const last=p?(await p.index.last(p.head,prefix))?.value??null:null,recent=[];
  for await(const {value} of entries(c,prefix,{signal,offset:Math.max(0,purchases-history)}))recent.unshift({...value,supplier:await title(c,value.supplierId)});
  const suppliers=[];const supplierPrefix='item-supplier:'+resourceId+':';
  for await(const {id} of entries(c,supplierPrefix,{signal})){if(suppliers.length>=25)break;const supplierId=tail(id,supplierPrefix);suppliers.push({id:supplierId,title:await title(c,supplierId)});}
  items.push({id:resourceId,revision:member.revision,costs,last:last&&{...last,supplier:await title(c,last.supplierId)},suppliers,supplierCount:await count(c,supplierPrefix),purchases,recent});
 }
 return items;
}

const periodValid=v=>v===null||typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const totalRow=(map,key,extra,lines,charges)=>{const row=map.get(key)??{...extra,lines:'0',charges:'0',total:'0'};row.lines=add(row.lines,lines);row.charges=add(row.charges,charges);row.total=add(row.lines,row.charges);map.set(key,row);};
// Spending per supplier and per month, with charges, between two months (inclusive).
export async function spending(c,{supplierId=null,from=null,to=null},{signal}={}){
 if(supplierId!==null&&!uuid(supplierId)||!periodValid(from)||!periodValid(to)||from&&to&&from>to)throw new AppError('INVALID');
 const prefix='spend:'+(supplierId?supplierId+':':''),currencies=new Map(),suppliers=new Map(),periods=new Map();
 for await(const {id,value} of entries(c,prefix,{signal})){
  const [supplier,period,currency]=tail(id,'spend:').split(':');if(from&&period<from||to&&period>to)continue;
  totalRow(currencies,currency,{currency},value.lines,value.charges);
  totalRow(suppliers,supplier+':'+currency,{supplierId:supplier,currency},value.lines,value.charges);
  totalRow(periods,period+':'+currency,{period,currency},value.lines,value.charges);
 }
 const named=[];for(const row of suppliers.values())named.push({...row,supplier:await title(c,row.supplierId)});
 return {totals:[...currencies.values()].sort((a,b)=>a.currency.localeCompare(b.currency)),suppliers:named.sort((a,b)=>(a.supplier??'').localeCompare(b.supplier??'')||a.currency.localeCompare(b.currency)),periods:[...periods.values()].sort((a,b)=>b.period.localeCompare(a.period)||a.currency.localeCompare(b.currency))};
}

// A supplier's page: what was spent there and every item bought there, a page at a time.
export async function supplierItems(c,{supplierId,offset=0,limit=25},{signal}={}){
 if(!uuid(supplierId)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>25)throw new AppError('INVALID');
 const prefix='supplier:'+supplierId+':',total=await count(c,prefix),items=[];
 for await(const {id} of entries(c,prefix,{signal,offset})){
  if(items.length>=limit)break;const resourceId=tail(id,prefix),itemPrefix='supplier-item:'+supplierId+':'+resourceId+':',costs=[];
  for await(const {id:key,value} of entries(c,itemPrefix,{signal}))costs.push({currency:tail(key,itemPrefix),quantity:value.quantity,amount:value.amount,average:compare(value.quantity,'0')>0?divide(value.amount,value.quantity):'0'});
  items.push({id:resourceId,title:await title(c,resourceId),costs});
 }
 return {items,total,offset,purchases:await count(c,'supplier-purchase:'+supplierId+':'),...await spending(c,{supplierId},{signal})};
}

// What stock brought to a place, and stock used there, cost: received and
// transferred-in quantities and used quantities, valued at the item's cost.
// An item bought in several currencies is valued in each by that currency's
// share of its cost per unit received, so the shares of one unit add up to it.
export async function placeCosts(c,{projectId=null,offset=0,limit=25},{signal}={}){
 if(projectId!==null&&!uuid(projectId)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>25)throw new AppError('INVALID');
 return withScratch(async work=>{
  const resources=new Map();
  const resource=async id=>{if(resources.has(id))return resources.get(id);const member=await c.member(id),value=member?await c.constraint(member):null;if(resources.size<4096)resources.set(id,value);return value;};
  const accumulate=async(id,field,quantity)=>{const key='r:'+id,value=await work.get(key)??{id,in:'0',used:'0',out:'0',held:'0'};value[field]=add(value[field],quantity);await work.put(key,value);};
  for await(const member of c.members({signal,types:['resource','movement','stock-transfer']})){
   signal?.throwIfAborted();if(member.type&&!['resource','movement','stock-transfer'].includes(member.type))continue;
   const {type,data:d}=await c.constraint(member);
   if(type==='resource'){if(!stockTracked(d)&&assetPlacement({data:d})===projectId)await accumulate(member.id,'held','1');continue;}
   if(type==='stock-transfer'){if(d.toProjectId===projectId)await accumulate(d.resourceId,'in',d.quantity);if(d.fromProjectId===projectId)await accumulate(d.resourceId,'out',d.quantity);continue;}
   if(type!=='movement')continue;
   const place=Object.hasOwn(d,'projectId')?d.projectId:(await resource(d.resourceId))?.data.projectId??null;if(place!==projectId)continue;
   if(compare(d.delta,'0')>0)await accumulate(d.resourceId,'in',d.delta);else await accumulate(d.resourceId,'used',negate(d.delta));
  }
  const rows=[],totals=new Map();
  for await(const value of work.items()){
   if(!value)continue;signal?.throwIfAborted();
   const facts=await resource(value.id);if(facts?.type!=='resource')continue;
   const costs=await itemCostTotals(c,value.id,{signal}),received=costs.reduce((sum,row)=>add(sum,row.quantity),'0');
   const share=row=>compare(received,'0')>0?divide(row.amount,received):'0';
   const held=stockTracked(facts.data)?'0':value.held,brought=stockTracked(facts.data)?value.in:held;
   const values=costs.map(row=>{const unit=share(row);return {currency:row.currency,unit,in:multiplyRound(brought,unit),used:multiplyRound(value.used,unit)};});
   for(const row of values){const total=totals.get(row.currency)??{currency:row.currency,in:'0',used:'0'};total.in=add(total.in,row.in);total.used=add(total.used,row.used);totals.set(row.currency,total);}
   rows.push({id:value.id,title:await title(c,value.id)??'',kind:facts.data.kind,unit:facts.data.unit??'',in:brought,used:value.used,out:value.out,values,priced:costs.length>0});
  }
  rows.sort((a,b)=>a.title.toLowerCase().localeCompare(b.title.toLowerCase())||(a.id<b.id?-1:1));
  return {projectId,total:rows.length,offset,items:rows.slice(offset,offset+limit),totals:[...totals.values()].sort((a,b)=>a.currency.localeCompare(b.currency))};
 },{signal});
}
// A quantity at a rounded unit value, rounded again to six decimals.
const multiplyRound=(quantity,unit)=>divide(multiply(divide(quantity,'1'),unit),'1');
