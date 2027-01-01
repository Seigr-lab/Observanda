import '../i18n/catalogues/moduleReferences.js';
import {searchMatches} from './search-match.js';
import '../i18n/catalogues/moduleRecovery.js';
import {moduleReferencesUI} from './references-ui.js';
import {moduleReferenceLinks} from './reference-links.js';
import {t,language} from '../i18n/index.js';
import {moduleErrorMessage,moduleErrorDetail} from './module-validation-presentation.js';
import {researchKindLabel} from '../research-reference.js';
import {projectUsesTool} from '../project-tools.js';
import {scopePath,parseScope,ownerOf,scopedItems} from './scope.js';
import {m,ownerLabel} from './editor-presentation.js';
import {moduleForEntity,enabledModule} from '../feature-modules.js';
import {displayValue,fieldLabel} from '../data-registry.js';
import {moduleRecovery} from './recovery.js';
import {moduleRecoveryView} from './recovery-ui.js';
import {moduleHistoryUI} from './history-ui.js';
import {validModuleRevision} from './revision.js';
import {applyModuleDomainReceipt} from './patch.js';
import {moduleItemPages} from './item-pages.js';
import {moduleItemChoices} from './item-choices.js';
import {confirmAction} from '../confirm-action.js';
// Common editing lifecycle; feature definitions own their fields and commands.
const tr=(key,values)=>t('moduleReferences',key,values);
const currentText=(key,values)=>t('moduleCurrent',key,values);
// A list's type label is a heading ("Suppliers"); inside a sentence it reads in lower case ("Search suppliers").
const inSentence=type=>type.label.toLocaleLowerCase(language());

