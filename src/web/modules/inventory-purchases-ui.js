// Suppliers, purchases and costs in the Inventory module. Forms edit drafts the
// module editor owns; receiving a purchase line is a command of its own.
import '../i18n/catalogues/inventoryPurchases.js';
import '../i18n/catalogues/inventoryData.js';
import {t,language} from '../i18n/index.js';
import {m,inventoryLocation} from './editor-presentation.js';
import {inventoryPlaces} from './inventory-stock-ui.js';
import {inventoryPurchasesClient} from './inventory-purchases-client.js';
import {compare} from './quantities.js';
import {CHARGE_KINDS,PURCHASE_STATUSES,purchaseQuantity,purchaseAmount,vatRate,currencyCode,supplierWebsite,purchaseStatus,purchaseTotals,remainingQuantity} from './purchase-model.js';
const tr=(key,values)=>t('inventoryPurchases',key,values),dt=(key,values)=>t('inventoryData',key,values);
const none=(c,label='')=>`<span aria-hidden="true">—</span>${label?`<span class="module-visually-hidden">${c.esc(label)}</span>`:''}`;
const orderDay=date=>new Date(date+'T00:00:00').toLocaleDateString(language());
const statusKeys={ordered:'statusOrdered','partly-received':'statusPartlyReceived',received:'statusReceived',cancelled:'statusCancelled'};
export const purchaseStatusLabel=status=>statusKeys[status]?tr(statusKeys[status]):status;
const chargeKeys={shipping:'chargeShipping',service:'chargeService',customs:'chargeCustoms',other:'chargeOther'};
const chargeLabel=kind=>chargeKeys[kind]?tr(chargeKeys[kind]):kind;
// Amounts are shown in their own currency, never converted.
export function formatMoney(amount,currency,{unit=false}={}){
 try{return new Intl.NumberFormat(language(),{style:'currency',currency,...(unit?{maximumFractionDigits:6}:{})}).format(amount);}catch{return amount+' '+currency;}
}
const today=()=>new Date().toISOString().slice(0,10);
const currencies=()=>{try{return Intl.supportedValuesOf('currency');}catch{return [];}};
function currencyName(code){try{return new Intl.DisplayNames(language(),{type:'currency'}).of(code)??code;}catch{return code;}}
const supplierLink=(c,id)=>id?c.links([{workspaceId:c.services.state.book.id,type:'supplier',id}]):'';

export const supplierTypes=()=>[
 {id:'supplier',label:tr('suppliers'),singular:tr('supplierType'),empty:tr('supplierEmpty')},
 {id:'purchase',label:tr('purchases'),singular:tr('purchaseType'),statuses:PURCHASE_STATUSES.map(id=>[id,purchaseStatusLabel(id)]),empty:tr('purchaseEmpty')}
];
export const blankSupplier=()=>({name:'',website:'',country:'',currency:'',pricesIncludeVat:false,notes:'',links:[]});
export const blankPurchase=()=>({supplierId:null,orderNumber:'',invoiceNumber:'',orderDate:today(),currency:'',pricesIncludeVat:false,vatRate:'0',lines:[],charges:[],status:'ordered',cancelled:false,notes:'',links:[]});

