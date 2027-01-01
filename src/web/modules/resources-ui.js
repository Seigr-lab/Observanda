import {m,statusLabel,inventoryLocation} from './editor-presentation.js';
import '../i18n/catalogues/inventoryData.js';
import {bomSourcesUI} from './bom-sources-ui.js';
import {bomOperationUI} from './bom-operation-ui.js';
import {localBOMResource} from './bom-model.js';
import {resourceQualityEditor} from './resource-quality-ui.js';
import {resourceTagsUI} from './resource-tags-ui.js';
import {newBOM,bomForm,bomStock,bomReadonly,bomInput,bomAction,bomSubmit,stockPreview} from './bom-ui.js';
import {moduleSchemaFields} from './schema-fields.js';
import {inventoryClient} from './inventory-client.js';
import {inventoryPlacesClient} from './inventory-places-client.js';
import {inventoryPurchasesUI} from './inventory-purchases-ui.js';
import {inventoryMoveUI} from './inventory-move-ui.js';
import {inventoryListFilters} from './inventory-list-filters-ui.js';
import '../i18n/catalogues/inventoryMoves.js';
import {t} from '../i18n/index.js';
import {proseText} from '../prose-model.js';
import {moduleEditor} from './workbench.js';
import {stockTracked,inventoryItems,inventoryOwner,assetPlacement} from './inventory-model.js';
import {inventoryScopeControl,inventoryCardFacts,inventoryStockColumns,inventoryStockCell,inventoryPlaces,inventoryStockSection,inventoryStockAction,inventoryStockSubmit} from './inventory-stock-ui.js';
const statuses=()=>['available','hold','retired'].map(id=>[id,statusLabel(id)]);
const tr=(key,args)=>t('inventoryData',key,args),pt=(key,args)=>t('inventoryPurchases',key,args);
export function createResourcesUI(services){let context;const tags=resourceTagsUI(),quality=resourceQualityEditor(),purchases=inventoryPurchasesUI(services),moves=inventoryMoveUI(services),filters=inventoryListFilters(services);
 // One cell of an item's row in the item list, from its stock facts: its category, its kind, or one of its stock facts.
 const itemCell=(item,column,c)=>['category','kind'].includes(column)?filters.cell(item.data,column,c):inventoryStockCell(item,column,c);
 // The Items tab as one data table: a row per item with the facts items are compared by, and the name opening the item.
 // Stock and cost cells are painted when their facts arrive; the full breakdown stays on the item's own page.
 function itemsTable(c){
  const {esc}=c,stock=inventoryStockColumns(c),numbers=['onHand','available','reserved'];
  const head=`<th scope="col" class="module-select-cell"><span class="module-visually-hidden">${esc(t('inventoryMoves','select'))}</span></th><th scope="col">${esc(tr('columnItem'))}</th><th scope="col" data-column="category">${esc(tr('categoryFilter'))}</th><th scope="col" data-column="kind">${esc(tr('kindFilter'))}</th>${stock.map(([id,label])=>`<th scope="col" data-column="${id}"${numbers.includes(id)?' class="module-number-cell"':''}>${esc(label)}</th>`).join('')}${purchases.costColumns().map(([id,label])=>`<th scope="col" data-column="${id}"${id==='supplier'?'':' class="module-number-cell"'}>${esc(label)}</th>`).join('')}`;
  const cell=(e,id,number)=>{const item=c.inventory.get(e.id);return `<td data-column="${id}"${number?' class="module-number-cell"':''} data-inventory-cell="${esc(e.id)}" data-inventory-column="${id}">${item?itemCell(item,id,c):''}</td>`;};
  return {id:'inventory-items-table',caption:tr('itemsTable'),head,
   after:`<div data-inventory-stock-status>${c.inventory.message()}</div><div data-inventory-costs-status>${purchases.client.message('cards')}</div>`,
   row:e=>`<tr data-module-row="${esc(e.id)}"><td class="module-select-cell">${moves.listItemControl(e,c)}</td><th scope="row">${c.openLink(e)}${tags.summary(e.tags,c)}${e.description?`<small class="module-table-note">${esc(e.description)}</small>`:''}</th>${cell(e,'category')}${cell(e,'kind')}${stock.map(([id])=>cell(e,id,numbers.includes(id))).join('')}${purchases.costColumns().map(([id])=>purchases.costCell(e,id,c)).join('')}</tr>`};
 }
 // Bills of materials as one table: title (which opens it), status and description.
 function bomTable(type,c){
  const {esc}=c;
  return {id:'inventory-boms-table',caption:m('boms'),head:`<th scope="col">${esc(tr('columnName'))}</th><th scope="col">${esc(m('status'))}</th><th scope="col" data-column="description">${esc(m('description'))}</th>`,
   row:e=>`<tr data-module-row="${esc(e.id)}"><th scope="row">${c.openLink(e,e.title||type.singular)}</th><td>${e.status?`<span class="status-badge">${esc(type.statuses.find(([id])=>id===e.status)?.[1]??e.status)}</span>`:''}</td><td data-column="description">${esc(e.description)}</td></tr>`};
 }
 const category=async id=>{const reply=await services.api('/api/modules/item',{workspaceId:services.state.book.id,id});if(reply.workspaceId!==services.state.book.id||reply.entity?.id!==id||reply.entity.type!=='category'||!Array.isArray(reply.entity.data.fields))throw Error(tr('invalid'));return reply.entity;};
 const applyCategory=(draft,value)=>{draft.data.categoryId=value?.id??null;draft.data.schemaRevision=value?.revision??null;draft.data.fieldSchema=structuredClone(value?.data.fields??[]);draft.data.values=Object.fromEntries(draft.data.fieldSchema.filter(f=>Object.hasOwn(draft.data.values,f.key)).map(f=>[f.key,draft.data.values[f.key]]));};
 return moduleEditor(services,{
 // Items filter by category, kind, tags and the supplier they were bought from; categories count their items.
 listQuery:type=>({...filters.listQuery(type),...tags.query(type),...purchases.listQuery(type)}),listTools:(type,c)=>filters.listTools(type,c)+tags.filters(type,c)+purchases.listTools(type,c),
 // Every tab lists its items as rows of one table.
 listTable:(type,c)=>type.id==='resource'?itemsTable(c):type.id==='category'?filters.categoryTable(c):type.id==='bom'?bomTable(type,c):purchases.listTable(type,c),listInput:(el,c)=>filters.listInput(el)||tags.filterInput(el)||purchases.listInput(el,c),
 listEmpty:(type,c)=>type.id==='resource'?filters.empty(c,{filtered:Boolean(c.listSearch.trim()||c.listFilter||filters.active()||tags.query('resource').tags.length||purchases.listQuery('resource').supplierId)}):null,
 extraList:(type,c)=>purchases.extraList(type,c),
 // Items can be chosen in the list and moved together to another place or inventory.
 listActions:(type,c)=>moves.listActions(type,c),
 id:'resources',initialType:'resource',scoped:true,paged:true,get label(){return m('inventory')},readOnly:d=>bomReadonly(d)||d.type==='bom'&&!!context?.bomOperations?.summary()&&!context.bomOperations.summary().terminal,
 setup(c){context=c;c.places=inventoryPlacesClient(c);c.schema=moduleSchemaFields(c);c.inventory=inventoryClient(c,{cell:itemCell,stock:inventoryStockSection,bom:stockPreview});c.bomSources=bomSourcesUI(services,c);c.bomOperations=bomOperationUI(services,c);purchases.setup(c);},
 // A purchase is named by its order number, or its invoice number, as its card is.
 draftTitle:d=>d.type==='purchase'?d.data.orderNumber||d.data.invoiceNumber||'':'',
 // An item goes with its own stock history: its movements, transfers and finished reservations.
 deleteQuestion:(d,{name})=>d.type==='resource'?m('deleteStockConfirm',{name}):m('deleteConfirm',{name}),
 locationBook:c=>c.places.book(),locationStatus:c=>c.places.status(),
 bind:c=>{c.places.bind();c.inventory.bind();c.bomSources?.bind();c.bomOperations?.bind();purchases.bind();},deactivate:c=>{filters.invalidate();moves.stop();quality.close();c.places.stop();c.inventory.stop();c.bomSources?.stop();c.bomOperations?.stop();purchases.stop();},dispose:c=>{moves.stop();quality.close();c.places.stop();c.inventory.stop();c.bomSources?.stop();c.bomOperations?.stop();purchases.stop();},afterCommand:c=>{filters.invalidate();c.inventory.invalidate();c.bomSources?.invalidate();c.bomOperations?.settled();purchases.invalidate();},
 commandRequest:(run,command)=>context.bomOperations?context.bomOperations.commandRequest(run,command):run(),
 pendingCommand:(result,command)=>context.bomOperations.pendingCommand(result,command),
 itemFields:d=>d?.type==='purchase'?purchases.itemFields(d):d?.type==='resource'?[{key:'categoryId',type:'category',title:tr('chooseCategory'),search:pt('searchCategories'),query:{archived:false},select:async item=>{const value=await category(item.id);return ()=>applyCategory(d,value);}}]:d?.type==='bom'?d.data.lines.filter(line=>!line.resourceId||localBOMResource(line,services.state.book.id)).map(line=>({key:'bom-'+line.id,type:'resource',title:pt('chooseItem'),search:pt('searchInventoryItems'),query:{kind:'material'},get:()=>localBOMResource(line,services.state.book.id),select:async item=>{const value=await context.inventory.selected(item.id);return ()=>{line.resourceId=item.id;line.unit=value.data.unit;if(!line.value)line.value=value.data.name;};}})):[],
 get operationConflictMessage(){return m('transactionChanged')},
 availableItems:entities=>entities,entityAvailable:()=>true,scopeItems:inventoryItems,scopeControl:c=>c.current?.type==='bom'?'':inventoryScopeControl(c),
 showTabs:c=>c.current?.type!=='bom',backLabel:d=>d.type==='bom'?m('allBoms'):null,
 ownerLabel:(e,c)=>m('ownedBy',{owner:inventoryOwner(c.locationBook,e.data.projectId)}),
 // The workspace inventory is named for the workspace; the chosen location shows beside it.
 listTitle:(type,c)=>type.id==='resource'?m('inventoryTitle',{name:c.scopeId&&c.services.state.projectOwner?inventoryOwner(c.locationBook,c.scopeId):c.services.state.book.title}):type.label,
 saveCommand(d){
  if(d.type!=='resource')return;
  const {openingQuantity,openingProjectId,...data}=d.data;
  return d.expectedRevision===null?{action:'resource.create',payload:{id:d.id,data,openingStock:{quantity:stockTracked(data)?openingQuantity:'0',projectId:openingProjectId||null}}}:{action:'resource.save',payload:{id:d.id,expectedRevision:d.expectedRevision,data}};
 },
 savedSection:(d,creating)=>creating&&d.type==='resource'?'stock':purchases.savedSection(d,creating),
 beforeSave:async(d,c)=>{
  if(d.type==='category'||d.type==='resource')c.schema.validate({edit:d.type==='category'});purchases.beforeSave(d);
  // A saved item's owner location changes by moving the item there with all its stock, so its history stays whole.
  if(d.type==='resource'&&d.expectedRevision!==null&&(d.data.projectId??null)!==(d.base.projectId??null)){
   const result=await c.command('resource.relocate',{resourceId:d.id,expectedRevision:d.expectedRevision,toProjectId:d.data.projectId??null,reason:t('inventoryMoves','ownerChangedReason')});
   const saved=result.data.entities.find(e=>e.id===d.id);d.expectedRevision=saved.revision;
   for(const key of ['projectId','placementId'])if(Object.hasOwn(saved.data,key))d.data[key]=saved.data[key];
   d.base=structuredClone(saved.data);
  }
 },
 recoverOperation(d){
  const op=d.operation;
  if(!Number.isSafeInteger(op?.values?.expectedRevision))return false;
  if(d.type==='bom')return op.kind==='bom-finish'&&Array.isArray(op.values.usage)&&op.values.usage.every(u=>d.data.lines.some(l=>l.id===u.lineId)&&typeof u.used==='string'&&typeof u.scrapped==='string');
  return d.type==='resource'&&['receive','consume','adjust','reserve','transfer','assign'].includes(op.kind);
 },
 operationInput(el,c){if(['projectId','fromProjectId','toProjectId'].includes(el.dataset.operationField)){const key=el.dataset.operationField;c.draw();document.querySelector('[data-operation-field="'+key+'"]')?.focus({preventScroll:true});}},

 get types(){return [{id:'bom',label:m('boms'),singular:m('bomType'),statuses:[['draft',m('statusDraft')],['reserved',m('statusReserved')],['finished',m('statusFinished')],['cancelled',m('statusCancelled')]],empty:m('bomEmpty')},{id:'resource',label:m('items'),singular:m('itemName'),statuses:statuses(),empty:m('itemEmpty')},{id:'category',label:m('categories'),singular:m('categoryType'),empty:m('categoryEmpty')},...purchases.types()]},
 blank:(type,c)=>purchases.blank(type)??(type==='bom'?newBOM():type==='category'?{name:'',description:'',fields:[],archived:false}:{projectId:null,placementId:c.creationScopeId,openingQuantity:'0',openingProjectId:c.creationScopeId,name:'',code:'',kind:'object',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'',capacity:1,status:'available',links:[],tags:[]}),
 card(e,c){const d=e.data;if(['supplier','purchase'].includes(e.type))return purchases.summaryCard({...e,title:e.type==='supplier'?d.name:d.orderNumber||d.invoiceNumber||d.orderDate,description:'',...d},c);if(e.type==='bom')return '<h2>'+c.esc(d.title)+'</h2><p>'+c.esc(m('bomCard',{record:d.recordTitle,status:statusLabel(d.status),count:d.buildCount}))+'</p>'+c.links(d.links);return `<div class="module-item-heading"><h2>${c.esc(d.name)}</h2><span class="status-badge">${c.esc(e.type==='category'?(d.archived?m('archived'):m('category')):{object:m('individualItem'),equipment:m('equipment'),material:m('materialConsumable'),software:m('softwareLicences')}[d.kind])}</span></div><p>${c.esc(proseText(d.description))}</p>${e.type==='resource'?`<p class="muted">${c.esc([d.code,d.location,statuses().find(s=>s[0]===d.status)?.[1]].filter(Boolean).join(' · '))}</p>${tags.summary(d.tags,c)}${inventoryCardFacts(e,c)}${c.links(d.links)}`:`<p>${c.esc(m('customFieldCount',{count:d.fields.length}))}</p>`}`;},
 form(d,c){
  const {input,area,select,check,field,option,esc,button}=c,v=d.data;
  if(d.type==='bom')return bomForm(d,c);
  if(['supplier','purchase'].includes(d.type))return purchases.form(d,c);
  if(d.type==='category')return `<section class="module-block"><h2>${esc(m('category'))}</h2>${input('name',m('categoryName'),'text','required maxlength="160"')}${area('description',m('description'))}${check('archived',m('archiveCategory'))}</section><section class="module-block">${c.schema.view({edit:true})}</section>`;
  return `<section class="module-block"><h2>${esc(m('itemDetails'))}</h2>${c.ownerField(m('ownedByLabel'))}<div class="form-grid">${input('name',m('itemTitle'),'text','required maxlength="240"')}${input('code',m('uniqueCode'))}${select('kind',m('itemKind'),[['object',m('generalItem')],['material',m('materialStock')],['equipment',m('bookableEquipment')],['software',m('softwareLicences')]])}${select('status',m('availability'),statuses())}${input('location',m('storagePlace'))}${stockTracked(v)?input('unit',m('stockUnit'),'text','required placeholder="'+esc(m('stockUnitExample'))+'"'):v.kind==='equipment'?input('capacity',m('simultaneousPlaces'),'number','required min="1" step="1"'):''}</div>${d.expectedRevision===null?(stockTracked(v)?`<div class="form-grid">${input('openingQuantity',m('openingQuantity'),'text','required inputmode="decimal"')}${select('openingProjectId',m('initiallyHeld'),inventoryPlaces(c).map(([id,label])=>[id??'',label]))}</div>`:select('placementId',m('heldAt'),inventoryPlaces(c).map(([id,label])=>[id??'',label]))):stockTracked(v)?'<p class="muted">'+esc(m('stockHelp'))+'</p>':`<p>${esc(m('placementHelp',{location:inventoryLocation(c.services.state.book,assetPlacement(c.get(d.id)))}))}</p>`}${area('description',m('descriptionNotes'))}${tags.field(d,c)}</section>${quality.form(d,c)}<section class="module-block"><h2>${esc(m('categoryFields'))}</h2>${c.itemField('categoryId',tr('chooseCategory'))}${v.categoryId?`<p>${esc(tr('categoryRevision',{revision:v.schemaRevision}))}</p>${button(m('applyCategory'),'upgrade-schema')}${button(tr('clearCategory'),'clear-category')}`:''}${c.schema.view()}</section>${c.referenceFields()}`;
 },
 sections:d=>d.type==='bom'?[['stock',m('buildStock')]]:d.type==='resource'?[['stock',stockTracked(d.data)?m('stockAllocations'):m('placement')],...purchases.sections(d),['connections',m('connections')]]:purchases.sections(d),
 section(name,c){
  if(c.current.type==='bom')return bomStock(c);
  const purchaseSection=purchases.section(name,c);if(purchaseSection!==null)return purchaseSection;
  if(name==='stock')return `<div data-inventory-stock>${c.inventory.loading||c.inventory.error?c.inventory.message():inventoryStockSection(c)}</div>${moves.formButton(c)}`;
  return '<section class="module-block"><h2>'+c.esc(m('connectedWork'))+'</h2><div data-inventory-links>'+c.inventory.connectionView()+'</div></section>';
 },
 input(el,c){
  if(moves.input(el))return true;
  if(c.current?.type==='bom')return bomInput(el,c);
  if(purchases.input(el,c))return true;
  const d=c.current?.data;if(!d)return false;
  if(el.dataset.moduleField==='kind'){if(d.kind==='software'&&!d.unit)d.unit='licences';c.draw();return true;}
  if(['placementId','openingProjectId'].includes(el.dataset.moduleField)){d[el.dataset.moduleField]=el.value||null;return true;}
  if(quality.input(el,c)||tags.input(el,c))return true;
  if(c.schema.input(el))return true;
  return false;
 },
 async action(name,node,c){
  if(await moves.action(name,node,c))return;
  if(await filters.action(name,node,c))return;
  if(await c.bomSources?.action(name,node)||await c.bomOperations?.action(name,node))return;
  if(await quality.action(name,c)||await bomAction(name,node,c))return;
  if(await purchases.action(name,node,c))return;
  if(c.schema.action(name,node))return;
  const d=c.current,a=node.dataset;
  if(name==='inventory-places-retry'){c.places.retry();return;}
  if(await c.inventory.action(name,node))return;
  if(name==='clear-category'){applyCategory(d,null);c.change();c.draw();}
  if(name==='upgrade-schema'){const value=await category(d.data.categoryId);if(c.current!==d)return;applyCategory(d,value);c.change();c.draw();}
  await inventoryStockAction(name,node,c);
 },
 submit:async(form,c)=>{if(await purchases.submit(form,c))return true;const result=await bomSubmit(form,c);return result||await inventoryStockSubmit(form,c);}

});}
