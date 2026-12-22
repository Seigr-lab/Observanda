(function enhancePublicGalleries(doc,pictures){
 if(doc.documentElement.hasAttribute('data-gallery-ready'))return;
 doc.documentElement.setAttribute('data-gallery-ready','');
 const win=doc.defaultView;
 let dialog,frame,picture,caption,position,previous,next,download,zoom,close,play,thumbs,timer=0,playing=false,items=[],index=0,opener=null,labels=null,options={};
 // A slideshow moves on by itself every few seconds, from the last picture back to the first,
 // until the visitor pauses it or moves through the pictures themselves.
 const still=()=>win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const option=(gallery,name,fallback)=>gallery.getAttribute('data-viewer-'+name)||fallback;
 // Every control is a round icon button whose name is the gallery's own text, read aloud and shown on hover.
 const icons={previous:'<path d="M15 18l-6-6 6-6"/>',next:'<path d="M9 18l6-6-6-6"/>',close:'<path d="M18 6L6 18M6 6l12 12"/>',zoom:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',download:'<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',play:'<path d="M8 5v14l11-7z" fill="currentColor"/>',pause:'<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>'};
 const icon=(el,name,text)=>{el.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';el.setAttribute('aria-label',text);el.title=text;};
 function stop(){win.clearInterval(timer);timer=0;playing=false;if(play){icon(play,'play',labels?.play??'Play');play.setAttribute('aria-pressed','false');}}
 function start(){stop();playing=true;icon(play,'pause',labels?.pause??'Pause');play.setAttribute('aria-pressed','true');timer=win.setInterval(()=>show((index+1)%items.length),options.interval*1000);}
 const element=(tag,className)=>{const el=doc.createElement(tag);el.className=className;return el;};
 function fit(){frame.classList.remove('gallery-actual-size');zoom.setAttribute('aria-pressed','false');frame.scrollTop=frame.scrollLeft=0;picture.style.removeProperty('width');picture.style.removeProperty('height');}
 // The picture fills the space the viewer has: a drawing at any size, a photograph or screenshot up to twice
 // its own size, so a small one can still be read. Zoomed it is twice that, and never smaller than its own size.
 const vector=url=>/\.svg(?:[?#]|$)/i.test(url);
 function size(zoomed){
  const width=picture.naturalWidth||frame.clientWidth,height=picture.naturalHeight||frame.clientHeight,drawing=picture.classList.contains('public-gallery-vector');
  if(!picture.complete||!width||!height)return;
  let scale=Math.min(frame.clientWidth/width,frame.clientHeight/height,drawing?Infinity:2);
  if(zoomed)scale=Math.max(scale*2,drawing?0:1);
  picture.style.width=Math.round(width*scale)+'px';picture.style.height=Math.round(height*scale)+'px';
 }
 // Zooming keeps the point the visitor chose (the middle when the zoom button is used) under their pointer.
 function setZoom(actual,point){
  const box=picture.getBoundingClientRect(),area=frame.getBoundingClientRect();
  const fx=point&&box.width?(point.x-box.left)/box.width:.5,fy=point&&box.height?(point.y-box.top)/box.height:.5;
  frame.classList.toggle('gallery-actual-size',actual);zoom.setAttribute('aria-pressed',String(actual));size(actual);
  if(!actual){frame.scrollTop=frame.scrollLeft=0;return;}
  const left=picture.offsetLeft+fx*picture.offsetWidth,top=picture.offsetTop+fy*picture.offsetHeight;
  frame.scrollLeft=left-(point?point.x-area.left:frame.clientWidth/2);frame.scrollTop=top-(point?point.y-area.top:frame.clientHeight/2);
 }
 // Only a caption the author wrote is shown. A picture's description stands in for the picture for those
 // who cannot see it; it stays on the picture and is never shown as text beside it.
 const captionOf=node=>(node.closest('figure')?.querySelector('figcaption')?.textContent??'').trim();
 function measure(){dialog.classList.toggle('public-gallery-portrait',!!caption.textContent&&picture.naturalHeight>picture.naturalWidth);size(frame.classList.contains('gallery-actual-size'));frame.classList.add('gallery-zoomable');}
 function show(value,direction=0){
  index=value;const item=items[index];fit();if(!picture.isConnected)frame.append(picture);
  picture.alt=item.image.alt;picture.classList.toggle('public-gallery-vector',vector(item.href));picture.src=item.href;
  // The chosen transition plays again for every new picture; without one, a transition left from
  // another gallery's viewer never plays when the picture is put back.
  picture.classList.remove('public-gallery-enter');
  if(options.transition!=='none'&&!still()){picture.style.setProperty('--gallery-from',direction<0?'-1':'1');void picture.offsetWidth;picture.classList.add('public-gallery-enter');}
  caption.textContent=item.caption;
  position.hidden=!!options.single;position.textContent=labels.position.replace('{current}',String(index+1)).replace('{total}',String(items.length));
  previous.disabled=!options.loop&&index===0;next.disabled=!options.loop&&index===items.length-1;previous.hidden=next.hidden=items.length<2;
  download.href=item.href;download.download=new URL(item.href).pathname.split('/').at(-1);
  if(thumbs)for(const [i,thumb] of [...thumbs.children].entries()){thumb.setAttribute('aria-current',String(i===index));if(i===index)thumb.scrollIntoView?.({block:'nearest',inline:'nearest'});}
 }
 const step=delta=>{const target=index+delta;if(target<0||target>=items.length){if(!options.loop)return;show((target+items.length)%items.length,delta);return;}show(target,delta);};
 function create(){
  dialog=element('dialog','public-gallery-viewer');if(typeof dialog.showModal!=='function'){dialog=null;return false;}
  // The top bar holds where the visitor is and the tools; the arrows sit beside the picture.
  const bar=element('div','public-gallery-controls'),tools=element('div','public-gallery-tools'),stage=element('div','public-gallery-stage');
  const button=(action,place,extra='')=>{const el=element('button','public-gallery-button'+extra);el.type='button';el.addEventListener('click',action);place.append(el);return el;};
  position=element('p','public-gallery-position');position.setAttribute('role','status');bar.append(position,tools);
  play=button(()=>playing?stop():start(),tools);zoom=button(()=>setZoom(zoom.getAttribute('aria-pressed')!=='true'),tools);
  download=element('a','public-gallery-button public-gallery-download');tools.append(download);close=button(()=>dialog.close(),tools);
  previous=button(()=>{stop();step(-1);},stage,' public-gallery-arrow public-gallery-previous');
  frame=element('div','public-gallery-image');picture=element('img','');frame.append(picture);stage.append(frame);
  picture.addEventListener('load',measure);win.addEventListener('resize',()=>{if(dialog.open&&picture.complete)size(frame.classList.contains('gallery-actual-size'));});
  // Choosing the picture itself zooms in on that point and out again; with a mouse, dragging the
  // enlarged picture moves it (touch screens and trackpads scroll it on their own).
  let drag=null,dragged=false;
  frame.addEventListener('pointerdown',event=>{dragged=false;if(event.pointerType!=='mouse'||event.button!==0||!frame.classList.contains('gallery-actual-size'))return;drag={x:event.clientX,y:event.clientY,left:frame.scrollLeft,top:frame.scrollTop};frame.setPointerCapture?.(event.pointerId);event.preventDefault();});
  frame.addEventListener('pointermove',event=>{if(!drag)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)dragged=true;frame.scrollLeft=drag.left-dx;frame.scrollTop=drag.top-dy;});
  const release=()=>{drag=null;};frame.addEventListener('pointerup',release);frame.addEventListener('pointercancel',release);
  picture.addEventListener('click',event=>{if(dragged||!frame.classList.contains('gallery-zoomable'))return;stop();setZoom(!frame.classList.contains('gallery-actual-size'),{x:event.clientX,y:event.clientY});});
  next=button(()=>{stop();step(1);},stage,' public-gallery-arrow public-gallery-next');
  caption=element('p','public-gallery-caption');
  thumbs=element('div','public-gallery-thumbs');
  dialog.append(bar,stage,caption,thumbs);doc.body.append(dialog);
  thumbs.addEventListener('click',event=>{const thumb=event.target.closest('button[data-index]');if(!thumb)return;stop();const target=Number(thumb.dataset.index);show(target,target<index?-1:1);});
  dialog.addEventListener('keydown',event=>{if(event.altKey||event.ctrlKey||event.metaKey)return;if(event.key==='ArrowLeft'&&!previous.disabled){event.preventDefault();stop();step(-1);}if(event.key==='ArrowRight'&&!next.disabled){event.preventDefault();stop();step(1);}});
  dialog.addEventListener('close',()=>{stop();frame.classList.remove('gallery-zoomable');picture.removeAttribute('src');picture.remove();items=[];thumbs.replaceChildren();opener?.focus({preventScroll:true});opener=null;});
  return true;
 }
 // Spotlight: choosing a small picture shows it large; the large one opens the viewer.
 function spotlight(link,gallery){
  if(!gallery.classList.contains('gallery-layout-spotlight'))return false;
  const figure=link.closest('figure'),figures=[...gallery.children].filter(node=>node.matches('figure'));
  const current=figures.find(node=>node.classList.contains('gallery-current'))??figures[0];
  if(!figure||figure===current)return false;
  current?.classList.remove('gallery-current');figure.classList.add('gallery-current');
  for(const node of figures)node.querySelector('a[data-gallery-image]')?.removeAttribute('aria-current');link.setAttribute('aria-current','true');
  gallery.scrollIntoView?.({block:'nearest',behavior:still()?'auto':'smooth'});
  return true;
 }
 doc.addEventListener('click',event=>{
  const link=event.target.closest?.('a[data-gallery-image]'),gallery=link?.closest('[data-image-gallery]');
  if(!gallery||event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  if(spotlight(link,gallery)){event.preventDefault();return;}
  // A gallery can open each picture on its own instead: the link then works as an ordinary link.
  if(!link.hasAttribute('href')||gallery.dataset.galleryClick==='picture')return;
  if(!dialog&&!create())return;
  const candidates=[...gallery.querySelectorAll('a[data-gallery-image][href]')].filter(item=>item.closest('[data-image-gallery]')===gallery&&item.querySelector('img'));
  const selected=candidates.indexOf(link);if(selected<0)return;
  event.preventDefault();
  present(candidates.map(item=>{const image=item.querySelector('img');return {href:item.href,image,caption:captionOf(item)};}),selected,link,gallery.dataset,
   {backdrop:option(gallery,'backdrop','dark'),transition:option(gallery,'transition','none'),thumbnails:option(gallery,'thumbnails','off')==='on',interval:Number(option(gallery,'interval','5'))||5,download:option(gallery,'download','off')==='on',loop:option(gallery,'loop','off')==='on',size:option(gallery,'size','window')},
   gallery.dataset.galleryViewer==='slideshow'&&candidates.length>1);
 });
 function present(list,selected,origin,text,choices,slideshow){
  items=list;opener=origin;labels=text;options=choices;const candidates=list;
  dialog.className='public-gallery-viewer'+(options.single?' public-gallery-single':'')+' public-gallery-backdrop-'+options.backdrop+' public-gallery-transition-'+options.transition+' public-gallery-size-'+options.size;
  dialog.setAttribute('aria-label',labels.viewer);icon(previous,'previous',labels.previous);icon(next,'next',labels.next);icon(zoom,'zoom',labels.zoom);icon(close,'close',labels.close);icon(download,'download',labels.download);download.hidden=!options.download;
  thumbs.replaceChildren();thumbs.hidden=!options.thumbnails||candidates.length<2;
  if(options.thumbnails)candidates.forEach((item,i)=>{const thumb=element('button','public-gallery-thumb');thumb.type='button';thumb.dataset.index=String(i);const image=element('img','');image.src=item.image.currentSrc||item.image.src;image.alt='';thumb.setAttribute('aria-label',labels.position.replace('{current}',String(i+1)).replace('{total}',String(candidates.length)));thumb.append(image);thumbs.append(thumb);});
  play.hidden=!slideshow;
  show(selected);dialog.showModal();close.focus();if(slideshow&&!still())start();else stop();
 }
 // A lab book record's picture, and any other picture of the page its author chose to open at full
 // size, becomes, while it is shown and is not a link, a button that opens the viewer on it alone.
 // Pictures too small to be more than an icon are left as they are.
 const root=doc.documentElement,language=String(root.lang||'').toLowerCase().split('-')[0],words=pictures&&(pictures[language]??pictures.en);
 if(words){
  const clicks='a,button,label,.public-gallery-viewer,[data-image-gallery],[aria-hidden=true]',chrome='header,nav,footer,.site-logos,.website-entry-cover';
  const full=image=>image.getAttribute('srcset')?image.src:image.currentSrc||image.src;
  const named=image=>(image.alt||image.closest('figure')?.querySelector('figcaption')?.textContent||'').trim();
  const opens='[data-picture-opens=on]',record='.record-page,.media-figure,.website-feed-details,[data-observanda-part]';
  const candidate=image=>(image.matches(opens)||image.closest(record)&&!image.closest(chrome))&&!image.closest(clicks)&&[null,'img'].includes(image.getAttribute('role'))&&!image.hasAttribute('tabindex')&&!image.hasAttribute('usemap')&&(image.matches(opens)||image.closest('figure')||named(image));
  const shown=image=>{const box=image.getBoundingClientRect();return box.width>=48&&box.height>=48;};
  const roles=new WeakMap();
  const mark=image=>{
   const on=shown(image);if(on===image.hasAttribute('data-picture-viewer'))return;
   if(on){const name=named(image);roles.set(image,image.getAttribute('role'));image.setAttribute('data-picture-viewer','');image.setAttribute('role','button');image.tabIndex=0;image.setAttribute('aria-haspopup','dialog');image.setAttribute('aria-label',name?words.open.replace('{name}',name):words.openUnnamed);return;}
   for(const name of ['data-picture-viewer','role','tabindex','aria-haspopup','aria-label'])image.removeAttribute(name);
   if(roles.get(image))image.setAttribute('role',roles.get(image));
  };
  const images=[...doc.body.querySelectorAll('img')].filter(candidate);
  const sizes=win.ResizeObserver?new win.ResizeObserver(entries=>{for(const entry of entries)mark(entry.target);}):null;
  for(const image of images){image.addEventListener('load',()=>mark(image));mark(image);sizes?.observe(image);}
  if(!sizes)win.addEventListener('resize',()=>images.forEach(mark));
  const open=image=>{
   if(!dialog&&!create())return;
   present([{href:full(image),image,caption:captionOf(image)}],0,image,
    {viewer:words.viewer,close:words.close,zoom:words.zoom,download:words.download,previous:words.viewer,next:words.viewer,position:''},
    {backdrop:'dark',transition:'none',thumbnails:false,interval:5,download:false,loop:false,size:'full',single:true},false);
  };
  doc.addEventListener('click',event=>{
   const image=event.target.closest?.('img[data-picture-viewer]');
   if(!image||event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
   event.preventDefault();open(image);
  });
  doc.addEventListener('keydown',event=>{
   const image=event.target.closest?.('img[data-picture-viewer]');
   if(!image||event.altKey||event.ctrlKey||event.metaKey||!['Enter',' '].includes(event.key))return;
   event.preventDefault();open(image);
  });
 }
 // Carousel: arrows, a dot for each slide and, when chosen, slides that move on by themselves.
 for(const gallery of doc.querySelectorAll('.gallery-layout-carousel[data-image-gallery]')){
  const slides=[...gallery.children].filter(node=>node.matches('figure'));if(slides.length<2)continue;
  const labels=gallery.dataset,bar=element('div','gallery-carousel-controls'),seconds=Number(gallery.getAttribute('data-carousel-play'))||0;
  const control=(text,action)=>{const el=element('button','gallery-carousel-button site-visitor-button');el.type='button';el.textContent=text;el.addEventListener('click',action);return el;};
  let auto=0,current=0;
  const visible=()=>Math.max(1,Math.round(gallery.clientWidth/Math.max(1,slides[0].getBoundingClientRect().width)));
  const go=target=>{current=(target+slides.length)%slides.length;gallery.scrollTo({left:slides[current].offsetLeft-slides[0].offsetLeft,behavior:still()?'auto':'smooth'});mark();};
  const halt=()=>{win.clearInterval(auto);auto=0;if(toggle){toggle.textContent=labels.play??'Play';toggle.setAttribute('aria-pressed','false');}};
  const run=()=>{halt();auto=win.setInterval(()=>go(current+1>slides.length-visible()?0:current+1),seconds*1000);toggle.textContent=labels.pause??'Pause';toggle.setAttribute('aria-pressed','true');};
  const back=control(labels.previous??'Previous',()=>{halt();go(current-1);}),forward=control(labels.next??'Next',()=>{halt();go(current+1);});
  const dots=element('div','gallery-carousel-dots');
  if(gallery.getAttribute('data-carousel-dots')!=='off')slides.forEach((slide,i)=>{const dot=element('button','gallery-carousel-dot');dot.type='button';dot.setAttribute('aria-label',(labels.position??'{current} / {total}').replace('{current}',String(i+1)).replace('{total}',String(slides.length)));dot.addEventListener('click',()=>{halt();go(i);});dots.append(dot);});
  const toggle=seconds?control(labels.play??'Play',()=>auto?halt():run()):null;
  function mark(){for(const [i,dot] of [...dots.children].entries())dot.setAttribute('aria-current',String(i===current));}
  // The dot follows the slide the visitor has scrolled to.
  let settle=0;gallery.addEventListener('scroll',()=>{win.clearTimeout(settle);settle=win.setTimeout(()=>{const left=gallery.scrollLeft,width=slides[0].getBoundingClientRect().width||1;current=Math.min(slides.length-1,Math.round(left/width));mark();},120);},{passive:true});
  bar.append(back,dots,forward,...(toggle?[toggle]:[]));gallery.after(bar);mark();
  // Moving on by itself stops while the visitor points at or works in the carousel.
  gallery.addEventListener('pointerenter',()=>{if(auto)halt();});gallery.addEventListener('focusin',()=>{if(auto)halt();});
  if(seconds&&!still())run();
 }
 // Spotlight: the large picture is marked for screen readers.
 for(const gallery of doc.querySelectorAll('.gallery-layout-spotlight[data-image-gallery]'))gallery.querySelector('figure a[data-gallery-image]')?.setAttribute('aria-current','true');
})(document,{"en":{"open":"Open the picture at full size: {name}","openUnnamed":"Open the picture at full size","viewer":"Picture at full size","close":"Close the picture","zoom":"Actual image size","download":"Download image"},"ca":{"open":"Obre la imatge a mida completa: {name}","openUnnamed":"Obre la imatge a mida completa","viewer":"Imatge a mida completa","close":"Tanca la imatge","zoom":"Mida real de la imatge","download":"Descarrega la imatge"},"es":{"open":"Abrir la imagen a tamaño completo: {name}","openUnnamed":"Abrir la imagen a tamaño completo","viewer":"Imagen a tamaño completo","close":"Cerrar la imagen","zoom":"Tamaño real de la imagen","download":"Descargar imagen"},"nb":{"open":"Åpne bildet i full størrelse: {name}","openUnnamed":"Åpne bildet i full størrelse","viewer":"Bilde i full størrelse","close":"Lukk bildet","zoom":"Faktisk bildestørrelse","download":"Last ned bilde"},"nn":{"open":"Opne biletet i full storleik: {name}","openUnnamed":"Opne biletet i full storleik","viewer":"Bilete i full storleik","close":"Lukk biletet","zoom":"Faktisk biletstorleik","download":"Last ned bilete"}});
