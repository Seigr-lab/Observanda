// Progressive enhancement of published, explicitly selected gallery images.
// Ordinary image links remain usable when scripts or <dialog> are unavailable.
// Each gallery chooses how its viewer looks and moves (data-viewer-*), and a carousel or
// spotlight gallery gets its own controls on the page.
export function enhancePublicGalleries(doc){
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
 function fit(){frame.classList.remove('gallery-actual-size');zoom.setAttribute('aria-pressed','false');frame.scrollTop=frame.scrollLeft=0;}
 function show(value,direction=0){
  index=value;const link=items[index],image=link.querySelector('img');fit();if(!picture.isConnected)frame.append(picture);
  picture.alt=image.alt;picture.src=link.href;
  // The chosen transition plays again for every new picture; without one, a transition left from
  // another gallery's viewer never plays when the picture is put back.
  picture.classList.remove('public-gallery-enter');
  if(options.transition!=='none'&&!still()){picture.style.setProperty('--gallery-from',direction<0?'-1':'1');void picture.offsetWidth;picture.classList.add('public-gallery-enter');}
  caption.textContent=link.closest('figure')?.querySelector('figcaption')?.textContent||image.alt;
  position.textContent=labels.position.replace('{current}',String(index+1)).replace('{total}',String(items.length));
  previous.disabled=!options.loop&&index===0;next.disabled=!options.loop&&index===items.length-1;previous.hidden=next.hidden=items.length<2;
  download.href=link.href;download.download=new URL(link.href).pathname.split('/').at(-1);
  if(thumbs)for(const [i,thumb] of [...thumbs.children].entries()){thumb.setAttribute('aria-current',String(i===index));if(i===index)thumb.scrollIntoView?.({block:'nearest',inline:'nearest'});}
 }
 const step=delta=>{const target=index+delta;if(target<0||target>=items.length){if(!options.loop)return;show((target+items.length)%items.length,delta);return;}show(target,delta);};
 function create(){
  dialog=element('dialog','public-gallery-viewer');if(typeof dialog.showModal!=='function'){dialog=null;return false;}
  // The top bar holds where the visitor is and the tools; the arrows sit beside the picture.
  const bar=element('div','public-gallery-controls'),tools=element('div','public-gallery-tools'),stage=element('div','public-gallery-stage');
  const button=(action,place,extra='')=>{const el=element('button','public-gallery-button'+extra);el.type='button';el.addEventListener('click',action);place.append(el);return el;};
  position=element('p','public-gallery-position');position.setAttribute('role','status');bar.append(position,tools);
  play=button(()=>playing?stop():start(),tools);zoom=button(()=>{const actual=zoom.getAttribute('aria-pressed')!=='true';zoom.setAttribute('aria-pressed',String(actual));frame.classList.toggle('gallery-actual-size',actual);},tools);
  download=element('a','public-gallery-button public-gallery-download');tools.append(download);close=button(()=>dialog.close(),tools);
  previous=button(()=>{stop();step(-1);},stage,' public-gallery-arrow public-gallery-previous');
  frame=element('div','public-gallery-image');picture=element('img','');frame.append(picture);stage.append(frame);
  next=button(()=>{stop();step(1);},stage,' public-gallery-arrow public-gallery-next');
  caption=element('p','public-gallery-caption');
  thumbs=element('div','public-gallery-thumbs');
  dialog.append(bar,stage,caption,thumbs);doc.body.append(dialog);
  thumbs.addEventListener('click',event=>{const thumb=event.target.closest('button[data-index]');if(!thumb)return;stop();const target=Number(thumb.dataset.index);show(target,target<index?-1:1);});
  dialog.addEventListener('keydown',event=>{if(event.altKey||event.ctrlKey||event.metaKey)return;if(event.key==='ArrowLeft'&&!previous.disabled){event.preventDefault();stop();step(-1);}if(event.key==='ArrowRight'&&!next.disabled){event.preventDefault();stop();step(1);}});
  dialog.addEventListener('close',()=>{stop();picture.removeAttribute('src');picture.remove();items=[];thumbs.replaceChildren();opener?.focus({preventScroll:true});opener=null;});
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
  event.preventDefault();items=candidates;opener=link;labels=gallery.dataset;
  options={backdrop:option(gallery,'backdrop','dark'),transition:option(gallery,'transition','none'),thumbnails:option(gallery,'thumbnails','off')==='on',interval:Number(option(gallery,'interval','5'))||5,download:option(gallery,'download','off')==='on',loop:option(gallery,'loop','off')==='on',size:option(gallery,'size','window')};
  dialog.className='public-gallery-viewer public-gallery-backdrop-'+options.backdrop+' public-gallery-transition-'+options.transition+' public-gallery-size-'+options.size;
  dialog.setAttribute('aria-label',labels.viewer);icon(previous,'previous',labels.previous);icon(next,'next',labels.next);icon(zoom,'zoom',labels.zoom);icon(close,'close',labels.close);icon(download,'download',labels.download);download.hidden=!options.download;
  thumbs.replaceChildren();thumbs.hidden=!options.thumbnails||candidates.length<2;
  if(options.thumbnails)candidates.forEach((item,i)=>{const thumb=element('button','public-gallery-thumb');thumb.type='button';thumb.dataset.index=String(i);const image=element('img','');image.src=item.querySelector('img').currentSrc||item.querySelector('img').src;image.alt='';thumb.setAttribute('aria-label',labels.position.replace('{current}',String(i+1)).replace('{total}',String(candidates.length)));thumb.append(image);thumbs.append(thumb);});
  const slideshow=gallery.dataset.galleryViewer==='slideshow'&&candidates.length>1;play.hidden=!slideshow;
  show(selected);dialog.showModal();close.focus();if(slideshow&&!still())start();else stop();
 });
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
}
