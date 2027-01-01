import '../i18n/catalogues/inventoryData.js';
import {t} from '../i18n/index.js';
import {m,inventoryLocation} from './editor-presentation.js';
// Browsing the item list: by category and by kind, each row naming both, and a
// location that holds nothing saying so and offering the whole inventory instead.
const text=(key,values)=>t('inventoryData',key,values);
export const INVENTORY_KINDS=Object.freeze(['object','material','equipment','software']);
const kindFilterLabel=kind=>text({object:'kindObjects',material:'kindMaterials',equipment:'kindEquipment',software:'kindSoftware'}[kind]);
export const inventoryKindLabel=kind=>({object:m('individualItem'),equipment:m('equipment'),material:m('materialConsumable'),software:m('softwareLicences')})[kind]??'';
export function inventoryListFilters(services){
 // category is '' (any), 'none' (no category) or a category id; kind is '' or one of the kinds.
 let category='',kind='',names=null,loading=false,failed=false,generation=0,whole={key:null,total:null,failed:false};
 const workspaceId=()=>services.state.book.id,redraw=c=>{if(!c.current)(c.drawList??c.draw)();};
 // Every category's name, read a page at a time until all are known.
 async function loadNames(c){
  const ticket=++generation,found=new Map();loading=true;failed=false;let cursor=null;
  try{
   do{
    const reply=await services.api('/api/modules/items',{workspaceId:workspaceId(),type:'category',query:'',status:'',cursor,limit:25},{adopt:false});
    if(ticket!==generation)return;
    if(reply?.workspaceId!==workspaceId()||!Array.isArray(reply.items)||reply.items.some(item=>typeof item?.id!=='string'||typeof item.title!=='string')||reply.nextCursor!==null&&typeof reply.nextCursor!=='string')throw Error(text('invalid'));
    for(const item of reply.items)found.set(item.id,item.title);cursor=reply.nextCursor;
   }while(cursor);
   names=found;if(category&&category!=='none'&&!found.has(category))category='';
  }catch{if(ticket===generation){failed=true;names??=new Map();}}
  finally{if(ticket===generation){loading=false;redraw(c);}}
 }
 // How many items the whole inventory holds for the same search and filters.
 async function countAll(c,options,key){
  try{
   const reply=await services.api('/api/modules/items',{workspaceId:workspaceId(),...options,cursor:null,limit:1},{adopt:false});
   if(whole.key!==key)return;
   if(reply?.workspaceId!==workspaceId()||!Number.isSafeInteger(reply.total)||reply.total<0)throw Error(text('invalid'));
   whole.total=reply.total;
  }catch{if(whole.key===key)whole.failed=true;}
  finally{if(whole.key===key)redraw(c);}
 }
 const focusStatus=()=>requestAnimationFrame(()=>document.querySelector('.module-workbench [data-module-items-status]')?.focus({preventScroll:true}));
 const categoryName=id=>id?names?.has(id)?names.get(id):names?text('categoryUnavailable'):'':text('noCategory');
 return {
  active:()=>Boolean(category||kind),
  listQuery:type=>type==='resource'?{...(category?{categoryId:category}:{}),...(kind?{kind}:{})}:type==='category'?{itemCounts:true}:{},
  listTools(type,c){
   if(type.id!=='resource')return '';
   if(names===null&&!loading)void loadNames(c);
   const choices=[...(names??new Map())].map(([id,title])=>c.option(id,title,category)).join('');
   // Bare fields: the list's filter bar lays them out beside the search.
   return `${c.field(c.esc(text('categoryFilter')),`<select data-module-list-input="inventory-category" data-inventory-category-filter>${c.option('',text('anyCategory'),category)}${choices}${c.option('none',text('noCategory'),category)}</select>`)}${c.field(c.esc(text('kindFilter')),`<select data-module-list-input="inventory-kind" data-inventory-kind-filter>${c.option('',text('anyKind'),kind)}${INVENTORY_KINDS.map(id=>c.option(id,kindFilterLabel(id),kind)).join('')}</select>`)}${failed?`<p class="muted" role="alert">${c.esc(text('namesFailed'))} ${c.button(text('retryNames'),'inventory-categories-retry','','subtle')}</p>`:''}`;
  },
  listInput(el){
   if(el.hasAttribute('data-inventory-category-filter')){category=el.value==='none'||names?.has(el.value)?el.value:'';return true;}
   if(el.hasAttribute('data-inventory-kind-filter')){kind=INVENTORY_KINDS.includes(el.value)?el.value:'';return true;}
   return false;
  },
  // The category or the kind of an item, from its stock facts, in its row of the item list.
  cell(data,column,c){return c.esc(column==='category'?categoryName(data.categoryId??null):column==='kind'?inventoryKindLabel(data.kind):'');},
  // The Categories tab as one table: each category's name (which opens it), description, how many items it holds, and a way to list them.
  categoryTable(c){
   return {id:'inventory-categories-table',caption:m('categories'),head:`<th scope="col">${c.esc(text('columnName'))}</th><th scope="col" data-column="description">${c.esc(m('description'))}</th><th scope="col" class="module-number-cell">${c.esc(text('columnItems'))}</th><th scope="col"><span class="module-visually-hidden">${c.esc(text('showCategoryItems'))}</span></th>`,
    row:e=>`<tr data-module-row="${c.esc(e.id)}"><th scope="row">${c.openLink(e)}</th><td data-column="description">${c.esc(e.description)}</td><td class="module-number-cell">${Number.isSafeInteger(e.itemCount)?`<span class="module-number">${c.esc(String(e.itemCount))}</span>`:''}</td><td>${Number.isSafeInteger(e.itemCount)?c.button(text('showCategoryItems'),'inventory-category-items',`data-id="${c.esc(e.id)}" aria-label="${c.esc(text('showCategoryItemsNamed',{name:e.title}))}"`,'subtle'):''}</td></tr>`};
  },
  // The empty list: a project location that holds nothing says so, and offers the whole inventory.
  empty(c,{filtered}){
   if(!c.scopeId)return {filtered};
   const location=inventoryLocation(c.locationBook,c.scopeId),result={filtered,empty:text('nothingHeldAt',{location}),noMatches:text('nothingMatchesAt',{location})},page=c.itemsPage;
   if(!page||page.total)return result;
   const options={...c.listOptions(),projectId:null,recursive:true},key=JSON.stringify([options,page.revision]);
   if(whole.key!==key){whole={key,total:null,failed:false};void countAll(c,options,key);}
   const all=label=>`<div class="module-actions">${c.button(label,'inventory-all-locations','','primary')}</div>`;
   if(whole.failed)result.emptyView=all(text('showAllInventoryPlain'));
   else if(whole.total===null)result.emptyView=`<p class="muted">${c.esc(text('countingAll'))}</p>`;
   else if(whole.total)result.emptyView=all(text(filtered?'showMatchesEverywhere':'showAllInventory',{count:whole.total}));
   else if(filtered)result.emptyView=`<p class="muted">${c.esc(text('nothingMatchesAnywhere'))}</p>`;
   // A whole inventory without items keeps the inventory's own first-item guidance.
   else delete result.empty;
   return result;
  },
  async action(name,node,c){
   if(name==='inventory-category-items'){const id=node.dataset.id;if(!id)return true;category=id;await c.list('resource');focusStatus();return true;}
   if(name==='inventory-all-locations'){await c.showScope(null);focusStatus();return true;}
   if(name==='inventory-categories-retry'){names=null;void loadNames(c);return true;}
   return false;
  },
  invalidate(){generation++;names=null;loading=false;failed=false;whole={key:null,total:null,failed:false};}
 };
}
