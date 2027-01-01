import '../i18n/catalogues/inventoryMoves.js';
import {t} from '../i18n/index.js';
import {bomConnectionsClient} from './bom-connections-client.js';
import {moduleErrorMessage} from './module-validation-presentation.js';
import {researchId} from '../research-reference.js';
// Moving inventory items to where they belong: choose items in the list (or one
// item's form, or the items a project still keeps in its own inventory), choose
// the inventory and the place they go to, see what moves along with them, and
// move them. A move that fails can be tried again: it resumes where it stopped.
const tr=(key,args)=>t('inventoryMoves',key,args);
const plural=(count,one,many,args={})=>tr(count===1?one:many,{count,...args});
const LIMIT=200;
const CENTRAL='central';
const errorText=error=>moduleErrorMessage(error)||tr('failed');

export function inventoryMoveUI(services){
 const {state,api,esc,field,notify}=services;
 const selected=new Map();let session=null,stores={key:null,value:null,error:false,request:null};
 const workspaceId=()=>state.book.id;
 const connections=bomConnectionsClient({state,api,identity:()=>'inventory-move',active:()=>state.page==='module'&&state.moduleId==='resources'&&Boolean(session)});
 const button=(label,command,attrs='',style='')=>`<button type="button" class="button ${style}" data-move-command="${command}" ${attrs}>${esc(label)}</button>`;

 // The selection bar just above the item table, while the page lists items or some are chosen, and the checkbox in each item's row.
 function listActions(type,c){
  if(type.id!=='resource')return '';
  if(!c.itemsPage?.items?.length&&!selected.size)return ownStoresPanel(c);
  return `${ownStoresPanel(c)}<div class="module-actions inventory-move-bar" data-inventory-move-bar>${c.button(tr('selectPage'),'inventory-select-page')}${c.button(tr('clearSelection'),'inventory-select-clear','data-inventory-clear '+(selected.size?'':'disabled'))}${c.button(selected.size?plural(selected.size,'moveSelectedOne','moveSelectedMany'):tr('moveSelected'),'inventory-move-selected','data-inventory-move '+(selected.size?'':'disabled'),'primary')}<span role="status" data-inventory-selection>${esc(selected.size?plural(selected.size,'selectedOne','selectedMany'):'')}</span></div>`;
 }
 function listItemControl(e){
  if(e.type!=='resource')return '';
  return `<label class="checkbox inventory-move-select"><input type="checkbox" data-inventory-select="${esc(e.id)}" data-inventory-name="${esc(e.title)}" aria-label="${esc(tr('selectItem',{name:e.title}))}" ${selected.has(e.id)?'checked':''}><span class="module-visually-hidden">${esc(tr('select'))}</span></label>`;
 }
 function paintBar(){
  const bar=document.querySelector('[data-inventory-move-bar]');if(!bar)return;
  const move=bar.querySelector('[data-inventory-move]'),clear=bar.querySelector('[data-inventory-clear]');
  if(move){move.disabled=!selected.size;move.textContent=selected.size?plural(selected.size,'moveSelectedOne','moveSelectedMany'):tr('moveSelected');}
  if(clear)clear.disabled=!selected.size;
  bar.querySelector('[data-inventory-selection]').textContent=selected.size?plural(selected.size,'selectedOne','selectedMany'):'';
 }
 function input(el){
  if(!el.matches?.('[data-inventory-select]'))return false;
  if(el.checked){if(selected.size>=LIMIT&&!selected.has(el.dataset.inventorySelect)){el.checked=false;notify(tr('limit',{count:LIMIT}));return true;}selected.set(el.dataset.inventorySelect,el.dataset.inventoryName??'');}
  else selected.delete(el.dataset.inventorySelect);
  paintBar();return true;
 }

 // A project that still keeps items in its own inventory, or its lab books', is named here with a way to move them.
 function ownStoresPanel(c){
  if(!c.scopeId)return '';
  const key=JSON.stringify([state.storage?.contextId,workspaceId(),c.scopeId]);
  if(stores.key!==key)void loadStores(key,c.scopeId);
  return `<div data-inventory-own-stores aria-live="polite">${ownStoresView(c)}</div>`;
 }
 function ownStoresView(c){
  if(stores.error)return `<p role="alert">${esc(tr('storesFailed'))} ${c.button(tr('retry'),'inventory-own-stores-retry')}</p>`;
  const list=stores.value??[];if(!list.length)return '';
  return `<section class="module-block inventory-own-stores"><h2>${esc(tr('ownStoresTitle'))}</h2><p>${esc(tr('ownStoresHelp'))}</p>${list.map((store,index)=>store.locked?`<p>${esc(tr('lockedStore'))}</p>`:`<p>${esc(plural(store.items,'ownStoreOne','ownStoreMany',{name:store.title}))} ${c.button(tr('chooseItems'),'inventory-own-store-open',`data-index="${index}" aria-label="${esc(tr('chooseItemsFrom',{name:store.title}))}"`)}</p>`).join('')}</section>`;
 }
 async function loadStores(key,projectId){
  stores.request?.abort();const request=new AbortController();stores={key,value:null,error:false,request};
  try{
   const result=await api('/api/modules/inventory/move/sources',{workspaceId:workspaceId(),projectId},{adopt:false,signal:request.signal});
   if(stores.request!==request)return;
   if(result?.workspaceId!==workspaceId()||!Array.isArray(result.stores)||result.stores.some(store=>!researchId(store.sourceId)||typeof store.title!=='string'))throw Error('INVENTORY_MOVE_RESPONSE');
   stores.value=result.stores;
  }catch(error){if(stores.request===request&&error.name!=='AbortError')stores.error=true;}
  finally{if(stores.request===request){stores.request=null;paintStores();}}
 }
 let lastContext=null;
 function paintStores(){const node=document.querySelector('[data-inventory-own-stores]');if(node&&lastContext)node.innerHTML=ownStoresView(lastContext);}

 async function action(name,node,c){
  lastContext=c;
  if(name==='inventory-select-page'){
   for(const e of c.itemsPage?.items??[])if(e.type==='resource'&&(selected.has(e.id)||selected.size<LIMIT))selected.set(e.id,e.title);
   c.draw();return true;
  }
  if(name==='inventory-select-clear'){selected.clear();c.draw();return true;}
  if(name==='inventory-move-selected'){if(selected.size)open(c,{sourceId:workspaceId(),items:[...selected]});return true;}
  if(name==='inventory-move-item'){
   const d=c.current;if(!d||d.expectedRevision===null)return true;
   if(JSON.stringify(d.data)!==JSON.stringify(d.base))throw new Error(tr('saveFirst'));
   open(c,{sourceId:workspaceId(),items:[[d.id,d.base.name]],fromForm:true});return true;
  }
  if(name==='inventory-own-store-open'){
   const store=stores.value?.[Number(node.dataset.index)];if(!store)return true;
   open(c,{sourceId:store.sourceId,sourceTitle:store.title,choose:true,toProjectId:c.scopeId});return true;
  }
  if(name==='inventory-own-stores-retry'){stores.key=null;c.draw();return true;}
  return false;
 }
 // The Move button of a saved item's form.
 const formButton=c=>c.current?.type==='resource'&&c.current.expectedRevision!==null?`<div class="module-actions">${c.button(tr('moveItem'),'inventory-move-item',`aria-label="${esc(tr('moveItemNamed',{name:c.current.base?.name??''}))}"`)}</div>`:'';

 // The move dialog.
 const valid=s=>session===s&&s.dialog.open&&s.context===state.storage?.contextId&&s.workspaceId===workspaceId();
 function stop(){if(!session)return;const s=session;session=null;s.request?.abort();s.dialog.remove();const origin=s.origin?.isConnected?s.origin:document.querySelector('[data-inventory-move-bar] [data-command="inventory-move-selected"]');origin?.focus?.({preventScroll:true});}
 function open(c,{sourceId,sourceTitle=null,items=[],choose=false,toProjectId=null,fromForm=false}){
  stop();lastContext=c;
  const dialog=document.createElement('dialog');dialog.className='inventory-move-dialog';dialog.dataset.inventoryMove='';dialog.setAttribute('aria-labelledby','inventory-move-title');
  session={c,dialog,origin:document.activeElement,context:state.storage?.contextId,workspaceId:workspaceId(),sourceId,sourceTitle,items:new Map(items),choose,fromForm,
   destinations:[{id:workspaceId(),title:state.book.title}],destinationId:workspaceId(),toProjectId,places:null,plan:null,page:null,query:'',cursor:null,busy:false,error:null,request:null,commandId:null,signature:null,workspaces:null,phase:choose?'choose':'form'};
  dialog.addEventListener('click',event=>{const target=event.target.closest('[data-move-command]');if(target){event.stopPropagation();void command(target);}});
  dialog.addEventListener('input',event=>{event.stopPropagation();void field_(event.target);});
  dialog.addEventListener('change',event=>{event.stopPropagation();void field_(event.target,true);});
  dialog.addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();});
  dialog.addEventListener('close',()=>{if(session?.dialog===dialog)stop();});
  document.body.append(dialog);build();dialog.showModal();
  dialog.addEventListener('toggle',event=>{if(event.target.matches?.('[data-move-connect]')&&event.target.open&&session?.dialog===dialog&&session.workspaces===null)void listWorkspaces();},true);
  if(choose)void loadItems();else void prepare();
 }
 function build(){
  const s=session;
  if(s.phase==='choose'){
   s.dialog.innerHTML=`<h2 id="inventory-move-title">${esc(tr('chooseTitle',{name:s.sourceTitle??''}))}</h2>${field(esc(tr('search')),'<input type="search" data-move-search maxlength="256">')}<div data-move-items aria-live="polite"></div><p role="status" data-move-status></p><div class="dialog-actions">${button(tr('cancel'),'cancel')}${button(tr('continue'),'continue','data-move-continue','primary')}</div>`;
   s.dialog.querySelector('[data-move-search]').focus();
  }else{
   s.dialog.innerHTML=`<h2 id="inventory-move-title"></h2><div data-move-chosen></div>
    ${field(esc(tr('destinationInventory')),'<select data-move-destination></select>')}
    <details data-move-connect><summary>${esc(tr('otherWorkspace'))}</summary><div class="form-grid">${field(esc(tr('workspace')),'<select data-move-workspace></select>')}${field(esc(tr('username')),'<input data-move-username autocomplete="username">')}${field(esc(tr('password')),'<input type="password" data-move-password autocomplete="current-password">')}</div><div class="module-actions">${button(tr('connect'),'connect')}</div></details>
    ${field(esc(tr('destinationPlace')),'<select data-move-place></select>')}
    <div data-move-plan aria-live="polite"></div>
    ${field(esc(tr('reason')),`<textarea data-move-reason rows="2" maxlength="2000" required>${esc(tr('defaultReason'))}</textarea>`)}
    <p role="status" data-move-status></p><div data-move-error></div>
    <div class="dialog-actions">${button(tr('cancel'),'cancel')}${button(tr('move'),'move','data-move-submit','primary')}</div>`;
   s.dialog.querySelector('[data-move-destination]').focus();
  }
  paint();
 }
 function paint(){
  const s=session;if(!s||!valid(s))return;
  const status=s.dialog.querySelector('[data-move-status]');
  if(s.phase==='choose'){
   const page=s.page,host=s.dialog.querySelector('[data-move-items]');
   host.setAttribute('aria-busy',String(s.busy));
   const signature=JSON.stringify([page?.items?.map(item=>item.id),[...s.items.keys()]]);
   if(host.dataset.signature!==signature){host.dataset.signature=signature;host.innerHTML=`<ul class="inventory-move-items">${(page?.items??[]).map(item=>`<li><label class="checkbox"><input type="checkbox" data-move-item="${esc(item.id)}" data-move-name="${esc(item.title)}" ${s.items.has(item.id)?'checked':''}><span>${esc(item.title)}</span></label></li>`).join('')}</ul><nav class="module-actions" aria-label="${esc(tr('pages'))}">${button(tr('selectPage'),'page-all')}${button(tr('previous'),'previous',page?.previousCursor?'':'disabled')}${button(tr('next'),'next',page?.nextCursor?'':'disabled')}</nav>`;}
   status.textContent=s.busy?tr('loading'):s.error?errorText(s.error):page?.total?plural(s.items.size,'selectedOne','selectedMany'):tr('noItems');
   s.dialog.querySelector('[data-move-continue]').disabled=s.busy||!s.items.size;
   return;
  }
  s.dialog.querySelector('#inventory-move-title').textContent=plural(movingIds(s).length,'moveTitleOne','moveTitleMany');
  const chosen=s.dialog.querySelector('[data-move-chosen]'),names=[...s.items.values()],signature=JSON.stringify(names);
  if(chosen.dataset.signature!==signature){chosen.dataset.signature=signature;chosen.innerHTML=`<ul class="inventory-move-items">${names.slice(0,25).map(name=>`<li>${esc(name)}</li>`).join('')}${names.length>25?`<li>${esc(tr('andMore',{count:names.length-25}))}</li>`:''}</ul>`;}
  options('[data-move-destination]',s.destinations.map(item=>[item.id,item.id===s.workspaceId?tr('thisWorkspace',{name:item.title}):item.title]),s.destinationId);
  options('[data-move-workspace]',[['',tr('chooseWorkspace')],...(s.workspaces??[]).map(item=>[item.path,item.title+' / '+item.path])],s.dialog.querySelector('[data-move-workspace]').value);
  options('[data-move-place]',s.places?[[CENTRAL,tr('central',{name:s.places.title})],...s.places.places.map(place=>[place.id,place.title])]:[['',tr('loading')]],s.toProjectId??CENTRAL);
  s.dialog.querySelector('[data-move-place]').disabled=!s.places;
  s.dialog.querySelector('[data-move-plan]').innerHTML=planView(s);
  status.textContent=s.busy?tr(s.moving?'moving':'loading'):'';
  s.dialog.querySelector('[data-move-error]').innerHTML=s.error?`<p role="alert">${esc(errorText(s.error))}</p>${s.retry?button(tr('tryAgain'),s.retry):''}`:'';
  s.dialog.querySelector('[data-move-submit]').disabled=s.busy||!s.places||!ready(s);
  // The inventory choice stays usable while places load: choosing another one cancels that request,
  // and the control keeps the focus the dialog opened with.
  s.dialog.querySelector('[data-move-destination]').disabled=!!s.moving;
  for(const control of s.dialog.querySelectorAll('[data-move-command="connect"],[data-move-place]'))control.disabled=s.busy||control.matches('[data-move-place]')&&!s.places;
 }
 function options(selector,choices,value){
  const select=session.dialog.querySelector(selector),signature=JSON.stringify(choices);
  if(select.dataset.signature!==signature){select.dataset.signature=signature;select.innerHTML=choices.map(([id,label])=>`<option value="${esc(id)}">${esc(label)}</option>`).join('');}
  if([...select.options].some(option=>option.value===(value??'')))select.value=value??'';
 }
 const crossStore=s=>s.destinationId!==s.sourceId;
 const movingIds=s=>crossStore(s)&&s.plan?s.plan.items.map(item=>item.id):[...s.items.keys()];
 const ready=s=>!crossStore(s)||Boolean(s.plan)&&!s.plan.blocked.length&&!s.plan.reserved.length&&s.plan.items.length<=LIMIT;
 function planView(s){
  if(!crossStore(s))return `<p class="muted">${esc(tr('sameInventory'))}</p>`;
  if(!s.plan)return s.busy?`<p>${esc(tr('checking'))}</p>`:'';
  const p=s.plan,added=p.items.filter(item=>item.added),parts=[];
  if(p.reserved.length)parts.push(`<p role="alert">${esc(tr('reserved',{names:p.reserved.map(item=>item.name).join(', ')}))}</p>`);
  if(p.blocked.length)parts.push(`<p role="alert">${esc(tr('blocked',{names:p.blocked.map(item=>item.title).join(', ')}))}</p>`);
  if(p.items.length>LIMIT)parts.push(`<p role="alert">${esc(tr('limit',{count:LIMIT}))}</p>`);
  if(added.length)parts.push(`<p>${esc(tr('addedItems',{names:added.map(item=>item.name).join(', ')}))}</p>`);
  if(p.purchases.length)parts.push(`<p>${esc(tr('purchases',{names:p.purchases.map(item=>item.supplier?item.title+' ('+item.supplier+')':item.title).join(', ')}))}</p>`);
  parts.push(`<p>${esc(p.history?plural(p.history,'historyOne','historyMany'):tr('noHistory'))}</p>`);
  return `<section class="inventory-move-plan"><h3>${esc(tr('movesAlong'))}</h3>${parts.join('')}</section>`;
 }
 async function request(s,route,data,{retry=null}={}){
  s.request?.abort();const controller=new AbortController();s.request=controller;s.busy=true;s.error=null;s.retry=null;paint();
  try{const result=await api(route,{workspaceId:s.workspaceId,...data},{adopt:false,signal:controller.signal});if(!valid(s)||s.request!==controller)throw new DOMException('Move dialog changed','AbortError');if(result?.workspaceId!==s.workspaceId)throw Error(tr('invalid'));return result;}
  catch(error){if(valid(s)&&s.request===controller&&error.name!=='AbortError'){s.error=error;s.retry=retry;}throw error;}
  finally{if(valid(s)&&s.request===controller){s.busy=false;s.request=null;paint();}}
 }
 async function loadItems(){
  const s=session;if(!s)return;
  try{const page=await request(s,'/api/modules/inventory/move/items',{sourceId:s.sourceId,query:s.query,cursor:s.cursor});s.page=page;}catch{}
  finally{if(valid(s))paint();}
 }
 async function prepare(){
  const s=session;if(!s)return;
  try{
   s.places=null;s.plan=null;paint();
   const places=await request(s,'/api/modules/inventory/move/places',{destinationId:s.destinationId},{retry:'prepare'});
   if(!Array.isArray(places.places)||!places.places.every(place=>researchId(place.id)&&typeof place.title==='string'))throw Error(tr('invalid'));
   s.places=places;if(s.toProjectId&&!places.places.some(place=>place.id===s.toProjectId))s.toProjectId=null;
   if(crossStore(s)){const plan=await request(s,'/api/modules/inventory/move/plan',{sourceId:s.sourceId,ids:[...s.items.keys()]},{retry:'prepare'});if(!Array.isArray(plan.items)||!Array.isArray(plan.purchases)||!Array.isArray(plan.blocked)||!Array.isArray(plan.reserved))throw Error(tr('invalid'));s.plan=plan;}
  }catch{}
  finally{if(valid(s))paint();}
 }
 async function field_(el,changed=false){
  const s=session;if(!s||!valid(s))return;
  if(el.matches('[data-move-search]')){s.query=el.value;s.cursor=null;clearTimeout(s.timer);s.timer=setTimeout(()=>{if(valid(s))void loadItems();},180);return;}
  if(el.matches('[data-move-item]')){if(el.checked){if(s.items.size>=LIMIT&&!s.items.has(el.dataset.moveItem)){el.checked=false;return;}s.items.set(el.dataset.moveItem,el.dataset.moveName);}else s.items.delete(el.dataset.moveItem);paint();return;}
  if(!changed)return;
  if(el.matches('[data-move-destination]')){s.destinationId=el.value;s.toProjectId=null;await prepare();return;}
  if(el.matches('[data-move-place]')){s.toProjectId=el.value===CENTRAL?null:el.value;return;}
  if(el.matches('[data-move-workspace]')&&s.workspaces===null)await listWorkspaces();
 }
 async function listWorkspaces(){
  const s=session;
  try{const result=await connections.list();if(!valid(s))return;s.workspaces=result.workspaces;for(const item of result.connections)if(!s.destinations.some(value=>value.id===item.sourceWorkspaceId))s.destinations.push({id:item.sourceWorkspaceId,title:item.title??tr('workspace')});}
  catch(error){if(valid(s)&&error.name!=='AbortError'){s.error=error;}}
  finally{if(valid(s))paint();}
 }
 async function command(node){
  const s=session;if(!s||!valid(s))return;const name=node.dataset.moveCommand;
  if(name==='cancel'){stop();return;}
  if(s.busy&&name!=='cancel')return;
  if(name==='previous'||name==='next'){s.cursor=name==='next'?s.page?.nextCursor:s.page?.previousCursor;await loadItems();return;}
  if(name==='page-all'){for(const item of s.page?.items??[])if(s.items.size<LIMIT)s.items.set(item.id,item.title);paint();return;}
  if(name==='continue'){if(!s.items.size)return;s.phase='form';build();await prepare();return;}
  if(name==='prepare'){await prepare();return;}
  if(name==='connect'){
   if(s.workspaces===null){await listWorkspaces();return;}
   const path=s.dialog.querySelector('[data-move-workspace]').value;if(!path)return;
   const username=s.dialog.querySelector('[data-move-username]').value,password=s.dialog.querySelector('[data-move-password]');
   s.busy=true;s.error=null;paint();
   try{const result=await connections.open({path,username,password:password.value});if(!valid(s))return;if(!s.destinations.some(item=>item.id===result.sourceWorkspaceId))s.destinations.push({id:result.sourceWorkspaceId,title:result.title});s.destinationId=result.sourceWorkspaceId;s.toProjectId=null;s.dialog.querySelector('[data-move-connect]').open=false;}
   catch(error){if(valid(s)&&error.name!=='AbortError')s.error=error;}
   finally{password.value='';if(valid(s)){s.busy=false;paint();}}
   if(valid(s)&&!s.error)await prepare();return;
  }
  if(name==='move')await move();
 }
 async function move(){
  const s=session;if(!s||!ready(s)||!s.places)return;
  const reason=s.dialog.querySelector('[data-move-reason]').value.trim();
  if(!reason){s.error={message:tr('reasonRequired')};paint();return;}
  const data={sourceId:s.sourceId,destinationId:s.destinationId,toProjectId:s.toProjectId,ids:movingIds(s),reason},signature=JSON.stringify(data);
  // Trying the same move again resumes it with the same identity.
  if(s.signature!==signature){s.signature=signature;s.commandId=crypto.randomUUID();}
  s.moving=true;
  let result;
  try{result=await request(s,'/api/modules/inventory/move',{commandId:s.commandId,...data},{retry:'move'});if(result.complete!==true)throw Error(tr('invalid'));}
  catch{return;}
  finally{s.moving=false;if(valid(s))paint();}
  const c=s.c,place=s.toProjectId?s.places.places.find(item=>item.id===s.toProjectId)?.title??'':tr('central',{name:s.places.title}),count=data.ids.length,leaves=crossStore(s);
  for(const id of data.ids)selected.delete(id);stores.key=null;
  stop();
  notify(plural(count,'movedOne','movedMany',{place}));
  c.inventory?.invalidate?.();
  if(s.fromForm&&leaves)c.leaveItem();else if(s.fromForm)await c.refresh();else await c.reloadItems();
 }
 return {listActions,listItemControl,input,action,formButton,stop,get selected(){return selected;}};
}
