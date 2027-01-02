// The editor of a 3D surface figure inside the record value editor. The figure lives
// here as plain values; the draft is brought up to date in small steps, one surface at
// a time, whenever the surrounding editor asks for a checkpoint. A live view beside
// the fields shows what is usable now, and how it is turned becomes the saved view.
import './i18n/catalogues/surfaceViewer.js';
import './i18n/catalogues/surfaceFigure.js';
import './i18n/catalogues/surfaceEditor.js';
import {SURFACE_LIMITS,createSurface,createSurfaceFigure,surfaceIssueText,unpackSurface} from './surface-figure-model.js';
import {surfaceHistory,editFigure,editSurface,addSurface,removeSurface,duplicateSurface,moveSurface,replaceSurface,findSurface,setAxisValues,setSurfaceCell,setSurfaceColor,setMeasured,typedNumber,typedNumbers,numbersText,evenNumbers,ticksText,typedTicks,pointsText,typedPoints,surfaceProblemList,drawableFigure,adoptView,nextSurfaceStep,keepableFigure} from './surface-edit-model.js';
import {surfaceGridEditor} from './surface-grid-editor.js';
import {surfaceImportPanel} from './surface-import-ui.js';
import {isSurfaceDraft} from './retained-figure-model.js';
import {retryModule} from './retry-module.js';
import {t,language} from './i18n/index.js';
const text=(key,args)=>t('surfaceEditor',key,args);
const viewerModule=retryModule(()=>import('./surface-viewer.js'),'/surface-viewer.js');
const FIGURE_TEXTS=['title','description','note'];
const PATHS={name:['name'],form:['form'],basis:['basis'],between:['between'],'x-label':['x','label'],'x-unit':['x','unit'],'y-label':['y','label'],'y-unit':['y','unit'],period:['y','period'],'z-label':['z','label'],'z-unit':['z','unit'],scale:['z','scale'],'z-min':['z','min'],'z-max':['z','max'],'color-label':['color','label'],'color-unit':['color','unit'],'color-min':['color','min'],'color-max':['color','max'],'color-cyclic':['color','cyclic']};
const NUMBERS=new Set(['period','z-min','z-max','color-min','color-max']);
const read=(surface,[part,name])=>name===undefined?surface[part]:surface[part]?.[name];
const write=(surface,[part,name],value)=>name===undefined?{...surface,[part]:value}:{...surface,[part]:{...surface[part],[name]:value}};
const typedList=axis=>({
 [axis+'-values']:{text:surface=>numbersText(surface[axis].values),apply(given,surface){
  const {values,error}=typedNumbers(given);if(error!==undefined)return {error:text('listNumber',{value:error})};
  if(values.length<SURFACE_LIMITS.axisMinimum||values.length>SURFACE_LIMITS.axisMaximum)return {error:text('listLength',{min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum})};
  const at=values.findIndex((value,i)=>i>0&&value<=values[i-1]);return at>0?{error:text('listRising',{value:values[at]})}:{surface:setAxisValues(surface,axis,values)};}},
 [axis+'-measured']:{text:surface=>numbersText((surface[axis].measured??[]).map(i=>surface[axis].values[i])),apply(given,surface){
  const {values,error}=typedNumbers(given);if(error!==undefined)return {error:text('listNumber',{value:error})};
  const missing=values.find(value=>!surface[axis].values.includes(value));return missing!==undefined?{error:text('measuredMissing',{value:missing})}:{surface:setMeasured(surface,axis,[...new Set(values)])};}},
 [axis+'-ticks']:{text:surface=>ticksText(surface[axis].ticks),apply(given,surface){
  const {ticks,error}=typedTicks(given);if(error!==undefined)return {error:text('ticksLine',{line:error})};return {surface:{...surface,[axis]:{...surface[axis],ticks}}};}}
});
const LISTS={...typedList('x'),...typedList('y'),points:{text:surface=>pointsText(surface.points),apply(given,surface){const {points,error}=typedPoints(given);return error!==undefined?{error:text('pointsLine',{line:error,max:SURFACE_LIMITS.points})}:{surface:{...surface,points}};}}};

