import {galleryLookFields,galleryPresetOf,galleryPresets,readGalleryLook,applyGalleryLook,readGalleryColumns,applyGalleryColumns,galleryLookCSS,galleryLookApplies,galleryNumberApplies,readNumber,applyNumber,galleryValueRules,readPictureChoice,applyPictureChoice,applyPictureRatio,arrangeCollage,collageHasPlace,galleryClickChoices,galleryViewerChoices,galleryViewerOptions,galleryCarouselOptions,galleryClassAllowed,pictureClassAllowed,galleryAttributeAllowed} from './website-gallery-look.js';
export {galleryClickChoices,galleryViewerChoices,galleryViewerOptions,galleryCarouselOptions};
import {earlierGalleryLookCSS} from './website-gallery-look-earlier.js';
import {galleryGridCSS} from './website-gallery-grid.js';
import {imageFrameControls,readImageFrame,applyImageFrame,changeImageFrame,imageFrameCSS,previewImageFrame} from './website-image-frame.js';
import {publicationText} from './publication-messages.js';

// Everything about an image gallery is edited in one place, the Content tab of Edit
// section: its style, layout, sizes and look, what a click on a picture does, how the
// viewer shows the pictures, and the pictures themselves (add, remove, order, describe,
// caption, frame, and each one's own effect, outline, tile, place and turn). Every
// change is made in the page being edited, so the page follows at once without reloading.
const galleries='.site-gallery,[data-image-gallery]';
const managed='[data-observanda-source],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region]';
const pictureTypes='image/png,image/jpeg,image/webp,image/gif,image/avif';
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attribute=(group,name)=>'data-'+group+'-'+name;
const remembered={key:null,open:new Set()};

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
export function readGalleryOption(gallery,group,name){
 const choices=(group==='viewer'?galleryViewerOptions:galleryCarouselOptions)[name],value=gallery.getAttribute(attribute(group,name));
 return choices.includes(value)?value:choices[0];
}
export function applyGalleryOption(gallery,group,name,value){
 const choices=(group==='viewer'?galleryViewerOptions:galleryCarouselOptions)[name];if(!choices?.includes(value))return;
 if(value===choices[0])gallery.removeAttribute(attribute(group,name));else gallery.setAttribute(attribute(group,name),value);
 if(group==='carousel'&&name==='play'&&value!=='off')playLabels(gallery);
}
function playLabels(gallery){gallery.dataset.play??=publicationText('galleryPlay');gallery.dataset.pause??=publicationText('galleryPause');}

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
 else{gallery.dataset.galleryViewer=value;playLabels(gallery);}
}
// The rules every gallery needs in the site's stylesheet: earlier versions of the look are replaced.
export function galleryRules(gallery){return [galleryGridCSS.trim(),galleryLookCSS.trim(),imageFrameCSS.trim(),...(gallery?galleryValueRules(gallery):[])];}
export const staleGalleryRules=earlierGalleryLookCSS.map(text=>text.trim());

