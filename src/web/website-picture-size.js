import {layoutProtected} from './website-layout-composer.js';

// The size of a chosen picture: dragged by its corners in the page, or set first in its properties.
// Both write one rule, a share of the width the picture stands in, so it scales with the visitor's
// screen and keeps its proportions. The rule belongs to the screen size the page is shown at.
// On a small screen a share of the width can be too little to see: below this many pixels a picture stops shrinking.
const legible=160;
const sizeProperties=['width','min-width','max-width','height','aspect-ratio'],placeProperties=['display','margin-left','margin-right'];
const presets=[['pictureSizeSmall',25],['pictureSizeMedium',50],['pictureSizeLarge',75],['pictureSizeFull',100]];
const places=[['pictureLeft','0px','auto',0],['pictureCentre','auto','auto',.5],['pictureRight','auto','0px',1]];
const least=16;
// Up and down, a picture moves within the height of the row it stands in: the part that holds it
// (its column, or the picture with its caption) keeps its own height and sits at the top, middle or
// bottom of that row. The website's own rule for that part counts as the top unless it says otherwise.
const heights=[['pictureTop',null,['normal','stretch','start','flex-start','self-start','auto']],['pictureMiddle','center',['center']],['pictureBottom','end',['end','flex-end','self-end']]];
const roomNeeded=12;
const stops='body,main,article,header,footer,nav,aside,[data-website-instance]';
export function websitePictureSize({document,host,shadow,t,make,listen,signal,layout,isPicture,selected,mark,redraw}){
 const win=document.defaultView;
 const section=make('section');section.className='website-picture-size';section.dataset.pictureSize='';section.hidden=true;host.prepend(section);
 const heading=make('h3',t('pictureSize')),row=make('div'),slider=make('input'),label=make('label'),name=make('span',t('pictureWidth')),amount=make('input'),unit=make('span');
 row.className='website-picture-width';slider.type='range';slider.step='1';slider.setAttribute('aria-label',t('pictureWidth'));slider.dataset.pictureSlider='';
 amount.type='number';amount.step='1';amount.dataset.pictureWidth='';amount.setAttribute('aria-label',t('pictureWidth'));name.className='website-hidden-label';unit.setAttribute('aria-hidden','true');label.append(name,amount,unit);row.append(slider,label);
 const group=text=>{const node=make('div');node.className='website-picture-buttons';node.setAttribute('role','group');node.setAttribute('aria-label',text);return node;};
 const choice=(key,data)=>{const node=make('button',t(key));node.type='button';node.className='button';Object.assign(node.dataset,data);return node;};
 const sizes=group(t('pictureSize')),place=group(t('picturePlace')),placeTitle=make('h3',t('picturePlace')),height=group(t('pictureHeightPlace')),heightTitle=make('h3',t('pictureHeightPlace')),heightNote=make('p');
 for(const [key,share] of presets)sizes.append(choice(key,{pictureShare:String(share)}));
 for(const [index,[key]] of places.entries())place.append(choice(key,{picturePlace:String(index)}));
 for(const [index,[key]] of heights.entries())height.append(choice(key,{pictureHeight:String(index)}));heightNote.dataset.pictureHeightNote='';
 const note=make('p'),screen=make('p'),reset=choice('pictureSizeReset',{pictureReset:''});note.dataset.pictureNote='';
 section.append(heading,row,sizes,note,screen,placeTitle,place,heightTitle,height,heightNote,reset);

 // The corners of the chosen picture, and how large it is while it is dragged.
 const handles=['nw','ne','sw','se'].map(corner=>{const node=document.createElement('span');node.className='corner '+corner;node.dataset.corner=corner;node.hidden=true;node.setAttribute('aria-hidden','true');return node;});
 const tip=document.createElement('div');tip.className='tip';tip.hidden=true;shadow.append(...handles,tip);
 let node=null,facts=null,drag=null,seen='';
 const allowed=item=>Boolean(item&&isPicture(item)&&!item.closest(layoutProtected));

 // Lays the picture out at a given width for a moment, or while it is dragged. Nothing of it is saved.
 function hold(item){
  const own=item.getAttribute('style');
  return {
   show(width,most='none'){for(const [property,value] of [['transition','none'],['min-width','0'],['max-width',most],['width',width],['height','auto'],...(facts?.ratio&&item===node?[['aspect-ratio',facts.ratio]]:[])])item.style.setProperty(property,value,'important');return item.getBoundingClientRect();},
   // Chromium leaves an empty style attribute behind unless the attribute is read before it is removed.
   end(){if(own===null){item.getAttribute('style');item.removeAttribute('style');}else item.setAttribute('style',own);}
  };
 }
 // How the picture stands where it is: the width it can take, whether a share of that width works
 // there, which side stays in place when it grows, and whether the website's own rules outweigh ours.
 function measure(item){
  const shown=item.getBoundingClientRect(),computed=win.getComputedStyle(item),natural=item.localName==='img'&&item.naturalWidth?item.naturalWidth/item.naturalHeight:0;
  // A picture the website crops to a shape keeps that shape at every size.
  const box=item.offsetWidth&&item.offsetHeight?item.offsetWidth/item.offsetHeight:shown.width/shown.height;
  const ratio=natural&&computed.aspectRatio.startsWith('auto')&&Math.abs(box/natural-1)>.03?box.toFixed(4):null;
  facts=null;const held=hold(item);let full,half,third;
  try{full=held.show('100%');half=held.show('50%');third=held.show('33%','100%');}finally{held.end();}
  const share=full.width>least&&Math.abs(half.width*2-full.width)<=2,grown=full.width-half.width;
  const check=document.createElement('style');check.dataset.observandaEditor='';check.textContent='.ow-size-check.ow-size-check{transition:none;width:33%;max-width:100%;height:auto}';document.head.append(check);
  const own=item.getAttribute('class');item.classList.add('ow-size-check');const ours=item.getBoundingClientRect();
  if(own===null)item.removeAttribute('class');else item.setAttribute('class',own);check.remove();
  const strong=Math.abs(ours.width-third.width)>1||Math.abs(ours.height-third.height)>1&&!ratio;
  return {share,full:full.width,ratio,strong,anchor:share&&grown>1?Math.min(1,Math.max(0,(half.left-full.left)/grown)):0,most:share?100:Math.max(Math.round(shown.width),item.naturalWidth||0,400)};
 }
 // The nearest part holding the picture that stands in a row with room above or below it.
 function rowPart(item){
  let first=null;
  for(let part=item;part&&part.parentElement&&!part.matches(stops);part=part.parentElement){
   const parent=win.getComputedStyle(part.parentElement),kind=parent.display;
   const across=kind.endsWith('grid')||kind.endsWith('flex')&&!parent.flexDirection.startsWith('column');
   if(!across||part.closest(layoutProtected))continue;
   // How tall its content is, measured without changing the page: the edit history sees every change.
   const stood=part.getBoundingClientRect().height,range=document.createRange();range.selectNodeContents(part);
   const box=win.getComputedStyle(part),edges=['padding-top','padding-bottom','border-top-width','border-bottom-width'].reduce((sum,name)=>sum+(parseFloat(box.getPropertyValue(name))||0),0);
   const content=range.getBoundingClientRect().height+edges;
   // A picture in a line of text leaves a few pixels of line spacing under it: that is no room to move in.
   if(Math.max(stood,rowHeight(part))-content>roomNeeded)return {part,room:true};
   first??=part;
  }
  return {part:first,room:false};
 }
 // The height of the row: from the highest to the lowest edge of the parts that share it.
 function rowHeight(part){
  const own=part.getBoundingClientRect();let top=own.top,bottom=own.bottom;
  for(const other of part.parentElement.children){const r=other.getBoundingClientRect();if(r.height&&r.top<own.bottom&&r.bottom>own.top){top=Math.min(top,r.top);bottom=Math.max(bottom,r.bottom);}}
  return bottom-top;
 }
 const value=()=>node?facts.share?Math.min(100,Math.round(node.getBoundingClientRect().width/facts.full*100)):Math.round(node.getBoundingClientRect().width):0;
 const written=amount=>facts.share?amount+'%':amount+'px';
 const described=amount=>{const {width,height}=node.getBoundingClientRect();return (facts.share?t('pictureShown',{share:amount,width:Math.round(width),height:Math.round(height)}):t('pictureShownPixels',{width:Math.round(width),height:Math.round(height)}));};
 function save(properties){
  const item=node,priority=facts.strong?'important':'';
  if(!layout.applyNodes([{node:item,properties}],null,priority,layout.shownView()))note.textContent=t('pictureSizeFailed');
  else{seen='';follow();}
  redraw();
 }
 const resize=wanted=>{const amount=Math.max(1,Math.min(facts.most,Math.round(wanted))),width=facts.share?facts.full*amount/100:amount;save({width:written(amount),'min-width':'min(100%, '+Math.min(legible,Math.floor(width))+'px)','max-width':'100%',height:'auto','aspect-ratio':facts.ratio});};
 function paint(){
  const now=value();slider.min='1';slider.max=amount.max=String(facts.most);amount.min='1';
  if(section.ownerDocument.activeElement!==amount)amount.value=String(now);slider.value=String(now);unit.textContent=facts.share?'%':'px';
  sizes.hidden=!facts.share;for(const item of sizes.children)item.setAttribute('aria-pressed',String(Number(item.dataset.pictureShare)===now));
  const at=places.reduce((best,entry,index)=>Math.abs(entry[3]-facts.anchor)<Math.abs(places[best][3]-facts.anchor)?index:best,0);
  for(const item of place.children)item.setAttribute('aria-pressed',String(Number(item.dataset.picturePlace)===at));
  placeTitle.hidden=place.hidden=!facts.share;
  const {part,room}=rowPart(node),align=part?win.getComputedStyle(part).alignSelf:'normal',up=Math.max(0,heights.findIndex(entry=>entry[2].includes(align)));
  for(const item of height.children){item.disabled=!room;item.setAttribute('aria-pressed',String(room&&Number(item.dataset.pictureHeight)===up));}
  heightNote.textContent=room?'':t('pictureHeightFull');heightNote.hidden=room;
  note.textContent=described(now)+' '+t('pictureDragHint');
  screen.hidden=layout.shownView()==='desktop';screen.textContent=t('pictureSizeScreen',{screen:layout.shownLabel()});
  const style=layout.styles(layout.shownView())(node);reset.disabled=![...sizeProperties,'margin-left','margin-right'].some(property=>style.getPropertyValue(property));
 }
 // The fields follow the page: another picture, another screen size, an undone change.
 function follow(){
  if(!node?.isConnected||drag)return;
  const rect=node.getBoundingClientRect(),key=[rect.width,rect.height,win.innerWidth,node.className,layout.shownView()].join(' ');
  if(key===seen||!rect.width)return;seen=key;
  try{facts=measure(node);paint();}catch{section.hidden=true;}
 }
 function select(item){
  const next=allowed(item)?item:null;if(next!==node){node=next;seen='';facts=null;}
  section.hidden=!node;follow();
 }
 function position(){
  // They stay with the chosen picture whatever the pointer passes, but not above a window opened over it.
  const open=[...document.querySelectorAll('[popover]:popover-open:not([data-observanda-editor])')].at(-1);
  const corners=node?.isConnected&&facts&&!section.hidden&&(!open||open.contains(node))&&node.getBoundingClientRect().width>0;
  if(corners){const rect=node.getBoundingClientRect();for(const handle of handles)Object.assign(handle.style,{left:(handle.dataset.corner[1]==='w'?rect.left:rect.right)+'px',top:(handle.dataset.corner[0]==='n'?rect.top:rect.bottom)+'px'});}
  for(const handle of handles)handle.hidden=!corners;
  follow();
 }
 // The corner stays under the pointer: a centred picture grows on both sides of its middle.
 function start(event){
  if(event.button||!node)return;event.preventDefault();event.stopPropagation();
  const handle=event.currentTarget,right=handle.dataset.corner[1]==='e',rect=node.getBoundingClientRect();facts=measure(node);
  const follows=right?1-facts.anchor:facts.anchor;
  drag={id:event.pointerId,handle,x:event.clientX,y:event.clientY,width:rect.width,ratio:rect.width/rect.height,right,down:handle.dataset.corner[0]==='s',by:follows<.25?1:follows,held:hold(node),amount:null};
  handle.setPointerCapture(event.pointerId);mark(true);
 }
 function move(event){
  if(!drag||event.pointerId!==drag.id)return;
  const across=(event.clientX-drag.x)*(drag.right?1:-1)/drag.by,down=(event.clientY-drag.y)*(drag.down?1:-1)*drag.ratio;
  if(drag.amount===null&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<3)return;
  const width=Math.max(least,drag.width+(Math.abs(across)>=Math.abs(down)?across:down));
  drag.amount=Math.max(1,Math.min(facts.most,Math.round(facts.share?width/facts.full*100:width)));
  drag.held.show(written(drag.amount),'100%');
  tip.hidden=false;tip.textContent=described(drag.amount);
  Object.assign(tip.style,{left:Math.max(0,Math.min(win.innerWidth-tip.offsetWidth,event.clientX+12))+'px',top:Math.max(0,Math.min(win.innerHeight-tip.offsetHeight,event.clientY+12))+'px'});
  slider.value=amount.value=String(drag.amount);redraw();
 }
 function finish(keep){
  if(!drag)return;const {amount:chosen,held,handle,id}=drag;held.end();drag=null;tip.hidden=true;mark(false);
  if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
  if(keep&&chosen!==null)resize(chosen);else{seen='';follow();redraw();}
 }
 for(const handle of handles){
  listen(handle,'pointerdown',start);listen(handle,'pointermove',move);
  listen(handle,'pointerup',()=>finish(true));listen(handle,'pointercancel',()=>finish(false));listen(handle,'lostpointercapture',()=>finish(false));
 }
 for(const target of [document,section.ownerDocument])target.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();event.stopImmediatePropagation();finish(false);}},{capture:true,signal});
 // The slider shows each size as it moves and keeps the one it is left at.
 let sliding=null;
 listen(slider,'input',()=>{if(!node)return;sliding??=hold(node);sliding.show(written(Number(slider.value)),'100%');amount.value=slider.value;note.textContent=described(Number(slider.value));redraw();});
 listen(slider,'change',()=>{sliding?.end();sliding=null;if(node)resize(Number(slider.value));});
 listen(amount,'change',()=>{const chosen=Number(amount.value);if(!node)return;if(amount.value===''||!Number.isFinite(chosen)||chosen<1){seen='';amount.value=String(value());return;}amount.value=String(Math.min(facts.most,Math.round(chosen)));resize(chosen);});
 listen(amount,'keydown',event=>{if(event.key==='Enter'){event.preventDefault();amount.dispatchEvent(new Event('change'));}});
 listen(section,'click',event=>{
  const control=event.target.closest('button');if(!control||!node)return;
  if(control.dataset.pictureShare)resize(Number(control.dataset.pictureShare));
  else if(control.dataset.picturePlace){const [,left,right]=places[Number(control.dataset.picturePlace)];save({display:'block','margin-left':left,'margin-right':right});}
  else if(control.dataset.pictureHeight){
   const {part}=rowPart(node);if(!part)return;
   const [,wanted,tops]=heights[Number(control.dataset.pictureHeight)],ours=layout.styles(layout.shownView())(part).getPropertyValue('align-self');
   // The top is the website's own place unless the website itself puts the part elsewhere.
   const top=ours?null:tops.includes(win.getComputedStyle(part).alignSelf)?undefined:'start';
   const chosen=wanted??top;if(chosen===undefined)return;
   if(!layout.applyNodes([{node:part,properties:{'align-self':chosen}}],null,'',layout.shownView()))note.textContent=t('pictureSizeFailed');else{seen='';follow();}
   redraw();
  }
  else if(control.dataset.pictureReset!==undefined)save(Object.fromEntries([...sizeProperties,...placeProperties].map(property=>[property,null])));
 });
 return {select,position,refresh(){seen='';select(selected());},busy:()=>Boolean(drag)};
}
