import {pagePopups,popupName,createPopup,clickAction,setClickAction,removePopup,popupCSS} from './website-popups.js';
import {websiteLinkTarget,applyLinkTab} from './website-link-target.js';
import {movableWebsiteLayer} from './website-layer-model.js';
import {isPictureFile} from './website-picture-names.js';
import {websiteOutgoingTools} from './website-forms-embeds.js';

// The selected part's pictures, buttons and links, and the page's pop-up windows, in the
// inspector's Content tab: a picture is replaced by choosing a file (it keeps its place, size
// and look), described, or removed; a button or link is told what a click does (go to an
// address, open or close a pop-up window); a pop-up window is opened in the page to edit it.
const protectedArea='[data-observanda-editor],[data-observanda-source],[data-observanda-part],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region],nav,template';
const galleries='.site-gallery,[data-image-gallery]';
const LIMIT=12;
// Attributes that belong to the picture itself, not to its place and look in the page.
// Screen readers read a name given to these parts; a plain box or text has no name of its own
// (ARIA forbids naming it), so the field is not offered there. Pictures are described by their alt text.
const spokenParts='section,nav,aside,header,footer,article,form,figure,a[href],button,svg,ul,ol,table,dialog,[popover],[role]:not([role="presentation"],[role="none"],[role="generic"])';
// Classes the editor makes for a part's own look and layout are kept, and not shown as the author's.
const editorClass=/^ow-(?:visual|layout|section|token)-/;
const authorClasses=node=>[...node.classList].filter(name=>!editorClass.test(name));
const ownAttributes=new Set(['src','srcset','sizes','width','height','alt','role','aria-label','viewbox','xmlns','loading','decoding','data-observanda-editor-image','data-observanda-editor-srcset','fill','stroke','preserveaspectratio']);

