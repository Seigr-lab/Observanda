import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activateLanguage,t} from '../src/web/i18n/index.js';
import {createResourcesUI} from '../src/web/modules/resources-ui.js';
import {inventoryListFilters,INVENTORY_KINDS} from '../src/web/modules/inventory-list-filters-ui.js';
import {moduleItemPages} from '../src/web/modules/item-pages.js';

// The inventory's Items tab is browsed, not only searched: every category and kind
// can be chosen, each row names both, and a location that holds nothing says so
// and offers the whole inventory with its item count.
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=(key,values)=>t('inventoryData',key,values);
const settle=async(ms=0)=>{for(let i=0;i<6;i++)await new Promise(resolve=>setTimeout(resolve,ms));};
const element=(attribute,value,listInput)=>({value,dataset:{moduleListInput:listInput},hasAttribute:name=>name===attribute,matches:()=>false});
const W='workspace',summary=(id,title,extra={})=>({id,openId:id,openType:extra.type??'resource',type:extra.type??'resource',revision:1,title,description:'',createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',status:null,projectId:null,...extra});
const page=(items,extra={})=>({workspaceId:W,revision:3,items,offset:0,total:items.length,cursor:null,nextCursor:null,previousCursor:null,...extra});
function harness({wholeTotal=57}={}){
 const studio=randomUUID(),categoryA=randomUUID(),categoryB=randomUUID(),calls=[];
 // Categories arrive in two pages: every page is read before the names are used.
 const api=async(route,body={})=>{
  calls.push({route,body:structuredClone(body)});
  if(route.endsWith('/drafts/list'))return {workspaceId:W,drafts:[],nextCursor:null,previousCursor:null};
  if(route!=='/api/modules/items')throw Error('Unexpected request '+route);
  if(body.type==='category')return body.cursor==='second'?page([summary(categoryB,'Workbenches',{type:'category',itemCount:1})],{offset:1,total:2}):page([summary(categoryA,'Electronic <components>',{type:'category',itemCount:2})],{total:2,nextCursor:'second'});
  if(body.type==='supplier')return page([]);
  if(body.type==='resource')return body.projectId?page([]):page([],{total:wholeTotal});
  throw Error('Unexpected list '+body.type);
 };
 const state={page:'module',moduleId:'resources',modulePath:'scope/'+studio+'/resource',projectOwner:{projectId:studio},book:{id:W,title:'Workshop',projects:[{id:studio,title:'Studio',parentId:null,tools:['resources']}],notebooks:[],entries:[]},storage:{contextId:'session'}};
 const services={state,api,esc,render:()=>{},notify:()=>{},field:(label,control)=>'<label>'+label+control+'</label>',option:(id,label,current)=>'<option value="'+esc(id)+'"'+(String(id)===String(current??'')?' selected':'')+'>'+esc(label)+'</option>',documents:{field:()=>''}};
 return {studio,categoryA,categoryB,calls,state,services,lists:type=>calls.filter(call=>call.route==='/api/modules/items'&&call.body.type===type).map(call=>call.body)};
}
function withDocument(t){
 const previous={document:globalThis.document,frame:globalThis.requestAnimationFrame};
 globalThis.document={querySelector:()=>null,querySelectorAll:()=>[],activeElement:null};globalThis.requestAnimationFrame=callback=>setTimeout(callback,0);
 t.after(()=>{globalThis.document=previous.document;globalThis.requestAnimationFrame=previous.frame;activateLanguage('en');});
}

test('a project location that holds nothing says so and offers the whole inventory with its count',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness(),resources=await createResourcesUI(h.services);context.after(()=>resources.dispose());
 resources.view(h.state.modulePath);await settle();
 let html=resources.view(h.state.modulePath);
 assert.ok(html.includes(esc(text('nothingHeldAt',{location:'Studio'}))),'the empty project says nothing is held there');
 assert.ok(!html.includes(esc(t('moduleEditors','itemEmpty'))),'the inventory is not presented as empty');
 await settle();html=resources.view(h.state.modulePath);
 assert.ok(html.includes(esc(text('showAllInventory',{count:57}))),'the switch names how many items the whole inventory has');
 const counted=h.lists('resource').find(body=>body.limit===1);
 assert.equal(counted.projectId,null);assert.equal(counted.recursive,true);assert.equal(counted.moduleId,'resources');
 // Every category page is read; the names fill the Category filter, with Any and No category.
 assert.deepEqual(h.lists('category').map(body=>body.cursor),[null,'second']);
 for(const name of ['Electronic &lt;components&gt;','Workbenches',esc(text('anyCategory')),esc(text('noCategory')),esc(text('anyKind')),esc(text('kindEquipment'))])assert.ok(html.includes(name),name);
 assert.ok(!html.includes('<components>'));
 // The switch opens All inventory at the same list.
 await resources.action('inventory-all-locations',{dataset:{}});await settle();
 assert.equal(h.state.modulePath,'scope/workspace/resource');
 resources.view(h.state.modulePath);await settle();
 const shown=h.lists('resource').filter(body=>body.limit===25).at(-1);assert.equal(shown.projectId,null);assert.equal(shown.recursive,true);
 assert.ok(!resources.view(h.state.modulePath).includes(esc(text('nothingHeldAt',{location:'Studio'}))));
});

test('a search or filter that finds nothing at a location offers the matches of the whole inventory',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness({wholeTotal:3}),resources=await createResourcesUI(h.services);context.after(()=>resources.dispose());
 resources.view(h.state.modulePath);await settle();
 assert.equal(resources.input(element('data-inventory-kind-filter','equipment','inventory-kind')),true);
 await settle(60);await settle(60);resources.view(h.state.modulePath);await settle();
 const html=resources.view(h.state.modulePath),last=h.lists('resource').filter(body=>body.limit===25).at(-1);
 assert.equal(last.kind,'equipment');assert.equal(last.projectId,h.studio);assert.equal(last.cursor,null,'a new filter starts at the first page');
 assert.ok(html.includes(esc(text('nothingMatchesAt',{location:'Studio'}))));
 assert.ok(html.includes(esc(text('showMatchesEverywhere',{count:3}))));
 assert.equal(h.lists('resource').find(body=>body.limit===1&&body.kind==='equipment').projectId,null,'the count keeps the filter across the whole inventory');
});

