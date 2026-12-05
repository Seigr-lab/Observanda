import {t} from './i18n/index.js';
import {templateText} from './custom-field-presentation.js';
import {templateFieldInput,templateInputValue} from './custom-field-input.js';

// A record keeps the version of its type it was saved with. When the lab book's type has
// changed since, editing offers to move the record onto the type as it is now: the notice
// says what the update adds, changes, removes and keeps, and asks for any value it needs.
export function recordTypeUpdateActions({state,api,esc,current,refresh,render,report}){
 const text=(key,args)=>t('recordValues',key,args);
 let review=null,loading=null,saving=false,context=null,message=null;
 const owner=reading=>JSON.stringify([state.storage?.contextId,reading.workspaceId,reading.recordId,reading.revision]);
 function checkContext(){const next=state.access?.locked?null:JSON.stringify([state.storage?.contextId,state.book?.id]);if(next!==context){review=null;loading=null;message=null;context=next;}}
 async function load(reading){
  const key=owner(reading);if(loading===key||review?.key===key)return;loading=key;
  try{
   const result=await api('/api/research/records/type-update/review',{workspaceId:reading.workspaceId,recordId:reading.recordId},{adopt:false});
   if(loading!==key)return;
   if(result.recordId!==reading.recordId||!['none','unavailable','current','available'].includes(result.state))throw Error(text('typeUpdateFailed'));
   review={key,storageRevision:result.storageRevision,...result};
  }catch(error){if(loading===key){review={key,state:'failed',error:error.message||text('typeUpdateFailed')};}}
  finally{if(loading===key){loading=null;render();}}
 }
 const names=items=>items.map(item=>templateText(item.label)).join(', ');
 const line=(key,items)=>items?.length?'<li>'+esc(text(key,{fields:names(items)}))+'</li>':'';
 function view(){
  checkContext();const reading=current();if(!reading?.header?.template)return '';
  const key=owner(reading);if(review?.key!==key){void load(reading);return '';}
  const done=message?.recordId===reading.recordId?'<p role="status">'+esc(message.text)+'</p>':'';
  if(review.state==='failed')return '<div class="record-type-update" role="alert"><p>'+esc(review.error)+'</p><button type="button" class="button" data-action="record-type-update-retry">'+esc(text('typeUpdateRetry'))+'</button></div>';
  if(review.state!=='available')return done;
  const type=review.type,disabled=saving?' disabled':'';
  const needs=review.needsValue.length?'<p>'+esc(text('typeUpdateNeedsValue'))+'</p>'+review.needsValue.map(field=>'<label class="field">'+esc(templateText(field.label))+templateFieldInput(field,'',{esc,attrs:'data-type-update-value="'+esc(field.key)+'"'+disabled})+'</label>').join(''):'';
  return '<section class="record-type-update" aria-labelledby="record-type-update-title"><h3 id="record-type-update-title">'+esc(text('typeUpdateTitle'))+'</h3>'+
   '<p>'+esc(text('typeUpdateNotice',{type:templateText(type.previousLabel)}))+(type.label!==type.previousLabel?' '+esc(text('typeUpdateRenamed',{type:templateText(type.label)})):'')+'</p>'+
   '<ul>'+line('typeUpdateAdds',review.added)+line('typeUpdateChanges',review.changed)+line('typeUpdateRemoves',review.removed)+line('typeUpdateKeepsRemoved',review.kept.filter(item=>item.reason==='removed'))+line('typeUpdateKeepsValue',review.kept.filter(item=>item.reason==='value'))+'</ul>'+
   needs+'<div class="inline-actions"><button type="button" class="button primary" data-action="record-type-update-apply"'+disabled+'>'+esc(text('typeUpdateApply'))+'</button></div>'+(saving?'<p role="status">'+esc(text('typeUpdateSaving'))+'</p>':'')+'</section>';
 }
 async function action(control){
  const name=control.dataset.action;if(!name?.startsWith('record-type-update-'))return false;checkContext();
  const reading=current();if(!reading||saving)return true;
  if(name==='record-type-update-retry'){review=null;render();return true;}
  if(name!=='record-type-update-apply'||review?.key!==owner(reading)||review.state!=='available')return true;
  const values={};
  for(const field of review.needsValue){
   const input=document.querySelector('[data-type-update-value="'+CSS.escape(field.key)+'"]');if(!input)return true;
   if(!input.reportValidity()){input.focus();return true;}
   values[field.key]=templateInputValue(field,input.value);
  }
  saving=true;message=null;render();
  try{
   const result=await api('/api/research/records/type-update/apply',{workspaceId:reading.workspaceId,recordId:reading.recordId,storageRevision:review.storageRevision,values},{adopt:false});
   if(result.recordId!==reading.recordId)throw Error(text('typeUpdateFailed'));
   message={recordId:reading.recordId,text:text(result.updated?'typeUpdateDone':'typeUpdateCurrent')};review=null;await refresh();
  }catch(error){if(['RECORD_CHANGED','WORKSPACE_CHANGED','MISSING'].includes(error.code)){review=null;await refresh();}report(error);}
  finally{saving=false;render();}
  return true;
 }
 return {view,action,checkContext};
}
