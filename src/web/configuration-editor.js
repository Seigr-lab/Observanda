import {configurationDocumentClient} from './configuration-document-client.js';
import {fieldNumberControls} from './custom-field-number-controls.js';
import {fieldTextFormatControls} from './custom-field-format-controls.js';
import {setCustomFieldProperty} from './custom-field-numbers.js';
import {FIELD_OPTIONS} from './custom-fields.js';
import {customFieldText,templateText} from './custom-field-presentation.js';
import {labBookProfileLabel} from './project-type-presentation.js';
import {enabledLabBookTypes} from './feature-modules.js';
import {profileById,profileUpgrade,profileUpgradeReview} from './laboratory/catalog.js';
import {profileUpgradeSummary} from './laboratory/profile-text.js';
import {configurationTypeRecords} from './configuration-type-records.js';
import {researchOwner} from './project-context.js';
import {t} from './i18n/index.js';

const text=(key,args)=>t('configurationEditor',key,args);
const copy=value=>structuredClone(value);
const empty=()=>({rows:[],total:0,offset:0,next:null});
const pageSize=20;
// Interpretation properties a field no longer carries are removed from the stored field.
const removedInterpretation=value=>{const remove=FIELD_OPTIONS.filter(name=>!Object.hasOwn(value,name));return remove.length?{remove}:{};};
export function configurationEditor({state,api,esc,field,option,draw,onChange=()=>{},root=()=>document.querySelector('[data-configuration-editor]'),actionName='configuration-edit'}){
 let section=null,definition=null,choice=null,choiceText='',choiceBase='',profileId,sections=empty(),fields=empty(),choices=empty(),profiles=empty(),recordTypes=empty(),busy=false,error=null,epoch=0,controller=null,retry=null,upgradeReview=null;
 const client=configurationDocumentClient({state,api,onChange:()=>{status();onChange();}});
 // Records saved with an earlier version of the selected type, reached through the same store as the editor.
 const typeRecords=configurationTypeRecords({api,esc,draw:()=>draw?.()});let route=null;
 const dirty=()=>client.isDirty()||choiceText!==choiceBase;
 function status(){
  const node=root()?.querySelector('[data-configuration-status]');if(!node)return;
  node.textContent=error?.message??client.error()?.message??text(busy?'loading':client.busy()?'saving':dirty()?'unsaved':'saved');
  node.classList.toggle('module-error',Boolean(error||client.error()));
 }
 function stop(){typeRecords.stop();epoch++;controller?.abort();controller=null;client.stop();section=definition=choice=null;choiceText=choiceBase='';sections=fields=choices=profiles=recordTypes=empty();error=null;busy=false;retry=null;}
 // Redrawing replaces the editor's controls. Keep keyboard focus on the
 // equivalent control, such as the record type just chosen from its list.
 const focusAttributes=['data-command','data-key','data-direction','data-collection','data-configuration-section-prop','data-configuration-field-prop','data-configuration-choice','data-configuration-add-profile','data-configuration-profile'];
 function focusedControl(){
  const active=document.activeElement;if(!active||!root()?.contains(active))return null;
  return focusAttributes.filter(name=>active.hasAttribute(name)).map(name=>'['+name+'="'+CSS.escape(active.getAttribute(name))+'"]').join('')||null;
 }
 function restoreFocus(selector){const target=selector&&root()?.querySelector(selector);if(target&&!target.disabled&&target!==document.activeElement)target.focus({preventScroll:true});}
 async function run(operation){
  const current=++epoch,focus=focusedControl();controller?.abort();controller=new AbortController();busy=true;error=null;retry=operation;draw?.();
  try{await operation(controller.signal);if(current!==epoch)return;retry=null;}
  catch(reason){if(current!==epoch||reason.name==='AbortError')return;error=reason;}
  finally{if(current===epoch){busy=false;draw?.();restoreFocus(focus);status();onChange();}}
 }
 async function flushChoice(){
  if(!choice||choiceText===choiceBase)return;
  const previous=choice,submitted=choiceText;
  await client.perform([{type:previous.key===null?'append':'replace',collection:'choices',sectionId:section.key,fieldKey:definition.key,...(previous.key===null?{}:{key:previous.key}),value:submitted}]);
  choice={...previous,key:submitted,value:submitted};choiceBase=submitted;
  const row=choices.rows.findIndex(value=>value.key===previous.key);if(row>=0)choices.rows[row]=copy(choice);
 }
 async function flush(){await flushChoice();return client.flush();}
 // A list field names the record type it holds; its picker opens on the page of types that holds
 // the chosen one, across every record type of the lab book.
 async function recordTypeWindow(value,{signal}={}){
  if(value?.type!=='records')return empty();
  const first=await client.window('sections',{offset:0,limit:pageSize,signal});let window=first;
  while(value.recordType&&!window.rows.some(row=>row.value.key===value.recordType)&&window.next!==null)window=await client.window('sections',{offset:window.next,limit:pageSize,signal});
  return window.rows.some(row=>row.value.key===value.recordType)?window:first;
 }
 function recordTypeControls(value,attr){
  if(value.type!=='records')return '';
  const chosen=value.recordType??'',rows=recordTypes.rows.filter(row=>row.value.enabled||row.value.key===chosen);
  return '<div class="form-grid">'+field(customFieldText('recordType'),'<select '+attr('recordType')+'>'+option('',customFieldText('anyRecordType'),chosen)+rows.map(row=>option(row.value.key,templateText(row.value.label)+(row.value.enabled?'':' ('+text('removed')+')'),chosen)).join('')+'</select>')+'</div>'+(recordTypes.total>pageSize?pages('recordTypes',recordTypes):'');
 }
 async function loadField(key,{signal,offset=0}={}){
  const next=key?await client.item('fields',key,{sectionId:section.key,signal}):null;
  const window=next?.value.type==='select'?await client.window('choices',{sectionId:section.key,fieldKey:key,offset,limit:pageSize,signal}):empty();
  const types=await recordTypeWindow(next?.value,{signal});
  signal?.throwIfAborted();definition=next;choices=window;recordTypes=types;choice=null;choiceText=choiceBase='';
 }
 async function loadSection(key,{signal,offset=0,fieldKey=null}={}){
  const next=key?await client.item('sections',key,{signal}):null;
  const window=next?await client.window('fields',{sectionId:key,offset,limit:pageSize,signal}):empty();
  const selectedKey=fieldKey??window.rows[0]?.key,selected=selectedKey?await client.item('fields',selectedKey,{sectionId:key,signal}):null;
  const values=selected?.value.type==='select'?await client.window('choices',{sectionId:key,fieldKey:selectedKey,offset:0,limit:pageSize,signal}):empty();
  const types=await recordTypeWindow(selected?.value,{signal});
  signal?.throwIfAborted();section=next;fields=window;definition=selected;choices=values;recordTypes=types;choice=null;choiceText=choiceBase='';
 }
 async function reload({signal,retain=true}={}){
  const [types,installed]=await Promise.all([
   client.window('sections',{offset:sections.offset,limit:pageSize,...(profileId?{profileId}:{}),signal}),
   client.window('profiles',{offset:profiles.offset,limit:pageSize,signal})
  ]);
  sections=types;profiles=installed;
  let key=retain?section?.key:null;
  if(key)try{await loadSection(key,{signal,offset:fields.offset,fieldKey:definition?.key});return;}catch(reason){if(reason.code!=='NOT_FOUND')throw reason;}
  await loadSection(types.rows[0]?.key,{signal});
 }
 async function open(owner,options={}){
  stop();profileId=options.profileId;route=options.owner!==undefined?options.owner:researchOwner(state);
  await run(async signal=>{await client.open(owner,{...options,signal});await reload({signal,retain:false});});
 }
 const button=(key,command,attributes='',label)=>'<button type="button" class="button subtle" data-action="'+actionName+'" data-command="'+command+'" '+attributes+'>'+esc(label??text(key))+'</button>';
 function pages(name,window){
  return '<nav class="inline-actions" aria-label="'+esc(text(name))+'"><span>'+esc(window.total?text('range',{first:window.offset+1,last:window.offset+window.rows.length,total:window.total}):text('empty'))+'</span>'+button('previous','page','data-collection="'+name+'" data-offset="'+Math.max(0,window.offset-pageSize)+'" '+(window.offset===0?'disabled':''))+button('next','page','data-collection="'+name+'" data-offset="'+(window.next??0)+'" '+(window.next===null?'disabled':''))+'</nav>';
 }
 // A newer profile version is adopted only on request, after showing what it adds.
 function upgradeView(row){
  const profile=profileById(row.key);if(!profile||row.value.version>=profile.version)return '';
  const plan=profileUpgrade(profile,row.value.version),reviewed=upgradeReview?.key===row.key?upgradeReview.review:null;
  if(!plan.changes.length||reviewed)return profileUpgradeSummary(plan,reviewed,esc)+button('profileUpgrade','profile-upgrade','data-key="'+esc(row.key)+'"',text(reviewed?'profileUpgradeApply':'profileUpgrade',{version:profile.version}))+(reviewed?button('cancel','profile-upgrade-cancel'):'');
  return profileUpgradeSummary(plan,null,esc)+button('profileUpgradeReview','profile-upgrade-review','data-key="'+esc(row.key)+'"',text('profileUpgradeReview',{version:profile.version}));
 }
 // Reads the fields an update would change, to show which keep the author's values.
 async function reviewUpgrade(key,signal){
  const profile=profileById(key),chosen=profiles.rows.find(row=>row.key===key);if(!profile||!chosen)return;
  const plan=profileUpgrade(profile,chosen.value.version),current=new Map(),absent=reason=>{if(reason.code==='NOT_FOUND')return null;throw reason;};
  for(const change of plan.changes){
   const row=await client.section({profileId:key,key:change.section},{signal}).catch(absent);
   const field=row&&await client.item('fields',change.field,{sectionId:row.key,signal}).catch(absent);
   if(field)current.set(change.section+'/'+change.field,field.value);
  }
  upgradeReview={key,review:profileUpgradeReview(plan,(section,field)=>current.get(section+'/'+field))};
 }
 function profileView(){
  if(profileId)return '';
  // Offer only enabled types this book does not use yet.
  const available=enabledLabBookTypes(state.dashboardSettings).filter(profile=>!profiles.rows.some(row=>row.key===profile.id&&row.value.enabled));
  return '<section><h3>'+esc(text('profiles'))+'</h3>'+profiles.rows.map(row=>'<label class="checkbox"><input type="checkbox" data-configuration-profile="'+esc(row.key)+'" '+(row.value.enabled?'checked':'')+'>'+esc(labBookProfileLabel(row.key))+'</label>'+upgradeView(row)).join('')+pages('profiles',profiles)+(available.length?field(esc(text('profileToAdd')),'<select data-configuration-add-profile>'+available.map(profile=>option(profile.id,labBookProfileLabel(profile.id),available[0].id)).join('')+'</select>')+button('addProfile','profile-add'):'')+'</section>';
 }
 function definitionView(){
  if(!definition)return '<p>'+esc(text('selectField'))+'</p>';
  const value=definition.value,attr=key=>'data-configuration-field-prop="'+key+'"';
  return '<div class="lab-field-config" data-field-key="'+esc(definition.key)+'"><div class="lab-field-primary">'+
   field(customFieldText('label'),'<textarea '+attr('label')+' required maxlength="160" rows="1">'+esc(templateText(value.label))+'</textarea>')+
   field(customFieldText('type'),'<select '+attr('type')+'>'+['text','number','date','boolean','select','records'].map(type=>option(type,customFieldText('types.'+type),value.type)).join('')+'</select>')+
   (value.type==='number'?field(customFieldText('unit'),'<input '+attr('unit')+' maxlength="80" value="'+esc(templateText(value.unit))+'">'):'')+
   '<label class="checkbox"><input type="checkbox" '+attr('required')+' '+(value.required?'checked':'')+'>'+esc(customFieldText('required'))+'</label><label class="checkbox"><input type="checkbox" '+attr('private')+' '+(value.private?'checked':'')+'>'+esc(customFieldText('private'))+'</label>'+button('removeField','field-remove')+'</div>'+
   fieldNumberControls(value,{field,option,esc},attr)+fieldTextFormatControls(value,{field,option},attr)+recordTypeControls(value,attr)+(value.type==='select'?'<section><h4>'+esc(text('choices'))+'</h4><div class="lab-type-list">'+choices.rows.map(row=>button('choiceValue','choice-select','data-key="'+esc(row.key)+'" aria-current="'+(choice?.key===row.key)+'"',templateText(row.value))).join('')+'</div>'+pages('choices',choices)+button('addChoice','choice-add')+(choice?field(esc(text('choiceValue')),'<input data-configuration-choice maxlength="160" required value="'+esc(choiceText)+'">')+button('save','choice-apply')+button('removeChoice','choice-remove'):'')+'</section>':'')+'</div>';
 }
 function view(){
  const value=section?.value;
  return '<div data-configuration-editor><fieldset class="project-config-fields" '+(busy?'disabled aria-busy="true"':'')+'>'+profileView()+'<div class="lab-type-layout"><aside class="lab-type-catalogue" aria-label="'+esc(text('sections'))+'"><div class="lab-type-list-heading"><strong>'+esc(text('sections'))+'</strong>'+button('addType','section-add')+'</div><div class="lab-type-list">'+sections.rows.map(row=>button('sections','section-select','data-key="'+esc(row.key)+'" aria-current="'+(section?.key===row.key)+'"',templateText(row.value.label)+(row.value.enabled?'':' ('+text('removed')+')'))).join('')+'</div>'+pages('sections',sections)+'</aside><section class="lab-type-detail" aria-label="'+esc(text('sections'))+'">'+
   (value?'<div class="inline-actions">'+button('moveUp','section-move','data-direction="-1" '+(!value.enabled?'disabled':''))+button('moveDown','section-move','data-direction="1" '+(!value.enabled?'disabled':''))+button(value.enabled?'removeType':'restoreType','section-toggle')+'</div>'+
    field(customFieldText('typeName'),'<textarea data-configuration-section-prop="label" required maxlength="160" rows="1">'+esc(templateText(value.label))+'</textarea>')+
    field(customFieldText('guidance'),'<textarea data-configuration-section-prop="description" maxlength="2000" rows="2">'+esc(templateText(value.description))+'</textarea>')+
    '<h4>'+esc(text('fields'))+'</h4><div class="lab-type-list">'+fields.rows.map(row=>button('fields','field-select','data-key="'+esc(row.key)+'" aria-current="'+(definition?.key===row.key)+'"',templateText(row.value.label))).join('')+'</div>'+pages('fields',fields)+button('addField','field-add')+definitionView()+typeRecords.view({owner:client.owner(),route,section,saved:!dirty()&&!client.descriptor()?.draft}):'<p>'+esc(text('selectType'))+'</p>')+
   '</section></div></fieldset><p role="status" data-configuration-status>'+esc(error?.message??client.error()?.message??text(busy?'loading':dirty()?'unsaved':'saved'))+'</p>'+((error||client.error())?button('retry','retry'):'')+'</div>';
 }
 function input(element){
  if(!root()?.contains(element))return false;if(busy)return true;
  if(element.hasAttribute('data-configuration-choice')){choiceText=element.value;status();onChange();return true;}
  const sectionProperty=element.dataset.configurationSectionProp,fieldProperty=element.dataset.configurationFieldProp;
  // The lists beside the editor show the name being typed the next time they are drawn.
  const listed=(window,key)=>window.rows.find(row=>row.key===key);
  if(sectionProperty&&section){section.value[sectionProperty]=element.value;if(sectionProperty==='label'&&listed(sections,section.key))listed(sections,section.key).value.label=element.value;client.changed({type:'replace',collection:'sections',key:section.key,value:copy(section.value)});return true;}
  if(fieldProperty&&definition){
   if(!setCustomFieldProperty(definition.value,fieldProperty,['required','private'].includes(fieldProperty)?element.checked:element.value))return true;
   if(fieldProperty==='label'&&listed(fields,definition.key))listed(fields,definition.key).value.label=definition.value.label;
   client.changed({type:'replace',collection:'fields',sectionId:section.key,key:definition.key,value:copy(definition.value),...removedInterpretation(definition.value)});
   if(['type','numericRepresentation'].includes(fieldProperty))void run(async signal=>{await flush();if(fieldProperty==='type')await loadField(definition.key,{signal});});
   return true;
  }
  if(element.hasAttribute('data-configuration-profile')){void run(async signal=>{await flush();const key=element.dataset.configurationProfile,profile=profiles.rows.find(row=>row.key===key);await client.perform([profileById(key)?{type:'profile-enable',key,enabled:element.checked}:{type:'replace',collection:'profiles',key,value:{...profile.value,enabled:element.checked}}]);await reload({signal});});return true;}
  return element.hasAttribute('data-configuration-add-profile');
 }
 async function action(control){
  // Commands the app runs without a control on the page, such as Escape closing the dialog, are not this editor's.
  const inside=control instanceof Node&&!!root()?.contains(control);
  if(inside&&await typeRecords.action(control))return true;
  if(control.dataset.action!==actionName||!inside)return false;if(busy)return true;
  const {command:kind,key,collection,offset,direction}=control.dataset;
  // Read the chosen type now: running the command redraws the editor and its list.
  const adding=kind==='profile-add'?root()?.querySelector('[data-configuration-add-profile]')?.value??null:null;
  if(kind==='retry'){const operation=retry??(async signal=>{await flush();await reload({signal});});await run(operation);return true;}
  await run(async signal=>{
   await flush();
   if(kind==='section-select'){await loadSection(key,{signal});return;}
   if(kind==='field-select'){await loadField(key,{signal});return;}
   if(kind==='choice-apply'){choices=await client.window('choices',{sectionId:section.key,fieldKey:definition.key,offset:choices.offset,limit:pageSize,signal});return;}
   if(kind==='choice-select'){choice=copy(choices.rows.find(row=>row.key===key));choiceText=choiceBase=templateText(choice.value);return;}
   if(kind==='page'&&collection==='recordTypes'){recordTypes=await client.window('sections',{offset:Number(offset),limit:pageSize,signal});return;}
   if(kind==='page'){
    const selectors=collection==='fields'?{sectionId:section.key}:collection==='choices'?{sectionId:section.key,fieldKey:definition.key}:collection==='sections'&&profileId?{profileId}:{};
    const result=await client.window(collection,{...selectors,offset:Number(offset),limit:pageSize,signal});
    if(collection==='sections')sections=result;else if(collection==='fields')fields=result;else if(collection==='choices')choices=result;else profiles=result;return;
   }
   let operation,added=null;
   if(kind==='section-add'){added=crypto.randomUUID();operation={type:'append',collection:'sections',value:{id:added,profileId:profileId??null,key:'section-'+crypto.randomUUID(),label:text('newType'),description:'',enabled:true,fields:[]}};}
   if(kind==='section-toggle')operation={type:'replace',collection:'sections',key:section.key,value:{...copy(section.value),enabled:!section.value.enabled}};
   if(kind==='section-move')operation={type:'section-move',key:section.key,direction:Number(direction)};
   if(kind==='field-add'){added='field_'+crypto.randomUUID().replaceAll('-','');operation={type:'append',collection:'fields',sectionId:section.key,value:{key:added,label:text('newField'),type:'text',unit:'',required:false,choices:[]}};}
   if(kind==='field-remove')operation={type:'remove',collection:'fields',sectionId:section.key,key:definition.key};
   if(kind==='choice-add'){choice={key:null,value:''};choiceText=choiceBase='';return;}
   if(kind==='choice-remove'){if(choice.key!==null)operation={type:'remove',collection:'choices',sectionId:section.key,fieldKey:definition.key,key:choice.key};choice=null;choiceText=choiceBase='';}
   if(kind==='profile-upgrade-review'){await reviewUpgrade(key,signal);return;}
   if(kind==='profile-upgrade-cancel'){upgradeReview=null;return;}
   if(kind==='profile-upgrade'&&profileById(key)){operation={type:'profile-upgrade',key};upgradeReview=null;}
   if(kind==='profile-add'&&adding)operation={type:'profile-enable',key:adding,enabled:true};
   if(!operation)return;
   await client.perform([operation]);await reload({signal});
   if(added){if(kind==='section-add')await loadSection(added,{signal});else await loadField(added,{signal});}
  });return true;
 }
 async function checkpoint(){if(busy||!client.descriptor())throw error??Error(text('loading'));await flush();return client.checkpoint();}
 async function save(){if(busy||!client.descriptor())throw error??Error(text('loading'));await flush();const result=await client.save();await reload();return result;}
 async function discard(){epoch++;controller?.abort();busy=false;choiceText=choiceBase;const result=await client.discard();if(result)await reload();error=null;draw?.();return result;}
 return {open,view,input,action,flush,checkpoint,save,discard,stop,isDirty:dirty,client,descriptor:client.descriptor,changedHeader:(key,value)=>client.changed({type:'header',key,value}),
  async source(source,name){await flush();await client.perform([{type:'source',source,...(name===undefined?{}:{name})}]);await reload({retain:false});draw?.();},
  error:()=>error??client.error(),busy:()=>busy||client.busy()};
}