test('a category from the Categories tab opens the Items tab filtered to it',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness(),resources=await createResourcesUI(h.services);context.after(()=>resources.dispose());
 h.state.modulePath='scope/workspace/category';resources.view(h.state.modulePath);await settle();
 assert.equal(h.lists('category').find(body=>body.moduleId==='resources').itemCounts,true,'the Categories tab asks for each category\'s item count');
 await resources.action('inventory-category-items',{dataset:{id:h.categoryA}});await settle();
 assert.equal(h.state.modulePath,'scope/workspace/resource');
 assert.equal(h.lists('resource').at(-1).categoryId,h.categoryA);
});

test('the filters keep their state, refuse unknown values and describe rows and categories',async context=>{
 withDocument(context);activateLanguage('en');
 const h=harness(),filters=inventoryListFilters(h.services),drawn=[];
 const c={current:null,esc,scopeId:null,recursive:true,locationBook:h.state.book,field:h.services.field,option:h.services.option,button:(label,command,attrs='')=>`<button data-command="${command}" ${attrs}>${esc(label)}</button>`,openLink:e=>`<button data-command="edit" data-id="${esc(e.id)}">${esc(e.title)}</button>`,drawList:()=>drawn.push(1),draw:()=>drawn.push(1),listOptions:()=>({type:'resource'}),itemsPage:null};
 assert.deepEqual(filters.listQuery('resource'),{});assert.deepEqual(filters.listQuery('category'),{itemCounts:true});assert.deepEqual(filters.listQuery('supplier'),{});
 filters.listTools({id:'resource'},c);await settle();
 assert.equal(filters.listInput(element('data-inventory-category-filter',h.categoryB)),true);assert.deepEqual(filters.listQuery('resource'),{categoryId:h.categoryB});
 assert.equal(filters.listInput(element('data-inventory-category-filter','none')),true);assert.deepEqual(filters.listQuery('resource'),{categoryId:'none'});
 assert.equal(filters.listInput(element('data-inventory-category-filter',randomUUID())),true);assert.deepEqual(filters.listQuery('resource'),{},'an unknown category is not sent');
 for(const kind of INVENTORY_KINDS){filters.listInput(element('data-inventory-kind-filter',kind));assert.deepEqual(filters.listQuery('resource'),{kind});}
 filters.listInput(element('data-inventory-kind-filter','plant'));assert.deepEqual(filters.listQuery('resource'),{});assert.equal(filters.active(),false);
 assert.equal(filters.listInput(element('data-resource-tag-query','x')),false);
 // An item's row names its category (escaped) and its kind.
 assert.equal(filters.cell({categoryId:h.categoryA,kind:'material'},'category',c),esc('Electronic <components>'));
 assert.equal(filters.cell({categoryId:null,kind:'equipment'},'category',c),esc(text('noCategory')));
 assert.equal(filters.cell({categoryId:randomUUID(),kind:'equipment'},'category',c),esc(text('categoryUnavailable')));
 assert.equal(filters.cell({categoryId:null,kind:'material'},'kind',c),esc(t('moduleEditors','materialConsumable')));
 // The Categories tab is a table: each row opens its category, counts its items and lists them.
 const table=filters.categoryTable(c),counted=table.row({id:h.categoryA,type:'category',title:'Electronic parts',description:'Parts',itemCount:2});
 assert.ok(table.head.includes(esc(text('columnItems'))));assert.ok(counted.startsWith('<tr data-module-row="'+h.categoryA+'"><th scope="row"><button data-command="edit"'));
 assert.ok(counted.includes('<span class="module-number">2</span>'));assert.ok(counted.includes('data-command="inventory-category-items"'));assert.ok(counted.includes(esc(text('showCategoryItemsNamed',{name:'Electronic parts'}))));
 const uncounted=table.row({id:h.categoryA,type:'category',title:'Electronic parts',description:''});assert.ok(!uncounted.includes('inventory-category-items'));assert.ok(!uncounted.includes('class="module-number"'));
 assert.deepEqual(filters.empty(c,{filtered:true}),{filtered:true},'All inventory keeps the inventory\'s own empty text');
 // A whole inventory without items keeps the first-item guidance, even at a project.
 const empty=inventoryListFilters({...h.services,api:async()=>page([])});c.scopeId=h.studio;c.itemsPage=page([]);
 empty.empty(c,{filtered:false});await settle();
 const result=empty.empty(c,{filtered:false});assert.equal(result.empty,undefined);assert.equal(result.emptyView,undefined);
});

