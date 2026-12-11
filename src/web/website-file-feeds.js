import {feedItemEditor} from './website-feed-item-editor.js';
import {confirmAction} from './confirm-action.js';
import {websiteSearchChoices} from './website-files-picker-refinements.js';
import {operationProgress} from './operation-progress-ui.js';
import {showSideSheet} from './website-side-sheet.js';
import {RECORD_TYPES} from './record-types.js';
import {recordTypeLabel} from './record-type-presentation.js';

const hasFilter=criteria=>Object.keys(criteria??{}).length>0;
export function websiteFileFeeds({t,request,refresh,report}){
 let current=null,recovery=null;
 function close(){if(current){const dialog=current;current=null;dialog.close();}}
 function suspend(){if(current?.authorDraft)recovery=current.authorDraft();close();}
 function clear(){recovery=null;close();}
 // place: where a new list goes ('start', 'end' or the index of the block it goes before), from where it was dropped or the selection.
 async function open({site,page,blocks,feedId,trigger,place='end'}){
  close();
  const pin={siteId:site.id,expectedRevision:site.revision,path:page};
  const data=await request('feed/read',pin);
  if(!document.querySelector('link[data-sheet="website-file-feeds"]')){
   const css=document.createElement('link');css.rel='stylesheet';css.href='/website-file-feeds.css';css.dataset.sheet='website-file-feeds';document.head.append(css);
  }
  const dialog=document.createElement('dialog');current=dialog;dialog.className='website-author-dialog website-feed-dialog';dialog.dataset.websiteFeedDialog='';
  function el(tag,parent,text){
   const node=document.createElement(tag);if(text!==undefined)node.textContent=text;(parent??dialog).append(node);return node;
  }
  function field(parent,key,tag){
   const label=el('label',parent,t(key)),control=el(tag,label);return control;
  }
  function btn(parent,key,fn){const b=el('button',parent,t(key));b.className='button';b.type='button';b.onclick=fn;return b;}
  function radios(parent,key,choices){
   const group=el('fieldset',parent);el('legend',group,t(key));const row=el('div',group);row.className='website-feed-choices';
   for(const [value,label] of choices){const tile=el('label',row),input=el('input',tile);input.type='radio';input.name=key;input.value=value;el('span',tile,t(label));}
   return {group,value:()=>group.querySelector(':checked')?.value,set(value){for(const input of group.elements)input.checked=input.value===value;}};
  }
  const header=el('header',dialog),h=el('h2',header,t('feedEditor'));h.id='website-feed-heading';dialog.setAttribute('aria-labelledby',h.id);
  el('p',header,site.name+' · '+page).className='muted';
  const form=el('form');form.className='website-feed-form';
  const body=el('div',form);body.className='website-feed-scroll';
  const editing=el('fieldset',body);editing.className='website-feed-editing';
  const titles=el('div',editing);titles.className='website-feed-titles';
  const list=field(titles,'feedOnPage','select');list.dataset.feedSelect='';list.add(new Option(t('feedNew'),''));
  for(const feed of data.feeds)list.add(new Option(feed.heading||t('feedEditor'),feed.id));
  // The heading titles the list on the page and its continuation pages.
  const heading=field(titles,'feedHeading','input');heading.dataset.feedHeading='';heading.maxLength=200;heading.required=true;
  const capacity=el('p',editing);capacity.hidden=true;capacity.setAttribute('role','status');
  const scope=radios(editing,'feedScope',[['all','feedAll'],['filtered','feedFiltered']]);
  el('p',editing,t('feedScopeHelp')).className='muted';
  const filters=el('div',editing);filters.className='website-feed-filters';
  const direct=el('div',filters);direct.className='website-feed-query';
  const ruleControls=new Map();
  for(const [key,label,type] of [
   ['search','pickerSearch','search'],['searchField','pickerSearchField','select'],['filter','pickerFilter','select'],
   ['dateFrom','pickerFromDate','date'],['dateTo','pickerToDate','date'],['sort','pickerSort','select'],
  ]){
   const control=field(direct,label,type==='select'?'select':'input');control.dataset.feedCriterion=key;
   if(type==='select')for(const [value,name] of Object.entries(websiteSearchChoices[key]))control.add(new Option(t(name),value));
   else{control.type=type;if(type==='search')control.maxLength=160;}
   ruleControls.set(key,control);
  }
  const presets=el('details',filters);presets.dataset.feedPresets='';el('summary',presets,t('feedFindSearch'));
  const find=field(presets,'feedFindSearch','input');find.type='search';find.maxLength=160;
  const findButton=btn(presets,'pickerFind',()=>loadSearches(null,true));
  const saved=field(presets,'feedSavedFilter','select');saved.dataset.feedSavedSearch='';
  const summary=el('dl',filters);summary.className='website-feed-criteria';
  const nav=el('div',presets);nav.className='inline-actions';
  const previous=btn(nav,'prevPage',()=>loadSearches(cursors.at(-2))),next=btn(nav,'nextPage',()=>loadSearches(after));
  // Which record types the list holds, beside its search, and whether the runs that a listed
  // experiment shows with it are left out of the list.
  const typeBox=el('fieldset',editing);typeBox.dataset.feedTypes='';el('legend',typeBox,t('feedTypes'));
  const typeMode=radios(typeBox,'feedTypesMode',[['all','feedTypesAll'],['only','feedTypesOnly'],['except','feedTypesExcept']]);
  const typeGrid=el('div',typeBox);typeGrid.className='website-feed-type-choices';typeGrid.dataset.feedTypeChoices='';
  const typeChecks=new Map(),typeEntry=key=>key.startsWith('label:')?{typeLabel:key.slice(6)}:{recordType:key.slice(5)};
  const typeKey=entry=>entry.typeLabel?'label:'+entry.typeLabel:'type:'+entry.recordType;
  function addType(key,text){
   if(typeChecks.has(key))return;
   const label=el('label',typeGrid),box=el('input',label);box.type='checkbox';box.value=key;box.dataset.feedType=key;el('span',label,text);typeChecks.set(key,box);
  }
  for(const {id} of RECORD_TYPES)addType('type:'+id,recordTypeLabel(id));
  el('p',typeBox,t('feedTypesHelp')).className='muted';
  const runsLabel=el('label',typeBox),withoutRuns=el('input',runsLabel);withoutRuns.type='checkbox';withoutRuns.dataset.feedWithoutRuns='';el('span',runsLabel,t('feedWithoutRuns'));
  el('p',typeBox,t('feedWithoutRunsHelp')).className='muted';
  const chosenTypes=()=>[...typeChecks].filter(([,box])=>box.checked).map(([key])=>typeEntry(key));
  function setTypes(feed){
   const entries=feed?.include??feed?.exclude??[];
   for(const entry of entries)addType(typeKey(entry),entry.typeLabel??recordTypeLabel(entry.recordType));
   const keys=new Set(entries.map(typeKey));for(const [key,box] of typeChecks)box.checked=keys.has(key);
   typeMode.set(feed?.include?'only':feed?.exclude?'except':'all');withoutRuns.checked=Boolean(feed?.withoutRuns);
  }
  const typeState=()=>({mode:typeMode.value(),types:chosenTypes(),withoutRuns:withoutRuns.checked});
  const setTypeState=state=>setTypes(state?.mode==='only'?{include:state.types,withoutRuns:state.withoutRuns}:state?.mode==='except'?{exclude:state.types,withoutRuns:state.withoutRuns}:{withoutRuns:state?.withoutRuns});
  // The lab books' own types, as the website's records use them.
  async function loadLabBookTypes(){
   try{
    let after=null;
    for(let step=0;step<10;step++){
     const result=await request('library/facets',{siteId:site.id,kind:'type',limit:50,after});
     if(current!==dialog)return;
     for(const row of result.items)addType('label:'+row.id,row.title??row.id);
     after=result.next;if(after==null)break;
    }
   }catch{}
  }
  const template=radios(editing,'feedTemplate',[['full','placementFull'],['card','placementCard'],['gallery','feedGallery'],['custom','feedCustom']]);
  // A gallery says what visitors see and do; it is always a grid of pictures.
  const galleryHelp=el('p',template.group,t('feedGalleryHelp'));galleryHelp.className='muted';galleryHelp.dataset.feedGalleryHelp='';
  // Sections of each record a gallery's window shows after its fields, one title per line.
  const galleryBox=el('fieldset',editing);galleryBox.dataset.feedGallerySections='';el('legend',galleryBox,t('feedGallerySections'));
  const sectionTitles=field(galleryBox,'feedGallerySectionTitles','textarea');sectionTitles.rows=3;sectionTitles.dataset.feedCardSections='';
  el('p',galleryBox,t('feedGallerySectionsHelp')).className='muted';
  const cardSections=()=>sectionTitles.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const setCardSections=values=>{sectionTitles.value=(values??[]).join('\n');};
  // What a card shows besides its title.
  const cardBox=el('fieldset',editing);cardBox.dataset.feedCard='';el('legend',cardBox,t('feedCardShows'));
  const cardChecks=new Map(['date','type','status','outcome','runs','excerpt'].map(key=>{const label=el('label',cardBox),box=el('input',label);box.type='checkbox';box.value=key;box.dataset.feedCardField=key;el('span',label,t('feedCard_'+key));box.onchange=()=>{dirty=true;};return [key,box];}));
  const cardFields=()=>[...cardChecks].filter(([,box])=>box.checked).map(([key])=>key);
  const setCardFields=values=>{for(const [key,box] of cardChecks)box.checked=(values??[]).includes(key);};
  // What visitors of the published website may do with the list.
  const visitorBox=el('fieldset',editing);visitorBox.dataset.feedVisitors='';el('legend',visitorBox,t('feedVisitors'));
  const visitorChecks=new Map(['search','type','tag','order'].map(key=>{const label=el('label',visitorBox),box=el('input',label);box.type='checkbox';box.value=key;box.dataset.feedVisitor=key;el('span',label,t('feedVisitor_'+key));return [key,box];}));
  el('p',visitorBox,t('feedVisitorsHelp')).className='muted';
  const visitorControls=()=>[...visitorChecks].filter(([,box])=>box.checked).map(([key])=>key);
  const setVisitorControls=values=>{for(const [key,box] of visitorChecks)box.checked=(values??[]).includes(key);};
  // Record fields visitors may filter by, each a choice of the values the records hold, such as an artist.
  const fieldBox=el('fieldset',visitorBox);fieldBox.className='website-feed-visitor-fields';fieldBox.dataset.feedVisitorFields='';el('legend',fieldBox,t('feedVisitorFields'));
  const fieldRows=el('div',fieldBox);
  function addFieldRow(value={}){
   const row=el('div',fieldRows);row.className='website-feed-visitor-field';row.dataset.feedVisitorField='';
   const name=field(row,'feedVisitorFieldName','input');name.maxLength=160;name.required=true;name.value=value.field??'';name.dataset.feedVisitorFieldName='';
   const label=field(row,'feedVisitorFieldLabel','input');label.maxLength=80;label.required=true;label.value=value.label??'';label.dataset.feedVisitorFieldLabel='';
   const choice=el('label',row),split=el('input',choice);split.type='checkbox';split.checked=Boolean(value.split);split.dataset.feedVisitorFieldSplit='';el('span',choice,t('feedVisitorFieldSplit'));
   btn(row,'feedVisitorFieldRemove',()=>{row.remove();dirty=true;addField.hidden=false;addField.focus();});
   addField.hidden=fieldRows.children.length>=4;return row;
  }
  const addField=btn(fieldBox,'feedVisitorFieldAdd',()=>{dirty=true;addFieldRow().querySelector('input').focus();});addField.dataset.feedVisitorFieldAdd='';
  el('p',fieldBox,t('feedVisitorFieldsHelp')).className='muted';
  const visitorFields=()=>[...fieldRows.children].map(row=>({field:row.querySelector('[data-feed-visitor-field-name]').value.trim(),label:row.querySelector('[data-feed-visitor-field-label]').value.trim(),...(row.querySelector('[data-feed-visitor-field-split]').checked?{split:true}:{})}));
  const setVisitorFields=values=>{fieldRows.replaceChildren();for(const value of values??[])addFieldRow(value);addField.hidden=fieldRows.children.length>=4;};
  const custom=el('div',editing);custom.className='website-feed-custom';const item=feedItemEditor(custom,{t,changed:()=>{dirty=true;}});
  const paging=el('div',editing);paging.className='website-feed-paging';
  const layout=radios(paging,'feedLayout',[['list','feedList'],['grid','feedGrid']]);
  const size=field(paging,'feedPageSize','input');size.type='number';size.min='1';size.max='100';size.step='1';size.required=true;size.dataset.feedPageSize='';
  const position=field(editing,'feedPosition','select');position.dataset.feedPosition='';
  position.add(new Option(t('feedKeepPosition'),'keep'));position.add(new Option(t('pickerStart'),'start'));
  const blockPositions=blocks.map((text,i)=>new Option(t('feedBefore',{name:text,number:i+1}),String(i)));position.append(...blockPositions);
  position.add(new Option(t('pickerEnd'),'end'));
  const actions=el('footer',form),status=el('p',actions);status.setAttribute('role','status');
  const remove=btn(actions,'feedRemove',()=>write(true));remove.classList.add('website-feed-remove');const cancelButton=btn(actions,'cancel',cancel);
  const apply=el('button',actions,t('feedSave'));apply.type='submit';apply.className='button primary';apply.dataset.feedApply='';
  let selected='',selectedCriteria=null,filterName='',cursors=[],after=null,dirty=false,loading=false,saving=false,searchEpoch=0;
  dialog.authorDraft=()=>dirty&&!saving?{siteId:site.id,page,selected,heading:heading.value,scope:scope.value(),criteria:selectedCriteria,template:template.value(),layout:layout.value(),size:size.value,itemHTML:item.get(),arrangement:item.draft(),cardFields:cardFields(),types:typeState(),cardSections:cardSections(),visitorControls:visitorControls(),visitorFields:visitorFields()}:null;
  // A project or lab book is named, not shown by its identifier. Names come
  // from the website library, which knows only owners that share records.
  const ownerNames=new Map(),ownerKinds={projectId:'project',notebookId:'book'};
  async function nameOwner(key,id){
   ownerNames.set(id,null);
   try{
    // The library may answer over several pages while its index is built.
    let after=null,row;
    for(let step=0;step<50&&!row;step++){
     const result=await request('library/facets',{siteId:site.id,kind:ownerKinds[key],search:id,limit:1,after});
     row=result.items.find(item=>item.id===id);after=result.next;if(after==null)break;
    }
    if(row)ownerNames.set(id,key==='notebookId'&&row.projectTitle?row.projectTitle+' / '+row.title:row.title);
   }catch{}
   if(current===dialog&&selectedCriteria?.[key]===id)showCriteria();
  }
  function showCriteria(){
   const labels={search:'pickerSearch',searchField:'pickerSearchField',filter:'pickerFilter',dateFrom:'pickerFromDate',dateTo:'pickerToDate',dateKnowledge:'pickerDate',recordType:'pickerType',typeLabel:'pickerLabBookType',status:'pickerStatus',tags:'pickerTags',projectId:'pickerProject',notebookId:'pickerBook',sort:'pickerSort',tagMode:'pickerTags'};
   summary.replaceChildren();
   for(const [key,value] of Object.entries(selectedCriteria??{})){
    if(!labels[key]||!value||value==='all'&&key!=='search'||key==='sort'&&value==='default'||Array.isArray(value)&&!value.length)continue;
    let shown=Array.isArray(value)?value.join(', '):String(value);
    if(ownerKinds[key]){
     if(!ownerNames.has(value))void nameOwner(key,value);
     shown=ownerNames.get(value)||t(key==='projectId'?'pickerProjectId':'pickerBookId',{id:value});
    }
    el('dt',summary,t(labels[key]));el('dd',summary,shown);
   }
   summary.hidden=!summary.children.length;
  }
  function fillRule(){
   for(const [key,control] of ruleControls)control.value=selectedCriteria?.[key]??(control.tagName==='SELECT'?control.options[0].value:'');
  }
  function changeRule(){
   const next={...selectedCriteria};
   for(const [key,control] of ruleControls){
    const value=control.value.trim();
    if(value&&!(control.tagName==='SELECT'&&value===control.options[0].value))next[key]=value;else delete next[key];
   }
   selectedCriteria=hasFilter(next)?next:null;
   saved.value='';filterName='';if(saved.options[0])saved.options[0].textContent=t('feedChooseSearch');
   dirty=true;showCriteria();message();
  }
  direct.oninput=changeRule;
  function paint(){
   custom.hidden=template.value()!=='custom';cardBox.hidden=template.value()!=='card';typeGrid.hidden=typeMode.value()==='all';galleryHelp.hidden=galleryBox.hidden=template.value()!=='gallery';layout.group.hidden=template.value()==='gallery';filters.hidden=scope.value()!=='filtered';
   remove.hidden=!selected;remove.disabled=loading||saving;cancelButton.disabled=saving;apply.disabled=loading||saving||(!filters.hidden&&!selectedCriteria);
   nav.hidden=cursors.length<2&&after===null;previous.disabled=cursors.length<2;next.disabled=after===null;
   status.hidden=!status.textContent;
  }
  function message(text=''){status.textContent=text;paint();}
  async function cancel(){if(!saving&&(!dirty||await confirmAction(t('discardConfirm'),{action:'discard'})))close();}
  function fail(error){if(current===dialog){message(error.message||t('failed'));}}
  async function loadSearches(cursor=null,reset=false){
   const epoch=++searchEpoch;
   try{
    const result=await request('library/saved-searches/list',{siteId:site.id,after:cursor??'',query:find.value.trim()});
    if(current!==dialog||epoch!==searchEpoch)return;
    const index=cursors.indexOf(cursor);cursors=reset||index<0&&cursor===null?[cursor]:index<0?[...cursors,cursor]:cursors.slice(0,index+1);
    after=result.next;const previousValue=saved.value;saved.replaceChildren();
    saved.add(new Option(selectedCriteria?(filterName||t('feedCurrentFilter')):t('feedChooseSearch'),'',true,true));
    for(const search of result.items){const option=new Option(search.name,search.id);option.feedCriteria=search.criteria;saved.add(option);}
    if(previousValue&&[...saved.options].some(o=>o.value===previousValue))saved.value=previousValue;
    showCriteria();
    message(!result.items.length&&!selectedCriteria?t('feedNoSearch'):'');
   }catch(error){fail(error);}
  }
  async function choose(id){
   const feed=id?(await request('feed/read',{...pin,feedId:id})).feed:null;
   if(current!==dialog)return;
   searchEpoch++;selected=id;list.value=id;selectedCriteria=hasFilter(feed?.criteria)?feed.criteria:null;filterName='';
   heading.value=feed?.heading??'';scope.set(selectedCriteria?'filtered':'all');template.set(feed?.template??'full');layout.set(feed?.layout??'list');setCardFields(feed?.cardFields);setTypes(feed);setCardSections(feed?.cardSections);setVisitorControls(feed?.visitorControls);setVisitorFields(feed?.visitorFields);
   capacity.hidden=feed?.unavailable!=='capacity';capacity.textContent=capacity.hidden?'':t('feedCapacity');
   size.value=String(feed?.pageSize??12);position.options[0].disabled=!id;position.value=id?'keep':[...position.options].some(o=>o.value===place)?place:'end';
   item.set(feed?.itemHTML);find.value='';cursors=[];after=null;saved.replaceChildren();dirty=false;fillRule();showCriteria();message();
   if(selectedCriteria&&presets.open)await loadSearches(null,true);
  }
  async function write(deleting){
   if(saving||loading||!deleting&&!form.reportValidity()||deleting&&!await confirmAction(t('feedRemoveConfirm'),{action:'remove'}))return;
   const payload={...pin,feedId:selected||null};
   if(!deleting){
    if(scope.value()==='filtered'&&!selectedCriteria){message(t('feedChooseSearch'));return;}
    Object.assign(payload,{heading:heading.value.trim(),criteria:scope.value()==='filtered'?selectedCriteria:{},template:template.value(),layout:template.value()==='gallery'?'grid':layout.value(),pageSize:size.valueAsNumber});
    if(payload.template==='custom')payload.itemHTML=item.forSave();
    if(payload.template==='card')payload.cardFields=cardFields();
    const types=typeState();
    if(types.mode!=='all'&&!types.types.length){message(t('feedChooseType'));typeGrid.querySelector('input')?.focus();return;}
    if(types.mode==='only')payload.include=types.types;else if(types.mode==='except')payload.exclude=types.types;
    if(types.withoutRuns)payload.withoutRuns=true;
    if(payload.template==='gallery')payload.cardSections=cardSections();
    payload.visitorControls=visitorControls();payload.visitorFields=visitorFields();
    if(position.value!=='keep')payload.position=['start','end'].includes(position.value)?position.value:{before:Number(position.value)};
   }
   saving=true;editing.disabled=list.disabled=true;paint();
   const progress=deleting?null:operationProgress({host:body,stageText:t,title:()=>t('feedSave'),compact:true,disableControls:false});
   try{
    const value=await request(deleting?'feed/remove':'feed/save',payload,progress?{onProgress:progress.update}:undefined);
    if(current===dialog){close();refresh(value);}
   }catch(error){fail(error);}finally{progress?.close();saving=false;editing.disabled=list.disabled=false;paint();}
  }
  form.onsubmit=e=>{e.preventDefault();void write(false).catch(fail);};
  // Choosing which list to edit, or searching saved searches, changes nothing yet.
  form.oninput=e=>{if(e.target!==find&&e.target!==list)dirty=true;};form.onchange=paint;
  list.onchange=async()=>{
   if(dirty&&!await confirmAction(t('discardConfirm'),{action:'discard'})){list.value=selected;return;}
   loading=true;editing.disabled=list.disabled=true;paint();try{await choose(list.value);}catch(error){list.value=selected;fail(error);}finally{loading=false;editing.disabled=list.disabled=false;paint();}
  };
  scope.group.onchange=paint;
  presets.ontoggle=()=>{if(presets.open&&!saved.options.length)void loadSearches(null,true);};
  saved.onchange=()=>{const opt=saved.selectedOptions[0];if(opt?.feedCriteria){selectedCriteria=opt.feedCriteria;filterName=opt.textContent;saved.options[0].textContent=filterName;fillRule();}showCriteria();paint();};
  find.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();findButton.click();}};
  dialog.addEventListener('cancel',event=>{event.preventDefault();cancel();});
  dialog.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();event.stopPropagation();if(!saving&&!loading)form.requestSubmit();}});
  dialog.addEventListener('close',()=>{if(current===dialog)current=null;dialog.remove();if(trigger?.isConnected)trigger.focus();},{once:true});
  showSideSheet(dialog);loading=true;editing.disabled=list.disabled=true;paint();
  try{
   const pending=recovery?.siteId===site.id&&recovery.page===page?recovery:null;
   const restore=pending&&await confirmAction(t('feedRestoreDraft'),{action:'restore'});if(pending)recovery=null;
   await loadLabBookTypes();
   await choose(restore?(data.feeds.some(f=>f.id===pending.selected)?pending.selected:''):feedId??'');
   if(restore&&current===dialog){
    heading.value=pending.heading;scope.set(pending.scope);selectedCriteria=pending.criteria;template.set(pending.template);layout.set(pending.layout);setCardFields(pending.cardFields);setTypeState(pending.types);setCardSections(pending.cardSections);setVisitorControls(pending.visitorControls);setVisitorFields(pending.visitorFields);
    size.value=pending.size;item.set(pending.itemHTML,pending.arrangement);dirty=true;fillRule();if(pending.scope==='filtered'&&presets.open)await loadSearches(null,true);
   }
  }catch(error){close();report(error);}finally{loading=false;editing.disabled=list.disabled=false;paint();if(current===dialog)(selected?list:heading).focus();}
 }
 return {open,suspend,clear};
}
