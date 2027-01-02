// The elements of the interactive surface view: chooser, drawing area, legend and
// tools. It builds them once and reflects the state it is given; what a control does
// is decided by the handlers of the viewer. No ids, so several can share a page.
import {surfaceColorScale} from './surface-axes.js';
import {paletteColor,surfaceHuePalette,surfacePalette,surfaceSlots} from './surface-geometry.js';
import {paintShapes} from './surface-viewer-stage.js';

export function make(document,tag,{text,...attributes}={},...children){
 const node=document.createElement(tag);
 for(const [name,value] of Object.entries(attributes)){if(value===false||value===null||value===undefined)continue;if(name==='class')node.className=value;else node.setAttribute(name,value===true?'':String(value));}
 if(text!==undefined)node.textContent=text;
 node.append(...children.filter(Boolean));return node;
}
export function surfaceControls(document,{translate,title,handlers,allowSave}){
 const el=(...args)=>make(document,...args),t=translate;
 const button=(text,press,attributes={})=>{const b=el('button',{type:'button',text,...attributes});b.addEventListener('click',press);return b;};
 const canvas=el('canvas',{class:'sv-canvas',tabindex:'0',role:'application','aria-label':t('canvasLabel',{title}),'aria-description':t('canvasHelp')}),overlay=el('canvas',{class:'sv-overlay','aria-hidden':'true'});
 const readout=el('div',{class:'sv-readout',hidden:true,'aria-hidden':'true'}),message=el('div',{class:'sv-message',hidden:true,role:'status'}),live=el('div',{class:'sv-live',role:'status','aria-live':'polite'});
 const stage=el('div',{class:'sv-stage'},canvas,overlay,readout,message);
 // Chooser: a tick shows a surface, its name puts its numbers on the axes.
 const chips=el('div',{class:'sv-chips',role:'group','aria-label':t('chooserLabel'),'aria-description':t('chooserHelp')});
 const ways=el('div',{class:'sv-segmented',role:'group','aria-label':t('togetherLabel')}),over=button(t('superposed'),()=>handlers.way('overlay')),beside=button(t('sideBySide'),()=>handlers.way('side'));ways.append(over,beside);
 const chooser=el('div',{class:'sv-chooser'},chips,ways);let rows=[];
 const legend=el('div',{class:'sv-legend'}),scale=el('div',{class:'sv-scale'}),scaleName=el('div',{class:'sv-scale-name'}),scaleCanvas=el('canvas',{'aria-hidden':'true'}),notes=el('ul',{class:'sv-notes'});scale.append(scaleName,scaleCanvas);legend.append(scale,notes);

 const slider=(name,range,input,change=()=>{})=>{
  const control=el('input',{type:'range',...range}),label=el('span',{text:name});control.addEventListener('input',()=>input(Number(control.value)));control.addEventListener('change',()=>change(Number(control.value)));
  return {control,label,box:el('label',{class:'sv-slider'},label,control)};
 };
 const tick=(name,input,help)=>{const control=el('input',{type:'checkbox'}),label=el('span',{text:name});control.addEventListener('change',()=>input(control.checked));return {control,label,box:el('label',{class:'sv-check',title:help},control,label)};};
 const height=slider(t('height'),{min:.15,max:2.2,step:.01},v=>handlers.height(v,true),v=>handlers.height(v,false));
 const through=slider(t('seeThrough'),{min:0,max:.85,step:.01},v=>handlers.opacity(1-v));
 const lines=tick(t('linesToggle_measured'),handlers.lines),same=tick(t('sameScale'),handlers.sameScale,t('sameScaleHelp'));
 const turn=button(t('turnSlowly'),handlers.turn,{'aria-pressed':'false'}),cuts=button(t('cuts'),handlers.cuts,{'aria-pressed':'false'}),save=allowSave?button(t('savePicture'),handlers.save,{class:'sv-save'}):null;
 const views=el('div',{class:'sv-buttons',role:'group','aria-label':t('viewLabel')},...['front','side','top','reset'].map(name=>button(t(name),()=>handlers.look(name))),button(t('closer'),()=>handlers.zoom(1/1.25)),button(t('farther'),()=>handlers.zoom(1.25)),turn);
 const tools=el('div',{class:'sv-tools'},views,el('div',{class:'sv-group'},height.box,through.box),el('div',{class:'sv-group'},lines.box,same.box),el('div',{class:'sv-group sv-last'},cuts,save));
 const work=el('div',{class:'sv-work'},stage),root=el('div',{class:'surface-viewer',role:'group','aria-label':t('viewerLabel',{title})},chooser,work,legend,tools,el('p',{class:'sv-hint',text:t('hint')}),live);

 // One row of the chooser for every surface of the figure.
 function list(surfaces){
  chips.textContent='';chooser.hidden=surfaces.length<2;
  rows=surfaces.map((surface,i)=>{
   const input=el('input',{type:'checkbox','aria-label':t('showSurface',{name:surface.name})}),swatch=el('span',{class:'sv-swatch','aria-hidden':'true'}),name=button('',()=>handlers.choose(i),{class:'sv-name'});
   name.append(el('span',{class:'sv-number',text:String(i+1)}),el('span',{text:surface.name}));input.addEventListener('change',()=>handlers.tick(i,input.checked));
   const chip=el('div',{class:'sv-chip'},el('label',{class:'sv-tick'},input,swatch),name);
   // Pointing at a name, or reaching it by keyboard, brings its surface forward.
   chip.addEventListener('pointerenter',()=>handlers.light(i));chip.addEventListener('pointerleave',()=>handlers.light(null));name.addEventListener('focus',()=>{if(name.matches(':focus-visible'))handlers.light(i);});name.addEventListener('blur',()=>handlers.light(null));
   chips.append(chip);return {chip,input,swatch,name,surface};
  });
 }
 function reflect(state,{entries,surfaces,reducedMotion}){
  const several=state.shown.length>1,overlaid=several&&state.way==='overlay',slots=surfaceSlots(state.shown),lead=surfaces[state.lead];
  rows.forEach((row,i)=>{
   const at=state.shown.indexOf(i),on=at>=0;row.input.checked=on;row.chip.classList.toggle('is-on',on);row.chip.classList.toggle('is-lead',on&&i===state.lead);
   row.name.setAttribute('aria-pressed',String(on&&i===state.lead));row.name.title=t(several?'readSurface':'openSurface',{name:row.surface.name});
   const palette=!on?null:overlaid?surfaceHuePalette(slots[at]):surfacePalette(Boolean(row.surface.color?.cyclic));
   row.swatch.style.background=palette?'linear-gradient(to right,'+[.08,.35,.62,.92].map(f=>paletteColor(palette,f)).join()+')':'';
  });
  over.setAttribute('aria-pressed',String(several&&state.way==='overlay'));beside.setAttribute('aria-pressed',String(several&&state.way==='side'));ways.hidden=state.kept.length<2;
  const single=!several,tube=lead?.form==='tube';
  height.control.value=state.height;through.control.value=1-state.opacity[several?'overlay':'single'];through.box.hidden=!(overlaid||single&&tube);through.label.textContent=t(single?'seeInside':'seeThrough');
  lines.control.checked=state.lines;lines.label.textContent=t('linesToggle_'+(lead?.basis??'measured'));lines.control.disabled=entries.length>0&&!entries.some(e=>e.lines.u.length||e.lines.v.length);
  same.control.checked=state.sameScale;same.box.hidden=single;cuts.hidden=several;cuts.setAttribute('aria-pressed',String(single&&state.cuts.open));turn.hidden=reducedMotion;turn.setAttribute('aria-pressed',String(state.turning));
 }
 // layer is null where no one colour scale holds for everything on show.
 function explain(layer,name,sentences,colors,language,ratio){
  notes.textContent='';for(const text of sentences)notes.append(el('li',{text}));
  scale.hidden=!layer;if(!layer)return;
  scaleName.textContent=name;
  const ctx=scaleCanvas.getContext('2d'),shapes=surfaceColorScale(layer,{language,width:220,size:12,measure:text=>{ctx.font='12px '+colors.font;return ctx.measureText(text).width;}});
  const w=Math.ceil(shapes.width)+2,h=Math.ceil(shapes.height)+2;scaleCanvas.width=w*ratio;scaleCanvas.height=h*ratio;scaleCanvas.style.width=w+'px';scaleCanvas.style.height=h+'px';
  ctx.scale(ratio,ratio);paintScale(ctx,shapes,colors);
 }
 function retitle(title){canvas.setAttribute('aria-label',t('canvasLabel',{title}));root.setAttribute('aria-label',t('viewerLabel',{title}));}
 return {root,work,stage,canvas,overlay,readout,message,live,cutsButton:cuts,turnButton:turn,retitle,list,reflect,explain,el,button};
}
export function paintScale(ctx,shapes,colors){
 for(const c of shapes.cells){ctx.fillStyle=c.color;if(c.d)ctx.fill(new Path2D(c.d));else ctx.fillRect(c.x,c.y,c.w,c.h);}
 paintShapes(ctx,shapes,{...colors,halo:null});
}
