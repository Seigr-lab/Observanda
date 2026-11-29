import {galleryLookFields,galleryPresetOf,galleryPresets,readGalleryLook,applyGalleryLook,readGalleryColumns,applyGalleryColumns,galleryLookCSS} from './website-gallery-look.js';
import {galleryGridCSS} from './website-gallery-grid.js';
import {imageFrameControls,readImageFrame,applyImageFrame,changeImageFrame,imageFrameCSS,previewImageFrame} from './website-image-frame.js';
import {publicationText} from './publication-messages.js';

// Everything about an image gallery is edited in one place, the Content tab of Edit
// section: its style and look, columns, picture size, what a click on a picture does,
// how the viewer shows the pictures, and the pictures themselves (add, remove, order,
// describe, caption, frame). Every change is made in the page being edited, so the page
// follows at once without reloading.
const galleries='.site-gallery,[data-image-gallery]';
const managed='[data-observanda-source],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region]';
const pictureTypes='image/png,image/jpeg,image/webp,image/gif,image/avif';
export const galleryClickChoices=['viewer','picture','none'];
export const galleryViewerChoices=['steps','slideshow'];
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// The gallery a selected part stands for: the gallery itself, the one it sits in, or the
// only one inside it. Galleries kept up to date from lab books have their own chooser.
export function selectedGallery(node){
 if(!node)return null;
 const inside=node.closest(galleries),found=inside??(node.querySelectorAll(galleries).length===1?node.querySelector(galleries):null);
 return found&&!found.closest(managed)&&!found.querySelector(managed)?found:null;
}
const labBookGallery=node=>node?.closest('[data-website-source-gallery]')??(node?.querySelectorAll('[data-website-source-gallery]').length===1?node.querySelector('[data-website-source-gallery]'):null);
export const readGalleryClick=gallery=>galleryClickChoices.includes(gallery.dataset.galleryClick)?gallery.dataset.galleryClick:'viewer';
export const readGalleryViewer=gallery=>galleryViewerChoices.includes(gallery.dataset.galleryViewer)?gallery.dataset.galleryViewer:'steps';
const pictures=gallery=>[...gallery.children].filter(node=>node.matches('figure')&&node.querySelector('img'));

// A click opens the viewer (the default), the picture on its own, or nothing: then the
// pictures are no longer links, and their addresses are kept to make them links again.
export function applyGalleryClick(gallery,value){
 if(!galleryClickChoices.includes(value))return;
 if(value==='viewer')delete gallery.dataset.galleryClick;else gallery.dataset.galleryClick=value;
 for(const link of gallery.querySelectorAll('a[data-gallery-image]')){
  if(link.closest(galleries)!==gallery)continue;
  if(value==='none'){
   if(link.hasAttribute('href')){link.dataset.galleryHref=link.getAttribute('href');link.removeAttribute('href');}
   link.removeAttribute('aria-haspopup');
  }else{
   if(!link.hasAttribute('href')){const href=link.dataset.galleryHref??link.querySelector('img')?.dataset.observandaEditorImage??link.querySelector('img')?.getAttribute('src');if(href)link.setAttribute('href',href);}
   delete link.dataset.galleryHref;
   if(value==='viewer')link.setAttribute('aria-haspopup','dialog');else link.removeAttribute('aria-haspopup');
  }
 }
}
export function applyGalleryViewer(gallery,value){
 if(!galleryViewerChoices.includes(value))return;
 if(value==='steps')delete gallery.dataset.galleryViewer;
 else{gallery.dataset.galleryViewer=value;gallery.dataset.play??=publicationText('galleryPlay');gallery.dataset.pause??=publicationText('galleryPause');}
}