// pictures: {add(document,files) → figures, prepare(document,gallery)} from the gallery tool,
// which keeps new pictures' copies with the site until it is saved.
export function websiteGallerySettings({host,t,make,listen,beforeChange,change,addCSS,pictures:store,choosePicture=null}){
 const section=make('section');section.className='website-gallery-settings';section.hidden=true;section.dataset.websiteGallerySettings='';
 host.prepend(section);
 // A lab book gallery (labBook, its grid on the page) is written by the service: its choices are made on a
 // copy (gallery) and sent as a whole; a page gallery is changed in the page itself.
 let gallery=null,source=null,labBook=null,dragged=null,busy=false,detachCanvas=null;
 const live=()=>Boolean(gallery)&&(labBook?labBook.isConnected:gallery.isConnected);
 const begin=()=>{if(!labBook)beforeChange();};
 function finish(){if(labBook)sendLook();else{ensureRules();change();}}
 function sendLook(){
  const chosen=readGalleryColumns(gallery.className),classes=[...gallery.classList].filter(token=>galleryClassAllowed(token)&&!/^gallery-columns-[1-6]$/.test(token));
  const attributes={};for(const {name,value} of gallery.attributes)if(galleryAttributeAllowed(name,value))attributes[name]=value;
  const own={};for(const figure of pictures(gallery))if(figure.dataset.websiteSourceSlot)own[figure.dataset.websiteSourceSlot]=[...figure.classList].filter(token=>pictureClassAllowed(token)&&!token.startsWith('gp-ar-'));
  void store.saveLook?.({galleryId:source.dataset.websiteSourceGallery,columns:chosen==='auto'?Number(labBook.dataset.columns)||3:Number(chosen),look:{classes,attributes},pictures:own});
 }
 const fields=galleryLookFields(t),open=remembered.open;
 const ensureRules=()=>{
  if(gallery&&readGalleryLook(gallery.className).layout==='justified')for(const figure of pictures(gallery))applyPictureRatio(figure);
  addCSS(galleryRules(gallery),{replaces:staleGalleryRules});
 };
 function select(label,name,options,value,help=''){
  const wrap=make('label',label),control=make('select');control.dataset.gallerySetting=name;control.setAttribute('aria-label',label);
  for(const [key,text] of options){const option=make('option',text);option.value=key;option.selected=key===value;control.append(option);}
  wrap.append(control);if(help){const note=make('small',help);wrap.append(note);}
  return wrap;
 }
 // A number in pixels or percent; left empty, the gallery chooses for itself.
 function number(label,dataset,spec,value,help=''){
  const wrap=make('label',label),control=make('input');control.type='number';control.min=String(spec.min);control.max=String(spec.max);control.step=String(spec.step);
  control.value=value===null?'':String(value);control.placeholder=t('galleryNumberAuto');Object.assign(control.dataset,dataset);control.setAttribute('aria-label',label+(spec.unit?' ('+spec.unit+')':''));
  const unit=make('span',spec.unit);unit.className='website-gallery-unit';const row=make('span');row.className='website-gallery-number';row.append(control,unit);wrap.append(row);
  if(help){const note=make('small',help);wrap.append(note);}
  return wrap;
 }
 function group(key,title,children,startOpen=false){
  const details=make('details'),summary=make('summary',title);details.dataset.galleryGroup=key;details.append(summary,...children);details.open=open.has(key)||startOpen;
  return details;
 }
 function button(text,action,extra={}){const node=make('button',text);node.type='button';node.className='button';node.dataset.galleryPicture=action;Object.assign(node.dataset,extra);return node;}
 function pictureRow(figure,index,count,layout){
  const image=figure.querySelector('img'),link=image.closest('a'),decorative=image.getAttribute('role')==='presentation';
  const row=make('li');row.className='website-gallery-picture';row.dataset.pictureIndex=String(index);row.draggable=!labBook;
  const thumb=make('img');thumb.alt='';thumb.src=image.currentSrc||image.src;previewImageFrame(thumb,readImageFrame(image.className));
  if(labBook){const fieldsBox=make('div');fieldsBox.className='website-gallery-picture-fields';fieldsBox.append(make('p',image.alt));fieldsBox.append(ownLook(figure,index,layout));row.append(thumb,fieldsBox);return row;}
  const purpose=select(t('accessPurpose'),'purpose',[['informative',t('accessInformative')],['decorative',t('websiteReviewDecorative')]],decorative?'decorative':'informative');
  const fieldsBox=make('div');fieldsBox.className='website-gallery-picture-fields';fieldsBox.append(purpose);
  const text=(label,name,value)=>{const wrap=make('label',label),input=make('input');input.value=value;input.dataset.pictureField=name;wrap.append(input);return wrap;};
  if(decorative){if(link)fieldsBox.append(text(t('websiteReviewLinkName'),'linkName',link.getAttribute('aria-label')??''));}
  else fieldsBox.append(text(t('altText'),'alt',image.alt));
  fieldsBox.append(text(t('caption'),'caption',figure.querySelector('figcaption')?.textContent??''));
  const frame=make('div');frame.innerHTML=imageFrameControls(readImageFrame(image.className),t,escape);fieldsBox.append(frame);
  fieldsBox.append(ownLook(figure,index,layout));
  const actions=make('div');actions.className='website-gallery-picture-actions';
  const up=button(t('up'),'up'),down=button(t('down'),'down'),remove=button(t('remove'),'remove');up.disabled=index===0;down.disabled=index===count-1;
  actions.append(up,down,remove);
  row.append(thumb,fieldsBox,actions);return row;
 }
 // This picture's own effect, outline and tile, and its place in a collage.
 function ownLook(figure,index,layout){
  const own=[];
  for(const field of fields.picture){
   if(field.name==='tile'&&!['grid','mosaic','featured'].includes(layout))continue;
   const choice=select(field.label,field.name,field.options,readPictureChoice(figure,field.name));choice.querySelector('select').dataset.pictureChoice=field.name;delete choice.querySelector('select').dataset.gallerySetting;own.push(choice);
  }
  for(const field of fields.pictureNumbers){
   if(field.name!=='r'&&layout!=='collage')continue;
   own.push(number(field.label,{pictureNumber:field.name},field,readNumber(figure,'picture',field.name)));
  }
  const details=make('details'),summary=make('summary',t('pictureOwnLook'));details.className='website-gallery-picture-own';details.append(summary,...own);
  details.open=open.has('picture-'+index);details.dataset.galleryGroup='picture-'+index;return details;
 }
 const part=name=>fields.parts.find(field=>field.part===name);
 function paint(){
  // The groups open now are kept open: the toggle event of a group opened just before a change may not have arrived yet.
  for(const details of section.querySelectorAll('details[data-gallery-group]')){if(details.open)open.add(details.dataset.galleryGroup);else open.delete(details.dataset.galleryGroup);}
  section.replaceChildren();section.hidden=!gallery&&!source;
  if(source){
   section.append(make('h3',t('gallerySettings')),make('p',t('galleryFromLabBooks')));
   const change=make('button',t('galleryChooseFigures'));change.type='button';change.className='button';change.dataset.action='website-files-figures-edit';change.dataset.gallery=source.dataset.websiteSourceGallery;section.append(change);
   if(!gallery)return;
  }
  if(!gallery)return;
  const look=readGalleryLook(gallery.className),preset=galleryPresetOf(look),click=readGalleryClick(gallery),layout=look.layout;
  const choice=name=>{const field=part(name);return select(field.label,name,field.options,look[name]);};
  if(!labBook)section.append(make('h3',t('gallerySettings')));
  section.append(select(fields.preset.label,'preset',[...(preset?[]:[['',fields.preset.custom]]),...fields.preset.options],preset??''));
  // The layout and what belongs to it.
  // The layout's name in the list, and what it does in a line below it.
  section.append(select(part('layout').label,'layout',part('layout').options,layout,t('galleryLayoutHelp_'+layout)));
  if(galleryLookApplies('pattern',layout))section.append(choice('pattern'));
  if(layout!=='collage')section.append(select(fields.columns.label,'columns',fields.columns.options,readGalleryColumns(gallery.className),layout==='carousel'?t('galleryColumnsCarousel'):''));
  if(galleryLookApplies('box',layout))section.append(choice('box'));
  if(layout==='collage'){
   const arrange=make('div');arrange.className='website-gallery-arrange';arrange.append(make('p',t('collageHelp')));
   for(const [key,label] of fields.arrangements){const node=make('button',label);node.type='button';node.className='button';node.dataset.galleryArrange=key;arrange.append(node);}
   section.append(arrange);
  }
  // Sizes in pixels: each may be left to the gallery.
  const sizes=[choice('size')];
  for(const field of fields.numbers)if(galleryNumberApplies(field.name,layout))sizes.push(number(field.label,{galleryNumber:field.name},field,readNumber(gallery,'gallery',field.name),field.help));
  sizes.push(choice('align'));
  section.append(group('sizes',t('gallerySizes'),sizes,fields.numbers.some(field=>readNumber(gallery,'gallery',field.name)!==null)));
  // The look of each picture, its colours and its effects.
  const adjust=['shape','mask','corners','frame','gap','outline'].filter(name=>galleryLookApplies(name,layout)).map(choice);
  section.append(group('look',t('galleryLookAdjust'),adjust,!preset));
  section.append(group('effects',t('galleryEffects'),['filter','hover','reveal','captions'].map(choice),!preset));
  // What a click does and how the viewer shows the pictures; how a carousel moves.
  const viewing=[select(t('galleryClick'),'click',galleryClickChoices.map(key=>[key,t('galleryClick_'+key)]),click)];
  const viewer=select(t('galleryViewer'),'viewer',galleryViewerChoices.map(key=>[key,t('galleryViewer_'+key)]),readGalleryViewer(gallery),click==='viewer'?'':t('galleryViewerUnused'));
  viewer.querySelector('select').disabled=click!=='viewer';viewing.push(viewer);
  for(const [name,values] of Object.entries(galleryViewerOptions)){
   if(name==='interval'&&readGalleryViewer(gallery)!=='slideshow')continue;
   const control=select(t('galleryViewerOption_'+name),'viewer:'+name,values.map(value=>[value,t('galleryViewerOption_'+name+'_'+value)]),readGalleryOption(gallery,'viewer',name));
   control.querySelector('select').disabled=click!=='viewer';viewing.push(control);
  }
  if(layout==='carousel')for(const [name,values] of Object.entries(galleryCarouselOptions))
   viewing.push(select(t('galleryCarousel_'+name),'carousel:'+name,values.map(value=>[value,t('galleryCarousel_'+name+'_'+value)]),readGalleryOption(gallery,'carousel',name)));
  section.append(group('viewer',t('galleryViewing'),viewing));
  // The pictures: added from files, then described, captioned, framed, ordered or removed.
  const items=pictures(gallery),heading=make('h3',t('galleryPictures',{count:items.length}));heading.dataset.galleryPicturesHeading='';section.append(heading);
  if(labBook){const list=make('ol');list.className='website-gallery-pictures';items.forEach((figure,index)=>list.append(pictureRow(figure,index,items.length,layout)));section.append(list);return;}
  const drop=make('div'),add=make('button',t('galleryAddPictures'));drop.className='website-gallery-drop';add.type='button';add.className='button';add.dataset.galleryAdd='';drop.append(add,make('small',t('galleryDropHere')));
  if(busy){const status=make('p',t('galleryAdding'));status.setAttribute('role','status');section.append(status);}
  section.append(drop);
  if(!items.length){section.append(make('p',t('galleryNoPictures')));return;}
  const list=make('ol');list.className='website-gallery-pictures';items.forEach((figure,index)=>list.append(pictureRow(figure,index,items.length,layout)));section.append(list);
 }
 function at(control){const row=control.closest('[data-picture-index]');return row?pictures(gallery)[Number(row.dataset.pictureIndex)]:null;}
 // After a change the panel is drawn again; open groups stay open and the control that was used keeps the focus.
 function repaint(focus){paint();if(focus)section.querySelector(focus)?.focus();}
 listen(section,'toggle',event=>{const key=event.target.dataset?.galleryGroup;if(!key)return;if(event.target.open)open.add(key);else open.delete(key);},{capture:true});
 // Pictures come from this computer or from the website itself, chosen in the same dialog as everywhere else.
 async function choosePictures(){
  const target=gallery;if(!choosePicture||!target||busy)return;
  const chosen=await choosePicture({multiple:true});if(!chosen||gallery!==target)return;
  await addPictures(chosen.files??[],chosen.items??[]);
 }
 async function addPictures(files,items=[]){
  const chosen=[...files].filter(file=>pictureTypes.split(',').includes(file.type));if(!chosen.length&&!items.length||!gallery?.isConnected||busy)return;
  const target=gallery;busy=true;repaint();
  try{
   const figures=[...(chosen.length?await store.add(target.ownerDocument,chosen):[]),...(items.length?store.use(target.ownerDocument,items):[])];if(!target.isConnected)return;
   beforeChange();target.append(...figures);store.prepare(target.ownerDocument,target);applyGalleryClick(target,readGalleryClick(target));
   // New pictures in a collage are placed with the others, not on top of each other.
   if(readGalleryLook(target.className).layout==='collage')arrangeCollage(target,'scatter');
   ensureRules();change();
  }finally{busy=false;repaint('[data-gallery-add]');}
 }
 function move(figure,before){beforeChange();if(before)before.before(figure);else gallery.append(figure);change();}
 listen(section,'change',event=>{
  const control=event.target;
  if(control.matches('[data-picture-field],[data-image-frame]'))return;
  if(!live())return;
  const row='[data-picture-index="'+control.closest('[data-picture-index]')?.dataset.pictureIndex+'"] ';
  if(control.matches('[data-gallery-setting="purpose"]')){
   const figure=at(control);if(!figure)return;const image=figure.querySelector('img'),decorative=control.value==='decorative';
   beforeChange();image.setAttribute('role',decorative?'presentation':'img');if(decorative)image.alt='';change();
   repaint(row+'[data-gallery-setting="purpose"]');return;
  }
  if(control.matches('[data-picture-choice]')){
   const figure=at(control);if(!figure)return;begin();applyPictureChoice(figure,control.dataset.pictureChoice,control.value);finish();
   repaint(row+'[data-picture-choice="'+control.dataset.pictureChoice+'"]');return;
  }
  if(control.matches('[data-picture-number],[data-gallery-number]')){
   const figure=control.dataset.pictureNumber?at(control):gallery,kind=control.dataset.pictureNumber?'picture':'gallery',name=control.dataset.pictureNumber??control.dataset.galleryNumber;if(!figure)return;
   begin();applyNumber(figure,kind,name,control.value);finish();
   repaint(kind==='picture'?row+'[data-picture-number="'+name+'"]':'[data-gallery-number="'+name+'"]');return;
  }
  const setting=control.closest('[data-gallery-setting]');if(!setting||!setting.value)return;
  const name=setting.dataset.gallerySetting,value=setting.value;
  begin();
  if(name==='columns')applyGalleryColumns(gallery,value);
  else if(name==='click')applyGalleryClick(gallery,value);
  else if(name==='viewer')applyGalleryViewer(gallery,value);
  else if(name.includes(':')){const [group,option]=name.split(':');applyGalleryOption(gallery,group,option,value);}
  else{
   const before=readGalleryLook(gallery.className).layout;
   applyGalleryLook(gallery,name==='preset'?galleryPresets[value]:{...readGalleryLook(gallery.className),[name]:value});
   const after=readGalleryLook(gallery.className).layout;
   // A gallery becoming a collage has its pictures placed for it; each can then be moved.
   if(after==='collage'&&before!=='collage'&&!pictures(gallery).every(collageHasPlace))arrangeCollage(gallery,'scatter');
   if(after==='carousel'&&gallery.dataset.galleryClick===undefined)playLabels(gallery);
  }
  finish();bindCanvas();repaint('[data-gallery-setting="'+name+'"]');
 });
 // Typing in a picture's fields changes the page as you type.
 let typing=null;
 listen(section,'input',event=>{
  const control=event.target,figure=at(control);if(!figure)return;
  // Only typed fields and the framing controls change the page as they move; choices are made on change.
  if(!control.matches('[data-picture-field],[data-image-frame]'))return;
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
  if(event.target.closest('[data-gallery-add]')){void choosePictures();return;}
  const arrange=event.target.closest('[data-gallery-arrange]');
  if(arrange&&live()){begin();arrangeCollage(gallery,arrange.dataset.galleryArrange);finish();repaint('[data-gallery-arrange="'+arrange.dataset.galleryArrange+'"]');return;}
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
 // In a collage each picture is moved by dragging it on the page; with Shift held, dragging
 // sideways makes it wider or narrower, and with Alt held it turns.
 function bindCanvas(){
  detachCanvas?.();detachCanvas=null;
  if(!live()||readGalleryLook(gallery.className).layout!=='collage')return;
  const target=labBook??gallery,view=target.ownerDocument.defaultView,model=figure=>labBook?gallery.children[[...target.children].indexOf(figure)]:figure;let drag=null;
  const down=event=>{
   const figure=event.target.closest?.('figure');if(event.button!==0||!figure||figure.parentElement!==target)return;
   event.preventDefault();
   const box=target.getBoundingClientRect();
   const values=model(figure);if(!values)return;
   drag={figure,box,startX:event.clientX,startY:event.clientY,x:readNumber(values,'picture','x')??0,y:readNumber(values,'picture','y')??0,w:readNumber(values,'picture','w')??32,r:readNumber(values,'picture','r')??0,mode:event.shiftKey?'size':event.altKey?'turn':'move',moved:false};
   figure.setPointerCapture?.(event.pointerId);
  };
  const values=event=>{
   const dx=(event.clientX-drag.startX)/drag.box.width*100,dy=(event.clientY-drag.startY)/drag.box.height*100;
   if(drag.mode==='size')return {w:Math.round(drag.w+dx)};
   if(drag.mode==='turn')return {r:Math.round(drag.r+dx*1.8)};
   return {x:Math.round(drag.x+dx),y:Math.round(drag.y+dy)};
  };
  const moveTo=event=>{
   if(!drag)return;const next=values(event);drag.moved||=Math.abs(event.clientX-drag.startX)+Math.abs(event.clientY-drag.startY)>3;if(!drag.moved)return;
   // While dragging the page shows the change directly; the classes are written when the picture is let go.
   const style=drag.figure.style;if(next.x!==undefined){style.insetInlineStart=next.x+'%';style.insetBlockStart=next.y+'%';}if(next.w!==undefined)style.inlineSize=next.w+'%';if(next.r!==undefined)style.rotate=next.r+'deg';
  };
  const up=event=>{
   if(!drag)return;const current=drag;drag=null;
   const style=current.figure.style;style.removeProperty('inset-inline-start');style.removeProperty('inset-block-start');style.removeProperty('inline-size');style.removeProperty('rotate');
   if(!current.figure.getAttribute('style'))current.figure.removeAttribute('style');
   if(!current.moved)return;
   drag=current;const next=values(event);drag=null;
   begin();for(const [name,value] of Object.entries(next))applyNumber(model(current.figure),'picture',name,value);finish();repaint();
  };
  target.addEventListener('pointerdown',down);view.addEventListener('pointermove',moveTo);view.addEventListener('pointerup',up);view.addEventListener('pointercancel',up);
  target.addEventListener('dragstart',prevent);
  detachCanvas=()=>{target.removeEventListener('pointerdown',down);view.removeEventListener('pointermove',moveTo);view.removeEventListener('pointerup',up);view.removeEventListener('pointercancel',up);target.removeEventListener('dragstart',prevent);};
 }
 function prevent(event){event.preventDefault();}
 // A gallery is known by its place among the page's galleries: the page may be shown from a new address after a change.
 function galleryKey(node){return node?.closest?.('[data-website-source-gallery]')?'lab:'+node.closest('[data-website-source-gallery]').dataset.websiteSourceGallery:node?[...node.ownerDocument.querySelectorAll(galleries)].indexOf(node):null;}
 return {
  // The page and this panel are made again after changes, so the same gallery comes back as a new
  // element: its open groups are remembered until another gallery is chosen.
  select(node){
   const next=selectedGallery(node),lab=next?null:labBookGallery(node),grid=lab?.querySelector('.website-source-grid')??null,shown=next??grid;
   if(shown&&galleryKey(shown)!==remembered.key){open.clear();remembered.key=galleryKey(shown);}
   source=lab;labBook=grid;gallery=next??(grid?grid.cloneNode(true):null);paint();bindCanvas();
  },
  // With a gallery selected, Edit section starts with its settings; an empty gallery with adding pictures.
  focusFirst(){if(section.hidden)return false;const first=(!labBook&&gallery&&!pictures(gallery).length?section.querySelector('[data-gallery-add]'):null)??section.querySelector('select,button');first?.focus();return Boolean(first);}
 };
}