export function websiteElementTools({document,host,t,make,listen,beforeChange,change,addCSS,pictures:store,point,linkContext,pathOf=null,choosePicture=null,openWindow,closeWindow,changed=()=>{}}){
 const panel=make('section');panel.className='website-element-tools';panel.dataset.websiteElementTools='';host.prepend(panel);
 // A form or an embed in the chosen part has its own controls, above the others.
 const outgoing=websiteOutgoingTools({document,t,make,listen,beforeChange,change,addCSS,page:()=>linkContext?.().path??'index.html'});panel.before(outgoing.node);
 let part=null,busy=false;
 const usable=node=>!node.closest(protectedArea);
 // Pictures: images, and drawings that stand for a picture (a placeholder drawn in the page), not small icons.
 let morePictures=false,moreActions=false;
 function picturesIn(node){
  if(!node)return [];
  const found=[...(node.matches('img,svg')?[node]:[]),...node.querySelectorAll('img,svg')].filter(item=>usable(item)&&!item.closest(galleries)&&!item.parentElement?.closest('svg'));
  const all=found.filter(item=>item.localName==='img'||item.getAttribute('role')==='img'||item.hasAttribute('aria-label')||item.getBoundingClientRect().width>=48);morePictures=all.length>LIMIT;
  return all.slice(0,LIMIT);
 }
 // The one picture the page's own Replace picture button stands for: a chosen picture, or a gallery picture.
 function pictureOf(node){
  if(!choosePicture||!node)return null;
  if(node.matches('img,svg'))return usable(node)&&!node.parentElement.closest('svg')?node:null;
  return node.matches('figure')&&node.parentElement.matches(galleries)&&usable(node)?node.querySelector('img'):null;
 }
 function actionsIn(node){
  if(!node)return [];
  // A picture inside a button or link shows what a click on it does.
  const holder=node.matches('img,svg')?node.closest('button,a[href]'):null;
  const all=[...(holder?[holder]:node.matches('button,a[href]')?[node]:[]),...node.querySelectorAll('button,a[href]')].filter(item=>usable(item)&&!(item.localName==='button'&&item.closest('form')));moreActions=all.length>LIMIT;
  return all.slice(0,LIMIT);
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
  if(item.localName==='img'){const label=make('label',t('altText')),input=make('input');input.value=item.alt;input.dataset.elementAlt=String(index);label.append(input);
   const help=make('small',t('altTextHelp'));help.id='website-picture-description-'+index;input.setAttribute('aria-describedby',help.id);fields.append(label,help);
   // A picture in a button or link already does something when it is clicked; elsewhere its author chooses.
   if(!item.closest('a,button,label')){
    const choice=make('label'),box=make('input');choice.className='website-element-choice';box.type='checkbox';box.checked=item.dataset.pictureOpens==='on';box.dataset.elementOpens=String(index);choice.append(box,' '+t('pictureOpens'));fields.append(choice);
   }
  }
  else fields.append(make('p',t('elementPlaceholderHelp')));
  const actions=make('div');actions.className='website-element-actions';
  if(choosePicture)actions.append(button(t(item.localName==='img'?'elementReplacePicture':'elementChoosePicture'),{elementReplace:String(index)}));
  actions.append(button(t('elementRemovePicture'),{elementRemove:String(index)}));
  row.append(preview,actions,fields);return row;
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
  if(current.kind==='link'&&linkContext){
   const target=websiteLinkTarget({make,t,context:linkContext,doc:()=>document,idPrefix:String(index)});target.set(current.href,node.getAttribute('target')==='_blank');
   const apply=button(t('linkApply'),{elementLinkApply:String(index)});targets.set(String(index),target);row.append(target.node,apply);
  }
  const actions=make('div');actions.className='website-element-actions';
  if(current.kind==='open'){const shown=document.getElementById(current.target)?.matches(':popover-open');actions.append(button(t(shown?'popupCloseBar':'popupOpenBar'),{[shown?'popupClose':'popupOpen']:current.target}));}
  actions.append(button(t('elementNewPopup'),{elementNewPopup:String(index)}));
  row.append(actions);return row;
 }
 const targets=new Map();
 function render(){
  panel.replaceChildren();targets.clear();
  const pictures=picturesIn(part),actions=actionsIn(part),popups=pagePopups(document),window=part?.closest('[popover][id]');
  // The windows of the page are listed until a part is chosen; then the panel is about that part, and about the window it is in.
  const listed=part?popups.filter(popup=>popup===window):popups;
  // A part that can carry a link name always shows the panel, whatever else it holds.
  const nameable=Boolean(part&&usable(part)&&part!==document.body&&!part.matches('main'));
  panel.hidden=!pictures.length&&!actions.length&&!listed.length&&!nameable;if(panel.hidden)return;
  if(pictures.length){
   panel.append(make('h3',t('elementPictures')));
   const list=make('ol');list.className='website-element-list';pictures.forEach((item,index)=>list.append(pictureRow(item,index)));panel.append(list);
   if(morePictures)panel.append(make('p',t('elementMore',{count:LIMIT})));
   if(busy){const status=make('p',t('galleryAdding'));status.setAttribute('role','status');panel.append(status);}
  }
  // A recording's file, captions and transcript are changed in its own panel, opened from here.
  if(part&&usable(part)&&(part.matches('audio,video')||part.querySelector('audio,video'))){
   const open=button(t('recordingChange'),{action:'website-files-media'});panel.append(make('h3',t('recordings')),open);
  }
  if(actions.length){
   panel.append(make('h3',t('elementActions')));
   const list=make('ol');list.className='website-element-list';actions.forEach((node,index)=>list.append(actionRow(node,index,popups)));panel.append(list);
   if(moreActions)panel.append(make('p',t('elementMore',{count:LIMIT})));
  }
  const path=part&&pathOf?pathOf(part):null;
  if(path!==null&&movableWebsiteLayer(part)){
   const row=make('div');row.className='website-element-actions website-element-part';
   const copy=make('button',t('partDuplicate')),drop=make('button',t('partDelete'));
   for(const [node,action] of [[copy,'duplicate'],[drop,'remove']]){node.type='button';node.className='button';node.dataset.action='website-files-'+action;node.dataset.path=path;}
   row.append(copy,drop);panel.append(make('h3',t('partActions')),row);
  }
  // The selected part's link name, which links on this and other pages go to.
  if(part&&usable(part)&&part!==document.body&&!part.matches('main')){
   panel.append(make('h3',t('anchorHeading')));
   const label=make('label',t('anchorName')),input=make('input');input.value=part.id;input.dataset.elementAnchor='';input.spellcheck=false;input.setAttribute('aria-label',t('anchorName'));input.placeholder=t('anchorPlaceholder');label.append(input);
   const note=make('small',part.id?t('anchorAddress',{address:'#'+part.id}):t('anchorHelp'));label.append(note);panel.append(label);
   // What a screen reader says for the part, where a name is read.
   if(part.matches(spokenParts)&&part.localName!=='img'){
    panel.append(make('h3',t('partSpokenHeading')));
    const spoken=make('label',t('partSpokenName')),field=make('input');field.value=part.getAttribute('aria-label')??'';field.dataset.elementSpoken='';field.maxLength=160;field.setAttribute('aria-label',t('partSpokenName'));
    spoken.append(field,make('small',t('partSpokenHelp')));panel.append(spoken);
   }
   // The classes that connect the part to rules in the website's stylesheet.
   panel.append(make('h3',t('partClassesHeading')));
   const classes=make('label',t('partClasses')),list=make('input');list.value=authorClasses(part).join(' ');list.dataset.elementClasses='';list.spellcheck=false;list.autocapitalize='none';list.setAttribute('aria-label',t('partClasses'));list.placeholder=t('partClassesPlaceholder');
   classes.append(list,make('small',t('partClassesHelp')));panel.append(classes);
  }
  if(listed.length){
   panel.append(make('h3',t(part?'popupThis':'popupsOnPage')));
   const list=make('ul');list.className='website-element-list';
   for(const popup of listed){
    const row=make('li');row.className='website-element-popup';const open=popup.matches(':popover-open');
    row.append(make('span',popupName(popup)),open?button(t('popupCloseBar'),{popupClose:popup.id}):button(t('popupOpenBar'),{popupOpen:popup.id}));if(!part)row.append(button(t('popupDelete'),{popupDelete:popup.id}));
    list.append(row);
   }
   panel.append(list);
  }
 }
 const pictureAt=control=>picturesIn(part)[Number(control.dataset.elementReplace??control.dataset.elementRemove??control.dataset.elementAlt??control.dataset.elementOpens)];
 // A card and the pop-up window it opens usually show one picture twice. A picture there is the same one when it
 // shows the same file, the same drawn placeholder (same name), or has the same description; choosing a picture for one puts it in the other.
 const pictureKey=node=>node.localName==='img'?'img '+node.getAttribute('src'):'svg '+(node.getAttribute('aria-label')||node.outerHTML);
 function twinsOf(item){
  const places=[],popup=item.closest('[popover]');
  if(popup?.id)places.push(...document.querySelectorAll('[popovertarget="'+CSS.escape(popup.id)+'"]'));
  else{
   const opener=item.closest('[popovertarget]')??part?.closest('[popovertarget]')??part?.querySelector('[popovertarget]:not([popovertargetaction="hide"])');
   const target=opener&&document.getElementById(opener.getAttribute('popovertarget'));if(target?.matches('[popover]'))places.push(target);
  }
  const key=pictureKey(item);
  return places.flatMap(place=>[...place.querySelectorAll('img,svg')]).filter(node=>node!==item&&!node.parentElement.closest('svg')&&(pictureKey(node)===key||node.localName==='img'&&item.localName==='img'&&Boolean(item.alt.trim())&&node.alt===item.alt));
 }
 // The new picture takes a place's own look (classes, identity, section marks) and keeps its description.
 function placeLike(target,picture){
  const image=document.createElement('img');
  for(const {name,value} of [...picture.attributes])if(ownAttributes.has(name.toLowerCase()))image.setAttribute(name,value);
  for(const {name,value} of [...target.attributes])if(!ownAttributes.has(name.toLowerCase()))image.setAttribute(name,value);
  image.alt=target.localName==='img'?target.alt:picture.alt;
  target.replaceWith(image);return image;
 }
 // A drawing has no size of its own that matters: in another picture's place it is as wide as that picture was.
 function keepWidth(image,name,item){
  const width=Math.round(item.offsetWidth||item.getBoundingClientRect().width);if(!name?.endsWith('.svg')||!width)return;
  const ratio=image.width&&image.height?image.height/image.width:null;image.width=width;if(ratio)image.height=Math.max(1,Math.round(width*ratio));else image.removeAttribute('height');
 }
 // The chosen site picture takes the old one's place and look, like a new file does.
 function useSitePicture(item,{name,sizes}){
  const image=document.createElement('img'),page=linkContext?.().path??'index.html',up='../'.repeat(page.split('/').length-1);
  for(const {name:attribute,value} of [...item.attributes])if(!ownAttributes.has(attribute.toLowerCase()))image.setAttribute(attribute,value);
  image.setAttribute('src',up+name);image.alt=item.localName==='img'?item.alt:'';image.loading='lazy';
  if(sizes){image.setAttribute('srcset',sizes.map(size=>up+size.name+' '+size.width+'w').join(', '));image.setAttribute('sizes','auto, 100vw');}
  keepWidth(image,name,item);
  const twins=twinsOf(item);
  beforeChange();item.replaceWith(image);for(const twin of twins)placeLike(twin,image);replaced(item,image);
 }
 const actionAt=control=>actionsIn(part)[Number(control.dataset.elementClick??control.dataset.elementLinkApply??control.dataset.elementNewPopup)];
 // A link name starts with a letter, holds letters, digits, - and _, and is used by one part of the page only.
 function anchorProblem(value,node){if(!value)return '';if(!/^[A-Za-z][\w-]{0,63}$/.test(value))return t('anchorInvalid');const other=document.getElementById(value);return other&&other!==node?t('anchorTaken'):'';}
 // A gallery picture's link opens the picture itself, so it follows the new one.
 function followLink(image){
  const link=image.closest('a[data-gallery-image]');if(!link)return;
  const src=image.dataset.observandaEditorImage??image.getAttribute('src');
  if(link.hasAttribute('href'))link.setAttribute('href',src);else link.dataset.galleryHref=src;
 }
 async function replacePicture(node){
  const item=pictureOf(node)??(node?.matches?.('img,svg')&&usable(node)?node:null);if(!item||!choosePicture||busy)return;
  const chosen=await choosePicture();if(!chosen||!item.isConnected)return;
  if(chosen.file)await replace(item,chosen.file);else useSitePicture(item,chosen);
 }
 // After a picture takes another's place it is the chosen part, as the old one was.
 function replaced(item,image){if(part===item)part=image;followLink(image);change();render();changed(image,item);panel.querySelector('[data-element-alt]')?.focus();}
 async function replace(item,file){
  if(!isPictureFile(file)||busy)return;
  busy=true;render();
  try{
   const [figure]=await store.add(item.ownerDocument,[file]),image=figure?.querySelector('img');if(!image||!item.isConnected)return;
   // The new picture takes the old one's place and look: its classes, identity and section marks.
   for(const {name,value} of [...item.attributes])if(!ownAttributes.has(name.toLowerCase()))image.setAttribute(name,value);
   image.alt=item.localName==='img'?item.alt:'';keepWidth(image,image.dataset.observandaEditorImage,item);
   const twins=twinsOf(item);
   beforeChange();item.replaceWith(image);for(const twin of twins)placeLike(twin,image);busy=false;replaced(item,image);
  }finally{if(busy){busy=false;render();}}
 }
 function showPopup(id,show){
  const popup=document.getElementById(id);if(!popup)return;
  // The opened window is chosen, as when it is opened from the page, so its parts can be edited at once.
  if(show)openWindow(popup);else closeWindow(popup);
 }
 function newPopup(){addCSS(popupCSS);const popup=createPopup(document,t);return popup;}
 listen(panel,'change',event=>{
  const control=event.target;
  if(control.matches('[data-element-opens]')){
   const item=pictureAt(control);if(!item)return;beforeChange();
   if(control.checked)item.dataset.pictureOpens='on';else item.removeAttribute('data-picture-opens');change();return;
  }
  if(control.matches('[data-element-click]')){
   const node=actionAt(control);if(!node)return;const [kind,target]=control.value.split(':');
   beforeChange();setClickAction(node,kind==='link'?{kind,href:node.getAttribute('href')??'#'}:{kind,target});change();render();
   panel.querySelector('[data-element-click="'+control.dataset.elementClick+'"]')?.focus();return;
  }
  if(control.matches('[data-element-spoken]')){
   const value=control.value.trim();if(value===(part.getAttribute('aria-label')??''))return;
   beforeChange();if(value)part.setAttribute('aria-label',value);else part.removeAttribute('aria-label');change();render();panel.querySelector('[data-element-spoken]')?.focus();return;
  }
  if(control.matches('[data-element-classes]')){
   const names=[...new Set(control.value.trim().split(/\s+/).filter(Boolean))];
   const problem=names.length>20?t('partClassesMany'):names.some(name=>!/^-?[_a-zA-Z][\w-]{0,63}$/.test(name)||editorClass.test(name))?t('partClassesInvalid'):'';
   control.setCustomValidity(problem);if(problem){control.reportValidity();return;}
   if(names.join(' ')===authorClasses(part).join(' '))return;
   const kept=[...part.classList].filter(name=>editorClass.test(name));
   beforeChange();part.className=[...names,...kept].join(' ');if(!part.className)part.removeAttribute('class');change();render();panel.querySelector('[data-element-classes]')?.focus();return;
  }
  if(control.matches('[data-element-anchor]')){
   const value=control.value.trim(),problem=anchorProblem(value,part);control.setCustomValidity(problem);if(problem){control.reportValidity();return;}
   if(value===part.id)return;
   // Links to the old name, on this page, follow the new one.
   const old=part.id;beforeChange();if(value)part.id=value;else part.removeAttribute('id');
   if(old)for(const link of document.querySelectorAll('a[href="#'+CSS.escape(old)+'"]'))link.setAttribute('href',value?'#'+value:'#');
   change();render();panel.querySelector('[data-element-anchor]')?.focus();return;
  }
 });
 let typing=null;
 listen(panel,'input',event=>{
  const control=event.target;if(!control.matches('[data-element-alt]'))return;
  const item=pictureAt(control);if(!item)return;if(typing!==control){beforeChange();typing=control;}
  // The same picture in the card's pop-up window (or the card a window belongs to) is described alike.
  for(const node of [item,...twinsOf(item)])if(node.localName==='img')node.alt=control.value;change();
 });
 listen(panel,'focusout',event=>{if(event.target===typing)typing=null;});
 listen(panel,'click',event=>{
  const control=event.target.closest('button');if(!control)return;const data=control.dataset;
  if(data.elementLinkApply!==undefined){
   const node=actionAt(control),target=targets.get(data.elementLinkApply);if(!node||!target)return;const value=target.get();if(!value)return;
   beforeChange();const link=setClickAction(node,{kind:'link',href:value.href});applyLinkTab(link,value.blank);change();render();return;
  }
  if(data.elementReplace!==undefined){const item=pictureAt(control);if(item)void replacePicture(item);return;}
  if(data.elementRemove!==undefined){
   const item=pictureAt(control);if(!item)return;const figure=item.closest('figure');
   // A picture that was all a figure showed takes the figure, and its caption, with it.
   const media=figure?[...figure.querySelectorAll('img,svg,video,audio,picture,table,math,canvas')].filter(node=>!node.parentElement?.closest('svg')):[];
   const only=Boolean(figure)&&usable(figure)&&media.every(node=>node===item||item.contains(node));
   beforeChange();if(only)figure.remove();else item.remove();change();render();return;
  }
  if(data.popupOpen!==undefined){showPopup(data.popupOpen,true);return;}
  if(data.popupClose!==undefined){showPopup(data.popupClose,false);return;}
  if(data.popupDelete!==undefined){const popup=document.getElementById(data.popupDelete);if(!popup)return;beforeChange();removePopup(popup);change();render();return;}
  if(data.elementNewPopup!==undefined){
   const node=actionAt(control);if(!node)return;beforeChange();const popup=newPopup();setClickAction(node,{kind:'open',target:popup.id});change();showPopup(popup.id,true);
  }
 });
 // A pop-up opened or closed in the page (by Escape or a click outside it) updates its button here.
 listen(document,'toggle',event=>{if(event.target?.hasAttribute?.('popover'))render();},{capture:true});
 return {select(node){part=node;render();outgoing.select(node);},pictureOf,replacePicture:node=>void replacePicture(node)};
}
