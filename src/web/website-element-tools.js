import {pagePopups,popupName,createPopup,clickAction,setClickAction,removePopup,openPopup,closePopup,popupCSS} from './website-popups.js';

// The selected part's pictures, buttons and links, and the page's pop-up windows, in the
// inspector's Content tab: a picture is replaced by choosing a file (it keeps its place, size
// and look), described, or removed; a button or link is told what a click does (go to an
// address, open or close a pop-up window); a pop-up window is opened in the page to edit it.
const protectedArea='[data-observanda-editor],[data-observanda-source],[data-observanda-part],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region],nav,template';
const galleries='.site-gallery,[data-image-gallery]';
const pictureTypes='image/png,image/jpeg,image/webp,image/gif,image/avif';
const LIMIT=12;
// Attributes that belong to the picture itself, not to its place and look in the page.
const ownAttributes=new Set(['src','srcset','sizes','width','height','alt','role','aria-label','viewbox','xmlns','loading','decoding','data-observanda-editor-image','data-observanda-editor-srcset','fill','stroke','preserveaspectratio']);

export function websiteElementTools({document,host,t,make,listen,beforeChange,change,addCSS,pictures:store,point}){
 const panel=make('section');panel.className='website-element-tools';panel.dataset.websiteElementTools='';host.prepend(panel);
 let part=null,busy=false;
 const usable=node=>!node.closest(protectedArea);
 // Pictures: images, and drawings that stand for a picture (a placeholder drawn in the page), not small icons.
 function picturesIn(node){
  if(!node)return [];
  const found=[...(node.matches('img,svg')?[node]:[]),...node.querySelectorAll('img,svg')].filter(item=>usable(item)&&!item.closest(galleries)&&!item.parentElement?.closest('svg'));
  return found.filter(item=>item.localName==='img'||item.getAttribute('role')==='img'||item.hasAttribute('aria-label')||item.getBoundingClientRect().width>=48).slice(0,LIMIT);
 }
 function actionsIn(node){
  if(!node)return [];
  return [...(node.matches('button,a[href]')?[node]:[]),...node.querySelectorAll('button,a[href]')].filter(usable).slice(0,LIMIT);
 }
 // A button or link is named by its own words, not by the text inside a drawing it holds.
 function nameOf(node){
  const copy=node.cloneNode(true);for(const drawing of copy.querySelectorAll('svg'))drawing.remove();
  return (copy.textContent.trim().replace(/\s+/g,' ')||node.getAttribute('aria-label')||node.querySelector('img[alt]')?.alt||t('elementUnnamed')).slice(0,60);
 }
 function button(text,data){const node=make('button',text);node.type='button';node.className='button';Object.assign(node.dataset,data);return node;}
 function pictureRow(item,index){
  const row=make('li');row.className='website-element-picture';row.dataset.elementPicture=String(index);
  const preview=item.localName==='img'?make('img'):make('span',t('elementDrawnPlaceholder'));
  if(item.localName==='img'){preview.alt='';preview.src=item.currentSrc||item.src;}preview.className='website-element-preview';
  const fields=make('div');fields.className='website-element-fields';
  if(item.localName==='img'){const label=make('label',t('altText')),input=make('input');input.value=item.alt;input.dataset.elementAlt=String(index);label.append(input);fields.append(label);}
  else fields.append(make('p',t('elementPlaceholderHelp')));
  const choose=make('label',item.localName==='img'?t('elementReplacePicture'):t('elementChoosePicture'));choose.className='button website-element-choose';
  const input=make('input');input.type='file';input.accept=pictureTypes;input.dataset.elementReplace=String(index);choose.append(input);
  const actions=make('div');actions.className='website-element-actions';actions.append(choose,button(t('elementRemovePicture'),{elementRemove:String(index)}));
  fields.append(actions);row.append(preview,fields);return row;
 }
 function actionRow(node,index,popups){
  const row=make('li');row.className='website-element-action';row.dataset.elementAction=String(index);
  const current=clickAction(node),caption=t('elementClickFor',{name:nameOf(node)}),label=make('label',caption),select=make('select');select.dataset.elementClick=String(index);select.setAttribute('aria-label',caption);
  const option=(value,text)=>{const item=make('option',text);item.value=value;item.selected=value===(current.kind==='link'?'link':current.kind==='none'?'none':current.kind+':'+current.target);select.append(item);};
  option('link',t('elementClickLink'));
  for(const popup of popups)option('open:'+popup.id,t('elementClickOpen',{name:popupName(popup)}));
  const inside=node.closest('[popover][id]');if(inside)option('close:'+inside.id,t('elementClickClose',{name:popupName(inside)}));
  option('none',t('elementClickNone'));
  label.append(select);row.append(label);
  if(current.kind==='link'){const address=make('label',t('elementAddress')),input=make('input');input.value=current.href;input.dataset.elementHref=String(index);address.append(input);row.append(address);}
  const actions=make('div');actions.className='website-element-actions';
  if(current.kind==='open')actions.append(button(t('popupEdit'),{popupOpen:current.target}));
  actions.append(button(t('elementNewPopup'),{elementNewPopup:String(index)}));
  row.append(actions);return row;
 }
 function render(){
  panel.replaceChildren();
  const pictures=picturesIn(part),actions=actionsIn(part),popups=pagePopups(document);
  panel.hidden=!pictures.length&&!actions.length&&!popups.length;if(panel.hidden)return;
  if(pictures.length){
   panel.append(make('h3',t('elementPictures')));
   const list=make('ol');list.className='website-element-list';pictures.forEach((item,index)=>list.append(pictureRow(item,index)));panel.append(list);
   if(busy){const status=make('p',t('galleryAdding'));status.setAttribute('role','status');panel.append(status);}
  }
  if(actions.length){
   panel.append(make('h3',t('elementActions')));
   const list=make('ol');list.className='website-element-list';actions.forEach((node,index)=>list.append(actionRow(node,index,popups)));panel.append(list);
  }
  // Every pop-up window of the page, so one that no button opens yet is still found.
  panel.append(make('h3',t('popupsOnPage')));
  if(!popups.length)panel.append(make('p',t('popupsNone')));
  else{
   const list=make('ul');list.className='website-element-list';
   for(const popup of popups){
    const row=make('li');row.className='website-element-popup';const open=popup.matches(':popover-open');
    row.append(make('span',popupName(popup)),open?button(t('popupCloseEditing'),{popupClose:popup.id}):button(t('popupEdit'),{popupOpen:popup.id}),button(t('popupDelete'),{popupDelete:popup.id}));
    list.append(row);
   }
   panel.append(list);
  }
  panel.append(button(t('popupNew'),{popupNew:''}));
 }
 const pictureAt=control=>picturesIn(part)[Number(control.dataset.elementReplace??control.dataset.elementRemove??control.dataset.elementAlt)];
 const actionAt=control=>actionsIn(part)[Number(control.dataset.elementClick??control.dataset.elementHref??control.dataset.elementNewPopup)];
 async function replace(item,file){
  if(!file||!pictureTypes.split(',').includes(file.type)||busy)return;
  busy=true;render();
  try{
   const [figure]=await store.add(item.ownerDocument,[file]),image=figure?.querySelector('img');if(!image||!item.isConnected)return;
   // The new picture takes the old one's place and look: its classes, identity and section marks.
   for(const {name,value} of [...item.attributes])if(!ownAttributes.has(name.toLowerCase()))image.setAttribute(name,value);
   image.alt=item.localName==='img'?item.alt:'';
   beforeChange();item.replaceWith(image);change();
  }finally{busy=false;render();panel.querySelector('[data-element-alt]')?.focus();}
 }
 function showPopup(id,show){
  const popup=document.getElementById(id);if(!popup)return;
  if(show){openPopup(popup);point(popup);}else closePopup(popup);
  render();
 }
 function newPopup(){addCSS(popupCSS);const popup=createPopup(document,t);return popup;}
 listen(panel,'change',event=>{
  const control=event.target;
  if(control.matches('[data-element-replace]')){const item=pictureAt(control),file=control.files[0];control.value='';if(item)void replace(item,file);return;}
  if(control.matches('[data-element-click]')){
   const node=actionAt(control);if(!node)return;const [kind,target]=control.value.split(':');
   beforeChange();setClickAction(node,kind==='link'?{kind,href:node.getAttribute('href')??'#'}:{kind,target});change();render();
   panel.querySelector('[data-element-click="'+control.dataset.elementClick+'"]')?.focus();return;
  }
  if(control.matches('[data-element-href]')){const node=actionAt(control);if(!node)return;beforeChange();node.setAttribute('href',control.value.trim()||'#');change();return;}
 });
 let typing=null;
 listen(panel,'input',event=>{
  const control=event.target;if(!control.matches('[data-element-alt]'))return;
  const item=pictureAt(control);if(!item)return;if(typing!==control){beforeChange();typing=control;}item.alt=control.value;change();
 });
 listen(panel,'focusout',event=>{if(event.target===typing)typing=null;});
 listen(panel,'click',event=>{
  const control=event.target.closest('button');if(!control)return;const data=control.dataset;
  if(data.elementRemove!==undefined){const item=pictureAt(control);if(!item)return;beforeChange();item.remove();change();render();return;}
  if(data.popupOpen!==undefined){showPopup(data.popupOpen,true);return;}
  if(data.popupClose!==undefined){showPopup(data.popupClose,false);return;}
  if(data.popupDelete!==undefined){const popup=document.getElementById(data.popupDelete);if(!popup)return;beforeChange();removePopup(popup);change();render();return;}
  if(data.popupNew!==undefined){beforeChange();const popup=newPopup();change();showPopup(popup.id,true);return;}
  if(data.elementNewPopup!==undefined){
   const node=actionAt(control);if(!node)return;beforeChange();const popup=newPopup();setClickAction(node,{kind:'open',target:popup.id});change();showPopup(popup.id,true);
  }
 });
 // A pop-up opened or closed in the page (by Escape or a click outside it) updates its button here.
 listen(document,'toggle',event=>{if(event.target?.hasAttribute?.('popover'))render();},{capture:true});
 return {select(node){part=node;render();}};
}
