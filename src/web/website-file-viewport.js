import {websiteLayoutWidths,breakpointLabel,breakpointCondition,defaultBreakpoints,matchesWidth} from './website-breakpoint-model.js';
export {websiteLayoutWidths} from './website-breakpoint-model.js';
const presets={desktop:1440,tablet:768,phone:375};
// The alignment grid is drawn over the canvas in the editor window, never inside the page, so it is never saved.
const gridSteps=[8,16,24,48];
const breakpoint=width=>width<=websiteLayoutWidths.phone?'phone':width<=websiteLayoutWidths.tablet?'tablet':'desktop';

// Child pointer events are in document CSS pixels. Overlays drawn in the
// application window must use the displayed iframe rectangle, including zoom.
export function websiteFrameGeometry(frame){
 const bounds=frame.getBoundingClientRect(),scale=frame.offsetWidth?bounds.width/frame.offsetWidth:1;
 const left=bounds.left+frame.clientLeft*scale,top=bounds.top+frame.clientTop*scale;
 const host=frame.closest('[data-viewport-host]'),pane=host?.getBoundingClientRect()??bounds;
 const clipLeft=Math.max(pane.left,left),clipTop=Math.max(pane.top,top);
 const clipRight=Math.min(pane.left+(host?.clientWidth??pane.width),left+frame.clientWidth*scale);
 const clipBottom=Math.min(pane.top+(host?.clientHeight??pane.height),top+frame.clientHeight*scale);
 return {scale,left,top,clipLeft,clipRight,clipTop,clipBottom};
}

