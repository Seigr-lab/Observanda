// Editing a list of records (a release's tracks) in its record's value editor: the listed records in
// order, moved up or down, removed, added from the lab book's records or made new in place. The list
// keeps references only; titles, types and lengths are read from the listed records themselves.
import {researchTargetPicker} from './research-target-picker.js';
import {templateFieldInput,templateInputValue,templateFieldLabel} from './custom-field-input.js';
import {templateText} from './custom-field-presentation.js';
import {durationSeconds,durationText} from './custom-field-formats.js';
import {RECORD_LIST_LIMIT,emptyFieldValue} from './custom-fields.js';
import {t} from './i18n/index.js';
const text=(key,args)=>t('recordValues',key,args);
const ENTRY_PAGE=50;
export const recordListField=definition=>definition?.type==='records';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};

// The count of a list and, when its records have lengths, their total.
export function recordListSummary(entries){
 const seconds=entries.map(entry=>entry?.duration?durationSeconds(entry.duration):null),total=seconds.every(value=>value!==null)&&seconds.length?seconds.reduce((sum,value)=>sum+value,0):null;
 return {count:entries.length,total:total===null?null:durationText(total)};
}
export function recordListSummaryText(entries){
 const {count,total}=recordListSummary(entries);
 return [count===1?text('listCountOne'):text('listCount',{count}),...(total?[text('listTotal',{total})]:[])].join(' · ');
}
export function recordListEntryLabel(entry){
 if(!entry)return text('listLoading');
 if(entry.state==='missing')return text('listMissing');
 if(entry.state==='elsewhere')return text('listElsewhere');
 return entry.title;
}