export function surfaceFigureEditor({root,state,api,esc,base,value,lifecycle,changed}){
 const token=lifecycle.context(),life=new AbortController(),typed=new Map(),errors=new Map();
 let history=null,held=null,inflight=null,stale=false,selected=null,showAll=false,disposed=false,loading=true,importing=false,grid=null,panel=null,viewer=null,given=null,drawn=null,liveTimer=0,problemTimer=0,viewing=0,noViewer=false;
 const guard=()=>{if(disposed||lifecycle.context()!==token||!root.isConnected)throw new DOMException('Figure editor closed','AbortError');};
 const figure=()=>history.figure,surface=()=>findSurface(figure(),selected),at=()=>figure().surfaces.findIndex(item=>item.id===selected);
 const node=selector=>root.querySelector(selector),own=(key,id=selected)=>(FIGURE_TEXTS.includes(key)?'':id)+'|'+key;
 const say=(message='',bad=false)=>{const status=node('[data-se-status]');if(status){status.textContent=message;status.classList.toggle('error',bad);}};

 // ---- fields ------------------------------------------------------------------
 const problem=key=>'<span class="se-problem" id="se-problem-'+key+'" data-problem="'+key+'"></span>';
 const wrap=(key,label,control,help='')=>'<label class="se-field"><span>'+esc(label)+'</span>'+control+(help?'<small>'+esc(help)+'</small>':'')+'</label>'+problem(key);
 const described=key=>' data-key="'+key+'" aria-describedby="se-problem-'+key+'"';
 const typedOr=(key,fallback)=>typed.get(own(key))??fallback;
 const line=(key,label,current,{max=SURFACE_LIMITS.label,help=''}={})=>wrap(key,label,'<input type="text"'+described(key)+' maxlength="'+max+'" value="'+esc(current)+'">',help);
 const area=(key,label,current,{max=SURFACE_LIMITS.description,help='',rows=3}={})=>wrap(key,label,'<textarea rows="'+rows+'"'+described(key)+' maxlength="'+max+'">'+esc(current)+'</textarea>',help);
 const number=(key,label,current,help='')=>wrap(key,label,'<input type="text" inputmode="decimal" autocomplete="off"'+described(key)+' value="'+esc(typedOr(key,current===null?'':String(current)))+'">',help);
 const list=(key,label,help,rows=3)=>wrap(key,label,'<textarea rows="'+rows+'" spellcheck="false"'+described(key)+'>'+esc(typedOr(key,LISTS[key].text(surface())))+'</textarea>',help);
 const choice=(key,label,options,current,help='')=>wrap(key,label,'<select'+described(key)+'>'+options.map(([id,name])=>'<option value="'+id+'"'+(id===current?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select>',help);
 const check=(key,label,on)=>'<label class="se-check"><input type="checkbox" data-key="'+key+'"'+(on?' checked':'')+'><span>'+esc(label)+'</span></label>';
 const button=(action,label,{disabled=false,...attributes}={})=>'<button type="button" class="button" data-se="'+action+'"'+Object.entries(attributes).map(([name,content])=>' '+name+'="'+esc(content)+'"').join('')+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
 const nameOf=item=>item.name.trim()||text('unnamed',{number:figure().surfaces.indexOf(item)+1});
 const restoring=(host,draw)=>{const key=host.contains(document.activeElement)?document.activeElement.dataset.key??null:null,action=host.contains(document.activeElement)?document.activeElement.dataset.se??null:null;draw();if(key)host.querySelector('[data-key="'+key+'"]')?.focus();else if(action)(host.querySelector('[data-se="'+action+'"]:not(:disabled)')??host.querySelector('button:not(:disabled)'))?.focus();};

 function renderFigure(){
  const {title,description,note}=figure();
  node('[data-se-figure]').innerHTML=line('title',text('title'),title,{max:SURFACE_LIMITS.title})+area('description',text('description'),description,{help:text('descriptionHelp')})+area('note',text('note'),note,{rows:2});
 }
 function renderHistory(){for(const [action,can] of [['undo',history.canUndo],['redo',history.canRedo]]){const control=node('[data-se="'+action+'"]');if(control)control.disabled=!can;}}
 function renderList(){
  const host=node('[data-se-list]'),{surfaces}=figure(),position=at();
  restoring(host,()=>{host.innerHTML='<ol class="se-surfaces">'+surfaces.map((item,index)=>'<li><button type="button" class="se-surface" data-se="choose" data-id="'+item.id+'"'+(item.id===selected?' aria-current="true"':'')+'><span>'+(index+1)+'. '+esc(nameOf(item))+'</span><small data-se-size="'+item.id+'">'+esc(text('size',{columns:item.x.values.length,rows:item.y.values.length}))+'</small><small class="se-count" data-se-count="'+item.id+'"></small></button></li>').join('')+'</ol>'+problem('surfaces')+problem('view')+
   '<div class="inline-actions">'+button('add',text('add'),{disabled:surfaces.length>=SURFACE_LIMITS.surfaces})+button('import',text(importing?'closeImport':'import'),{'aria-expanded':String(importing)})+'</div>'+
   '<div class="inline-actions" role="group" aria-label="'+esc(text('surfaceActions',{name:nameOf(surface())}))+'">'+button('up',text('moveUp'),{disabled:position===0})+button('down',text('moveDown'),{disabled:position===surfaces.length-1})+button('duplicate',text('duplicate'),{disabled:surfaces.length>=SURFACE_LIMITS.surfaces})+button('remove',text('remove'),{disabled:surfaces.length===1})+'</div>';});
  renderHistory();
 }
 function axisFields(axis,current){
  const {measured}=current[axis],mode=measured===null?'all':'some';
  return '<fieldset><legend>'+esc(text(axis==='x'?'axisX':'axisY'))+'</legend><div class="se-row">'+line(axis+'-label',text('axisName'),current[axis].label)+line(axis+'-unit',text('unit'),current[axis].unit)+'</div>'+list(axis+'-values',text('axisValues'),text('axisValuesHelp'))+
   '<div class="se-row se-even" role="group" aria-label="'+esc(text('even'))+'"><label class="se-field"><span>'+esc(text('evenFirst'))+'</span><input type="text" inputmode="decimal" data-even="'+axis+'-first"></label><label class="se-field"><span>'+esc(text('evenLast'))+'</span><input type="text" inputmode="decimal" data-even="'+axis+'-last"></label><label class="se-field"><span>'+esc(text('evenCount'))+'</span><input type="text" inputmode="numeric" data-even="'+axis+'-count"></label>'+button('even',text('even'),{'data-axis':axis})+'</div>'+
   (axis==='y'&&current.form==='tube'?number('period',text('period'),current.y.period,text('periodHelp')):'')+
   choice(axis+'-measured-mode',text('measured_'+current.basis),[['all',text('measuredAll')],['some',text('measuredSome')]],mode)+(mode==='some'?list(axis+'-measured',text('measuredList'),text('measuredListHelp'),2):'')+list(axis+'-ticks',text('ticks'),text('ticksHelp'),2)+'</fieldset>';
 }
 function renderSurface(){
  const host=node('[data-se-surface]'),current=surface();
  restoring(host,()=>{
   grid?.dispose();grid=null;
   host.innerHTML='<h3>'+esc(text('surfaceHeading',{number:at()+1}))+'</h3><div class="se-row">'+line('name',text('name'),current.name)+choice('basis',text('basis'),['measured','calculated','fitted'].map(id=>[id,text('basis_'+id)]),current.basis)+choice('form',text('form'),[['sheet',text('formSheet')],['tube',text('formTube')]],current.form,text('formHelp'))+'</div>'+
    axisFields('x',current)+axisFields('y',current)+
    '<fieldset><legend>'+esc(text('axisZ'))+'</legend><div class="se-row">'+line('z-label',text('axisName'),current.z.label)+line('z-unit',text('unit'),current.z.unit)+choice('scale',text('scale'),[['linear',text('scaleLinear')],['log',text('scaleLog')]],current.z.scale)+'</div><div class="se-row">'+number('z-min',text('lowest'),current.z.min)+number('z-max',text('highest'),current.z.max)+'</div>'+problem('z-range')+'<p class="se-help">'+esc(text('rangeHelp'))+'</p></fieldset>'+
    '<fieldset><legend>'+esc(text('colour'))+'</legend>'+check('color-on',text('colourOn'),current.color!==null)+(current.color===null?'':'<div class="se-row">'+line('color-label',text('axisName'),current.color.label)+line('color-unit',text('unit'),current.color.unit)+'</div><div class="se-row">'+number('color-min',text('lowest'),current.color.min)+number('color-max',text('highest'),current.color.max)+'</div>'+problem('color-range')+check('color-cyclic',text('colourCyclic'),current.color.cyclic))+problem('colors')+'</fieldset>'+
    '<fieldset><legend>'+esc(text('values'))+'</legend>'+problem('heights')+'<div data-se-grid></div></fieldset>'+
    '<fieldset><legend>'+esc(text('points'))+'</legend>'+list('points',text('pointsList'),text('pointsHelp'),3)+'</fieldset>'+area('between',text('between'),current.between,{help:text('betweenHelp'),rows:2});
   grid=surfaceGridEditor(host.querySelector('[data-se-grid]'),{surface:current,esc,onCell:(part,row,column,number)=>{const id=selected;commit(editSurface(figure(),id,item=>setSurfaceCell(item,part,row,column,number)),id+part+row+','+column);}});
  });
  for(const input of host.querySelectorAll('[data-key]'))mark(input,errors.get(own(input.dataset.key))??'');
  paintProblems();
 }
 function render(){renderFigure();renderList();renderSurface();updateLive();}

 // ---- problems ----------------------------------------------------------------
 function mark(input,message){input.setCustomValidity?.(message);if(message)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');}
 const problems=()=>surfaceProblemList(figure(),{draft:!showAll});
 function paintProblems(){
  const found=problems(),mine=new Map();for(const item of found)if(item.surface===null||item.surface===selected){const list=mine.get(item.field)??[];list.push(surfaceIssueText(item.issue,{translate:t}));mine.set(item.field,list);}
  for(const place of root.querySelectorAll('[data-problem]')){
   const key=place.dataset.problem,message=[errors.get(own(key)),...(mine.get(key)??[])].filter(Boolean).join(' ');if(place.textContent!==message)place.textContent=message;
   const input=root.querySelector('[data-key="'+key+'"]');if(input)if(message)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');
  }
  for(const count of root.querySelectorAll('[data-se-count]')){const id=count.dataset.seCount,total=found.filter(item=>item.surface===id).length+[...errors.keys()].filter(key=>key.startsWith(id+'|')).length;count.textContent=total?text('toFix',{count:total}):'';}
  const summary=node('[data-se-summary]');
  const lines=showAll&&(found.length||errors.size)?'<h3 tabindex="-1">'+esc(text('summary'))+'</h3><ul>'+found.map(({surface:id,field,issue})=>'<li>'+button('go',surfaceIssueText(issue,{translate:t}),{'data-id':id??'','data-field':field})+'</li>').join('')+[...errors].map(([key,message])=>{const [id,field]=key.split('|'),item=findSurface(figure(),id);return item?'<li>'+button('go',nameOf(item)+': '+message,{'data-id':id,'data-field':field})+'</li>':'';}).join('')+'</ul>':'';
  if(summary.dataset.shown!==lines){summary.dataset.shown=lines;summary.innerHTML=lines;}
 }
 function laterProblems(){clearTimeout(problemTimer);problemTimer=setTimeout(()=>{if(!disposed)paintProblems();},200);}
 const PLACE={view:'[data-se-live]',surfaces:'[data-se="choose"][aria-current]',heights:'[data-cell]',colors:'[data-key="color-on"]','z-range':'[data-key="z-min"]','color-range':'[data-key="color-min"]'};
 function go(id,field){if(id&&id!==selected)choose(id);(node(PLACE[field]??'[data-key="'+field+'"]')??node('[data-se="choose"][aria-current]'))?.focus();}

 // ---- edits -------------------------------------------------------------------
 function touched(){changed();renderHistory();laterProblems();updateLive();}
 function commit(next,key=null){if(!history.commit(next,key))return;say();touched();if(key?.endsWith('|name')||key?.endsWith('|title')){const label=root.querySelector('[data-se="choose"][data-id="'+selected+'"] span');if(label)label.textContent=(at()+1)+'. '+nameOf(surface());}}
 function choose(id){settle();selected=id;history.settle();renderList();renderSurface();}
 // Lists are taken over when the person leaves the field, so half a list never
 // takes values away. What cannot be read stays in the field with its reason.
 function take(key,given,id=selected){
  const name=own(key,id),current=findSurface(figure(),id);if(!current){typed.delete(name);errors.delete(name);return true;}
  const result=LISTS[key].apply(given,current);
  if(result.error){typed.set(name,given);errors.set(name,result.error);laterProblems();return false;}
  typed.delete(name);errors.delete(name);
  if(JSON.stringify(result.surface)!==JSON.stringify(current)){commit(editSurface(figure(),id,()=>result.surface));return true;}
  laterProblems();return true;
 }
 function settle(){for(const [name,given] of [...typed]){const [id,key]=name.split('|');if(LISTS[key])take(key,given,id);}}
 function input(event){
  const control=event.target.closest?.('[data-key]');if(!control||loading)return;const {key}=control.dataset,given=control.type==='checkbox'?control.checked:control.value,name=own(key);
  if(FIGURE_TEXTS.includes(key)){commit(editFigure(figure(),{[key]:given}),name);return;}
  if(LISTS[key]){typed.set(name,given);mark(control,'');changed();return;}
  if(key.endsWith('-measured-mode')||key==='color-on'||control.tagName==='SELECT'||control.type==='checkbox')return;
  if(!PATHS[key])return;let next=given;
  if(NUMBERS.has(key)){const trimmed=given.trim();next=trimmed?typedNumber(trimmed):null;if(trimmed&&next===null){typed.set(name,given);errors.set(name,text('numberInvalid'));mark(control,text('numberInvalid'));changed();laterProblems();return;}typed.delete(name);errors.delete(name);mark(control,'');}
  commit(editSurface(figure(),selected,item=>write(item,PATHS[key],next)),name);
 }
 function change(event){
  const control=event.target.closest?.('[data-key]');if(!control||loading)return;const {key}=control.dataset,id=selected;history.settle();
  if(LISTS[key]){const done=take(key,control.value);mark(control,errors.get(own(key))??'');if(done&&key.endsWith('-values'))showValues();return;}
  if(key.endsWith('-measured-mode')){const axis=key[0];typed.delete(own(axis+'-measured'));errors.delete(own(axis+'-measured'));commit(editSurface(figure(),id,item=>setMeasured(item,axis,control.value==='all'?null:item[axis].values)));renderSurface();return;}
  if(key==='color-on'){for(const part of ['color-min','color-max']){typed.delete(own(part));errors.delete(own(part));}commit(editSurface(figure(),id,item=>setSurfaceColor(item,control.checked)));renderSurface();return;}
  if(control.type==='checkbox')commit(editSurface(figure(),id,item=>write(item,PATHS[key],control.checked)));
  else if(control.tagName==='SELECT'){
   if(key==='form'&&control.value==='sheet'){typed.delete(own('period'));errors.delete(own('period'));}
   commit(editSurface(figure(),id,item=>write(item,PATHS[key],control.value)));if(key==='form'||key==='basis')renderSurface();
  }
 }
 // New axis values change the grid and the measured list only, so the person can go
 // straight on to another field or button.
 function showValues(){
  const current=surface(),size=root.querySelector('[data-se-size="'+selected+'"]');if(size)size.textContent=text('size',{columns:current.x.values.length,rows:current.y.values.length});grid?.update(current);
  for(const axis of ['x','y']){const key=axis+'-measured',field=node('[data-key="'+key+'"]');if(field&&!typed.has(own(key)))field.value=LISTS[key].text(current);}
 }
 async function act(control){
  const action=control.dataset.se,id=selected;
  if(action==='choose')return choose(control.dataset.id);
  if(action==='go')return go(control.dataset.id,control.dataset.field);
  if(action==='import'){importing=!importing;node('[data-se-import]').hidden=!importing;if(importing&&!panel)mountImport();renderList();if(importing)node('[data-se-import] select, [data-se-import] textarea')?.focus();return;}
  settle();history.settle();
  if(action==='add'){const made=createSurface({name:text('newSurface',{number:figure().surfaces.length+1})});commit(addSurface(figure(),made));selected=made.id;render();node('[data-key="name"]')?.focus();return;}
  if(action==='even'){
   const {axis}=control.dataset,[first,last,count]=['first','last','count'].map(part=>typedNumber(node('[data-even="'+axis+'-'+part+'"]').value.trim()));
   if(first===null||last===null||first>=last||!Number.isInteger(count)||count<SURFACE_LIMITS.axisMinimum||count>SURFACE_LIMITS.axisMaximum){say(text('evenInvalid',{min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum}),true);return;}
   if(take(axis+'-values',numbersText(evenNumbers(first,last,count)))){renderList();renderSurface();}return;
  }
  if(action==='undo'||action==='redo'){
   const {view}=figure(),ids=figure().surfaces.map(item=>item.id).join();if(!history[action]())return;if(ids===figure().surfaces.map(item=>item.id).join())history.look({...figure(),view});
   typed.clear();errors.clear();if(!surface())selected=figure().view.selected;changed();render();return;
  }
  if(action==='duplicate'){const newId=crypto.randomUUID();commit(duplicateSurface(figure(),id,{newId,name:text('copyName',{name:nameOf(surface())}).slice(0,SURFACE_LIMITS.label).toWellFormed()}));selected=newId;render();return;}
  if(action==='remove'){const index=at();commit(removeSurface(figure(),id));selected=figure().surfaces[Math.min(index,figure().surfaces.length-1)].id;for(const key of [...errors.keys(),...typed.keys()])if(key.startsWith(id+'|')){errors.delete(key);typed.delete(key);}say(text('removed'));render();return;}
  if(action==='up'||action==='down'){commit(moveSurface(figure(),id,at()+(action==='up'?-1:1)));renderList();renderSurface();}
 }
 function mountImport(){
  panel=surfaceImportPanel(node('[data-se-import]'),{state,api,esc,base,context:lifecycle.context,busyChanged:lifecycle.refresh,target:()=>({name:nameOf(surface()),room:SURFACE_LIMITS.surfaces-figure().surfaces.length}),
   add(surfaces){
    settle();history.settle();let next=figure();
    // The empty surface a new figure starts with makes way for the first real one.
    const [first]=next.surfaces,blank=next.surfaces.length===1&&!first.x.label&&!first.y.label&&first.points.length===0&&first.heights.every(row=>row.every(item=>item===null))?first.id:null;
    for(const item of surfaces)next=addSurface(next,item);if(blank)next=removeSurface(next,blank);
    if(!next.surfaces.length||next.surfaces.length>SURFACE_LIMITS.surfaces)return;commit(next);selected=surfaces[0].id;render();
   },
   replace(made){settle();history.settle();const id=selected;for(const key of [...errors.keys(),...typed.keys()])if(key.startsWith(id+'|')){errors.delete(key);typed.delete(key);}commit(replaceSurface(figure(),id,made));render();}});
 }

 // ---- live view ---------------------------------------------------------------
 const viewText=(key,args)=>t('surfaceViewer',key,args);
 function updateLive(){clearTimeout(liveTimer);liveTimer=setTimeout(()=>void draw(),300);}
 function emptyLive(message){viewing++;viewer?.dispose();viewer=null;given=null;drawn=null;const host=node('[data-se-live]');host.hidden=true;host.replaceChildren();node('[data-se-live-status]').textContent=message;}
 async function draw(){
  if(disposed||loading||noViewer)return;const next=drawableFigure(figure());if(!next)return emptyLive(text('liveEmpty'));
  const turn=++viewing,ids=next.surfaces.map(item=>item.id).join();let mount;
  if(!viewer)try{({mountSurfaceViewer:mount}=await viewerModule());}catch{if(!disposed)node('[data-se-live-status]').textContent=viewText('figureFailed');return;}
  if(disposed||turn!==viewing)return;const host=node('[data-se-live]');host.hidden=false;node('[data-se-live-status]').textContent=next.surfaces.length<figure().surfaces.length?text('livePartial',{count:figure().surfaces.length-next.surfaces.length}):'';
  // While the same surfaces are drawn, the person's own turning is left alone.
  const view=given&&given.ids===ids&&JSON.stringify(figure().view)===given.seen?given.view:next.view;given={ids,view,seen:JSON.stringify(figure().view)};drawn={...next,view};
  if(viewer){viewer.update(drawn);return;}
  const mounted=mount(host,{figure:drawn,translate:viewText,language:language(),allowSave:false,onChange:look,onUnavailable:()=>{noViewer=true;}});
  if(noViewer){mounted.dispose();host.hidden=true;node('[data-se-live-status]').textContent=text('liveUnavailable');return;}viewer=mounted;
 }
 function look(view){if(disposed||!drawn||!history.look(adoptView(figure(),view,drawn)))return;given.seen=JSON.stringify(figure().view);changed();}

 // ---- draft -------------------------------------------------------------------
 async function fromDraft(){
  const {header}=await lifecycle.draftRead({operation:'header'},{signal:life.signal}),surfaces=[];
  for(const [index,item] of header.surfaces.entries()){guard();if(loading)say(text('loading',{number:index+1,total:header.surfaces.length}));surfaces.push(unpackSurface(item,(await lifecycle.draftRead({operation:'surface',selection:{id:item.id}},{signal:life.signal})).surface));}
  return {...header,surfaces};
 }
 async function load(){
  if(value.value===null){history=surfaceHistory(createSurfaceFigure({id:base.field.slice('figure:'.length),title:text('newTitle'),surfaces:[createSurface({name:text('newSurface',{number:1})})]}));}
  else{
   if(!lifecycle.draftState()?.revision)await lifecycle.draftChange('start',{create:null});guard();
   held=await fromDraft();guard();history=surfaceHistory(held);
  }
  selected=figure().view.selected;loading=false;node('[data-se-fields]').hidden=false;say();render();lifecycle.refresh();
 }
 // Send what differs, one surface at a time. Each step has its own identity, so a step
 // whose answer was lost is asked again and never done twice.
 async function checkpoint({change:send}){
  await ready;guard();
  const step=async(action,body,then)=>{
   inflight??={action,body,id:crypto.randomUUID(),then};const current=inflight;
   try{await send(current.action,current.body,{mutationId:current.id});}
   catch(error){if(['INVALID','FORMAT','DRAFT_CHANGED','RECORD_CHANGED','MATERIAL_INVALID'].includes(error.code)){inflight=null;stale=true;}throw error;}
   inflight=null;await current.then();
  };
  if(inflight)await step();
  if(stale&&value.value!==null&&isSurfaceDraft(value.value)){held=await fromDraft();stale=false;}
  for(;;){
   guard();const fresh=held===null,{figure:target,problems:waiting}=fresh?{figure:null,problems:[]}:keepableFigure(held,figure()),next=fresh?null:nextSurfaceStep(held,target);
   if(fresh||next&&!isSurfaceDraft(value.value)){await step('start',{create:value.value===null?'surface':null},async()=>{if(held===null)held=await fromDraft();});continue;}
   if(next){await step('change',{operation:next.operation},async()=>{held=next.held;});continue;}
   if(waiting.length){const {issue}=waiting[0];throw Error(surfaceIssueText(issue,{translate:t}));}
   // A number that cannot be read is in no draft yet, so closing must not lose it unseen.
   if(errors.size)throw Error([...errors.values()][0]);
   return;
  }
 }
 async function validate(){
  try{
   await ready;guard();settle();showAll=true;renderSurface();
   if(surfaceProblemList(figure()).length||errors.size){say(text('notReady'),true);const {surface:id,field}=surfaceProblemList(figure())[0]??{surface:[...errors.keys()][0].split('|')[0],field:[...errors.keys()][0].split('|')[1]};setTimeout(()=>{if(!disposed)go(id,field);},0);return false;}
   if(isSurfaceDraft(value.value)||held===null||nextSurfaceStep(held,figure()))await lifecycle.draftChange('finish',{});return true;
  }catch(error){if(error.name!=='AbortError')say(error.message,true);return false;}
 }

 const click=event=>{const control=event.target.closest?.('[data-se]');if(!control||loading||control.disabled)return;event.preventDefault();event.stopPropagation();void act(control).catch(error=>{if(error.name!=='AbortError')say(error.message,true);});};
 // Escape closes the surrounding editor without leaving the field first.
 const keydown=event=>{if(event.key==='Escape'&&!loading)settle();};
 root.innerHTML='<div class="surface-editor"><div class="se-status"><p role="status" data-se-status>'+esc(text('opening'))+'</p></div><div class="se-fields" data-se-fields hidden><div class="inline-actions">'+button('undo',text('undo'),{disabled:true})+button('redo',text('redo'),{disabled:true})+'</div><div role="alert" data-se-summary></div><div data-se-figure></div><section aria-labelledby="se-surfaces-title"><h3 id="se-surfaces-title">'+esc(text('surfaces'))+'</h3><div data-se-list></div><div data-se-import class="se-import" hidden></div></section><section data-se-surface></section></div><section class="se-view" aria-labelledby="se-live-title"><h3 id="se-live-title">'+esc(text('live'))+'</h3><p class="se-help">'+esc(text('liveHelp'))+'</p><p role="status" data-se-live-status></p><div data-se-live tabindex="-1" hidden></div></section></div>';
 root.addEventListener('input',input);root.addEventListener('change',change);root.addEventListener('click',click);root.addEventListener('keydown',keydown);
 const ready=load();ready.catch(error=>{if(!disposed&&error.name!=='AbortError')say(error.message,true);});
 return {ready,isBusy:()=>loading||Boolean(panel?.isBusy()),checkpoint,validate,
  release(){disposed=true;life.abort();clearTimeout(liveTimer);clearTimeout(problemTimer);viewer?.dispose();viewer=null;grid?.dispose();grid=null;panel?.dispose();panel=null;for(const [name,listener] of [['input',input],['change',change],['click',click],['keydown',keydown]])root.removeEventListener(name,listener);}};
}