// pictures: {add(document,files) → figures, prepare(document,gallery)} from the gallery tool,
// which keeps new pictures' copies with the site until it is saved.
export function websiteGallerySettings({host,t,make,listen,beforeChange,change,addCSS,pictures:store}){
 const section=make('section');section.className='website-gallery-settings';section.hidden=true;section.dataset.websiteGallerySettings='';
 host.prepend(section);
 let gallery=null,source=null,dragged=null,busy=false;
 const fields=galleryLookFields(t);
 const ensureRules=()=>{addCSS(galleryGridCSS.trim());addCSS(galleryLookCSS.trim());addCSS(imageFrameCSS.trim());};
 function select(label,name,options,value,help=''){
  const wrap=make('label',label),control=make('select');control.dataset.gallerySetting=name;control.setAttribute('aria-label',label);
  for(const [key,text] of options){const option=make('option',text);option.value=key;option.selected=key===value;control.append(option);}
  wrap.append(control);if(help){const note=make('small',help);wrap.append(note);}
  return wrap;
 }
 function button(text,action,extra={}){const node=make('button',text);node.type='button';node.className='button';node.dataset.galleryPicture=action;Object.assign(node.dataset,extra);return node;}
 function pictureRow(figure,index,count){
  const image=figure.querySelector('img'),link=image.closest('a'),decorative=image.getAttribute('role')==='presentation';
  const row=make('li');row.className='website-gallery-picture';row.dataset.pictureIndex=String(index);row.draggable=true;
  const thumb=make('img');thumb.alt='';thumb.src=image.currentSrc||image.src;previewImageFrame(thumb,readImageFrame(image.className));
  const purpose=select(t('accessPurpose'),'purpose',[['informative',t('accessInformative')],['decorative',t('websiteReviewDecorative')]],decorative?'decorative':'informative');
  const fieldsBox=make('div');fieldsBox.className='website-gallery-picture-fields';fieldsBox.append(purpose);
  const text=(label,name,value)=>{const wrap=make('label',label),input=make('input');input.value=value;input.dataset.pictureField=name;wrap.append(input);return wrap;};
  if(decorative){if(link)fieldsBox.append(text(t('websiteReviewLinkName'),'linkName',link.getAttribute('aria-label')??''));}
  else fieldsBox.append(text(t('altText'),'alt',image.alt));
  fieldsBox.append(text(t('caption'),'caption',figure.querySelector('figcaption')?.textContent??''));
  const frame=make('div');frame.innerHTML=imageFrameControls(readImageFrame(image.className),t,escape);fieldsBox.append(frame);
  const actions=make('div');actions.className='website-gallery-picture-actions';
  const up=button(t('up'),'up'),down=button(t('down'),'down'),remove=button(t('remove'),'remove');up.disabled=index===0;down.disabled=index===count-1;
  actions.append(up,down,remove);
  row.append(thumb,fieldsBox,actions);return row;
 }
 function paint(){
  section.replaceChildren();section.hidden=!gallery&&!source;
  if(source){
   section.append(make('h3',t('gallerySettings')),make('p',t('galleryFromLabBooks')));
   const change=make('button',t('galleryChooseFigures'));change.type='button';change.className='button';change.dataset.action='website-files-figures-edit';change.dataset.gallery=source.dataset.websiteSourceGallery;section.append(change);
   return;
  }
  if(!gallery)return;
  const look=readGalleryLook(gallery.className),preset=galleryPresetOf(look),click=readGalleryClick(gallery);
  section.append(make('h3',t('gallerySettings')));
  section.append(select(fields.preset.label,'preset',[...(preset?[]:[['',fields.preset.custom]]),...fields.preset.options],preset??''));
  section.append(select(fields.columns.label,'columns',fields.columns.options,readGalleryColumns(gallery.className)));
  const size=fields.parts.find(field=>field.part==='size');section.append(select(size.label,'size',size.options,look.size));
  section.append(select(t('galleryClick'),'click',galleryClickChoices.map(key=>[key,t('galleryClick_'+key)]),click));
  const viewer=select(t('galleryViewer'),'viewer',galleryViewerChoices.map(key=>[key,t('galleryViewer_'+key)]),readGalleryViewer(gallery),click==='viewer'?'':t('galleryViewerUnused'));
  viewer.querySelector('select').disabled=click!=='viewer';section.append(viewer);
  const more=make('details'),summary=make('summary',t('galleryLookAdjust'));more.append(summary);more.open=!preset;
  for(const field of fields.parts)if(field.part!=='size')more.append(select(field.label,field.part,field.options,look[field.part]));
  section.append(more);
  // The pictures: added from files, then described, captioned, framed, ordered or removed.
  const items=pictures(gallery),heading=make('h3',t('galleryPictures',{count:items.length}));heading.dataset.galleryPicturesHeading='';section.append(heading);
  const drop=make('label',t('addImages'));drop.className='website-gallery-drop';const input=make('input');input.type='file';input.multiple=true;input.accept=pictureTypes;input.dataset.galleryAdd='';drop.append(input);
  if(busy){const status=make('p',t('galleryAdding'));status.setAttribute('role','status');section.append(status);}
  section.append(drop);
  if(!items.length){section.append(make('p',t('galleryNoPictures')));return;}
  const list=make('ol');list.className='website-gallery-pictures';items.forEach((figure,index)=>list.append(pictureRow(figure,index,items.length)));section.append(list);
 }
 function at(control){const row=control.closest('[data-picture-index]');return row?pictures(gallery)[Number(row.dataset.pictureIndex)]:null;}
 // After a change the list is drawn again; the control that was used keeps the focus.
 function repaint(focus){const open=section.querySelector('details')?.open;paint();const details=section.querySelector('details');if(details&&open)details.open=true;if(focus)section.querySelector(focus)?.focus();}
 async function addPictures(files){
  const chosen=[...files].filter(file=>pictureTypes.split(',').includes(file.type));if(!chosen.length||!gallery?.isConnected||busy)return;
  const target=gallery;busy=true;repaint();
  try{
   const figures=await store.add(target.ownerDocument,chosen);if(!target.isConnected)return;
   beforeChange();target.append(...figures);store.prepare(target.ownerDocument,target);applyGalleryClick(target,readGalleryClick(target));ensureRules();change();
  }finally{busy=false;repaint('[data-gallery-add]');}
 }
 function move(figure,before){beforeChange();if(before)before.before(figure);else gallery.append(figure);change();}
 listen(section,'change',event=>{
  const control=event.target;
  if(control.matches('[data-gallery-add]')){const files=[...control.files];control.value='';void addPictures(files);return;}
  if(control.matches('[data-picture-field],[data-image-frame]'))return;
  if(control.matches('[data-gallery-setting="purpose"]')){
   const figure=at(control);if(!figure)return;const image=figure.querySelector('img'),decorative=control.value==='decorative';
   beforeChange();image.setAttribute('role',decorative?'presentation':'img');if(decorative)image.alt='';change();
   repaint('[data-picture-index="'+control.closest('[data-picture-index]').dataset.pictureIndex+'"] [data-gallery-setting="purpose"]');return;
  }
  const setting=control.closest('[data-gallery-setting]');if(!setting||!gallery?.isConnected||!setting.value)return;
  const name=setting.dataset.gallerySetting,value=setting.value;
  beforeChange();
  if(name==='columns')applyGalleryColumns(gallery,value);
  else if(name==='click')applyGalleryClick(gallery,value);
  else if(name==='viewer')applyGalleryViewer(gallery,value);
  else applyGalleryLook(gallery,name==='preset'?galleryPresets[value]:{...readGalleryLook(gallery.className),[name]:value});
  ensureRules();change();repaint('[data-gallery-setting="'+name+'"]');
 });
 // Typing in a picture's fields changes the page as you type.
 let typing=null;
 listen(section,'input',event=>{
  const control=event.target,figure=at(control);if(!figure)return;
  const image=figure.querySelector('img');
  if(typing!==control){beforeChange();typing=control;}
  if(control.matches('[data-image-frame]')){
   const frame=changeImageFrame(control,readImageFrame(image.className));if(!frame)return;
   applyImageFrame(image,frame);previewImageFrame(control.closest('li').querySelector('img'),frame);addCSS(imageFrameCSS.trim());change();return;
  }
  const field=control.dataset.pictureField;
  if(field==='alt')image.alt=control.value;
  else if(field==='linkName'){const link=image.closest('a');if(link){if(control.value)link.setAttribute('aria-label',control.value);else link.removeAttribute('aria-label');}}
  else if(field==='caption'){
   let caption=figure.querySelector('figcaption');
   if(control.value){if(!caption){caption=figure.ownerDocument.createElement('figcaption');figure.append(caption);}caption.textContent=control.value;}else caption?.remove();
  }
  change();
 });
 listen(section,'focusout',event=>{if(event.target===typing)typing=null;});
 listen(section,'click',event=>{
  const control=event.target.closest('[data-gallery-picture]');if(!control||!gallery)return;
  const figure=at(control),items=pictures(gallery),index=items.indexOf(figure);if(!figure)return;
  const action=control.dataset.galleryPicture;
  if(action==='up'&&index>0)move(figure,items[index-1]);
  else if(action==='down'&&index<items.length-1)move(figure,items[index+2]??null);
  else if(action==='remove'){beforeChange();figure.remove();change();}
  else return;
  const next=action==='remove'?Math.min(index,items.length-2):action==='up'?index-1:index+1;
  repaint(next<0?'[data-gallery-add]':'[data-picture-index="'+next+'"] [data-gallery-picture="'+(action==='remove'?'remove':action)+'"]:not(:disabled)');
  if(!section.contains(section.ownerDocument.activeElement))section.querySelector('[data-picture-index="'+next+'"] [data-gallery-picture]:not(:disabled)')?.focus();
 });
 // Pictures are reordered by dragging their rows, and added by dropping files.
 listen(section,'dragstart',event=>{const row=event.target.closest?.('[data-picture-index]');if(!row)return;dragged=Number(row.dataset.pictureIndex);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(dragged));});
 listen(section,'dragover',event=>{if(event.dataTransfer.types.includes('Files')||dragged!==null)event.preventDefault();});
 listen(section,'dragend',()=>{dragged=null;});
 listen(section,'drop',event=>{
  event.preventDefault();if(event.dataTransfer.files.length){void addPictures(event.dataTransfer.files);return;}
  const row=event.target.closest?.('[data-picture-index]'),from=dragged;dragged=null;if(!row||from===null||!gallery)return;
  const items=pictures(gallery),to=Number(row.dataset.pictureIndex);if(from===to||!items[from])return;
  // Dropped on a later picture it goes after that picture; on an earlier one, before it.
  move(items[from],from<to?items[to+1]??null:items[to]);repaint();
 });
 return {
  select(node){gallery=selectedGallery(node);source=gallery?null:labBookGallery(node);paint();},
  // With a gallery selected, Edit section starts with its settings; an empty gallery with adding pictures.
  focusFirst(){if(section.hidden)return false;const first=gallery&&!pictures(gallery).length?section.querySelector('[data-gallery-add]'):section.querySelector('select,button');first?.focus();return Boolean(first);}
 };
}
