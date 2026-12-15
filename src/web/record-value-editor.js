import {t} from './i18n/index.js';
const reasonKeys=new Set(['otherRecord','duplicateRelation','workflowOneParent']);
import {revisionId} from './revision-model.js';
import {captureFocus,requestFocusRestore} from './focus-management.js';
import {ux} from './experience-ui.js';


// Shared checkpoint, conflict and lifetime owner for selected-value editors.
// Domain views own their controls; this owner never loads a complete record.
export function recordValueEditor({state,api,esc,notify,onOpen,onSaved,onClosed,adapter}){
 const text=key=>t(adapter.messages,key);
 const dialog=document.createElement('dialog');dialog.className='record-writing';dialog.dataset.fieldKind=adapter.route==='writing'?'writing':'value';dialog.setAttribute('aria-labelledby',adapter.route+'-value-title');document.body.append(dialog);
 // A value opened without a kept draft remembers how it opened, so closing it unchanged leaves no draft behind.
 let opened=null,mutated=false,owner=null,editorEpoch=0,base=null,value=null,writer=null,dirty=false,busy=false,loading=false,checkpointError=false,error='',status='',conflict=null,timer=null,queue=Promise.resolve(),pending=null,last='',resolveClose=null,focusBefore=null,draftMutation=null,openingInput=null,lastDraftMutation=null;
 const context=()=>state.access?.locked?null:JSON.stringify([state.storage?.contextId,state.book?.id]);
 const view=adapter.view({context:()=>owner?owner.id+':'+editorEpoch:null,refresh:()=>paint(),draftRead,draftChange,draftState:()=>writer?{id:writer.id,revision:writer.revision}:null,close:async()=>{if(busy||loading)return false;await close();return !dialog.open;},keep:()=>keep()});
 const target=base=>({workspaceId:base.workspaceId,recordId:base.recordId,...adapter.target(base)});
 // A saved record's value is based on a stored version; a new record's on its draft at one edit.
 const selection=base=>({...adapter.target(base),revision:base.revision,...(base.recordDraft?{recordDraft:base.recordDraft}:{storageRevision:base.storageRevision})});
 const snapshot=()=>JSON.stringify({selected:selection(base),value});
 // Only the draft the opening itself started, and the value exactly as it opened.
 const unchanged=()=>opened!==null&&!mutated&&Boolean(base)&&snapshot()===opened;
 const validBase=value=>value?.recordDraft?revisionId(value.recordDraft.id)&&(value.recordDraft.edit===null||revisionId(value.recordDraft.edit)):revisionId(value?.storageRevision);
 const button=(label,action,primary=false)=>'<button type="button" class="button'+(primary?' primary':'')+'" data-writing="'+action+'">'+esc(text(label))+'</button>';
 const validContext=()=>owner?.context===context();
 const navigation=adapter.navigation;
 function draftCurrent(captured){
  if(captured!==owner||!validContext())throw new DOMException('Selected draft changed','AbortError');
 }
 async function draftRead(body,options={}){
  const captured=owner,currentWriter=writer,revision=currentWriter?.revision;draftCurrent(captured);
  if(!revision)throw Error(text('invalidCheckpoint'));
  const result=await api('/api/research/drafts/figures/read',{...body,selection:body.selection??{},id:currentWriter.id,workspaceId:base.workspaceId,expectedRevision:revision},{...options,adopt:false});
  draftCurrent(captured);if(writer!==currentWriter||writer.revision!==revision)throw new DOMException('Selected draft changed','AbortError');if(result?.revision!==revision)throw Error(text('invalidRead'));return result;
 }
 async function writeDraftChange(action,body={},{mutationId=null,...options}={}){
  const captured=owner,currentWriter=writer;draftCurrent(captured);
  if(!['start','change','finish','import'].includes(action)||!base.field?.startsWith('figure:'))throw Error(text('invalidCheckpoint'));
  if(pending)throw Error(text('checkpointFailed'));
  const path='/api/research/drafts/figures/'+action,intent=JSON.stringify({action,body});
  if(mutationId&&lastDraftMutation?.mutationId===mutationId){if(lastDraftMutation.intent!==intent)throw Error(text('invalidCheckpoint'));return lastDraftMutation.result;}
  if(draftMutation&&(draftMutation.intent!==intent||mutationId&&draftMutation.mutationId!==mutationId))throw Error(text('checkpointFailed'));
  draftMutation??={intent,path,action,mutationId,body:structuredClone(body),request:{...structuredClone(body),id:currentWriter.id,workspaceId:base.workspaceId,recordId:base.recordId,selection:selection(base),expectedRevision:currentWriter.revision,operationId:mutationId??crypto.randomUUID()}};
  const operation=draftMutation;dirty=true;if(action!=='start'||!loading)mutated=true;
  try{
   const result=await api(operation.path,operation.request,{...options,adopt:false});
   if(!revisionId(result?.revision)||!result.value||typeof result.value!=='object'||Array.isArray(result.value)||!Object.hasOwn(result.value,'value'))throw Error(text('invalidCheckpoint'));
   currentWriter.revision=result.revision;draftCurrent(captured);
   if(writer!==currentWriter)throw new DOMException('Selected draft changed','AbortError');
   for(const key of Object.keys(value))delete value[key];Object.assign(value,structuredClone(result.value));
   lastDraftMutation={...operation,result};draftMutation=null;pending=null;dirty=true;last=JSON.stringify({selected:selection(base),value});checkpointError=false;error='';status=text('checkpointed');paint();return result;
  }catch(failure){
   if(captured===owner){
    if(['INVALID','FORMAT','DRAFT_CHANGED','RECORD_CHANGED','FIGURE_INVALID','MATERIAL_INVALID','MATERIAL_CHANGED'].includes(failure.code))draftMutation=null;
    checkpointError=true;error=failure.message||text('checkpointFailed');status='';paint();
   }
   throw failure;
  }
 }
 async function draftChange(action,body={},{checkpoint=action!=='start',...options}={}){
  const captured=owner;
  if(checkpoint)await flush();
  const task=queue.then(async()=>{draftCurrent(captured);return writeDraftChange(action,body,options);});queue=task.catch(()=>{});return task;
 }
 function readReply(result,expected){
  if(!result||Object.entries(expected).some(([key,value])=>result[key]!==value)||!revisionId(result.revision)||!validBase(result)||!result.recordDraft&&!revisionId(result.etag)||typeof result.recordTitle!=='string'||!result.value||typeof result.value!=='object'||Array.isArray(result.value))throw Error(text('invalidRead'));
  return result;
 }
 function paint(){
  dialog.querySelector('[data-writing-error]')?.replaceChildren(document.createTextNode(error));
  dialog.querySelector('[data-writing-status]')?.replaceChildren(document.createTextNode(status));
  const form=dialog.querySelector('[data-writing-fields]');if(form){form.inert=busy;form.setAttribute('aria-busy',String(busy||loading));}
  navigation?.busy(busy||loading||Boolean(conflict));
  for(const control of dialog.querySelectorAll('[data-writing]'))control.disabled=busy||loading;
  const save=dialog.querySelector('[data-writing="save"]');if(save)save.disabled=busy||loading||!dirty||Boolean(conflict)||Boolean(view.busy?.());
  const close=dialog.querySelector('[data-writing="close"]');if(close)close.textContent=text(dirty&&!unchanged()?'keepDraft':'close');
  const retry=dialog.querySelector('[data-writing="retry"]');if(retry)retry.hidden=!checkpointError;
  const discard=dialog.querySelector('[data-writing="discard"]');if(discard)discard.hidden=!dirty&&!writer?.revision;
 }
 function draw(){
  view.release?.();dialog.innerHTML='<h2 id="'+adapter.route+'-value-title" tabindex="-1">'+esc(view.heading(base))+'</h2>'+
   (base?'<p>'+esc(base.recordTitle)+'</p>':'')+'<div data-writing-fields>'+(value?view.fields(base,value,changed):'')+'</div>'+
   (conflict?'<section class="record-writing-conflict"><h3>'+esc(text('savedVersion'))+'</h3>'+view.preview(conflict)+'<div class="inline-actions">'+button('useSaved','use-saved')+button('keepMine','keep-mine')+'</div></section>':'')+
   '<p role="alert" data-writing-error></p><p role="status" data-writing-status></p><p class="save-explanation">'+esc(ux('draftHelp'))+'</p><div class="dialog-actions">'+button('close','close')+button('discard','discard')+button('retry','retry')+button('save','save',true)+'</div>';
  navigation?.show(dialog,base,switchField);view.bind?.(dialog);paint();
 }
 function changed(){dirty=true;error='';status=text('checkpointing');clearTimeout(timer);timer=setTimeout(()=>void flush().catch(()=>{}),800);paint();}
 async function flush(){
  clearTimeout(timer);timer=null;const currentOwner=owner;
  const task=queue.then(async()=>{
   for(;;){
   if(!dirty||!base||!value||!writer||currentOwner!==owner)return true;
   if(!validContext())throw Error(text('changedWorkspace'));
   try{if(draftMutation)await writeDraftChange(draftMutation.action,draftMutation.body,{mutationId:draftMutation.mutationId});await view.checkpoint?.({change:writeDraftChange});}
   catch(failure){if(currentOwner===owner){checkpointError=true;error=failure.message||text('checkpointFailed');status='';paint();}throw failure;}
   if(currentOwner!==owner||!validContext())return false;
   const selected=selection(base);
   const identity=JSON.stringify({selected,value});if(!pending&&identity===last){status=text('checkpointed');paint();return true;}
   pending??={id:writer.id,workspaceId:base.workspaceId,recordId:base.recordId,expectedRevision:writer.revision,[adapter.baseName]:selected,value:structuredClone(value)};
   status=text('checkpointing');paint();
   const command=pending,currentWriter=writer;
   try{
    const result=await api('/api/research/drafts/'+adapter.route+'/write',command,{adopt:false});
    if(!revisionId(result?.revision))throw Error(text('invalidCheckpoint'));
    currentWriter.revision=result.revision;if(currentOwner!==owner)return true;
    last=JSON.stringify({selected:command[adapter.baseName],value:command.value});pending=null;
    if(checkpointError)error='';checkpointError=false;status=text('checkpointed');paint();
    // An acknowledged request may describe an earlier keystroke or choice.
    // Keep flushing the current value before close/save can finish.
    if(last===JSON.stringify({selected:selection(base),value}))return true;
   }catch(failure){
    if(currentOwner!==owner)return false;
    checkpointError=true;
    if(['INVALID','FORMAT'].includes(failure.code))pending=null;
    if(failure.code==='DRAFT_CHANGED'){writer={id:crypto.randomUUID(),revision:null};pending=null;last='';changed();}
    error=failure.message||text('checkpointFailed');status='';paint();throw failure;
   }
   }
  });queue=task.catch(()=>{});return task;
 }
 async function removeCheckpoint(){
  await queue;
  if(pending)await flush();
  if(writer?.revision)await api('/api/research/drafts/remove',{id:writer.id,workspaceId:base.workspaceId,expectedRevision:writer.revision},{adopt:false});
 }
 function finish(){
  clearTimeout(timer);timer=null;navigation?.stop();dialog.classList.remove('record-writing-focused');dialog.close();owner=null;view.release?.();dialog.innerHTML='';
  base=value=writer=pending=conflict=draftMutation=openingInput=lastDraftMutation=opened=null;mutated=false;dirty=busy=loading=checkpointError=false;last=error=status='';
  requestFocusRestore(focusBefore);resolveClose?.();resolveClose=null;void onClosed?.();
 }
 async function save(){
  if(view.busy?.()||view.reviewPaste?.())return;
  if(!validContext())throw Error(text('changedWorkspace'));
  if([...dialog.querySelectorAll('input,select,textarea')].some(input=>!input.reportValidity()))return;
  const savingOwner=owner;
  busy=true;paint();
  try{
   if(await view.validate?.(dialog,base,value)===false)return;
   if(owner!==savingOwner||!validContext())return;
   await flush();if(owner!==savingOwner||!validContext())return;status=text('saving');paint();
   const savedTarget=target(base),result=await api('/api/research/records/'+adapter.route+'/save',{...savedTarget,expectedRevision:base.revision,value},{adopt:false});
   if(owner!==savingOwner||!validContext())return;
   if(result?.saved!==true||!revisionId(result.revision)||!result.recordDraft&&(!revisionId(result.etag)||navigation?.active&&!revisionId(result.storageRevision)))throw Error(text('invalidSave'));
   dirty=false;status=text('finishingSave');paint();let retained=false;try{await removeCheckpoint();}catch{retained=true;}
   if(owner!==savingOwner)return;
   // Keep the acknowledged editor busy until its reader has adopted the save.
   // A failed refresh must still close this editor and report the durable save.
   try{await onSaved(result,savedTarget,{completedDialog:dialog});}
   finally{if(owner===savingOwner){
    if(navigation?.active){
     navigation.forget(base.sectionId);
     // Keep the immutable field revision the author just saved, even if a
     // subsequent refresh fails or another author immediately edits it.
     Object.assign(base,{value:structuredClone(value),revision:result.revision,...(result.recordDraft?{recordDraft:result.recordDraft,editRevision:result.editRevision}:{etag:result.etag,storageRevision:result.storageRevision})});
     writer={id:crypto.randomUUID(),revision:null};last='';status=text(retained?'savedDraftRemains':'saved');navigation.show(dialog,base,switchField);
    }else finish();
    notify(text(retained?'savedDraftRemains':'saved'));
   }}
  }catch(failure){
   if(owner!==savingOwner)return;
   if(failure.code==='RECORD_CHANGED'||adapter.conflictCodes?.includes(failure.code)){
    const expected=target(base),current=readReply(await api('/api/research/records/'+adapter.route+'/read',expected,{adopt:false}),expected);if(owner!==savingOwner)return;await view.prepare?.(current,value,{});if(owner!==savingOwner)return;conflict=current;error=text('conflict');draw();
   }else{
    // A refused value names its reason; the generic message only says fields are invalid.
    const reasons=(failure.details??[]).map(detail=>reasonKeys.has(detail?.message)?t('recordEditors',detail.message):'').filter(Boolean);
    error=reasons.length?reasons.join(' '):failure.message||text('failed');status='';
   }
  }finally{if(owner===savingOwner){busy=false;paint();}}
 }
 dialog.addEventListener('input',event=>{
  if(event.target.closest('[data-writing-fields]'))event.stopPropagation();
  if(!busy&&!loading&&view.input?.(event.target,base,value))changed();
 });
 dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy&&!loading)void close();});
 async function close(){
  if(view.reviewPaste?.())return;
  const closingOwner=owner;
  if(dirty){busy=true;paint();try{await flush();}catch{if(owner===closingOwner){busy=false;paint();}return;}}
  if(owner!==closingOwner)return;
  // Waiting edits are sent first; a value still exactly as it opened has nothing to recover.
  if(writer?.revision&&unchanged()){try{await removeCheckpoint();}catch{}if(owner===closingOwner)finish();return;}
  navigation?.remember(base,writer,view.editorState?.());finish();
 }
 // Close while keeping the checkpoint, and name the kept draft so it can be reopened exactly.
 async function keep(){
  if(busy||loading)return null;const keepingOwner=owner;busy=true;paint();
  try{await flush();}finally{if(owner===keepingOwner){busy=false;paint();}}
  if(owner!==keepingOwner||!writer?.revision)return null;
  const header={draft:{id:writer.id,workspaceId:base.workspaceId,base:{recordId:base.recordId},[adapter.baseName]:selection(base)},revision:writer.revision};
  navigation?.remember(base,writer,view.editorState?.());finish();return header;
 }
 dialog.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();event.stopPropagation();if(!busy&&!loading&&dirty&&!conflict)void save().catch(failure=>notify(failure.message,true));}});
 dialog.addEventListener('click',async event=>{
  const control=event.target.closest('[data-writing]');if(!control||busy||loading)return;
  const actionOwner=owner;
  if(['discard','retry','use-saved','keep-mine'].includes(control.dataset.writing)&&view.reviewPaste?.())return;
  try{
   const action=control.dataset.writing;
   if(action==='save')await save();
   else if(action==='retry'){await flush();if(owner===actionOwner&&openingInput&&base&&value){await view.prepare?.(base,value,openingInput);if(owner===actionOwner){openingInput=null;draw();}}}
   else if(action==='close')await close();
   else if(action==='discard'){
    if(control.dataset.confirm!=='true'){control.dataset.confirm='true';control.textContent=text('confirmDiscard');return;}
    busy=true;paint();await removeCheckpoint();if(owner===actionOwner){if(navigation?.active)navigation.forget(base.sectionId);finish();}
   }else if(['use-saved','keep-mine'].includes(action)&&conflict){
    busy=true;paint();await flush();if(owner!==actionOwner)return;base=conflict;conflict=null;error='';
    if(action==='use-saved'){value=structuredClone(base.value);dirty=false;await removeCheckpoint();if(owner!==actionOwner)return;writer={id:crypto.randomUUID(),revision:null};last='';editorEpoch++;}
    else {view.rebase?.(base,value);changed();}busy=false;draw();
   }
  }catch(failure){if(owner===actionOwner){error=failure.message||text('failed');busy=false;paint();}}
 });
 async function loadField(expected,receipt){
  if(!receipt){
   const selected=readReply(await api('/api/research/records/'+adapter.route+'/read',expected,{adopt:false}),expected);
   return {base:selected,value:structuredClone(selected.value),writer:{id:crypto.randomUUID(),revision:null}};
  }
  const result=await api('/api/research/drafts/'+adapter.route+'/read',{workspaceId:expected.workspaceId,id:receipt.id,expectedRevision:receipt.revision},{adopt:false});
  const draft=result?.draft,selected=draft?.[adapter.baseName];
  if(draft?.id!==receipt.id||result.revision!==receipt.revision||draft.workspaceId!==expected.workspaceId||draft.base?.recordId!==expected.recordId||
     !revisionId(selected?.revision)||!validBase(selected)||!Object.entries(adapter.target(expected)).every(([key,v])=>v===selected[key])||!result.value)throw Error(text('invalidCheckpoint'));
  return {base:{...expected,...selected,definition:result.definition,recordTitle:draft.titles[0]},value:result.value,writer:{id:draft.id,revision:result.revision}};
 }
 function adoptField(field){
  ({base,value,writer}=field);dirty=Boolean(writer.revision);last=dirty?JSON.stringify({selected:selection(base),value}):'';
  pending=conflict=draftMutation=lastDraftMutation=null;checkpointError=false;error='';status=dirty?text('checkpointed'):'';
 }
 async function switchField(sectionId){
  if(!navigation?.active||busy||loading||conflict||sectionId===base?.sectionId||view.reviewPaste?.())return;
  const captured=owner;busy=true;paint();
  try{
   await flush();if(owner!==captured||!validContext())return;
   status=text('loading');paint();
   const next=await loadField({workspaceId:base.workspaceId,recordId:base.recordId,sectionId},navigation.draft(sectionId));
   if(owner!==captured||!validContext())return;
   navigation.remember(base,writer,view.editorState?.());editorEpoch++;adoptField(next);draw();
  }catch(failure){if(owner===captured){error=failure.message||text('failed');status='';}}
  finally{if(owner===captured){busy=false;paint();}}
  if(owner===captured&&base?.sectionId===sectionId)dialog.querySelector('.ProseMirror')?.focus();
 }
 async function open(input,retained=null){
  if(dialog.open)return;input=navigation?.begin(input)??input;onOpen?.();openingInput=input;owner={context:context(),id:crypto.randomUUID()};const loadingOwner=owner;focusBefore=captureFocus(input.focusTarget instanceof Element?input.focusTarget:document.activeElement);loading=true;status=text('loading');dialog.classList.toggle('record-writing-focused',Boolean(navigation?.active));draw();dialog.showModal();
  try{
   const expected=retained?{workspaceId:retained.draft.workspaceId,recordId:retained.draft.base.recordId,...adapter.target(retained.draft[adapter.baseName])}:{workspaceId:state.book.id,recordId:input.recordId,...adapter.target(input)};
   const receipt=retained?{id:retained.draft.id,revision:retained.revision}:navigation?.draft(input.sectionId);
   const field=await loadField(expected,receipt);if(owner!==loadingOwner)return;
   if(!validContext())throw Error(text('changedWorkspace'));adoptField(field);await view.prepare?.(base,value,input);if(owner!==loadingOwner||!validContext())return;loading=false;if(!receipt)view.initialize?.(base,value,input,changed);openingInput=null;opened=receipt?null:snapshot();mutated=false;draw();dialog.querySelector(view.focus)?.focus();
  }catch(failure){if(owner!==loadingOwner)return;loading=false;error=failure.message||text('failed');status='';paint();}
  return new Promise(resolve=>{resolveClose=resolve;});
 }
 window.addEventListener('beforeunload',event=>{if(dirty||pending||draftMutation||view.pendingPaste?.()){event.preventDefault();event.returnValue='';}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirty)void flush().catch(()=>{});});
 return {open,recover:(header,input={})=>open(input,header),locked(){navigation?.clear();if(dialog.open){owner=null;finish();}}};
}
