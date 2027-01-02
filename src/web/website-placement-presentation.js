// Occurrence ordinals use the same document order as the saved file service,
// including source-owned links and views that cannot themselves be restyled.
const marker='[data-observanda-source],[data-observanda-link]';
const block='section[data-observanda-source]:not([data-observanda-view])';
const pageSize=24;
import {loadWebsiteCanvas,applyCanvasCSS} from './website-html-document.js';
// Request values for a presentation state; the same shape restores it.
export function presentationValues({format,choice,hidden=[],layout='article',cover='',date=false,interactive=null}){
 return {presentation:format,...(format==='full'?{hidden:[...hidden].sort(),layout}:{choice}),...(format==='card'?{cover:cover||null,date:Boolean(date)}:{}),...(interactive?{interactive:[...interactive]}:{})};
}
// The ordinal of a copy and its current source revision on a page, counted
// like the saved file service counts occurrences.
export function placementRevision(doc,sourceId,ordinal){
 let seen=0;
 for(const node of doc.body.querySelectorAll(marker)){
  if((node.dataset.observandaLink??node.dataset.observandaSource)!==sourceId)continue;
  if(seen++===ordinal)return node.dataset.observandaSourceRevision??null;
 }
 return null;
}
export function presentationBlock(node){
 const section=node?.closest(block);
 return section&&!section.parentElement?.closest(marker+',header,footer,nav,template,[hidden],[data-website-instance],[data-website-region],[data-website-menu],[data-record-id],[data-public-record],[data-website-feed]')&&!section.querySelector(marker+',[data-website-instance]')?section:null;
}
function occurrences(doc,selected){
 const counts=new Map(),rows=[];let initial=0;
 for(const node of doc.body.querySelectorAll(marker)){
  const sourceId=node.dataset.observandaLink??node.dataset.observandaSource,ordinal=counts.get(sourceId)??0;
  counts.set(sourceId,ordinal+1);
  if(presentationBlock(node)!==node)continue;
  if(node.contains(selected))initial=rows.length;
  rows.push({node,sourceId,ordinal,sourceRevision:node.dataset.observandaSourceRevision});
 }
 return {rows,initial};
}
export function websitePlacementPresentation({t,request,refresh,onError,page:frameSource=null,onApplied=null}){
 let current=null;
 function close(){if(current){const {dialog}=current;current=null;dialog.close();}}
 async function revalidate(signal){
  const session=current,pin=session?.pin;if(!pin)return;
  try{
   const value=await request('library/validate',{items:[{id:pin.sourceId,revision:pin.sourceRevision}]},{signal});
   if(current===session&&pin===session.pin&&!value.accepted.includes(pin.sourceId))throw Object.assign(Error(t('changedPageAccess')),{code:'PUBLICATION_PERMISSIONS_CHANGED'});
  }catch(error){if(current===session&&error.name!=='AbortError'){close();throw error;}}
 }
 async function open({site,page,document:doc,selected,trigger}){
  close();
  if(!document.querySelector('link[data-sheet="website-placement-presentation"]')){
   const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/website-placement-presentation.css';sheet.dataset.sheet='website-placement-presentation';document.head.append(sheet);
  }
  const {rows,initial}=occurrences(doc,selected),dialog=document.createElement('dialog');
  dialog.className='website-author-dialog website-presentation';dialog.dataset.websitePresentation='';
  const session={dialog,request:0,selected:initial,data:null};current=session;
  const heading=document.createElement('h2');heading.id='website-presentation-heading';heading.textContent=t('placementTitle');
  dialog.setAttribute('aria-labelledby',heading.id);dialog.append(heading);
  function add(tag,parent=dialog,text){
   const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;
  }
  function button(parent,label,action){
   const node=add('button',parent,label);node.className='button';node.type='button';node.addEventListener('click',action);return node;
  }
  function field(name,attr,parent=dialog){
   // The select is named by its label alone, not also by its chosen option.
   const label=add('label',parent,t(name)),node=add('select',label);node.setAttribute(attr,'');node.setAttribute('aria-label',t(name));return node;
  }
  const context=add('p',dialog,site.name+' · '+page),help=add('p',dialog,t('placementScope'));
  context.className=help.className='muted';
  const entry=field('placementOccurrence','data-presentation-occurrence');
  const navigation=add('div');navigation.className='inline-actions';
  const prev=button(navigation,t('prevPage'),()=>load(Math.max(0,session.selected-pageSize)));
  const next=button(navigation,t('nextPage'),()=>load(Math.min(rows.length-1,session.selected+pageSize)));
  const format=add('fieldset');format.dataset.presentationFormat='';add('legend',format,t('placementFormat'));
  const options=add('div',format);options.className='website-presentation-formats';
  for(const [key,name] of [['full','placementFull'],['card','placementCard'],['section','placementSection']]){
   const tile=add('label',options),radio=add('input',tile);
   radio.type='radio';radio.name='website-entry-presentation';radio.value=key;tile.className='website-presentation-tile';
   add('span',tile,t(name));
  }
  const content=add('div');content.className='website-presentation-content';
  const choice=field('placementContent','data-presentation-choice',content);
  const preview=add('section',content),previewHeading=add('strong',preview,t('pickerPreview')),description=add('p',preview);
  preview.className='website-presentation-preview';previewHeading.id='website-presentation-preview';preview.setAttribute('aria-labelledby',previewHeading.id);
  const pages=add('div',content);pages.className='inline-actions';
  // A full copy can leave out whole parts of the entry and choose a layout.
  const record=add('fieldset');record.dataset.presentationRecord='';add('legend',record,t('placementParts'));
  const partList=add('div',record);partList.className='website-presentation-parts';
  const layout=field('placementLayout','data-presentation-layout',record);
  for(const key of ['article','plain','compact','split'])layout.add(new Option(t('placementLayout_'+key),key));
  // A card can show one of the entry's own photographs and its date.
  const card=add('fieldset');card.dataset.presentationCard='';add('legend',card,t('placementCardDetails'));
  const cover=field('placementCover','data-presentation-cover',card);
  const dateLabel=add('label',card),dateBox=add('input',dateLabel);dateBox.type='checkbox';dateBox.dataset.presentationDate='';add('span',dateLabel,t('placementShowDate'));
  dateLabel.className='website-presentation-check';
  // Each 3D figure shows its picture; visitors open it in 3D only where the author lets them.
  const surfaceSet=add('fieldset');surfaceSet.dataset.presentationSurfaces='';add('legend',surfaceSet,t('placementSurfaces'));
  const surfaceNote=add('p',surfaceSet,t('placementSurfacesNote')),surfaceList=add('div',surfaceSet);surfaceNote.className='muted';surfaceNote.id='website-presentation-surfaces';
  const earlier=button(pages,t('prevPage'),()=>load(session.selected,offsets.at(-2)));
  const more=button(pages,t('nextPage'),()=>load(session.selected,session.data.next));
  // A live preview: the page as this choice would save it, in an isolated
  // frame with the page's own styles. Nothing is saved until Apply.
  const live=add('section');live.className='website-presentation-live';
  const liveHeading=add('h3',live,t('placementLivePreview'));liveHeading.id='website-presentation-live';live.setAttribute('aria-labelledby',liveHeading.id);
  const frame=add('iframe',live);frame.title=t('placementLivePreview');frame.setAttribute('sandbox','allow-same-origin');frame.tabIndex=0;
  const liveStatus=add('p',live);liveStatus.className='muted';liveStatus.setAttribute('aria-live','polite');
  live.hidden=!frameSource;
  let previewTimer=null,previewRequest=0,previewValue=null,frameReady=false;
  function paintPreview(){
   if(!previewValue||!frameReady||!frame.contentDocument)return;
   const {html,css,sourceUrl,display}=previewValue,doc=frame.contentDocument,source=frameSource();
   loadWebsiteCanvas(doc,html,source.css,source.stylesheet);
   for(const [text,url] of [[css.display,display],[css.source,sourceUrl]]){const style=doc.createElement('style');style.dataset.observandaEditor='preview';applyCanvasCSS(style,text,url);doc.head.append(style);}
   const {sourceId,ordinal}=rows[session.selected];let seen=0,target=null;
   for(const node of doc.body.querySelectorAll(marker))if((node.dataset.observandaLink??node.dataset.observandaSource)===sourceId&&seen++===ordinal){target=node;break;}
   target?.scrollIntoView({block:'start'});
  }
  frame.addEventListener('load',()=>{frameReady=true;paintPreview();});
  function schedulePreview(){
   if(!frameSource||!session.data)return;
   clearTimeout(previewTimer);
   const values=chosen();if(!values){liveStatus.textContent=t('placementChooseSection');return;}
   previewTimer=setTimeout(async()=>{
    const version=++previewRequest;liveStatus.textContent=t('placementPreviewLoading');
    try{
     const result=await request('library/presentation-preview',{...pin(),...values});
     if(current!==session||version!==previewRequest)return;
     const source=frameSource();
     previewValue={...result,display:source.url('website-display.css'),sourceUrl:source.url('source-'+rows[session.selected].sourceId+'.css')};
     liveStatus.textContent='';
     if(!frame.getAttribute('src'))frame.src=source.page;else paintPreview();
    }catch(error){if(version===previewRequest)liveStatus.textContent=error.message||t('failed');}
   },250);
  }
  const status=add('p');status.setAttribute('role','status');
  const footer=add('footer');footer.className='inline-actions';
  const cancel=button(footer,t('cancel'),close),apply=button(footer,t('placementApply'),save);
  apply.dataset.presentationApply='';apply.className='button primary';
  let offsets=[],items=[],desired='',formatKey='full',busy=false,saving=false,saved=null,groups=[],hidden=new Set(),layoutKey='article',covers=[],dated=false,coverKey='',showDate=false,surfaces=[],opened=new Set();
  const sameParts=()=>saved&&layoutKey===saved.layout&&[...hidden].sort().join()===saved.hidden.join();
  const sameCard=()=>saved&&coverKey===saved.cover&&showDate===saved.date;
  const openedKeys=()=>surfaces.filter(item=>item.fits&&opened.has(item.id)).map(item=>item.id);
  const sameSurfaces=()=>saved&&openedKeys().join()===(saved.interactive??[]).join();
  function controls(){
   const loaded=!!session.data;entry.disabled=busy||!rows.length;
   format.disabled=busy||!loaded;choice.disabled=busy||!loaded;
   content.hidden=formatKey==='full';preview.hidden=!description.textContent;
   record.hidden=formatKey!=='full'||!groups.length;record.disabled=busy||!loaded;
   card.hidden=formatKey!=='card'||!covers.length&&!dated;card.disabled=busy||!loaded;cover.parentElement.hidden=!covers.length;dateLabel.hidden=!dated;
   surfaceSet.hidden=formatKey==='card'||!surfaces.length;surfaceSet.disabled=busy||!loaded;
   pages.hidden=offsets.length<2&&session.data?.next==null;
   earlier.disabled=busy||offsets.length<2;more.disabled=busy||session.data?.next==null;
   prev.disabled=busy||session.selected<pageSize;next.disabled=busy||Math.floor(session.selected/pageSize)*pageSize+pageSize>=rows.length;
   apply.disabled=busy||!loaded||(formatKey!=='full'&&!desired)||(formatKey===saved?.format&&desired===saved?.choice&&(formatKey!=='full'||sameParts())&&(formatKey!=='card'||sameCard())&&sameSurfaces())||(formatKey==='full'&&groups.length>0&&hidden.size>=groups.length);
   cancel.disabled=saving;
  }
  function showChoices(){
   for(const radio of format.elements)radio.checked=radio.value===formatKey;
   choice.replaceChildren();if(formatKey==='card')choice.add(new Option(t('placementTitleOnly'),'title'));
   for(const item of items){
    if(formatKey==='section'&&!['section','table'].includes(item.kind)||formatKey==='card'&&item.kind==='table')continue;
    const name=item.kind==='table'?t('scienceTable')+' · '+(item.title||item.preview||t('tableViewport')):item.title||t(({body:'pickerBody',outcome:'pickerOutcome',results:'pickerResults',contributors:'pickerContributors',tags:'pickerTags'})[item.key]??'placementContent');
    choice.add(new Option(name,item.key));
   }
   if(desired&&![...choice.options].some(o=>o.value===desired))choice.add(new Option(t('placementCurrent'),desired),0);
   if(!desired&&formatKey!=='full')choice.add(new Option(t('placementChooseSection'),''),0);
   choice.value=desired;description.textContent=items.find(item=>item.key===desired)?.preview??'';
   partList.replaceChildren();
   for(const group of groups){
    const label=add('label',partList),box=add('input',label);box.type='checkbox';box.value=group;box.checked=!hidden.has(group);
    box.dataset.presentationPart=group;add('span',label,t('placementPart_'+group));
    box.onchange=()=>{if(box.checked)hidden.delete(group);else hidden.add(group);controls();schedulePreview();};
   }
   surfaceList.replaceChildren();
   for(const item of surfaces){
    if(!item.fits){add('p',surfaceList,t('placementSurfaceTooLarge',{title:item.title}));continue;}
    const label=add('label',surfaceList),box=add('input',label);label.className='website-presentation-check';box.type='checkbox';box.checked=opened.has(item.id);
    box.dataset.presentationSurface=item.id;box.setAttribute('aria-describedby',surfaceNote.id);add('span',label,t('placementSurfaceOpen',{title:item.title}));
    box.onchange=()=>{if(box.checked)opened.add(item.id);else opened.delete(item.id);controls();};
   }
   layout.value=layoutKey;schedulePreview();
   cover.replaceChildren(new Option(t('placementNoCover'),''),...covers.map(item=>new Option(item.label||t('placementCoverPhoto'),item.key)));
   cover.value=covers.some(item=>item.key===coverKey)?coverKey:'';dateBox.checked=showDate;controls();
  }
  function chosen(){
   if(formatKey!=='full'&&!desired)return null;
   return presentationValues({format:formatKey,choice:desired,hidden:[...hidden].filter(group=>groups.includes(group)),layout:layoutKey,cover:coverKey,date:showDate,interactive:surfaces.length?openedKeys():null});
  }
  function pin(){
   const {sourceId,ordinal,sourceRevision}=rows[session.selected];
   return {siteId:site.id,expectedRevision:site.revision,path:page,sourceId,sourceRevision,ordinal};
  }
  function fail(error){if(current===session){close();onError(error);}}
  async function load(index,offset=0){
   if(!rows[index])return;
   const version=++session.request,reset=!session.data||index!==session.selected;
   session.selected=index;session.pin=pin();busy=true;controls();
   const from=Math.floor(index/pageSize)*pageSize;entry.replaceChildren();
   rows.slice(from,from+pageSize).forEach(({node},i)=>{
    const title=node.querySelector('h1,h2,h3,h4,h5,h6')?.textContent?.trim().slice(0,120)||t('placementOccurrence');
    entry.add(new Option((from+i+1)+'. '+title,String(from+i)));
   });entry.value=String(index);navigation.hidden=rows.length<=pageSize;
   try{
    const result=await request('library/presentation-options',{...pin(),offset,limit:12});
    if(current!==session||version!==session.request)return;
    if(result.revision!==site.revision||result.sourceRevision!==pin().sourceRevision)throw Error(t('changedPageAccess'));
    session.data=result;items=result.items;const found=offsets.indexOf(offset);
    offsets=reset?[offset]:found===-1?[...offsets,offset]:offsets.slice(0,found+1);
    if(reset){
     formatKey=result.presentation;desired=formatKey==='full'||result.unavailable?'':result.choice??(formatKey==='card'?'title':'');
     groups=result.record?.groups??[];hidden=new Set(result.record?.hidden??[]);layoutKey=result.record?.layout??'article';
     covers=result.card?.covers??[];dated=Boolean(result.card?.date);coverKey=result.card?.cover??'';showDate=Boolean(result.card?.showDate);
     surfaces=result.surfaces??[];opened=new Set(result.interactive??[]);
     saved={format:formatKey,choice:desired,hidden:[...hidden].sort(),layout:layoutKey,cover:coverKey,date:showDate,interactive:surfaces.length?openedKeys():null};
    }
    status.textContent=result.unavailable?t('placementUnavailable'):'';status.hidden=!status.textContent;busy=false;showChoices();
   }catch(error){fail(error);}
  }
  async function save(){
   if(apply.disabled)return;busy=saving=true;controls();
   try{
    const values=chosen(),before=presentationValues(saved),{sourceId,ordinal}=rows[session.selected];
    const result=await request('library/present-placement',{...pin(),...values});
    if(current!==session)return;close();refresh(result);
    // The change joins the page's undo history as a presentation step.
    onApplied?.({sourceId,ordinal,before,after:values});
   }catch(error){fail(error);}
  }
  entry.onchange=()=>load(Number(entry.value));
  format.onchange=event=>{formatKey=event.target.value;desired=formatKey===saved?.format?saved.choice:formatKey==='card'?'title':'';showChoices();};
  choice.onchange=()=>{desired=choice.value;showChoices();};
  layout.onchange=()=>{layoutKey=layout.value;controls();schedulePreview();};
  cover.onchange=()=>{coverKey=cover.value;controls();schedulePreview();};
  dateBox.onchange=()=>{showDate=dateBox.checked;controls();schedulePreview();};
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
  dialog.addEventListener('close',()=>{if(current===session)current=null;dialog.remove();if(trigger?.isConnected)trigger.focus();},{once:true});
  document.body.append(dialog);dialog.showModal();
  if(rows.length){await load(initial);if(current===session)entry.focus();}
  else{entry.parentElement.hidden=format.hidden=content.hidden=record.hidden=card.hidden=surfaceSet.hidden=navigation.hidden=apply.hidden=true;status.textContent=t('placementEmpty');cancel.focus();}
 }
 return {open,close,revalidate};
}