export function inventoryPurchasesUI(services){
 let client=null,supplierChoices=null,supplierSearch='',supplierFilter=null,receiving=null,searchTimer=null;
 const loadSupplierChoices=async(c,query='')=>{
  try{const reply=await services.api('/api/modules/items',{workspaceId:services.state.book.id,type:'supplier',query,status:'',limit:25},{adopt:false});supplierChoices=Array.isArray(reply?.items)?reply.items.map(item=>({id:item.id,title:item.title})):[];}
  catch{supplierChoices=[];}
  if(!c.current)c.draw();
 };
 const supplierEntity=async id=>{const reply=await services.api('/api/modules/item',{workspaceId:services.state.book.id,id});if(reply.entity?.id!==id||reply.entity.type!=='supplier')throw Error(tr('costsInvalid'));return reply.entity;};
 const views={
  card(item,c){
   if(!item.costs.length&&!item.suppliers.length)return `<p class="muted">${c.esc(tr('noPurchases'))}</p>`;
   const last=item.last;
   return `<dl class="module-metrics inventory-cost-metrics">${last?`<div><dt>${c.esc(tr('lastPrice'))}</dt><dd>${c.esc(formatMoney(last.unitPrice,last.currency,{unit:true}))}</dd></div>`:''}${item.costs.map(row=>`<div><dt>${c.esc(tr('averageCost'))}</dt><dd>${c.esc(formatMoney(row.average,row.currency,{unit:true}))}</dd></div>`).join('')}</dl>${item.suppliers.length?`<p class="inventory-suppliers"><strong>${c.esc(tr('boughtFrom'))}</strong> ${c.esc(item.suppliers.map(s=>s.title??'').join(', '))}${item.supplierCount>item.suppliers.length?' '+c.esc(tr('moreSuppliers',{count:item.supplierCount-item.suppliers.length})):''}</p>`:''}`;
  },
  // One cost cell of an item's row in the item list: its last price, its average cost in each currency, or whom it was bought from.
  cell(item,column,c){
   if(column==='lastPrice')return item.last?`<span class="module-number">${c.esc(formatMoney(item.last.unitPrice,item.last.currency,{unit:true}))}</span>`:none(c,tr('noPurchases'));
   if(column==='averageCost')return item.costs.length?item.costs.map(row=>`<span class="module-number">${c.esc(formatMoney(row.average,row.currency,{unit:true}))}</span>`).join('<br>'):none(c);
   if(column==='supplier')return item.suppliers.length?c.esc(item.suppliers.map(s=>s.title??'').join(', ')+(item.supplierCount>item.suppliers.length?' '+tr('moreSuppliers',{count:item.supplierCount-item.suppliers.length}):'')):none(c);
   return '';
  },
  item(item,c){
   if(!item)return client.message('item');
   const {esc}=c;
   const totals=item.costs.length?`<div class="inventory-allocation-table"><table><caption>${esc(tr('costs'))}</caption><thead><tr><th scope="col">${esc(tr('currency'))}</th><th scope="col">${esc(tr('receivedQuantity'))}</th><th scope="col">${esc(tr('totalSpent'))}</th><th scope="col">${esc(tr('averageCost'))}</th></tr></thead><tbody>${item.costs.map(row=>`<tr><th scope="row">${esc(row.currency)}</th><td>${esc(row.quantity)}</td><td>${esc(formatMoney(row.amount,row.currency))}</td><td>${esc(formatMoney(row.average,row.currency,{unit:true}))}</td></tr>`).join('')}</tbody></table></div>`:`<p class="muted">${esc(tr('noPurchases'))}</p>`;
   const history=item.recent.map(row=>`<article class="module-ledger"><div><strong>${esc(formatMoney(row.unitPrice,row.currency,{unit:true}))}</strong><p>${esc([row.supplier??'',row.partNumber].filter(Boolean).join(' · '))}</p><p>${esc(tr('receivedOf',{received:row.received,quantity:row.quantity}))}${row.pricesIncludeVat?'':' · '+esc(tr('vatExcluded',{rate:row.vatRate}))}</p><button type="button" class="text-button" data-action="module-open" data-module-id="resources" data-module-path="purchase/${esc(row.purchaseId)}">${esc(tr('openPurchase'))}</button></div><time>${esc(new Date(row.orderDate+'T00:00:00').toLocaleDateString(language()))}</time></article>`).join('');
   return `${views.card(item,c)}${totals}<h3>${esc(tr('purchaseHistory'))}</h3>${history||`<p class="muted">${esc(tr('noPurchases'))}</p>`}${item.purchases>item.recent.length?`<p class="muted">${esc(tr('olderPurchases',{count:item.purchases-item.recent.length}))}</p>`:''}<p class="muted">${esc(tr('vatIncludedNote'))}</p>`;
  },
  spendingTables(result,c){
   const {esc}=c;
   const table=(caption,head,rows)=>`<div class="inventory-allocation-table"><table><caption>${esc(caption)}</caption><thead><tr>${head.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
   const amounts=row=>`<td>${esc(formatMoney(row.lines,row.currency))}</td><td>${esc(formatMoney(row.charges,row.currency))}</td><td>${esc(formatMoney(row.total,row.currency))}</td>`;
   if(!result.totals.length)return `<p class="muted">${esc(tr('noSpending'))}</p>`;
   return table(tr('spentTotal'),[tr('currency'),tr('lineAmounts'),tr('chargesTotal'),tr('purchaseTotal')],result.totals.map(row=>`<tr><th scope="row">${esc(row.currency)}</th>${amounts(row)}</tr>`))
    +table(tr('byPeriod'),[tr('period'),tr('currency'),tr('lineAmounts'),tr('chargesTotal'),tr('purchaseTotal')],result.periods.map(row=>`<tr><th scope="row">${esc(row.period)}</th><td>${esc(row.currency)}</td>${amounts(row)}</tr>`));
  },
  spending(result,c){
   const {esc}=c;
   const bySupplier=result.suppliers.length?`<div class="inventory-allocation-table"><table><caption>${esc(tr('bySupplier'))}</caption><thead><tr><th scope="col">${esc(tr('supplier'))}</th><th scope="col">${esc(tr('currency'))}</th><th scope="col">${esc(tr('lineAmounts'))}</th><th scope="col">${esc(tr('chargesTotal'))}</th><th scope="col">${esc(tr('purchaseTotal'))}</th></tr></thead><tbody>${result.suppliers.map(row=>`<tr><th scope="row">${esc(row.supplier??'')}</th><td>${esc(row.currency)}</td><td>${esc(formatMoney(row.lines,row.currency))}</td><td>${esc(formatMoney(row.charges,row.currency))}</td><td>${esc(formatMoney(row.total,row.currency))}</td></tr>`).join('')}</tbody></table></div>`:'';
   return views.spendingTables(result,c)+bySupplier;
  },
  supplier(result,c){
   const {esc}=c;
   const items=result.items.map(item=>`<article class="module-item"><h3>${esc(item.title??'')}</h3>${item.costs.map(row=>`<p>${esc(tr('itemBoughtSummary',{quantity:row.quantity,amount:formatMoney(row.amount,row.currency),average:formatMoney(row.average,row.currency,{unit:true})}))}</p>`).join('')}<button type="button" class="button" data-action="module-open" data-module-id="resources" data-module-path="resource/${esc(item.id)}">${esc(tr('openItem'))}</button></article>`).join('');
   const pages=result.total>25?`<nav class="module-actions">${c.button(tr('previous'),'supplier-items-page',`data-direction="previous" ${result.offset?'':'disabled'}`)}${c.button(tr('next'),'supplier-items-page',`data-direction="next" ${result.offset+result.items.length<result.total?'':'disabled'}`)}</nav>`:'';
   return `${views.spendingTables(result,c)}<h3>${esc(tr('itemsBought'))}</h3>${result.total?`<p role="status">${esc(tr('range',{first:result.offset+1,last:result.offset+result.items.length,total:result.total}))}</p><div class="module-collection">${items}</div>${pages}`:`<p class="muted">${esc(tr('noItemsBought'))}</p>`}<p class="muted">${esc(tr('vatIncludedNote'))}</p>`;
  },
  place(result,c){
   const {esc}=c;
   const rows=result.items.map(item=>`<tr><th scope="row">${esc(item.title)}</th><td>${esc(item.in+(item.unit?' '+item.unit:''))}</td><td>${esc(item.used+(item.unit?' '+item.unit:''))}</td><td>${item.priced?esc(item.values.map(v=>formatMoney(v.in,v.currency)).join(' + ')):esc(tr('unpriced'))}</td><td>${item.priced?esc(item.values.map(v=>formatMoney(v.used,v.currency)).join(' + ')):''}</td></tr>`).join('');
   const pages=result.total>25?`<nav class="module-actions">${c.button(tr('previous'),'place-costs-page',`data-direction="previous" ${result.offset?'':'disabled'}`)}${c.button(tr('next'),'place-costs-page',`data-direction="next" ${result.offset+result.items.length<result.total?'':'disabled'}`)}</nav>`:'';
   return `${result.totals.length?`<dl class="module-metrics">${result.totals.map(row=>`<div><dt>${esc(tr('valueIn'))} · ${esc(row.currency)}</dt><dd>${esc(formatMoney(row.in,row.currency))}</dd></div><div><dt>${esc(tr('valueUsed'))} · ${esc(row.currency)}</dt><dd>${esc(formatMoney(row.used,row.currency))}</dd></div>`).join('')}</dl>`:''}${result.total?`<div class="inventory-allocation-table"><table><caption>${esc(tr('placeCosts'))}</caption><thead><tr><th scope="col">${esc(tr('item'))}</th><th scope="col">${esc(tr('broughtIn'))}</th><th scope="col">${esc(tr('usedHere'))}</th><th scope="col">${esc(tr('valueIn'))}</th><th scope="col">${esc(tr('valueUsed'))}</th></tr></thead><tbody>${rows}</tbody></table></div>${pages}`:`<p class="muted">${esc(tr('noPlaceCosts'))}</p>`}<p class="muted">${esc(tr('placeCostsHelp'))}</p>`;
  },
  purchase(e){return purchaseCard(e,current);}
 };
 let current=null;
 function purchaseCard(e,c){
  return `<article class="module-item"><div class="module-item-heading"><h3>${c.esc(e.title)}</h3><span class="status-badge">${c.esc(purchaseStatusLabel(e.status))}</span></div>${e.orderDate?`<p class="muted">${c.esc(new Date(e.orderDate+'T00:00:00').toLocaleDateString(language()))} · ${c.esc(e.currency??'')}</p>`:''}${c.button(tr('openPurchase'),'edit',`data-id="${c.esc(e.id)}" data-type="purchase"`)}</article>`;
 }
 function linesForm(d,c){
  const {esc,field}=c,v=d.data;
  const rows=v.lines.map((line,i)=>{
   const received=compare(line.received,'0')>0,attrs=key=>`data-purchase-line="${esc(line.id)}" data-purchase-key="${key}"`;
   return `<fieldset class="module-block purchase-line" data-purchase-line-row="${esc(line.id)}"><legend>${esc(tr('line',{number:i+1}))}</legend><div class="form-grid">${field(esc(tr('item')),c.itemField('line-'+line.id,tr('chooseItem')))}${field(esc(tr('partNumber')),`<input ${attrs('partNumber')} maxlength="160" value="${esc(line.partNumber)}">`)}${field(esc(tr('quantity')),`<input ${attrs('quantity')} inputmode="decimal" required value="${esc(line.quantity)}">`)}${field(esc(tr('unitPrice')),`<input ${attrs('unitPrice')} inputmode="decimal" required value="${esc(line.unitPrice)}">`)}</div><p class="muted">${esc(tr('receivedOf',{received:line.received,quantity:line.quantity||'0'}))}</p>${received?'':c.button(tr('removeLine'),'purchase-remove-line',`data-line="${esc(line.id)}"`,'subtle')}</fieldset>`;
  }).join('');
  const charges=v.charges.map((charge,i)=>{
   const attrs=key=>`data-purchase-charge="${esc(charge.id)}" data-purchase-key="${key}"`,kinds=CHARGE_KINDS.includes(charge.kind)?CHARGE_KINDS:[...CHARGE_KINDS,charge.kind];
   return `<fieldset class="module-block purchase-charge"><legend>${esc(tr('charge',{number:i+1}))}</legend><div class="form-grid">${field(esc(tr('chargeKind')),`<select ${attrs('kind')}>${kinds.map(kind=>c.option(kind,chargeLabel(kind),charge.kind)).join('')}</select>`)}${field(esc(tr('chargeLabel')),`<input ${attrs('label')} maxlength="160" value="${esc(charge.label)}" ${charge.kind==='other'?'required':''}>`)}${field(esc(tr('amount')),`<input ${attrs('amount')} inputmode="decimal" required value="${esc(charge.amount)}">`)}</div>${c.button(tr('removeCharge'),'purchase-remove-charge',`data-charge="${esc(charge.id)}"`,'subtle')}</fieldset>`;
  }).join('');
  return `<section class="module-block"><h2>${esc(tr('lines'))}</h2>${rows||`<p class="muted">${esc(tr('noLines'))}</p>`}${c.button(tr('addLine'),'purchase-add-line')}</section><section class="module-block"><h2>${esc(tr('charges'))}</h2>${charges||`<p class="muted">${esc(tr('noCharges'))}</p>`}${c.button(tr('addCharge'),'purchase-add-charge')}</section>`;
 }
// Totals follow every typed amount without redrawing the form, so the field keeps its focus.
 function refreshTotals(c){const node=document.querySelector('.module-workbench [data-purchase-totals]'),d=c.current;if(node&&d?.type==='purchase')node.innerHTML=totalsView(d.data,c);}
 function totalsView(v,c){
  try{
   const totals=purchaseTotals(v);
   return `<dl class="module-metrics"><div><dt>${c.esc(tr('orderedTotal'))}</dt><dd>${c.esc(formatMoney(totals.ordered,v.currency))}</dd></div><div><dt>${c.esc(tr('receivedTotal'))}</dt><dd>${c.esc(formatMoney(totals.received,v.currency))}</dd></div><div><dt>${c.esc(tr('chargesTotal'))}</dt><dd>${c.esc(formatMoney(totals.charges,v.currency))}</dd></div><div><dt>${c.esc(tr('purchaseTotal'))}</dt><dd>${c.esc(formatMoney(totals.total,v.currency))}</dd></div></dl><p class="muted">${c.esc(tr('vatIncludedNote'))}</p>`;
  }catch{return '';}
 }
 const currencyField=(c,key,label)=>`${c.field(c.esc(label),`<input data-module-field="${key}" list="inventory-currencies" required maxlength="3" autocomplete="off" value="${c.esc(c.current.data[key]??'')}" aria-describedby="inventory-currency-help">`)}<datalist id="inventory-currencies">${currencies().map(code=>`<option value="${code}">${c.esc(currencyName(code))}</option>`).join('')}</datalist><p class="muted" id="inventory-currency-help">${c.esc(tr('currencyHelp'))}</p>`;
 function receiveView(c){
  const d=c.current,v=d.data,{esc}=c;
  if(v.cancelled)return `<section class="module-block"><p>${esc(tr('cancelledPurchase'))}</p></section>`;
  if(d.expectedRevision===null||JSON.stringify(d.data)!==JSON.stringify(d.base))return `<section class="module-block"><p>${esc(tr('saveBeforeReceive'))}</p></section>`;
  const rows=v.lines.map(line=>{
   const remaining=remainingQuantity(line),open=receiving?.lineId===line.id;
   const head=`<h3>${c.itemLabel(line.resourceId)}</h3><p>${esc([line.partNumber,tr('receivedOf',{received:line.received,quantity:line.quantity})].filter(Boolean).join(' · '))}</p>`;
   if(!open)return `<article class="module-ledger"><div>${head}</div>${compare(remaining,'0')>0?c.button(tr('receive'),'purchase-receive-open',`data-line="${esc(line.id)}"`):`<span class="status-badge">${esc(tr('fullyReceived'))}</span>`}</article>`;
   const r=receiving.values,places=inventoryPlaces(c);
   return `<form data-module-form data-operation="purchase-receive" class="module-block inventory-transaction"><h3>${esc(tr('receiveLine'))}</h3>${head}<p class="muted">${esc(tr('remaining',{quantity:remaining}))}</p>${c.field(esc(tr('receiveQuantity')),`<input data-receive-field="quantity" inputmode="decimal" required value="${esc(r.quantity)}">`)}${c.field(esc(tr('receiveAt')),`<select data-receive-field="projectId">${places.map(([id,label])=>c.option(id??'workspace',label,r.projectId)).join('')}</select>`)}${c.field(esc(tr('receiveReason')),`<textarea data-receive-field="reason" required rows="2">${esc(r.reason)}</textarea>`)}<p class="muted">${esc(tr('receiveHelp'))}</p><div class="module-actions">${c.button(tr('cancel'),'purchase-receive-cancel')}<button class="button primary" type="submit">${esc(tr('receiveSubmit'))}</button></div></form>`;
  }).join('');
  return `<section class="module-block"><h2>${esc(tr('receiveTitle'))}</h2><p>${esc(purchaseStatusLabel(purchaseStatus(v)))}</p>${rows||`<p class="muted">${esc(tr('noLines'))}</p>`}</section>`;
 }
 function checkPurchase(v){
  if(!v.supplierId)throw new Error(tr('chooseSupplierFirst'));
  if(!currencyCode(v.currency))throw new Error(tr('invalidCurrency'));
  if(!vatRate(v.vatRate))throw new Error(tr('invalidVat'));
  for(const line of v.lines){if(!line.resourceId)throw new Error(tr('chooseLineItem'));if(!purchaseQuantity(line.quantity)||compare(line.quantity,'0')<=0||!purchaseAmount(line.unitPrice))throw new Error(tr('invalidAmount'));if(compare(line.quantity,line.received)<0)throw new Error(tr('quantityBelowReceived'));}
  for(const charge of v.charges)if(!purchaseAmount(charge.amount,{negative:true}))throw new Error(tr('invalidAmount'));
 }
 return {
  types:supplierTypes,
  setup(c){current=c;client=inventoryPurchasesClient(c,{views});},
  get client(){return client;},
  blank(type){return type==='supplier'?blankSupplier():type==='purchase'?blankPurchase():null;},
  // The supplier filter of the item list: purchases from that supplier name the items it matches.
  listQuery:type=>type==='resource'&&supplierFilter?{supplierId:supplierFilter.id}:{},
  listTools(type,c){
   if(type.id!=='resource')return '';
   if(!supplierChoices)void loadSupplierChoices(c,supplierSearch);
   const choices=[...(supplierFilter&&!(supplierChoices??[]).some(s=>s.id===supplierFilter.id)?[supplierFilter]:[]),...(supplierChoices??[])];
   // Bare fields: the list's filter bar lays them out beside the search.
   return `${c.field(c.esc(tr('supplierFilter')),`<select data-module-list-input="supplier-filter" data-supplier-filter>${c.option('',tr('anySupplier'),supplierFilter?.id??'')}${choices.map(s=>c.option(s.id,s.title,supplierFilter?.id??'')).join('')}</select>`)}${c.field(c.esc(tr('searchSuppliers')),`<input type="search" data-supplier-filter-search maxlength="256" value="${c.esc(supplierSearch)}">`)}`;
  },
  listInput(el,c){
   if(el.hasAttribute('data-supplier-filter')){const choice=(supplierChoices??[]).find(s=>s.id===el.value)??(supplierFilter?.id===el.value?supplierFilter:null);supplierFilter=el.value&&choice?{id:choice.id,title:choice.title}:null;return true;}
   return false;
  },
  extraList(type,c){
   if(type.id==='purchase')return `<section class="module-block"><h2>${c.esc(tr('spending'))}</h2><div class="form-grid">${c.field(c.esc(tr('spendingFrom')),`<input type="month" data-spending-field="from" value="${c.esc(client.filters.spending.from)}">`)}${c.field(c.esc(tr('spendingTo')),`<input type="month" data-spending-field="to" value="${c.esc(client.filters.spending.to)}">`)}</div><div data-spending-report>${client.get('spending')?views.spending(client.get('spending'),c):client.message('spending')}</div><p class="muted">${c.esc(tr('vatIncludedNote'))}</p></section>`;
   if(type.id==='resource'&&(c.scopeId||!c.recursive)){const place=c.scopeId??null;return `<section class="module-block"><h2>${c.esc(tr('placeCostsAt',{location:inventoryLocation(c.locationBook,place)}))}</h2><div data-place-costs>${client.get('place')?views.place(client.get('place'),c):client.message('place')}</div></section>`;}
   return '';
  },
  // A supplier's or a purchase's card, where a list shows cards.
  summaryCard(e,c){
   if(e.type==='supplier')return `<h2>${c.esc(e.title)}</h2>${e.description?`<p>${c.esc(e.description)}</p>`:''}`;
   if(e.type==='purchase')return `<div class="module-item-heading"><h2>${c.esc(e.title)}</h2><span class="status-badge">${c.esc(purchaseStatusLabel(e.status))}</span></div><p>${supplierLink(c,e.supplierId)}</p>${e.orderDate?`<p class="muted">${c.esc(orderDay(e.orderDate))} · ${c.esc(e.currency??'')}</p>`:''}`;
   return '';
  },
  // The cost cells of an item's row, painted when the item list's costs arrive.
  costCell:(e,column,c)=>`<td ${column==='supplier'?'':'class="module-number-cell" '}data-column="${column}" data-inventory-cost-cell="${c.esc(e.id)}" data-inventory-column="${column}">${client.cell(e.id,column)}</td>`,
  costColumns:()=>[['lastPrice',tr('lastPrice')],['averageCost',tr('averageCost')],['supplier',tr('supplier')]],
  // The Suppliers and Purchases tabs as tables: one row per supplier or purchase, its name opening it.
  listTable(type,c){
   const {esc}=c,head=columns=>columns.map(([label,attrs=''])=>`<th scope="col" ${attrs}>${esc(label)}</th>`).join('');
   if(type.id==='supplier')return {id:'inventory-suppliers-table',caption:tr('suppliers'),head:head([[dt('columnName')],[tr('notes'),'data-column="description"']]),
    row:e=>`<tr data-module-row="${esc(e.id)}"><th scope="row">${c.openLink(e)}</th><td data-column="description">${esc(e.description)}</td></tr>`};
   if(type.id==='purchase')return {id:'inventory-purchases-table',caption:tr('purchases'),head:head([[dt('columnPurchase')],[tr('supplier'),'data-column="purchaseSupplier"'],[tr('orderDate'),'class="module-number-cell"'],[tr('currency'),'data-column="currency"'],[m('status')]]),
    row:e=>`<tr data-module-row="${esc(e.id)}"><th scope="row">${c.openLink(e)}</th><td data-column="purchaseSupplier">${supplierLink(c,e.supplierId)}</td><td class="module-number-cell">${e.orderDate?`<span class="module-number">${esc(orderDay(e.orderDate))}</span>`:''}</td><td data-column="currency">${esc(e.currency??'')}</td><td><span class="status-badge">${esc(purchaseStatusLabel(e.status))}</span></td></tr>`};
   return null;
  },
  itemFields(d){
   if(d?.type!=='purchase')return [];
   return [{key:'supplierId',type:'supplier',title:tr('chooseSupplier'),search:tr('searchSuppliers'),select:async item=>{const supplier=await supplierEntity(item.id);return ()=>{const v=d.data,first=!v.supplierId;v.supplierId=item.id;if(first||!v.lines.length){v.currency=supplier.data.currency;v.pricesIncludeVat=supplier.data.pricesIncludeVat;}};}},
    ...d.data.lines.map(line=>({key:'line-'+line.id,type:'resource',title:tr('chooseItem'),search:tr('searchInventoryItems'),get:()=>line.resourceId,select:async item=>()=>{line.resourceId=item.id;}}))];
  },
  form(d,c){
   const {input,select,check,area,esc}=c,v=d.data;
   if(d.type==='supplier')return `<section class="module-block"><h2>${esc(tr('supplierDetails'))}</h2><div class="form-grid">${input('name',tr('supplierName'),'text','required maxlength="240"')}${input('website',tr('website'),'url','maxlength="2000" placeholder="https://"')}${input('country',tr('country'),'text','maxlength="120"')}</div>${currencyField(c,'currency',tr('defaultCurrency'))}${check('pricesIncludeVat',tr('pricesIncludeVat'))}${area('notes',tr('notes'))}</section>${c.referenceFields()}`;
   if(d.type!=='purchase')return '';
   return `<section class="module-block"><h2>${esc(tr('purchaseDetails'))}</h2>${c.field(esc(tr('supplier')),c.itemField('supplierId',tr('chooseSupplier')))}<div class="form-grid">${input('orderNumber',tr('orderNumber'),'text','maxlength="160"')}${input('invoiceNumber',tr('invoiceNumber'),'text','maxlength="160"')}${input('orderDate',tr('orderDate'),'date','required')}</div>${currencyField(c,'currency',tr('currency'))}<div class="form-grid">${check('pricesIncludeVat',tr('pricesIncludeVat'))}${input('vatRate',tr('vatRate'),'text','inputmode="decimal" required')}</div>${v.cancelled||!v.lines.some(line=>compare(line.received,'0')>0)?check('cancelled',tr('cancelled')):''}<p class="muted">${esc(tr('cancelHelp'))}</p><p><strong>${esc(tr('status'))}</strong> ${esc(purchaseStatusLabel(purchaseStatus(v)))}</p>${area('notes',tr('notes'))}</section>${linesForm(d,c)}<section class="module-block"><h2>${esc(tr('totals'))}</h2><div data-purchase-totals>${totalsView(v,c)}</div></section><p class="muted">${esc(tr('documentsHelp'))}</p>${c.referenceFields()}`;
  },
  sections(d){
   if(d.type==='supplier'&&d.expectedRevision!==null)return [['supplier-report',tr('supplierReport')]];
   if(d.type==='purchase')return [['receive',tr('receive')]];
   if(d.type==='resource'&&d.expectedRevision!==null)return [['costs',tr('costs')]];
   return [];
  },
  section(name,c){
   if(name==='receive')return receiveView(c);
   if(name==='costs')return `<section class="module-block"><h2>${c.esc(tr('costs'))}</h2><div data-item-costs>${client.get('item')?views.item(client.get('item').get(c.current.id),c):client.message('item')}</div></section>`;
   if(name==='supplier-report'){const d=c.current;return `<section class="module-block"><h2>${c.esc(tr('supplierReport'))}</h2>${d.data.website&&supplierWebsite(d.data.website)?`<p><strong>${c.esc(tr('website'))}</strong> <a href="${c.esc(d.data.website)}" target="_blank" rel="noopener noreferrer">${c.esc(d.data.website)}</a></p>`:''}<div data-supplier-report>${client.get('supplier')?views.supplier(client.get('supplier'),c):client.message('supplier')}</div></section><section class="module-block"><h2>${c.esc(tr('supplierPurchases'))}</h2>${c.button(tr('newPurchase'),'purchase-from-supplier','','primary')}<div data-supplier-purchases></div></section>`;}
   return null;
  },
  savedSection:(d,creating)=>creating&&d.type==='purchase'&&d.data.lines.length?'receive':null,
  beforeSave(d){if(d.type==='purchase'){checkPurchase(d.data);d.data.status=purchaseStatus(d.data);}if(d.type==='supplier'&&!currencyCode(d.data.currency))throw new Error(tr('invalidCurrency'));},
  input(el,c){
   if(el.hasAttribute('data-supplier-filter-search')){supplierSearch=el.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>void loadSupplierChoices(c,supplierSearch),180);return true;}
   if(el.dataset.spendingField){client.spending(el.dataset.spendingField,el.value);return true;}
   if(el.dataset.receiveField&&receiving){receiving.values[el.dataset.receiveField]=el.value;return true;}
   const d=c.current;if(!d||!['purchase','supplier'].includes(d.type))return false;
   if(el.dataset.moduleField==='currency'){d.data.currency=el.value.trim().toUpperCase();refreshTotals(c);return true;}
   // The editor keeps these fields itself; the totals follow once it has.
   if(d.type==='purchase'&&['vatRate','pricesIncludeVat'].includes(el.dataset.moduleField))queueMicrotask(()=>refreshTotals(c));
   if(el.dataset.moduleField==='cancelled'){d.data.status=purchaseStatus(d.data);c.draw();return true;}
   const key=el.dataset.purchaseKey;if(!key)return false;
   const list=el.dataset.purchaseLine?d.data.lines:d.data.charges,id=el.dataset.purchaseLine??el.dataset.purchaseCharge,row=list.find(value=>value.id===id);if(!row)return true;
   row[key]=['quantity','unitPrice','amount'].includes(key)?el.value.trim():el.value;
   if(key==='kind'){c.draw();}
   d.data.status=purchaseStatus(d.data);
   if(['quantity','unitPrice','amount','kind'].includes(key))refreshTotals(c);
   return true;
  },
  async action(name,node,c){
   if(await client.action(name,node))return true;
   const d=c.current;
   if(name==='purchase-add-line'){d.data.lines.push({id:crypto.randomUUID(),resourceId:null,partNumber:'',quantity:'1',unitPrice:'0',received:'0'});d.data.status=purchaseStatus(d.data);c.change();c.draw();document.querySelector('[data-purchase-line-row]:last-of-type [data-action="module-choice-field"]')?.focus();return true;}
   if(name==='purchase-remove-line'){d.data.lines=d.data.lines.filter(line=>line.id!==node.dataset.line||compare(line.received,'0')>0);d.data.status=purchaseStatus(d.data);c.change();c.draw();return true;}
   if(name==='purchase-add-charge'){d.data.charges.push({id:crypto.randomUUID(),kind:'shipping',label:'',amount:'0'});c.change();c.draw();return true;}
   if(name==='purchase-remove-charge'){d.data.charges=d.data.charges.filter(charge=>charge.id!==node.dataset.charge);c.change();c.draw();return true;}
   if(name==='purchase-receive-open'){
    const line=d.data.lines.find(value=>value.id===node.dataset.line);if(!line)return true;
    receiving={lineId:line.id,values:{quantity:remainingQuantity(line),projectId:c.scopeId??'workspace',reason:tr('receiveDefaultReason',{reference:d.data.orderNumber||d.data.invoiceNumber||d.data.orderDate})}};c.draw();
    document.querySelector('[data-receive-field="quantity"]')?.focus();return true;
   }
   if(name==='purchase-receive-cancel'){receiving=null;c.draw();return true;}
   if(name==='purchase-from-supplier'&&d?.type==='supplier'){await c.edit(crypto.randomUUID(),'purchase',{supplierId:d.id,currency:d.data.currency,pricesIncludeVat:d.data.pricesIncludeVat});return true;}
   return false;
  },
  async submit(form,c){
   if(form.dataset.operation!=='purchase-receive')return false;
   const d=c.current,line=d.data.lines.find(value=>value.id===receiving?.lineId);if(!line)return true;
   const values=receiving.values,quantity=values.quantity.trim();
   if(!purchaseQuantity(quantity)||compare(quantity,'0')<=0)throw new Error(tr('invalidAmount'));
   if(compare(quantity,remainingQuantity(line))>0)throw new Error(tr('receiveMore',{quantity:remainingQuantity(line)}));
   await c.command('purchase.receive',{id:d.id,expectedRevision:d.expectedRevision,lineId:line.id,quantity,projectId:values.projectId==='workspace'?null:values.projectId,reason:values.reason.trim()});
   receiving=null;const latest=c.get(d.id);if(latest&&c.current===d){d.expectedRevision=latest.revision;d.base=structuredClone(latest.data);d.data=structuredClone(latest.data);}return true;
  },
  bind(){client?.bind();},
  stop(){client?.stop();receiving=null;},
  invalidate(){client?.invalidate();supplierChoices=null;},
  clearReceive(){receiving=null;}
 };
}