export function recordListView({state,api,esc,field,listOwner=()=>null},lifecycle){
 let current=null;
 const picker=researchTargetPicker({state,api,esc,field,excludeId:()=>current?.base.recordId,active:()=>!!current?.dialog?.open&&current.context===lifecycle.context()});
 const live=selected=>selected===current&&selected.context===lifecycle.context()&&selected.dialog?.isConnected;
 const items=()=>Array.isArray(current.value.value)?current.value.value:[];
 const button=(command,label,attributes='')=>'<button type="button" class="button subtle" data-record-list-command="'+command+'" '+attributes+'>'+esc(label)+'</button>';
 function stopPicker(){picker.stop();current?.dialog?.querySelector('[data-record-list-picker]')?.replaceChildren();}
 function row(item,index,count){
  const entry=current.entries.get(item.id),title=recordListEntryLabel(entry),details=[entry?.typeLabel?templateText(entry.typeLabel):'',entry?.duration??''].filter(Boolean).join(' · ');
  return '<li data-record-list-item="'+esc(item.id)+'"><span class="record-list-entry"><span>'+esc(title)+'</span>'+(details?'<small class="muted"> — '+esc(details)+'</small>':'')+'</span><span class="inline-actions">'+
   button('up',text('listMoveUp'),'data-index="'+index+'" aria-label="'+esc(text('listMoveUpLabel',{title}))+'"'+(index===0?' disabled':''))+
   button('down',text('listMoveDown'),'data-index="'+index+'" aria-label="'+esc(text('listMoveDownLabel',{title}))+'"'+(index===count-1?' disabled':''))+
   button('remove',text('listRemove'),'data-index="'+index+'" aria-label="'+esc(text('listRemoveLabel',{title}))+'"')+'</span></li>';
 }
 function createForm(){
  const type=current.type;if(!current.creating||!type)return '';
  const fields=type.fields.map(definition=>{
   if(definition.type==='records')return '';
   if(definition.type==='select'&&!Array.isArray(definition.choices))return '<p class="muted">'+esc(text('listChoiceLater',{label:templateFieldLabel(definition)}))+'</p>';
   return field(esc(templateFieldLabel(definition)),templateFieldInput({...definition,required:false},current.form.values[definition.key]??null,{esc,attrs:'data-record-list-new="'+esc(definition.key)+'"'}));
  }).join('');
  return '<fieldset class="record-list-new" '+(current.saving?'disabled aria-busy="true"':'')+'><legend>'+esc(text('listNew',{type:templateText(type.label)}))+'</legend>'+
   field(esc(text('listTitle')),'<input data-record-list-new-title required maxlength="180" value="'+esc(current.form.title)+'">')+fields+
   '<div class="inline-actions">'+button('create',text('listCreate'))+button('create-cancel',text('listCreateCancel'))+'</div></fieldset>';
 }
 function paint(){
  const selected=current;if(!selected?.dialog||!live(selected))return;
  const list=items(),root=selected.dialog.querySelector('[data-record-list]');if(!root)return;
  root.querySelector('[data-record-list-rows]').innerHTML=list.length?list.map((item,index)=>row(item,index,list.length)).join(''):'';
  root.querySelector('[data-record-list-empty]').hidden=!!list.length;
  root.querySelector('[data-record-list-summary]').textContent=list.length?recordListSummaryText(list.map(item=>selected.entries.get(item.id))):'';
  root.querySelector('[data-record-list-status]').textContent=selected.saving?text('listCreating'):selected.message;
  const add=root.querySelector('[data-record-list-command="add"]'),create=root.querySelector('[data-record-list-command="new"]');
  // The search opens once the list's record type is known, so it offers that type first.
  add.disabled=selected.saving||selected.type===undefined||list.length>=RECORD_LIST_LIMIT;
  create.hidden=!selected.type;if(selected.type)create.textContent=text('listNew',{type:templateText(selected.type.label)});create.disabled=selected.saving||list.length>=RECORD_LIST_LIMIT;
  root.querySelector('[data-record-list-type-missing]').hidden=selected.type!==false;
  const form=root.querySelector('[data-record-list-form]'),focused=form.contains(document.activeElement);
  if(!focused||!selected.creating)form.innerHTML=createForm();
 }
 // Titles and lengths of the listed records, read in bounded pages and kept while the editor is open.
 async function loadEntries(selected){
  const unknown=items().filter(item=>!selected.entries.has(item.id));
  for(let start=0;start<unknown.length;start+=ENTRY_PAGE){
   const page=await api('/api/research/records/lists/entries',{workspaceId:selected.base.workspaceId,items:unknown.slice(start,start+ENTRY_PAGE)},{adopt:false});
   if(!live(selected))return;for(const entry of page.entries)selected.entries.set(entry.id,entry);paint();
  }
 }
 async function loadType(selected){
  const owner=listOwner(),key=selected.base.definition.recordType;
  if(!key||!owner?.notebookId){selected.type=null;return;}
  const result=await api('/api/research/records/lists/type',{workspaceId:selected.base.workspaceId,notebookId:owner.notebookId,profileId:owner.profileId??null,recordType:key},{adopt:false});
  if(!live(selected))return;selected.type=result.type??false;paint();
 }
 function load(selected){
  selected.message='';
  void loadEntries(selected).catch(error=>{if(live(selected)){selected.message=error.message;paint();}});
  void loadType(selected).catch(error=>{if(live(selected)){selected.type=null;selected.message=error.message;paint();}});
 }
 function append(selected,reference,entry){
  const list=items();
  if(list.some(item=>item.workspaceId===reference.workspaceId&&item.id===reference.id)){selected.message=text('listAlready',{title:entry.title});paint();return false;}
  if(list.length>=RECORD_LIST_LIMIT){selected.message=text('listLimit',{limit:RECORD_LIST_LIMIT});paint();return false;}
  selected.entries.set(reference.id,entry);selected.value.value=[...list,reference];selected.message='';selected.changed();paint();return true;
 }
 function openPicker(){
  const selected=current,root=selected.dialog.querySelector('[data-record-list-picker]'),type=selected.type||null;
  stopPicker();selected.creating=false;paint();
  const controls=type?'<label class="checkbox"><input type="checkbox" data-record-list-only-type'+(selected.onlyType?' checked':'')+'> '+esc(text('listOnlyType',{type:templateText(type.label)}))+'</label>':'';
  picker.open({root,title:text('listAddExisting'),controls,recordsOnly:true,templateId:type&&selected.onlyType?type.id:null,
   onChoose:async(item,{stillCurrent})=>{if(!stillCurrent()||!live(selected))return;
    if(append(selected,{workspaceId:item.workspaceId,kind:'record',id:item.id},{id:item.id,state:'present',title:item.title,typeLabel:null,duration:null})){selected.entries.delete(item.id);void loadEntries(selected);}},
   onCancel:()=>{stopPicker();selected.dialog.querySelector('[data-record-list-command="add"]')?.focus();}});
 }
 async function create(){
  const selected=current,form=selected.form,title=form.title.trim(),dialog=selected.dialog;
  const titleControl=dialog.querySelector('[data-record-list-new-title]');
  if(!title){titleControl.setCustomValidity(text('listTitle'));titleControl.reportValidity();return;}titleControl.setCustomValidity('');
  const values=Object.fromEntries(Object.entries(form.values).filter(([,value])=>!emptyFieldValue(value)));
  const owner=listOwner();selected.saving=true;selected.message='';paint();
  try{
   const result=await api('/api/research/records/lists/create',{workspaceId:selected.base.workspaceId,notebookId:owner.notebookId,profileId:owner.profileId??null,recordType:selected.base.definition.recordType,title,occurredOn:today(),values},{adopt:false});
   if(!live(selected))return;
   const durationField=selected.type.fields.find(definition=>definition.type==='text'&&definition.format==='duration'&&values[definition.key]);
   selected.saving=false;selected.creating=false;selected.form={title:'',values:{}};
   append(selected,result.record,{id:result.record.id,state:'present',title:result.title,typeLabel:selected.type.label,duration:durationField?values[durationField.key]:null});
   dialog.querySelector('[data-record-list-command="new"]')?.focus();
  }catch(error){if(live(selected)){selected.saving=false;selected.message=error.message;paint();}}
 }
 function move(index,offset){
  const list=[...items()],target=index+offset;if(target<0||target>=list.length)return;
  [list[index],list[target]]=[list[target],list[index]];current.value.value=list;current.changed();paint();
  current.dialog.querySelector('[data-record-list-command="'+(offset<0?'up':'down')+'"][data-index="'+target+'"]:not([disabled])')?.focus();
 }
 return {
  busy:()=>!!current?.saving,
  fields(base,value,changed){
   current={base,value,changed,context:lifecycle.context(),dialog:null,entries:current?.base.recordId===base.recordId?current.entries:new Map(),type:undefined,onlyType:true,creating:false,saving:false,form:{title:'',values:{}},message:'',unbind:null};
   // A group, not a label: a label around the list would press its first button when its text is clicked.
   return '<fieldset data-record-list class="record-list-editor"><legend>'+esc(templateFieldLabel(base.definition))+'</legend>'+
    '<p data-record-list-summary class="muted"></p><p data-record-list-empty class="muted">'+esc(text('listEmpty'))+'</p><ol data-record-list-rows class="record-list-entries"></ol>'+
    '<p data-record-list-type-missing class="muted" hidden>'+esc(text('listTypeMissing',{type:base.definition.recordType??''}))+'</p>'+
    '<div class="inline-actions">'+button('add',text('listAddExisting'))+button('new',text('listNew',{type:''}),'hidden')+'</div>'+
    '<div data-record-list-form></div><div data-record-list-picker></div><p data-record-list-status role="status"></p></fieldset>';
  },
  bind(dialog){
   if(!current)return;const selected=current;selected.dialog=dialog;
   const click=event=>{
    const control=event.target.closest('[data-record-list-command]');if(!control||!live(selected))return;event.preventDefault();event.stopPropagation();
    const command=control.dataset.recordListCommand,index=Number(control.dataset.index);
    if(command==='up'||command==='down')move(index,command==='up'?-1:1);
    else if(command==='remove'){stopPicker();const list=items().filter((_,position)=>position!==index);selected.value.value=list.length?list:null;selected.changed();paint();
     (dialog.querySelector('[data-record-list-command="remove"][data-index="'+Math.min(index,list.length-1)+'"]')??dialog.querySelector('[data-record-list-command="add"]'))?.focus();}
    else if(command==='add')openPicker();
    else if(command==='new'){stopPicker();selected.creating=true;selected.message='';paint();dialog.querySelector('[data-record-list-new-title]')?.focus();}
    else if(command==='create-cancel'){selected.creating=false;selected.form={title:'',values:{}};paint();dialog.querySelector('[data-record-list-command="new"]')?.focus();}
    else if(command==='create')void create();
   };
   dialog.addEventListener('click',click);selected.unbind=()=>dialog.removeEventListener('click',click);
   paint();load(selected);
  },
  release(){stopPicker();current?.unbind?.();current=null;},
  input(element){
   const selected=current;if(!selected||!element.closest?.('[data-record-list]'))return false;
   if(element.hasAttribute('data-record-list-only-type')){selected.onlyType=element.checked;openPicker();return false;}
   if(element.hasAttribute('data-record-list-new-title')){selected.form.title=element.value;element.setCustomValidity('');return false;}
   const key=element.dataset.recordListNew;if(key){const definition=selected.type?.fields.find(value=>value.key===key);if(definition)selected.form.values[key]=templateInputValue(definition,element.value);}
   return false;
  },
  preview(base){
   const list=Array.isArray(base.value.value)?base.value.value:[];if(!list.length)return '<p>'+esc(text('listEmpty'))+'</p>';
   const known=current?.entries??new Map();
   return '<ol class="record-list-entries">'+list.map(item=>'<li>'+esc(recordListEntryLabel(known.get(item.id)))+'</li>').join('')+'</ol>';
  },
  validate(){return !current?.saving;}
 };
}