export function websiteFileViewport({esc,t,changed,getRanges=defaultBreakpoints}){
 let preset='desktop',width=presets.desktop,zoom='fit',custom=1024,observer=null,grid=0,tracking=0,offset='';
 function controls({readout=true,alignment=false}={}){
  const option=(key,text,current)=>'<option value="'+key+'"'+(key===current?' selected':'')+'>'+esc(text)+'</option>';
  const named=getRanges().filter(r=>!Object.hasOwn(presets,r.id));
  if(preset!=='custom'&&!Object.hasOwn(presets,preset)&&!named.some(r=>r.id===preset)){preset='custom';custom=width;}
  const choices=Object.entries(presets).map(([key,px])=>option(key,t(key)+' · '+px+' px',preset)).join('')+named.map(r=>option(r.id,r.name+' · '+breakpointCondition(r),preset)).join('');
  return '<label>'+esc(t('viewport'))+' <select data-website-file-viewport>'+choices+option('custom',t('viewportCustom'),preset)+'</select></label>'+
   '<label data-viewport-custom'+(preset==='custom'?'':' hidden')+'><input type="number" required min="1" max="16384" step="1" value="'+custom+'" aria-label="'+esc(t('viewportPixels'))+'" data-viewport-width> px</label>'+
   '<label>'+esc(t('viewportZoom'))+' <select data-viewport-zoom>'+option('fit',t('viewportFit'),zoom)+option('actual','100%',zoom)+'</select></label>'+
   (alignment?'<label title="'+esc(t('viewportGridHelp'))+'">'+esc(t('viewportGrid'))+' <select data-viewport-grid>'+option('0',t('viewportGridOff'),String(grid))+gridSteps.map(step=>option(String(step),t('viewportGridStep',{size:step}),String(grid))).join('')+'</select></label>':'')+
   (readout?'<output data-viewport-readout></output>':'');
 }
 // Only the editing canvas carries the alignment grid; a preview shows the site exactly as visitors see it.
 function frame(id,title,{alignment=false}={}){
  return '<div class="website-files-viewport" data-viewport-host><div data-viewport-surface><iframe id="'+id+'" class="website-files-canvas" title="'+esc(title)+'" sandbox="allow-same-origin"></iframe>'+(alignment?'<div class="website-files-grid" data-viewport-grid-layer aria-hidden="true" hidden></div>':'')+'</div></div>';
 }
 function measure(){
  const host=document.querySelector('[data-viewport-host]'),frame=host?.querySelector('iframe');
  if(!frame||!host.clientWidth||!host.clientHeight)return;
  const scale=zoom==='fit'?Math.min(1,host.clientWidth/width):1;
  const height=Math.max(1,Math.floor(host.clientHeight/scale));
  frame.parentElement.style.width=width*scale+'px';
  Object.assign(frame.style,{width:width+'px',height:height+'px',transform:'scale('+scale+')'});
  const range=breakpoint(width);
  const applicable=getRanges().filter(r=>matchesWidth(r,width)),customRanges=applicable.some(r=>!Object.hasOwn(presets,r.id));
  const label=customRanges?applicable.map(r=>breakpointLabel(r,t)+' '+breakpointCondition(r)).join(', '):range==='desktop'?'> '+websiteLayoutWidths.tablet+' px':range==='phone'?'≤ '+websiteLayoutWidths.phone+' px':(websiteLayoutWidths.phone+1)+'–'+websiteLayoutWidths.tablet+' px';
  // The readout names the screen and the zoom; the exact measurement is its tooltip.
  drawGrid(frame,scale);
  const percent=Math.round(scale*100),detail=t('viewportMeasured',{width,height,percent,range:label});
  const name=Object.hasOwn(presets,preset)?t(preset):getRanges().find(r=>r.id===preset)?.name??width+' px',text=t('viewportBrief',{name,percent});
  for(const readout of document.querySelectorAll('[data-viewport-readout]')){if(readout.textContent!==text)readout.textContent=text;readout.title=detail;readout.closest('summary')?.setAttribute('title',detail);}
 }
 // The grid follows the page as it scrolls, so its lines stay put against the content. The page is rewritten
 // inside the same frame as it is edited, which drops listeners on it, so the grid reads its scroll position
 // each frame while it is shown instead.
 function drawGrid(frame,scale){
  const layer=frame?.parentElement.querySelector('[data-viewport-grid-layer]');if(!layer)return;
  layer.hidden=!grid;if(!grid){cancelAnimationFrame(tracking);tracking=0;return;}
  const size=grid*scale;layer.style.backgroundSize=size+'px '+size+'px';offset='';
  const follow=()=>{
   if(!grid||!frame.isConnected){tracking=0;return;}
   const view=frame.contentWindow,next=(-((view?.scrollX??0)*scale)%size)+'px '+(-((view?.scrollY??0)*scale)%size)+'px';
   if(next!==offset){offset=next;layer.style.backgroundPosition=next;}
   tracking=requestAnimationFrame(follow);
  };
  cancelAnimationFrame(tracking);follow();
 }
 function change(input){
  if(input.matches('[data-website-file-viewport]')){
   preset=input.value;const range=getRanges().find(r=>r.id===preset);width=presets[preset]??range?.max??range?.min??custom;
   const label=document.querySelector('[data-viewport-custom]');label.hidden=preset!=='custom';
   if(!label.hidden){const field=label.querySelector('input');field.focus();field.select();}
  }else if(input.matches('[data-viewport-width]')){
   if(!input.reportValidity()||!Number.isInteger(input.valueAsNumber))return true;
   width=custom=input.valueAsNumber;
  }else if(input.matches('[data-viewport-zoom]'))zoom=input.value;
  else if(input.matches('[data-viewport-grid]')){grid=Number(input.value)||0;measure();return true;}
  else return false;
  measure();changed();return true;
 }
 function previewWidth(px){
  if(!Number.isInteger(px)||px<1||px>16384)return;
  preset='custom';width=custom=px;
  const select=document.querySelector('[data-website-file-viewport]'),label=document.querySelector('[data-viewport-custom]');
  if(select)select.value='custom';
  if(label){label.hidden=false;label.querySelector('input').value=String(px);}
  measure();changed();
 }
 function reset(){observer?.disconnect();observer=null;cancelAnimationFrame(tracking);tracking=0;}
 function bind(){
  reset();const host=document.querySelector('[data-viewport-host]');if(!host)return;
  observer=new ResizeObserver(measure);observer.observe(host);measure();
 }
 return {controls,frame,bind,reset,change,previewWidth,width:()=>width,breakpoint:()=>breakpoint(width)};
}
