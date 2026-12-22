import {PDF_IMAGE_MAX_BYTES,PDF_IMAGE_MAX_PIXELS} from './pdf-image-model.js';
import {publicationText} from './publication-messages.js';
import {galleryPresets,galleryPresetOf,readGalleryLook,applyGalleryLook,galleryLookFields,readGalleryColumns,applyGalleryColumns} from './website-gallery-look.js';
import {galleryRules,staleGalleryRules} from './website-gallery-settings.js';
import {imageResourceURLs,displayWidths} from './website-image-candidates.js';
import {pictureNamesIn,pictureTypes} from './website-picture-names.js';
import {cleanSVG,SVG_MAX_BYTES} from './website-svg-picture.js';
import {imageFrameControls,readImageFrame,applyImageFrame,changeImageFrame,previewImageFrame,showOriginalImage} from './website-image-frame.js';

const selector='.site-gallery,[data-image-gallery]';
const protectedContent='[data-observanda-source],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region]';
const pageSize=12;
const galleryList=doc=>[...doc.querySelectorAll(selector)].filter(node=>!node.closest(protectedContent)&&!node.querySelector(protectedContent));
const figures=grid=>Array.from(grid?.children??[]).filter(node=>node.matches('figure')&&node.querySelector('img'));
const publicName=(src,page)=>new URL(src,new URL(page,'https://website.invalid/')).pathname.slice(1);
const relative=(page,name)=>'../'.repeat(page.split('/').length-1)+name;
function prepareViewer(doc,grid,page){
 grid.dataset.imageGallery='';
 for(const key of ['viewer','previous','next','close','download','position','zoom'])grid.dataset[key]??=publicationText('gallery'+key[0].toUpperCase()+key.slice(1),{current:'{current}',total:'{total}'});
 if(![...doc.scripts].some(s=>publicName(s.getAttribute('src'),page)==='public-gallery.js')){
  const script=doc.createElement('script');script.src=relative(page,'public-gallery.js');script.defer=true;doc.head.append(script);
 }
 if(![...doc.querySelectorAll('link[rel=stylesheet][href]')].some(s=>publicName(s.getAttribute('href'),page)==='public-gallery.css')){
  const link=doc.createElement('link');link.rel='stylesheet';link.href=relative(page,'public-gallery.css');doc.head.append(link);
 }
}
// The picture as the website shows it: its sizes as PNG, or one cleaned drawing; also used to
// replace a picture from the media organizer.
export async function displayCopy(file,t){
 if(file.type==='image/svg+xml')return drawingCopy(file,t);
 const image=await createImageBitmap(file);
 try{
  if(image.width*image.height>PDF_IMAGE_MAX_PIXELS)throw Error(t('imageLimit'));
  const make=(width,height)=>{const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(image,0,0,width,height);return canvas;};
  const ratio=Math.min(1,300/Math.max(image.width,image.height)),thumb=make(Math.max(1,Math.round(image.width*ratio)),Math.max(1,Math.round(image.height*ratio)));
  const preview=thumb.toDataURL('image/png'),copies=[];thumb.width=thumb.height=0;
  for(const width of [...displayWidths(image.width,image.height),image.width]){
   const height=Math.max(1,Math.round(image.height*width/image.width)),canvas=make(width,height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=0;
   if(!blob||blob.size>PDF_IMAGE_MAX_BYTES)throw Error(t('imageLimit'));
   copies.push({name:'pictures/'+crypto.randomUUID()+'.png',width,height,blob,preview});
  }
  return copies;
 }finally{image.close();}
}

// A drawing is kept as a drawing, in one file that is sharp at every size.
async function drawingCopy(file,t){
 if(file.size>SVG_MAX_BYTES)throw Error(t('imageLimit'));
 const drawing=cleanSVG(await file.text());if(!drawing)throw Error(t('pictureDrawingInvalid'));
 const blob=new Blob([drawing.text],{type:'image/svg+xml'});if(blob.size>SVG_MAX_BYTES)throw Error(t('imageLimit'));
 const preview=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
 return [{name:'pictures/'+crypto.randomUUID()+'.svg',width:drawing.width,height:drawing.height,blob,preview}];
}

export function websiteFilesGallery({t,esc,path,url,read,update,checkpoint,render,run,notify,getCSS,setCSS,createTarget,recoveredPicture=()=>null}){
 let index=0,offset=0,doc=null,drag=null;
 const pending=new Map();
 const inspectorPictures=new Set();
 const reset=()=>{pending.clear();inspectorPictures.clear();doc=null;index=offset=0;};
 function usedPictures(document,ownerPath){
  const used=new Set(),selector='img[src],img[srcset],picture>source[srcset],a[href]';
  // A page's own logos are pictures held in an inert template (website-files-pages.js).
  const nodes=[...document.querySelectorAll(selector),...[...document.querySelectorAll('template')].flatMap(template=>[...template.content.querySelectorAll(selector)])];
  for(const node of nodes){
   for(const attr of ['src','srcset','href'])if(node.hasAttribute(attr)){
    for(const candidate of imageResourceURLs(attr,node.getAttribute(attr))){
     try{const name=publicName(candidate,ownerPath);if(name.startsWith('pictures/'))used.add(name);}catch{}
    }
   }
  }
  return used;
 }
 function acknowledged(document,ownerPath){
  for(const name of usedPictures(document,ownerPath))pending.delete(name);
  for(const name of cssPictures()){pending.delete(name);inspectorPictures.delete(name);}
 }
 function trimHistory(activeHTML,entries){
  if(!pending.size)return;
  // Pictures are used by the page or its stylesheet; one just added from the
  // block inspector is kept until it is applied or the page is saved.
  const active=new Set([...pictureNamesIn(activeHTML+'\n'+(getCSS?.()??'')),...inspectorPictures]),kept=new Set();let bytes=0;
  for(const {html,css=''} of entries)for(const name of pictureNamesIn(html+'\n'+css)){
   const item=pending.get(name);if(!item||active.has(name)||kept.has(name))continue;
   const size=item.blob.size+2*item.preview.length;
   if(kept.size<256&&size<=128*1024*1024-bytes){kept.add(name);bytes+=size;}
  }
  for(const name of pending.keys())if(!active.has(name)&&!kept.has(name))pending.delete(name);
 }
 const grid=()=>galleryList(doc)[index];
 const current=()=>figures(grid());
 const button=(key,op,attributes='')=>'<button type="button" class="button" data-action="website-files-gallery-'+op+'" '+attributes+'>'+esc(t(key))+'</button>';
 function open(nodePath){
  doc=read();const node=nodePath?.split('/').reduce((n,i)=>n?.children[Number(i)],doc.body);
  const target=node?.closest(selector)??node?.querySelector(selector);index=Math.max(0,galleryList(doc).indexOf(target));offset=0;
 }
 // The gallery's rules go into the site's stylesheet once; earlier versions of them are replaced.
 function layoutCSS(){
  let css=getCSS();for(const stale of staleGalleryRules)css=css.replace(stale,'');
  const next=css+galleryRules(grid()).filter(rule=>!css.includes(rule)).map(rule=>'\n'+rule).join('');
  if(next!==getCSS())setCSS(next);
 }
 function create({single=false,place=null}={}){
  const section=doc.createElement('section'),heading=doc.createElement('h2'),node=doc.createElement('div');
  // A single image is a one-column picture block without a gallery heading.
  heading.textContent=t('gallery');node.className='site-gallery gallery-columns-'+(single?1:3);if(single)section.append(node);else section.append(heading,node);
  // In a page the new gallery goes where it was asked for (place); a component's gallery goes inside the component.
  if(place&&!createTarget)place(doc,section);
  else{const target=createTarget?createTarget():doc.querySelector('main:not([hidden])')??doc.body;if(!target)throw Error(t('componentSelect'));target.append(section);}
  prepareViewer(doc,node,path());index=galleryList(doc).indexOf(node);offset=0;layoutCSS();return node;
 }
 async function add(files){
  if(!files?.length)return;
  const copies=[];
  for(const file of files)copies.push(await displayCopy(file,t));
  checkpoint();const node=grid()??create();prepareViewer(doc,node,path());layoutCSS();
  for(const variants of copies){
   const picture=variants.at(-1);
   const figure=doc.createElement('figure'),a=doc.createElement('a'),image=doc.createElement('img');
   image.alt='';image.setAttribute('role','img');image.loading='lazy';image.src=a.href=relative(path(),picture.name);a.dataset.galleryImage='';a.setAttribute('aria-haspopup','dialog');
   image.width=picture.width;image.height=picture.height;
   if(variants.length>1){image.srcset=variants.map(item=>relative(path(),item.name)+' '+item.width+'w').join(', ');image.sizes='auto, 100vw';}
   a.append(image);figure.append(a);node.append(figure);
   for(const item of variants)pending.set(item.name,item);
  }
  offset=Math.floor((current().length-copies.length)/pageSize)*pageSize;update(doc);render();
 }
 function view(){
  const list=galleryList(doc),node=grid(),items=current();
  const choices=list.map((g,i)=>'<option value="'+i+'" '+(i===index?'selected':'')+'>'+esc((g.parentElement.querySelector('h1,h2,h3')?.textContent||t('gallery'))+' ('+(i+1)+')')+'</option>').join('');
  const rows=items.slice(offset,offset+pageSize).map((figure,j)=>{
   const i=offset+j,image=figure.querySelector('img'),src=image.getAttribute('src'),name=publicName(src,path()),thumb=pending.get(name)?.preview??recoveredPicture(name)??new URL(src,url(path())).href;
   const id='data-image-index="'+i+'"';
   const decorative=image.getAttribute('role')==='presentation',link=image.closest('a');
   const purpose='<label>'+esc(t('accessPurpose'))+'<select data-gallery-field="purpose" '+id+'><option value="informative">'+esc(t('accessInformative'))+'</option><option value="decorative"'+(decorative?' selected':'')+'>'+esc(t('websiteReviewDecorative'))+'</option></select></label>';
   const linkName=decorative&&link?'<label>'+esc(t('websiteReviewLinkName'))+'<input data-gallery-field="linkName" '+id+' value="'+esc(link.getAttribute('aria-label')??'')+'"></label>':'';
   return '<li '+id+' draggable="true"><img loading="lazy" alt="" src="'+esc(thumb)+'">'+purpose+(decorative?linkName:'<label>'+esc(t('altText'))+'<input data-gallery-field="alt" '+id+' value="'+esc(image.alt)+'"></label>')+'<label>'+esc(t('caption'))+'<input data-gallery-field="caption" '+id+' value="'+esc(figure.querySelector('figcaption')?.textContent??'')+'"></label>'+imageFrameControls(readImageFrame(image.className),t,esc)+button('frameOpenOriginal','original',id)+'<div>'+button('up','up',id+(i?'':' disabled'))+button('down','down',id+(i===items.length-1?' disabled':''))+button('remove','remove',id)+'</div></li>';
  }).join('');
  const columns=readGalleryColumns(node?.className??'');
  return '<section class="panel website-gallery-editor"'+(createTarget?'':' data-website-page-gallery')+'><h2>'+esc(t('gallery'))+'</h2><div class="website-files-toolbar">'+(choices?'<label>'+esc(t('gallery'))+' <select data-gallery-choose>'+choices+'</select></label>':'')+(!createTarget||createTarget()?button('newGallery','new'):'')+'</div>'+
   (node?'<label>'+esc(t('columns'))+' <select data-gallery-columns>'+galleryLookFields(t).columns.options.map(([value,label])=>'<option value="'+value+'"'+(value===columns?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+lookControls(node):'')+
   '<label class="website-gallery-drop">'+esc(t('addImages'))+' <input type="file" data-gallery-files multiple accept="'+pictureTypes+'"></label>'+
   '<ol class="website-gallery-items">'+rows+'</ol>'+button('prevPage','prev',offset?'':'disabled')+button('nextPage','next',offset+pageSize<items.length?'':'disabled')+'</section>';
 }
 // The gallery's look, without code: a ready-made style, then each part of it.
 function lookControls(node){
  const look=readGalleryLook(node.className),preset=galleryPresetOf(look),fields=galleryLookFields(t);
  const option=(value,label,on)=>'<option value="'+esc(value)+'"'+(on?' selected':'')+'>'+esc(label)+'</option>';
  const styles='<label>'+esc(fields.preset.label)+' <select aria-label="'+esc(fields.preset.label)+'" data-gallery-look="preset">'+(preset?'':option('',fields.preset.custom,true))+fields.preset.options.map(([key,label])=>option(key,label,key===preset)).join('')+'</select></label>';
  const parts=fields.parts.map(({part,label,options})=>'<label>'+esc(label)+' <select aria-label="'+esc(label)+'" data-gallery-look="'+part+'">'+options.map(([value,text])=>option(value,text,look[part]===value)).join('')+'</select></label>').join('');
  return '<div class="website-gallery-look">'+styles+'<details><summary>'+esc(t('galleryLookAdjust'))+'</summary>'+parts+'</details></div>';
 }
 function bind(host=document.querySelector('[data-website-page-gallery]')){
  if(!host)return;
  for(const row of host.querySelectorAll('li[data-image-index]')){
   const image=current()[Number(row.dataset.imageIndex)]?.querySelector('img');if(image)previewImageFrame(row.querySelector('img'),readImageFrame(image.className));
  }
  const input=host.querySelector('[data-gallery-files]');input.onchange=()=>{const files=[...input.files];void run(()=>add(files)).catch(e=>notify(e.message,true));};
  host.ondragstart=e=>{drag=e.target.closest('li[data-image-index]')?.dataset.imageIndex;if(drag!=null)e.dataTransfer.setData('text/plain',drag);};
  host.ondragend=()=>{drag=null;};
  host.ondragover=e=>{if(e.dataTransfer.types.includes('Files')||drag!=null)e.preventDefault();};
  host.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length){void run(()=>add(e.dataTransfer.files)).catch(err=>notify(err.message,true));return;}
   const to=e.target.closest('li[data-image-index]')?.dataset.imageIndex,from=drag;drag=null;
   if(from==null||to==null||from===to)return;checkpoint();const items=current();if(Number(from)<Number(to))items[to].after(items[from]);else items[to].before(items[from]);update(doc);render();
  };
 }
 function input(el){
  if(!doc)return false;
  if(el.hasAttribute('data-image-frame')){
   const row=el.closest('li[data-image-index]');if(!row)return false;
   const image=current()[Number(row.dataset.imageIndex)]?.querySelector('img');if(!image)return false;
   const frame=changeImageFrame(el,readImageFrame(image.className));if(!frame)return false;
   checkpoint(false);applyImageFrame(image,frame);previewImageFrame(row.querySelector('img'),frame);layoutCSS();update(doc);return true;
  }
  if(el.matches('[data-gallery-choose]')){index=Number(el.value);offset=0;render();return true;}
  if(el.matches('[data-gallery-look]')){
   const node=grid(),part=el.dataset.galleryLook;if(!node||!el.value)return true;
   const look=part==='preset'?galleryPresets[el.value]:{...readGalleryLook(node.className),[part]:el.value};if(!look)return true;
   const open=el.closest('details')?.open;checkpoint();applyGalleryLook(node,look);layoutCSS();update(doc);render();
   if(open)document.querySelector('.website-gallery-look details')?.setAttribute('open','');
   document.querySelector('[data-gallery-look="'+part+'"]')?.focus();return true;
  }
  if(el.matches('[data-gallery-columns]')){
   const node=grid();checkpoint();applyGalleryColumns(node,el.value);layoutCSS();update(doc);return true;
  }
  const field=el.dataset.galleryField;if(!field)return false;
  const item=current()[Number(el.dataset.imageIndex)];if(!item)return true;
  if(field==='purpose'){
   const image=item.querySelector('img'),decorative=el.value==='decorative';checkpoint();image.setAttribute('role',decorative?'presentation':'img');
   if(decorative)image.alt='';update(doc);render();return true;
  }
  if(field==='linkName'){
   const link=item.querySelector('img')?.closest('a');if(link){checkpoint(false);link.setAttribute('aria-label',el.value);update(doc);}return true;
  }
  if(field==='alt'&&item.querySelector('img').alt!==el.value){checkpoint(false);item.querySelector('img').alt=el.value;}
  if(field==='caption'){let caption=item.querySelector('figcaption');if((caption?.textContent??'')===el.value)return true;checkpoint(false);if(el.value){if(!caption){caption=doc.createElement('figcaption');item.append(caption);}caption.textContent=el.value;}else caption?.remove();}
  update(doc);return true;
 }
 function action(op,el,{place=null}={}){
  if(op==='original'){
   const image=current()[Number(el.dataset.imageIndex)].querySelector('img'),src=image.getAttribute('src'),name=publicName(src,path());
   showOriginalImage(el,pending.get(name)?.blob??recoveredPicture(name)??new URL(src,url(path())).href,image.alt,t,'frameUploadNote');return;
  }
  if(op==='new'){checkpoint();create({place});update(doc);}
  else if(op==='new-image'){checkpoint();create({single:true,place});update(doc);}
  else if(op==='prev'||op==='next'){offset=Math.max(0,offset+(op==='prev'?-pageSize:pageSize));}
  else{const items=current(),i=Number(el.dataset.imageIndex),item=items[i];if(!item)return;checkpoint();
   if(op==='remove')item.remove();else if(op==='up')items[i-1]?.before(item);else if(op==='down')items[i+1]?.after(item);
   offset=Math.min(offset,Math.floor(Math.max(0,current().length-1)/pageSize)*pageSize);update(doc);
  }
  render();
 }
 // A picture used only as a background is referenced from the stylesheet.
 function cssPictures(){return new Set(pictureNamesIn(getCSS?.()??''));}
 function body(data,ownerPath=data.path,document=read(),held=new Set()){
  if(!pending.size)return null;
  const used=new Set([...usedPictures(document,ownerPath),...cssPictures()]);
  const pictures=[...pending.values()].filter(item=>used.has(item.name)&&!held.has(item.name));if(!pictures.length)return null;
  const control=new TextEncoder().encode(JSON.stringify({...data,pictures:pictures.map(({name,blob})=>({name,size:blob.size}))}));
  const size=new DataView(new ArrayBuffer(4));size.setUint32(0,control.length);return new Blob([size,control,...pictures.map(p=>p.blob)]);
 }
 function paint(canvas){for(const image of canvas.querySelectorAll('img[src]')){const src=image.getAttribute('src'),name=publicName(src,path()),preview=pending.get(name)?.preview??recoveredPicture(name);if(preview){image.dataset.observandaEditorImage=src;image.src=preview;if(image.hasAttribute('srcset')){image.dataset.observandaEditorSrcset=image.getAttribute('srcset');image.removeAttribute('srcset');}}}}
 // The block inspector adds a background picture through the same copies.
 const objectURLs=new Map();
 async function addPicture(file){
  const variants=await displayCopy(file,t);for(const item of variants)pending.set(item.name,item);
  inspectorPictures.add(variants.at(-1).name);
  return variants.at(-1).name;
 }
 // Pictures added from Edit section go straight into the page being edited: their copies are
 // kept with the site until it is saved, and the page shows them from those copies meanwhile.
 async function newFigures(document,files){
  const made=[];
  for(const file of files){
   const variants=await displayCopy(file,t),picture=variants.at(-1);
   // Kept like a picture added from the block inspector: the page uses it only once it is placed.
   for(const item of variants){pending.set(item.name,item);inspectorPictures.add(item.name);}
   const figure=document.createElement('figure'),link=document.createElement('a'),image=document.createElement('img'),src=relative(path(),picture.name);
   image.alt='';image.setAttribute('role','img');image.loading='lazy';image.width=picture.width;image.height=picture.height;
   link.href=src;link.dataset.galleryImage='';link.setAttribute('aria-haspopup','dialog');
   image.dataset.observandaEditorImage=src;image.src=picture.preview;
   if(variants.length>1){image.dataset.observandaEditorSrcset=variants.map(item=>relative(path(),item.name)+' '+item.width+'w').join(', ');image.sizes='auto, 100vw';}
   link.append(image);figure.append(link);made.push(figure);
  }
  return made;
 }
 // The same for pictures the website already holds: they are used where they are, not copied.
 function siteFigures(document,items){
  return items.map(({name,sizes})=>{
   const figure=document.createElement('figure'),link=document.createElement('a'),image=document.createElement('img'),src=relative(path(),name);
   image.alt='';image.setAttribute('role','img');image.loading='lazy';image.setAttribute('src',src);
   if(sizes){image.setAttribute('srcset',sizes.map(size=>relative(path(),size.name)+' '+size.width+'w').join(', '));image.setAttribute('sizes','auto, 100vw');}
   link.href=src;link.dataset.galleryImage='';link.setAttribute('aria-haspopup','dialog');
   link.append(image);figure.append(link);return figure;
  });
 }
 // A gallery in the page carries the viewer's labels, script and stylesheet.
 function prepare(document,grid){prepareViewer(document,grid,path());}
 function pendingURL(name){
  const item=pending.get(name);if(!item)return null;
  if(!objectURLs.has(name))objectURLs.set(name,URL.createObjectURL(item.blob));
  return objectURLs.get(name);
 }
 return {open,view,bind,action,input,body,paint,reset,acknowledged,trimHistory,hasPending:name=>pending.has(name),addPicture,pendingURL,newFigures,siteFigures,prepare};
}