export async function moduleEditor(services,definition){
 const {state,api,esc,field,option,render,notify}=services;
 let snapshot=definition.paged?{workspaceId:state.book.id,revision:0,entities:[],partial:true}:(await api('/api/modules/data')).data,disposed=false,busy=false,error=null,query='',filter='',section='details',operation=null,pending=null;
 let initialized=false,openController=null,openGeneration=0,returnGeneration=0,recoveryAction=null,failedId=null,searchTimer=null;
 const identity=()=>JSON.stringify([state.storage?.contextId,state.book?.id,state.moduleId,state.modulePath]);
 function cancelRecovery(){if(recoveryAction){recoveryAction=null;busy=false;}}
 function cancelReads(){cancelRecovery();clearTimeout(searchTimer);itemPages?.cancel();if(openController){openGeneration++;openController.abort();openController=null;busy=false;}}
 let scopeId=null,recursive=true,listQueryKey=null;
 const route=path=>definition.scoped?scopePath(scopeId,path):path;
 const conflicts=new Map();
 const disclosures=new Map();
 const drafts=new Map();let currentId=null,listType=definition.initialType??definition.types[0].id;
 function drawList(){
  if(!initialized||disposed||currentId||state.page!=='module'||state.moduleId!==definition.id)return;
  const input=document.activeElement?.matches('[data-module-search],[data-module-list-input]')?document.activeElement:null,start=input?.selectionStart,end=input?.selectionEnd;
  render();if(input){const next=input.hasAttribute('data-module-list-input')?document.querySelector('[data-module-list-input="'+CSS.escape(input.dataset.moduleListInput)+'"]'):document.querySelector('[data-module-search]');next?.focus({preventScroll:true});if(start!==null&&next?.setSelectionRange)next.setSelectionRange(start,end);}
 }
 function recoveryView(){return '<div data-module-recovery>'+moduleRecoveryView(recovery,{esc,button})+'</div>';}
 function drawRecovery(){
  if(!initialized||disposed||state.page!=='module'||state.moduleId!==definition.id)return;
  const host=document.querySelector('[data-module-recovery]');if(!host)return;
  const focused=host.contains(document.activeElement)?document.activeElement:null,command=focused?.dataset.command,id=focused?.dataset.id;
  const html=moduleRecoveryView(recovery,{esc,button});if(host.innerHTML===html)return;host.innerHTML=html;
  if(command){const next=[...host.querySelectorAll('[data-command]')].find(node=>!node.disabled&&node.dataset.command===command&&node.dataset.id===id);next?.focus({preventScroll:true});}
 }
 const itemPages=definition.paged?moduleItemPages({api,workspaceId:state.book.id,esc,draw:drawList}):null;
 const listQuery=()=>({type:listType,query,status:filter,...(definition.listQuery?.(listType)??{}),...(definition.scoped?{moduleId:definition.id,projectId:scopeId,recursive}:{})});
 const loadItems=()=>{const options=listQuery();listQueryKey=JSON.stringify(options);return itemPages.load(options);};
 if(itemPages)await loadItems();
 const historyPages=moduleHistoryUI({api,esc,draw:()=>{if(!disposed)render();},current:()=>drafts.get(currentId)});
 let recoveryReady=false;
 const recovery=await moduleRecovery({api,workspaceId:state.book.id,moduleId:definition.id,onStatus:()=>{status();if(recoveryReady&&!disposed&&!busy&&!currentId&&drafts.size&&recovery.canPark())void releaseDrafts().then(drawList);},onChange:()=>{if(recoveryReady)drawRecovery();}});recoveryReady=true;
 const operationDirty=()=>!!operation&&JSON.stringify(operation.values)!==JSON.stringify(operation.base);
 const checkpoint=()=>recovery.schedule([...drafts.values()].filter(d=>dirty(d)||d.id===currentId&&operationDirty()&&definition.recoverOperation).map(d=>d.id===currentId&&operationDirty()&&definition.recoverOperation?{...d,operation}:d));
 const linkedWork=moduleReferenceLinks(services,{moduleId:definition.id,current:()=>drafts.get(currentId),changed:change,draw:()=>{if(!disposed)render();}});
 const references=moduleReferencesUI(services,{moduleId:definition.id,current:()=>drafts.get(currentId),changed:change,draw:()=>render()});
 const itemChoices=definition.paged?moduleItemChoices(services,{moduleId:definition.id,fields:draft=>definition.itemFields?.(draft)??[],current:()=>drafts.get(currentId),changed:change,draw:()=>{if(!disposed)render();}}):null;
 const all=type=>(definition.availableItems?definition.availableItems(snapshot.entities,state.book):definition.scoped?snapshot.entities.filter(e=>projectUsesTool(state.book,ownerOf(e,snapshot.entities),moduleForEntity(e,snapshot.entities)?.id??definition.id)):snapshot.entities).filter(e=>!type||e.type===type);
 const get=id=>snapshot.entities.find(e=>e.id===id);
 function adopt(data){
  snapshot=data;
  for(const draft of drafts.values())if(!dirty(draft)){
   const latest=get(draft.id);if(latest){draft.expectedRevision=latest.revision;draft.base=structuredClone(latest.data);draft.data=structuredClone(latest.data);}
  }
 }
 const context={get itemsPage(){return itemPages?.page;},get listType(){return listType;},get listSearch(){return query;},get listFilter(){return filter;},get scopeId(){return scopeId;},get locationBook(){return definition.locationBook?.(context)??state.book;},get creationScopeId(){return projectUsesTool(context.locationBook,scopeId,definition.id)?scopeId:null;},get recursive(){return recursive;},ownerField:(label=m('ownerLocation'))=>{const book=context.locationBook;return field(esc(label),`<select data-module-field="projectId">${[['',m('workspaceName',{name:book.title})],...book.projects.filter(p=>projectUsesTool(book,p.id,definition.id)||p.id===context.current?.data.projectId).map(p=>[p.id,ownerLabel(book,p.id)])].map(([id,label])=>option(id,label,ownerOf(context.current,snapshot.entities)??'')).join('')}</select>`);},disclosure,openDisclosure,services,all,get,esc,field,option,button,edit,refresh,command,openOperation,links,referenceFields,recordField:linkedWork.recordField,history,select,input,area,check,change,draw:()=>render(),get current(){return drafts.get(currentId);},get operation(){return operation;},get section(){return section;},list,get snapshot(){return snapshot;}};
 // An item's name in a list table opens it, as the Open button of a card does.
 context.openLink=(e,label=e.title)=>`<button type="button" class="text-button module-open-link" data-action="module-command" data-command="edit" data-id="${esc(e.id)}" data-type="${esc(e.type)}">${esc(label)}</button>`;
 context.itemField=(key,label)=>itemChoices.field(key,label);context.itemLabel=id=>itemChoices.label(id);context.bindItemLabels=()=>itemChoices?.bind();
 context.edit=switchEdit;
 // The list's current request, a redraw that keeps the focused filter, and a way to show another inventory location.
 context.listOptions=()=>listQuery();context.drawList=drawList;
 context.showScope=async projectId=>{if(!definition.scoped||!await releaseDrafts())return;scopeId=projectId??null;recursive=true;state.modulePath=route(listType);currentId=null;render();};
 // A tool that changes several items at once (such as moving inventory items) reloads the list page,
 // or leaves an item that is no longer here and returns to its list.
 context.reloadItems=()=>{if(itemPages)return loadItems();return refresh();};
 context.leaveItem=()=>{
  const d=context.current;if(!d)return;
  drafts.delete(d.id);currentId=null;operation=null;conflicts.clear();historyPages.clear();failedId=null;
  for(const key of disclosures.keys())if(key.startsWith(d.id+':'))disclosures.delete(key);
  checkpoint();state.modulePath=route(definition.listPath?.(listType,context)??listType);
  if(itemPages)void loadItems();render();
 };
 definition.setup?.(context);
 function disclosure(key){
  const id=currentId+':'+key;
  return 'data-module-disclosure="'+esc(id)+'"'+(disclosures.get(id)?' open':'');
 }
 function openDisclosure(key){const id=currentId+':'+key;disclosures.set(id,true);for(const node of document.querySelectorAll('[data-module-disclosure]'))if(node.dataset.moduleDisclosure===id)node.open=true;}
 const navigation=()=>definition.showTabs?.(context)===false?'':`<nav class="module-tabs" aria-label="${esc(definition.label)}">${definition.types.map(t=>button(t.label,'list',`data-type="${t.id}" aria-current="${t.id===listType?'page':'false'}"`)).join('')}</nav>`;
 function button(label,command,attrs='',style=''){return `<button type="button" class="button ${style}" data-action="module-command" data-command="${command}" ${attrs}>${esc(label)}</button>`;}
 function input(key,label,type='text',extra=''){const d=context.current?.data??{};return field(esc(label),`<input data-module-field="${esc(key)}" type="${type}" value="${esc(d[key]??'')}" ${extra}>`);}
 function area(key,label){const d=context.current;return services.documents.field({key:definition.id+':'+d.id+':'+key,label,value:d.data[key]??'',maxCharacters:d.type==='category'?10000:100000,set:value=>{d.data[key]=value;change();}});}
 function select(key,label,choices){return field(esc(label),`<select data-module-field="${esc(key)}">${choices.map(([id,title])=>option(id,title,context.current?.data[key]??'')).join('')}</select>`);}
 function check(key,label){return `<label class="checkbox"><input type="checkbox" data-module-field="${esc(key)}" ${context.current?.data[key]?'checked':''}><span>${esc(label)}</span></label>`;}
 function dirty(d){return JSON.stringify(d.data)!==JSON.stringify(d.base);}
 function change(){error=null;checkpoint();status();}
 function status(){if(disposed||state.page!=='module'||state.moduleId!==definition.id)return;const workbench=document.querySelector('.module-workbench');if(workbench){workbench.inert=busy;workbench.setAttribute('aria-busy',String(busy));for(const form of workbench.querySelectorAll('form')){if(busy)form.dataset.busy='true';else delete form.dataset.busy;if(busy&&recovery.canPark())form.dataset.navigationReady='true';else delete form.dataset.navigationReady;}}const recoveryNode=document.querySelector('[data-recovery-status]');if(recoveryNode)recoveryNode.textContent=recovery.error?m('checkpointFailed'):'';const node=document.querySelector('[data-module-status]');if(node)node.textContent=busy?m('saving'):[...drafts.values()].some(dirty)||operationDirty()?m('unsaved'):context.current?.expectedRevision===null?'':m('saved');}
 function releaseClean(keep=null){
  for(const [id,draft] of drafts)if(id!==keep&&!dirty(draft))drafts.delete(id);
  if(definition.paged)snapshot={...snapshot,entities:snapshot.entities.filter(e=>e.id===keep||drafts.has(e.id))};
  for(const key of disclosures.keys())if(!drafts.has(key.split(':')[0]))disclosures.delete(key);
 }
 async function releaseDrafts({durable=false,current=()=>true}={}){
  if(!drafts.size)return true;
  checkpoint();
  if(durable){
   await recovery.flush();if(!current()||disposed)throw new DOMException('Module recovery changed','AbortError');
   if(recovery.error)throw recovery.error;if(!recovery.canPark())throw new Error(t('moduleRecovery','unavailable'));
  }
  // Release only a durable checkpoint, synchronously. Waiting and refreshing
  // its recovery listing must never disable navigation or replace newer input.
  if(!recovery.parkSaved()){void recovery.flush();return true;}
  drafts.clear();currentId=null;operation=null;conflicts.clear();disclosures.clear();historyPages.clear();
  if(definition.paged)snapshot={...snapshot,entities:[]};
  void recovery.refresh();return true;
 }
 async function list(type=listType){if(!await releaseDrafts())return;returnGeneration++;cancelReads();historyPages.clear();currentId=null;operation=null;failedId=null;releaseClean();listType=type;state.modulePath=route(definition.listPath?.(type,context)??type);query='';filter='';if(itemPages)void loadItems();render();}
 async function switchEdit(id,type,initial={}){if(!drafts.has(id)&&!await releaseDrafts())return;edit(id,type,initial);if(currentId===id)openAtTop();}
 function edit(id,type,initial={},{draw=true}={}){
  returnGeneration++;
  // A list response must never replace an editor after its input has focus.
  clearTimeout(searchTimer);itemPages?.cancel();
  historyPages.clear();
  const entity=get(id);
  if(!drafts.has(id)){
   const blank=entity?entity.data:definition.blank(type,context);
   // Defaults describe an untouched form, not a user-authored draft. Supplied
   // content and subsequent edits still receive encrypted recovery checkpoints.
   drafts.set(id,{id,type:entity?.type??type,expectedRevision:entity?.revision??null,base:structuredClone(blank),data:entity?structuredClone(blank):{...structuredClone(blank),...structuredClone(initial)}});
  }
  currentId=id;listType=drafts.get(id).type;checkpoint();state.modulePath=route(listType+'/'+id);section=definition.openSection?.(context.current)??'details';error=null;operation=null;if(draw)render();
 }
 async function openExisting(id,type,{refresh=false,background=false}={}){
  if(background&&(busy||openController||drafts.has(id)&&dirty(drafts.get(id))))return;
  if(!drafts.has(id)&&!await releaseDrafts())return;
  if(!definition.paged){edit(id,type);return;}
  if(drafts.has(id)&&(!refresh||drafts.get(id).expectedRevision===null)){edit(id,type);return;}
  const ticket=++openGeneration,contextKey=identity();openController?.abort();openController=new AbortController();let changed=false;if(!background){cancelRecovery();busy=true;failedId=null;error=null;status();}
  try{
   const value=await api('/api/modules/item',{workspaceId:state.book.id,id},{signal:openController.signal});
   if(ticket!==openGeneration||disposed||contextKey!==identity())return;
   if(value?.workspaceId!==state.book.id||!validModuleRevision(value.revision)||value.entity?.id!==id||value.entity.type!==type||!Number.isSafeInteger(value.entity.revision)||!value.entity.data)throw Error(currentText('invalid'));
   // A refresh may finish after typing or a save has begun. Retain the form
   // and its base revision so a subsequent save can detect a competing edit.
   if(background&&(busy||drafts.has(id)&&dirty(drafts.get(id))||document.activeElement?.closest('[data-module-form]')||drafts.get(id)?.expectedRevision>=value.entity.revision))return;
   changed=true;releaseClean(id);adopt({...snapshot,revision:value.revision,revisions:value.revisions,entities:[...snapshot.entities.filter(e=>e.id!==id),value.entity]});const previousSection=section;edit(id,type,{},{draw:false});if(refresh)section=previousSection;
  }catch(e){if(!background&&ticket===openGeneration&&!disposed&&contextKey===identity()&&e.name!=='AbortError'){failedId=id;error=e;}}
  finally{if(ticket===openGeneration){if(!background)busy=false;openController=null;if(!disposed&&(!background||changed))render();status();}}
 }
 async function create(type=listType,initial={}){
  try{
   const descriptor=definition.types.find(t=>t.id===type);if(!descriptor)throw new Error(m('typeUnavailable'));
   if(definition.canCreate?.(descriptor,context)===false)return;
   if(!await releaseDrafts())return;
   await definition.prepareCreate?.(type,context);edit(crypto.randomUUID(),type,initial);openAtTop();
  }catch(e){error=e;if(!disposed)render();}
 }
 // A form opened from a list starts at its top, a new one with its first field ready,
 // and a notice left from the previous save no longer covers it.
 function openAtTop({focus=true}={}){
  services.dismissNotice?.();
  requestAnimationFrame(()=>{
   if(disposed||!currentId||state.page!=='module'||state.moduleId!==definition.id)return;
   window.scrollTo(0,0);if(!focus)return;const form=document.querySelector('.module-workbench [data-module-form]');
   (form?.querySelector('[data-module-field="name"],[data-module-field="title"]')??form?.querySelector('input:not([type=hidden]),select,textarea'))?.focus({preventScroll:true});
  });
 }
 async function refresh(){if(itemPages){if(currentId&&context.current.expectedRevision!==null)await openExisting(currentId,context.current.type,{refresh:true});else await loadItems();return;}adopt((await api('/api/modules/data')).data);error=null;if(!disposed)render();}
 async function activate({background=false}={}){
  if(!itemPages){await refresh();return;}
  const path=definition.scoped?parseScope(state.modulePath??''): {path:state.modulePath??''};if(definition.scoped)scopeId=path.projectId;
  const [type,id]=path.path.split('/'),known=definition.types.some(t=>t.id===type);
  if(known&&id){if(openController||failedId===id)return;await openExisting(id,type,{refresh:true,background});return;}
  if(!await releaseDrafts())return;currentId=null;releaseClean();if(known&&type!==listType){listType=type;query='';filter='';}await loadItems();
 }
 async function command(action,payload,{savedDraft=null}={}){
  if(disposed)throw new DOMException('','AbortError');
  if(busy)throw new Error(m('saveBusy'));
  const signature=JSON.stringify({action,payload});
  if(!pending||pending.signature!==signature)pending={signature,commandId:crypto.randomUUID()};
  const commandId=pending.commandId,base=snapshot,workspaceId=base.workspaceId;
  busy=true;error=null;status();
  try{
   await recovery.flush();if(disposed)throw new DOMException('','AbortError');
   const finishSaved=savedDraft?recovery.completionFor(savedDraft):null;
   const run=()=>api('/api/modules/command?compact=1',{workspaceId,commandId,action,payload}),result=await (definition.commandRequest?definition.commandRequest(run,{action,payload,commandId,context}):run());
   if(Object.hasOwn(result,'operationPending')){
    if(!definition.pendingCommand)throw Error(currentText('invalid'));
    await definition.pendingCommand(result,{action,payload,commandId,context});
    if(!result.operationPending)pending=null;
    return result;
   }
   // Every module editor is paged: a command returns a domain receipt of the changed items.
   const data=applyModuleDomainReceipt(base,result);
   if(result.workspaceId!==workspaceId)throw Error(currentText('invalid'));
   if(disposed){await finishSaved?.();return {...result,data};}
   adopt(data);if(!definition.paged)state.moduleData=data;pending=null;await definition.afterCommand?.(context);return {...result,data};
  }catch(e){error=e;throw e;}
  finally{busy=false;status();}
 }
 async function saveDraft(d){
  if(definition.scoped&&!(definition.entityAvailable?.(d,context)??projectUsesTool(state.book,ownerOf(d,snapshot.entities),definition.id)))throw new Error(m('enableBeforeSave'));
  await definition.beforeSave?.(d,context);
  const captured=structuredClone(d.data),creating=d.expectedRevision===null,request=definition.saveCommand?.({...d,data:captured},context)??{action:d.type+'.save',payload:{id:d.id,expectedRevision:d.expectedRevision,data:captured}},result=await command(request.action,request.payload,{savedDraft:{id:d.id,data:captured}});
  if(disposed)return;
  const saved=result.data.entities.find(e=>e.id===d.id);
  d.expectedRevision=saved.revision;d.base=structuredClone(saved.data);
  if(JSON.stringify(d.data)===JSON.stringify(captured))d.data=structuredClone(saved.data);section=definition.savedSection?.(d,creating)??section;checkpoint();
 }
 function openOperation(kind,values){operation={kind,values:structuredClone(values),base:structuredClone(values)};section='stock';error=null;render();}
 function candidates(){
  return [
   ...all().flatMap(e=>{const module=moduleForEntity(e,all());return module?[{type:e.type,id:e.id,title:e.data.name??e.data.title,...module.reference?.(e,all()),moduleId:module.id,enabled:enabledModule(state.dashboardSettings,module.id)}]:[]})
  ];
 }
 function links(refs){if(linkedWork)return refs.map(linkedWork.link).join('');return refs.map(ref=>{
  if(ref.workspaceId!==state.book.id)return `<span class="module-link">${esc(tr('missingItem',{type:researchKindLabel(ref.type)}))}</span>`;
  if(ref.type==='record')return `<span class="module-link">${references.recordLink(ref.id)}<small>${esc(researchKindLabel(ref.type))}</small></span>`;
  if(itemChoices&&!['project','notebook'].includes(ref.type))return `<span class="module-link">${itemChoices.link(ref)}</span>`;
  const structural={project:state.book.projects,notebook:state.book.notebooks}[ref.type]?.find(item=>item.id===ref.id),target=structural??candidates().find(c=>c.type===ref.type&&c.id===ref.id),title=target?.title??tr('missingItem',{type:ref.type});
  const action={project:'open-project',notebook:'filter-notebook',record:'edit-entry'}[ref.type];
  return `<span class="module-link">${target&&target.enabled!==false?`<button type="button" class="text-button" data-action="${action??'module-open'}" data-id="${ref.id}" data-module-id="${target?.moduleId??''}" data-module-path="${target?.path??ref.type+'/'+ref.id}">${esc(title)}</button>`:esc(title)}<small>${esc(researchKindLabel(ref.type))}</small></span>`;
 }).join('');}
 function referenceFields(refs=context.current.data.links){
  if(linkedWork)return `<section class="module-block"><h2>${esc(tr('heading'))}</h2><div class="module-link-list">${refs.map((ref,i)=>`<div>${linkedWork.link(ref)}${button(tr('remove'),'remove-link',`data-index="${i}"`,'subtle')}</div>`).join('')||'<p class="muted">'+esc(tr('empty'))+'</p>'}</div>${linkedWork.buttons()}</section>`;
  if(itemChoices)return `<section class="module-block"><h2>${esc(tr('heading'))}</h2><div class="module-link-list">${refs.map((ref,i)=>`<div>${links([ref])}${button(tr('remove'),'remove-link',`data-index="${i}"`,'subtle')}</div>`).join('')||'<p class="muted">'+esc(tr('empty'))+'</p>'}</div>${references.researchButton()}${itemChoices.button()}</section>`;
  return `<section class="module-block"><h2>${esc(tr('heading'))}</h2><div class="module-link-list">${refs.map((ref,i)=>`<div>${links([ref])}${button(tr('remove'),'remove-link',`data-index="${i}"`,'subtle')}</div>`).join('')||'<p class="muted">'+esc(tr('empty'))+'</p>'}</div>${references.researchButton()}<div class="module-inline">${field(esc(tr('moduleItem')),`<select data-link-choice><option value="">${esc(tr('chooseItem'))}</option>${candidates().filter(c=>c.enabled!==false&&c.id!==currentId&&!refs.some(l=>l.id===c.id&&l.type===c.type)).map(c=>`<option value="${c.type+':'+c.id}">${esc(c.title)} / ${esc(c.type)}</option>`).join('')}</select>`)}${button(tr('add'),'add-link')}</div></section>`;
 }

 function history(){return historyPages.view();}
 // The saved name of an item, for its delete question and notice.
 function itemName(d){const saved={...d,data:d.base??d.data};return definition.draftTitle?.(saved)||saved.data?.name||saved.data?.title||definition.types.find(t=>t.id===d.type)?.singular||m('itemName');}
 // Deletes the open, saved item after the person confirms it, then returns to its list.
 async function deleteItem(){
  const d=context.current;if(!d||d.expectedRevision===null)return;
  const name=itemName(d),question=definition.deleteQuestion?.(d,{name,context})??m('deleteConfirm',{name});
  if(!await confirmAction(question,{action:'delete'})||disposed||context.current!==d)return;
  try{await command('item.delete',{id:d.id,type:d.type,expectedRevision:d.expectedRevision});}
  catch(e){if(e.name==='AbortError')return;error=e;if(!disposed)render();return;}
  if(disposed)return;
  drafts.delete(d.id);currentId=null;operation=null;conflicts.clear();historyPages.clear();failedId=null;
  for(const key of disclosures.keys())if(key.startsWith(d.id+':'))disclosures.delete(key);
  checkpoint();state.modulePath=route(definition.listPath?.(listType,context)??listType);
  if(itemPages)void loadItems();render();notify(m('deletedNotice',{name}));
  requestAnimationFrame(()=>{if(!disposed)document.querySelector('.module-workbench [data-module-search]')?.focus({preventScroll:true});});
 }
 function view(path){
  // Establish the final route before a selected-item read can trigger another render.
  if(definition.scoped){const parsed=parseScope(path);scopeId=parsed.projectId;path=parsed.path||definition.initialType||definition.types[0].id;state.modulePath=route(path);}
  // Other feature editors may save the same shared entity. Adopt the newer
  // snapshot without replacing any dirty drafts or rebuilding navigation.
  if(!definition.paged&&state.moduleData?.workspaceId===snapshot.workspaceId&&state.moduleData.revision>snapshot.revision)adopt(state.moduleData);
  path=definition.resolvePath?.(path,context)??path;
  for(const node of document.querySelectorAll('.module-workbench [data-module-disclosure]'))disclosures.set(node.dataset.moduleDisclosure,node.open);
  if(path&&path!==listType+'/'+currentId){
   if(definition.paged){
    const [type,id]=path.split('/');
    if(id&&definition.types.some(t=>t.id===type)&&!drafts.has(id)){
     if(!busy&&failedId!==id)void openExisting(id,type);
     return `<section class="module-workbench"><h1>${esc(definition.label)}</h1>${error?`<p role="alert">${esc(moduleErrorMessage(error))}</p>${button(currentText('retry'),'open-item-retry',`data-id="${esc(id)}" data-type="${type}"`)}`:`<p role="status">${esc(currentText('loadingItem'))}</p>`}${recoveryView()}</section>`;
    }
   }
   const [type,id]=path.split('/');if(definition.types.some(t=>t.id===type)){listType=type;if(id&&id!==currentId){const entity=get(id);if(entity&&!drafts.has(id))drafts.set(id,{id,type:entity.type,expectedRevision:entity.revision,base:structuredClone(entity.data),data:structuredClone(entity.data)});currentId=entity||drafts.has(id)?id:null;if(currentId)section=definition.openSection?.(context.current)??'details';}else if(!id)currentId=null;}
  }
  // A module whose locations are read separately shows their state until they are known.
  const locations=definition.scoped?definition.locationStatus?.(context):'';if(locations)return '<section class="module-empty"><h1>'+esc(definition.label)+'</h1>'+locations+'</section>';
  if(definition.scoped&&scopeId&&!context.locationBook.projects.some(p=>p.id===scopeId))return '<section class="module-empty"><h1>'+esc(m('locationUnavailable'))+'</h1><p>'+esc(m('chooseExistingLocation'))+'</p></section>';
  const d=drafts.get(currentId),type=definition.types.find(t=>t.id===(d?.type??listType)),unsaved=[...drafts.values()].filter(x=>dirty(x)&&x.id!==currentId); // The open draft is already on screen; listing it above the form would push the form down on the first edit.
  if(itemPages&&!d&&listQueryKey!==JSON.stringify(listQuery())){listQueryKey=JSON.stringify(listQuery());queueMicrotask(()=>{if(!disposed&&state.page==='module'&&state.moduleId===definition.id)void loadItems();});}
  if(d&&definition.scoped&&!(definition.entityAvailable?.(d,context)??projectUsesTool(state.book,ownerOf(d,snapshot.entities),definition.id)))return '<section class="panel"><h1>'+esc(m('toolDisabled'))+'</h1><p>'+esc(m('enableTool'))+'</p><button class="button" data-action="dashboard-settings">'+esc(m('manageModules'))+'</button></section>';
  return `<div class="module-workbench" aria-busy="${busy}" ${busy?'inert':''}><header class="module-heading"><div><p class="eyebrow">${esc(definition.label)}</p><h1>${esc(d?(definition.draftTitle?.(d)||d.data.name||d.data.title||m('newItem',{type:type.singular})):(definition.listTitle?.(type,context)??type.label))}</h1></div><div class="module-actions">${d?button(definition.backLabel?.(d)??m('backTo',{type:type.label}),'list'):button(m('newItem',{type:type.singular}),'new',definition.canCreate?.(type,context)===false?'disabled':'','primary')}${button(m('refresh'),'refresh')}</div></header>
   ${navigation()}
   ${definition.scoped?definition.scopeControl?.(context)??'':''}${definition.tools?.(context)??''}
   ${error?`<div class="module-error" role="alert"><strong>${esc(moduleErrorMessage(error)??m('saveInterrupted'))}</strong>${(error.details??[]).map(e=>'<p>'+esc(moduleErrorDetail(e))+'</p>').join('')}${error.code==='MODULE_CHANGED'&&!operation?button(m('compareSaved'),'compare'):''}</div>`:''}
   <p class="module-recovery-status" data-recovery-status role="status"></p>
   ${recoveryView()}
   ${unsaved.length?`<div class="module-drafts">${esc(m('drafts'))} ${unsaved.map(d=>button(definition.draftTitle?.(d)||d.data.name||d.data.title||m('newItem',{type:definition.types.find(type=>type.id===d.type)?.singular??m('itemName')}),'edit',`data-id="${d.id}" data-type="${d.type}"`,'subtle')).join('')}</div>`:''}
   ${d?editor(d,type):listing(type)+(definition.extraList?.(type,context)??'')}
   </div>`;
 }
 function listing(type){
  // The search comes first, with the status and the list's own filters beside it in one bar;
  // a list that compares items by the same facts shows them as rows of one table.
  if(itemPages){const table=definition.listTable?.(type,context)??null;return `<div class="module-list-bar">${field(esc(m('searchItems',{type:inSentence(type)})),`<input type="search" data-module-search maxlength="256" value="${esc(query)}">`)}${type.statuses?field(esc(currentText('status')),`<select data-module-filter>${option('',currentText('allStatuses'),filter)}${type.statuses.map(([id,title])=>option(id,title,filter)).join('')}</select>`):''}${definition.listTools?.(type,context)??''}</div>${definition.listActions?.(type,context)??''}${itemPages.view(table?table.row:e=>`<article class="module-item">${definition.listItemControl?.(e,context)??''}${definition.summaryCard?.(e,context)??`<h2>${esc(e.title)}</h2>${e.status?`<p>${esc(type.statuses?.find(([id])=>id===e.status)?.[1]??e.status)}</p>`:''}`}${button(currentText('open',{name:type.singular}),'edit',`data-id="${e.id}" data-type="${e.type}"`)}</article>`,{empty:type.empty,...definition.listEmpty?.(type,context),table})}`;}
  const items=(definition.scoped&&type.id!=='category'?(definition.scopeItems?definition.scopeItems(context.locationBook,all(),scopeId,recursive):scopedItems(all(),scopeId)).filter(e=>e.type===type.id):all(type.id)).filter(e=>definition.filterItem?.(e,context)!==false).filter(e=>(!query||searchMatches(JSON.stringify(e.data).toLowerCase(),query.toLowerCase()))&&(!filter||e.data.status===filter));
  return `${definition.listTools?.(type,context)??''}<div class="module-list-tools">${field(esc(m('searchItems',{type:inSentence(type)})),`<input type="search" data-module-search value="${esc(query)}" placeholder="${esc(m('searchPlaceholder'))}">`)}${type.statuses?field(esc(m('status')),`<select data-module-filter>${[['',m('all')],...type.statuses].map(([id,label])=>option(id,label,filter)).join('')}</select>`):''}<span>${esc(m('itemCount',{count:items.length,type:items.length===1?type.singular:type.label}))}</span></div><div class="module-collection">${items.map(e=>`<article class="module-item">${definition.scoped&&e.type!=='category'?`<p class="operation-owner">${esc(definition.ownerLabel?.(e,context)??ownerLabel(state.book,ownerOf(e,snapshot.entities)))}</p>`:''}${definition.card(e,context)}<div class="module-item-actions">${button(m('openItem',{type:type.singular}),'edit',`data-id="${e.id}"`)}<small>${esc(m('revision',{revision:e.revision}))}</small></div></article>`).join('')||`<div class="module-empty"><h2>${esc(query||filter?m('noMatching',{type:inSentence(type)}):m('firstItem',{type:type.singular}))}</h2><p>${esc(type.empty)}</p></div>`}</div>`;
 }
 function compareFields(d){
  const latest=get(d.id)?.data??{},base=d.base??{};
  return [...new Set([...Object.keys(base),...Object.keys(d.data),...Object.keys(latest)])].map(key=>{
   const local=JSON.stringify(d.data[key])!==JSON.stringify(base[key]),remote=JSON.stringify(latest[key])!==JSON.stringify(base[key]);
   return {key,local,remote,conflict:local&&remote&&JSON.stringify(d.data[key])!==JSON.stringify(latest[key]),mine:d.data[key],saved:latest[key]};
  });
 }
 function comparison(d){
  const fields=compareFields(d),overlap=fields.filter(f=>f.conflict),ready=overlap.every(f=>conflicts.has(f.key));
  return `<section class="module-block"><h2>${esc(m('reviewChanges'))}</h2><p>${esc(m('reviewChangesHelp'))}</p>
   <div class="module-compare">${fields.filter(f=>f.local||f.remote).map(f=>`<article><h3>${esc(fieldLabel(f.key))}</h3>${f.conflict?`<label class="module-conflict-choice"><input type="radio" name="conflict-${esc(f.key)}" data-conflict-field="${esc(f.key)}" value="mine" ${conflicts.get(f.key)==='mine'?'checked':''}>${esc(m('useMine'))}</label>${displayValue(f.mine,esc)}<label class="module-conflict-choice"><input type="radio" name="conflict-${esc(f.key)}" data-conflict-field="${esc(f.key)}" value="saved" ${conflicts.get(f.key)==='saved'?'checked':''}>${esc(m('useSavedEdit'))}</label>${displayValue(f.saved,esc)}`:`<p class="muted">${esc(m(f.local?'retainMine':'retainSaved'))}</p>${displayValue(f.local?f.mine:f.saved,esc)}`}</article>`).join('')}</div>
   <div class="module-actions">${button(m('applyChanges'),'rebase',ready?'':'disabled')}${button(m('useSaved'),'discard')}</div></section>`;
 }
 function editor(d,type){
  return `<nav class="module-subtabs" aria-label="${esc(m('itemTools'))}">${[['details',m('details')],...(definition.sections?.(d)??[]),['history',m('history')]].map(([id,label])=>button(label,'section',`data-section="${id}" aria-current="${section===id?'page':'false'}"`)).join('')}</nav>
  ${section==='compare'?comparison(d):section==='history'?history(d.id):section!=='details'?definition.section?.(section,context)??'':`<form data-module-form class="module-editor"><div class="module-form-content">${definition.form(d,context)}</div><footer class="module-save"><span data-module-status>${esc(dirty(d)?m('unsaved'):d.expectedRevision===null?'':m('saved'))}</span><div>${d.expectedRevision!==null&&definition.canDelete?.(d,context)!==false?button(m('deleteItem'),'delete-item',`aria-label="${esc(m('deleteItemNamed',{name:itemName(d)}))}"`,'danger'):''}${button(m('discardEdits'),'discard')}<button class="button primary" type="submit" ${busy||definition.readOnly?.(d)?'disabled':''}>${esc(m('saveItem',{type:type.singular}))}</button></div></footer></form>`}`;
 }
 async function action(name,buttonNode){
  const a=buttonNode.dataset;
  if(busy)return;
  if(!definition.paged&&state.moduleData?.workspaceId===snapshot.workspaceId&&state.moduleData.revision>snapshot.revision)adopt(state.moduleData);
  if(itemPages&&await itemPages.action(name))return;
  if(name==='open-item-retry'){await openExisting(a.id,a.type,{refresh:true});return;}
  if(name.startsWith('recovery-')){
   if(name==='recovery-refresh')await recovery.refresh();
   else if(name==='recovery-retry')await recovery.retry();
   else if(name==='recovery-previous'||name==='recovery-next'){const cursor=recovery.page?.[name==='recovery-previous'?'previousCursor':'nextCursor'];if(cursor)await recovery.load(cursor);}
   if(!disposed)(document.querySelector('.module-recovery [data-command="'+name+'"]:not(:disabled)')??document.querySelector('.module-recovery [data-command="recovery-refresh"]'))?.focus();
   return;
  }
  if(await historyPages.action(name,buttonNode))return;
  if(operation&&JSON.stringify(operation.values)!==JSON.stringify(operation.base)&&['new','edit','list','section'].includes(name)){error={message:m('finishStock')};render();return;}
  if(name==='recover'){
   const selectedCheckpoint=recovery.available.find(value=>value.id===a.id);
   if(!selectedCheckpoint)throw new Error(t('moduleRecovery','unavailable'));
   const token={workspaceId:state.book.id,moduleId:definition.id,id:a.id,etag:selectedCheckpoint.revision};
   const request={};recoveryAction=request;let generation=returnGeneration,key=identity();const currentRecovery=()=>!disposed&&recoveryAction===request&&generation===returnGeneration&&key===identity();
   busy=true;status();try{
   await releaseDrafts({durable:true,current:currentRecovery});if(!currentRecovery())throw new DOMException('Module recovery changed','AbortError');
   state.modulePath=route(definition.listPath?.(listType,context)??listType);key=identity();
   const values=await recovery.readReturn(token);if(!currentRecovery())throw new DOMException('Module recovery changed','AbortError');
   if(operationDirty()||values.some(d=>!definition.types.some(t=>t.id===d.type)||drafts.has(d.id)&&dirty(drafts.get(d.id))))throw new Error(m('keepDraft'));
   const operations=values.filter(d=>d.operation);
   if(operations.length>1||operations.some(d=>!definition.recoverOperation?.(d)))throw new Error(m('recoveryUnavailable'));
   for(const draft of values){const {operation:op,...entity}=draft;drafts.set(entity.id,structuredClone(entity));}
   const selected=operations[0]??values[0];
   if(selected)edit(selected.id,selected.type);generation=returnGeneration;key=identity();
   if(operations.length){operation=structuredClone(operations[0].operation);section='stock';}
   checkpoint();await recovery.flush();if(!currentRecovery())throw new DOMException('Module recovery changed','AbortError');if(recovery.error)throw recovery.error;
   await recovery.retireReturn(token);if(currentRecovery())render();
   }catch(e){if(!currentRecovery())throw new DOMException('Module recovery changed','AbortError');throw e;}
   finally{if(recoveryAction===request){const active=currentRecovery();recoveryAction=null;busy=false;if(active)render();status();}}
  }
  else if(name==='remove-recovery'){await recovery.remove(a.id);render();}
  else if(name==='cancel-operation'){operation=null;error=null;checkpoint();render();}
  else if(name==='new')await create();
  else if(name==='edit'){const opening=a.id!==currentId;await openExisting(a.id,a.type??get(a.id)?.type??listType);if(opening&&currentId===a.id)openAtTop({focus:false});}
  else if(name==='list')await list(a.type??listType);
  else if(name==='section'){
   section=a.section;operation=null;
   if(section==='history')await historyPages.open(currentId);else historyPages.clear();
   render();
  }
  else if(name==='refresh')await refresh();
  else if(name==='compare'){await refresh();conflicts.clear();section='compare';render();}
  else if(name==='rebase'){
   const d=context.current,latest=get(d.id),fields=compareFields(d);
   if(fields.some(f=>f.conflict&&!conflicts.has(f.key)))return;
   d.data=Object.fromEntries(fields.map(f=>[f.key,structuredClone(f.conflict?(conflicts.get(f.key)==='mine'?f.mine:f.saved):f.local?f.mine:f.saved)]).filter(([,value])=>value!==undefined));
   d.expectedRevision=latest?.revision??null;d.base=structuredClone(latest?.data??null);error=null;section='details';change();render();
  }
  else if(name==='delete-item')await deleteItem();
  else if(name==='discard'){const latest=get(currentId);drafts.delete(currentId);checkpoint();if(latest){if(itemPages)await openExisting(latest.id,latest.type,{refresh:true});else edit(latest.id,latest.type);}else {currentId=null;state.modulePath=route(listType);render();}}
  else if(name==='add-link'){const value=document.querySelector('[data-link-choice]').value;if(value){const [type,id]=value.split(':');context.current.data.links.push({workspaceId:state.book.id,type,id});change();render();}}
  else if(name==='remove-link'){context.current.data.links.splice(Number(a.index),1);change();render();}
  else {try{await definition.action?.(name,buttonNode,context);}catch(e){error=e;if(!disposed)render();}}
 }
 function inputEvent(el){
  if(itemChoices?.input(el))return true;
  if(references.input(el))return true;
  if(definition.scoped&&el.matches('[data-operation-scope],[data-operation-descendants]')){const value=el.value,checked=el.checked,scope=el.hasAttribute('data-operation-scope');void (async()=>{if(!await releaseDrafts())return;if(scope)scopeId=value||null;else recursive=checked;state.modulePath=route(listType);currentId=null;render();})();return true;}
  if(el.dataset.conflictField){conflicts.set(el.dataset.conflictField,el.value);render();return true;}
  if(el.matches('[data-module-search],[data-module-filter]')){
   if(el.hasAttribute('data-module-search'))query=el.value;else filter=el.value;
   if(itemPages){clearTimeout(searchTimer);searchTimer=setTimeout(()=>void loadItems(),180);return true;}
   const start=el.selectionStart,key=el.hasAttribute('data-module-search')?'data-module-search':'data-module-filter';render();const next=document.querySelector('['+key+']');next?.focus();if(start!==null&&next?.setSelectionRange)next.setSelectionRange(start,start);return true;
  }
  if(definition.listInput?.(el,context)){if(itemPages){clearTimeout(searchTimer);searchTimer=setTimeout(()=>void loadItems(),180);}else render();return true;}
  if(el.dataset.moduleField){const d=context.current;d.data[el.dataset.moduleField]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.dataset.moduleField==='projectId'?(el.value||null):el.value;definition.input?.(el,context);change();return true;}
  if(el.dataset.operationField&&operation){operation.values[el.dataset.operationField]=el.value;definition.operationInput?.(el,context);change();return true;}
  if(definition.input?.(el,context)){change();return true;}return false;
 }
 async function submit(form){
  try{
   if(form.dataset.operation){
    const result=await definition.submit?.(form,context);
    if(result&&Object.hasOwn(result,'operationPending')){
     if(result.operationPending)operation=null;
     if(disposed)return;checkpoint();await recovery.flush();if(!disposed)render();return;
    }
    operation=null;
   }
   else await saveDraft(context.current);
   if(disposed)return;
   checkpoint();await recovery.flush();if(!disposed){render();notify(m('savedNotice'));}
  }catch(e){
   if(form.dataset.operation&&e.code==='MODULE_CHANGED'&&definition.operationConflictMessage){
    try{if(definition.paged){const latest=await api('/api/modules/item',{workspaceId:state.book.id,id:currentId});adopt({...snapshot,revision:latest.revision,entities:[latest.entity]});await definition.afterCommand?.(context);}else adopt((await api('/api/modules/data')).data);}catch{}
    error={code:e.code,message:definition.operationConflictMessage};
   }else error=e;
   if(!disposed)render();
  }
 }
 async function captureReturn(){
  const selected=context.current;if(!selected||!dirty(selected)&&!operationDirty())return null;
  const generation=returnGeneration,key=identity();
  checkpoint();const token=await recovery.captureReturn();
  if(disposed||generation!==returnGeneration||key!==identity()||currentId!==selected.id)throw new DOMException('Module owner changed','AbortError');
  return token?{checkpoint:token,itemId:selected.id}:null;
 }
 async function restoreReturn(token,{current=()=>true}={}){
  if(!token)return false;
  if(!current())throw new DOMException('Module return changed','AbortError');
  const retained=drafts.get(token.itemId);
  if(retained&&dirty(retained)){edit(retained.id,retained.type);return true;}
  if(operationDirty()||[...drafts.values()].some(dirty))throw new Error(t('moduleRecovery','returnConflict'));
  const generation=returnGeneration,key=identity();
  const values=await recovery.readReturn(token.checkpoint);
  if(disposed||!current()||generation!==returnGeneration||key!==identity())throw new DOMException('Module owner changed','AbortError');
  if(operationDirty()||[...drafts.values()].some(dirty))throw new Error(t('moduleRecovery','returnConflict'));
  const selected=values.find(draft=>draft.id===token.itemId);
  if(!selected||values.some(draft=>!definition.types.some(type=>type.id===draft.type))||values.filter(draft=>draft.operation).length>1||values.some(draft=>draft.operation&&!definition.recoverOperation?.(draft)))throw new Error(t('moduleRecovery','unavailable'));
  for(const draft of values){const {operation:unused,...entity}=draft;void unused;drafts.set(entity.id,structuredClone(entity));}
  edit(selected.id,selected.type);if(selected.operation){operation=structuredClone(selected.operation);section='stock';}
  const restoredGeneration=returnGeneration,restoredKey=identity();
  const activeReturn=()=>!disposed&&current()&&restoredGeneration===returnGeneration&&restoredKey===identity();
  checkpoint();await recovery.flush();if(recovery.error)throw recovery.error;
  if(!activeReturn())throw new DOMException('Module owner changed','AbortError');
  await recovery.retireReturn(token.checkpoint);if(!activeReturn())throw new DOMException('Module owner changed','AbortError');render();return true;
 }
 initialized=true;
 return {captureReturn,restoreReturn,navigation,view,action,create,input:inputEvent,submit,bind(){void linkedWork?.bind();references.bind();void itemChoices?.bind();definition.bind?.(context);},deactivate(){returnGeneration++;cancelReads();linkedWork?.stop();references.stop();itemChoices?.stop();definition.deactivate?.(context);},referenceAction:async node=>await linkedWork?.action(node)||await itemChoices?.action(node)||references.action(node),activate,needsNavigationGuard:()=>operationDirty()||[...drafts.values()].some(dirty)&&!recovery.canPark(),isDirty:()=>[...drafts.values()].some(dirty)||!!operation&&JSON.stringify(operation.values)!==JSON.stringify(operation.base),
  async save(){if(operation)throw new Error(m('finishStockLeave'));for(const d of drafts.values())if(dirty(d))await saveDraft(d);if(disposed)return;checkpoint();await recovery.flush();if(!disposed)render();},
  async discard(){drafts.clear();currentId=null;operation=null;state.modulePath=route(listType);checkpoint();if(!disposed)render();await recovery.flush();},
  dispose(){returnGeneration++;definition.dispose?.(context);historyPages.clear();linkedWork?.stop();references.stop();itemChoices?.stop();itemPages?.clear();clearTimeout(searchTimer);openController?.abort();openGeneration++;disposed=true;recovery.stop();drafts.clear();snapshot=null;}
 };
}