test('an empty item page explains itself with its list\'s own filters, texts and actions',async()=>{
 const pages=moduleItemPages({api:async()=>page([]),workspaceId:W,esc,draw:()=>{}});
 await pages.load({type:'resource',query:'',status:''});
 assert.ok(pages.view(()=>'',{empty:'Nothing here yet'}).includes('Nothing here yet'));
 const narrowed=pages.view(()=>'',{empty:'Nothing here yet',filtered:true,noMatches:'Nothing here matches',emptyView:'<div data-empty-action></div>'});
 assert.ok(narrowed.includes('Nothing here matches'));assert.ok(!narrowed.includes('Nothing here yet'));assert.ok(narrowed.includes('<div data-empty-action></div>'));
 // Without its own filters the list keeps the search-based choice it always made.
 await pages.load({type:'resource',query:'resistor',status:''});
 assert.ok(pages.view(()=>'',{empty:'Nothing here yet'}).includes(esc(t('experience','noMatches'))));
 const full=moduleItemPages({api:async()=>page([summary(randomUUID(),'Breadboard')]),workspaceId:W,esc,draw:()=>{}});await full.load({type:'resource',query:'',status:''});
 assert.ok(!full.view(()=>'',{emptyView:'<div data-empty-action></div>'}).includes('data-empty-action'),'a page with items shows no empty action');
});

test('a list of another type never shows the previous list\'s items while it loads',async()=>{
 const waiting=[],pages=moduleItemPages({api:()=>new Promise(resolve=>waiting.push(resolve)),workspaceId:W,esc,draw:()=>{}}),names=()=>pages.view(e=>e.title);
 const items=pages.load({type:'resource',query:'',status:''});waiting.shift()(page([summary(randomUUID(),'Breadboard')]));await items;
 assert.ok(names().includes('Breadboard'));
 // Searching the same list keeps its rows until the answer arrives.
 const search=pages.load({type:'resource',query:'board',status:''});assert.ok(names().includes('Breadboard'));waiting.shift()(page([summary(randomUUID(),'Breadboard')]));await search;
 const categories=pages.load({type:'category',query:'',status:''});
 assert.ok(!names().includes('Breadboard'),'an item is never listed as a category');
 waiting.shift()(page([summary(randomUUID(),'Tools',{type:'category'})]));await categories;assert.ok(names().includes('Tools'));
});
