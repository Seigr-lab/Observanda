import {galleryLookFields,galleryPresetOf,galleryPresets,readGalleryLook,applyGalleryLook,readGalleryColumns,applyGalleryColumns,galleryLookCSS} from './website-gallery-look.js';
import {galleryGridCSS} from './website-gallery-grid.js';
import {publicationText} from './publication-messages.js';

// An image gallery's own settings in the Content tab of Edit section: its style and every
// part of its look, its columns and picture size, what a click on a picture does, and how
// the viewer shows the pictures. Pictures themselves are added, removed and ordered in the
// gallery tool, which the Manage pictures button opens.
const galleries='.site-gallery,[data-image-gallery]';
const managed='[data-observanda-source],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region]';
export const galleryClickChoices=['viewer','picture','none'];
export const galleryViewerChoices=['steps','slideshow'];

// The gallery a selected part stands for: the gallery itself, the one it sits in, or the
// only one inside it. Galleries kept up to date from lab books are edited in their own tool.
export function selectedGallery(node){
 if(!node)return null;
 const inside=node.closest(galleries),found=inside??(node.querySelectorAll(galleries).length===1?node.querySelector(galleries):null);
 return found&&!found.closest(managed)&&!found.querySelector(managed)?found:null;
}
export const readGalleryClick=gallery=>galleryClickChoices.includes(gallery.dataset.galleryClick)?gallery.dataset.galleryClick:'viewer';
export const readGalleryViewer=gallery=>galleryViewerChoices.includes(gallery.dataset.galleryViewer)?gallery.dataset.galleryViewer:'steps';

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
   if(!link.hasAttribute('href')){const href=link.dataset.galleryHref??link.querySelector('img')?.getAttribute('src');if(href)link.setAttribute('href',href);}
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

export function websiteGallerySettings({host,t,make,listen,beforeChange,change,addCSS}){
 const section=make('section');section.className='website-gallery-settings';section.hidden=true;section.dataset.websiteGallerySettings='';
 host.prepend(section);
 let gallery=null;
 const fields=galleryLookFields(t);
 function select(label,name,options,value,help=''){
  const wrap=make('label',label),control=make('select');control.dataset.gallerySetting=name;control.setAttribute('aria-label',label);
  for(const [key,text] of options){const option=make('option',text);option.value=key;option.selected=key===value;control.append(option);}
  wrap.append(control);if(help){const note=make('small',help);wrap.append(note);}
  return wrap;
 }
 function paint(){
  section.replaceChildren();section.hidden=!gallery;if(!gallery)return;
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
  const manage=make('button',t('galleryManage'));manage.type='button';manage.className='button';manage.dataset.action='website-files-galleries';section.append(manage);
 }
 listen(section,'change',event=>{
  const control=event.target.closest('[data-gallery-setting]');if(!control||!gallery?.isConnected||!control.value)return;
  const name=control.dataset.gallerySetting,value=control.value,open=section.querySelector('details')?.open;
  beforeChange();
  if(name==='columns')applyGalleryColumns(gallery,value);
  else if(name==='click')applyGalleryClick(gallery,value);
  else if(name==='viewer')applyGalleryViewer(gallery,value);
  else applyGalleryLook(gallery,name==='preset'?galleryPresets[value]:{...readGalleryLook(gallery.className),[name]:value});
  // The rules the choices need go into the site's stylesheet once.
  addCSS(galleryGridCSS.trim());addCSS(galleryLookCSS.trim());
  change();paint();
  const details=section.querySelector('details');if(details&&open)details.open=true;
  section.querySelector('[data-gallery-setting="'+name+'"]')?.focus();
 });
 return {select(node){gallery=selectedGallery(node);paint();}};
}
