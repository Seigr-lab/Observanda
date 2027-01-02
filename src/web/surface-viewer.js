// The interactive view of a 3D surface figure. It lives wholly inside its host: no
// ids, no globals, and nothing is left on the page after dispose.
//
// mountSurfaceViewer(host,options) -> {update(figure),view(),picture(),dispose()}
//  figure      a complete figure, or
//  load        {figure, surface(id,{signal})}: figure is a header, or a function or
//              promise that gives one; surface gives one complete or packed surface
//  translate   translate(key,args) over the surfaceViewer messages
//  language    the reader's language, otherwise the one the page declares
//  onChange    called with view() after the reader changed something
//  onUnavailable  called when the browser cannot draw in 3D; the host is left empty
import {shownSurfaces,surfaceHuePalette,surfaceSlots,clampPitch,HOME_DIRECTION,MAX_SUPERPOSED,MAX_SIDE} from './surface-geometry.js';
import {withUnit,surfaceNotes,colorName,originText} from './surface-labels.js';
import {unpackSurface} from './surface-figure-model.js';
import {createSurfaceRenderer} from './surface-viewer-gl.js';
import {createSurfaceStage} from './surface-viewer-stage.js';
import {surfaceControls} from './surface-viewer-controls.js';
import {surfaceCuts,middleCuts} from './surface-viewer-cuts.js';
import {surfaceInput} from './surface-viewer-input.js';
import {givenValue,nextGiven,nearestGiven} from './surface-viewer-probe.js';
import {surfacePicture} from './surface-viewer-picture.js';
import {surfaceTheme} from './surface-viewer-theme.js';

const LOOKS={front:[0,.06],side:[-Math.PI/2,.06],top:[0,Math.PI/2-.001]},NEAREST=.08,FARTHEST=6;
const ARROWS={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
const turned=yaw=>yaw-2*Math.PI*Math.round(yaw/(2*Math.PI));
const limit=(value,low,high)=>Math.max(low,Math.min(high,value));
const fileName=title=>(title.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,80)||'surface')+'.png';
const inOrder=list=>[...new Set(list)].sort((a,b)=>a-b);

export function mountSurfaceViewer(host,{figure=null,load=null,translate,language,reducedMotion,onChange=()=>{},onUnavailable,allowSave=true}={}){
 if(typeof translate!=='function')throw new TypeError('A translate function is required');
 const document=host.ownerDocument,window=document.defaultView,t=translate;
 language??=host.closest('[lang]')?.lang||'en';
 const stillness=window.matchMedia('(prefers-reduced-motion: reduce)'),calm=()=>reducedMotion??stillness.matches,words={translate,language};
 const stopLoading=new window.AbortController();
 let header=null,surfaces=[],status=[],state=null,settings='',ui=null,stage=null,renderer=null,theme=null,colors=null,cuts=null,input=null;
 let frame=0,last=0,tween=null,spin=null,mark=null,reading=false,height=null,disposed=false,lost=false,visible=true,changing=0,speaking=0,noticing=0,notice='',failed=false;
 const camera={yaw:HOME_DIRECTION.yaw,pitch:HOME_DIRECTION.pitch,zoom:1,shift:[0,0,0]},observers=[];

 // What the figure asks for becomes what is on show. state.shown is on show now;
 // state.kept is the stored choice, which one surface seen alone leaves as it is.
 function adopt(next){
  const {view}=next,lead=Math.max(0,next.surfaces.findIndex(s=>s.id===view.selected)),chosen=next.surfaces.flatMap((s,i)=>i===lead||view.shown?.includes(s.id)?[i]:[]),kept=view.arrangement==='single'?chosen:shownSurfaces(next),alone=view.arrangement==='single'||kept.length<2;
  state={shown:alone?[lead]:kept,kept,lead,way:view.arrangement==='side'?'side':'overlay',sameScale:view.sameScale,height:limit(view.height,.15,2.2),lines:view.measuredLines,lit:null,turning:false,
   opacity:{single:alone?view.opacity:1,overlay:!alone&&view.arrangement==='overlay'?view.opacity:.72},cuts:{open:false,on:[true,true],at:null,key:''}};
  Object.assign(camera,{yaw:view.camera.yaw,pitch:clampPitch(view.camera.pitch),zoom:limit(view.camera.zoom,NEAREST,FARTHEST),shift:[0,0,0]});tween=spin=null;
 }
 const several=()=>state.shown.length>1,ready=()=>state.shown.filter(i=>status[i]==='ready'),arrangement=()=>ready().length>1?state.way:'single';
 const view=()=>({
  arrangement:several()?state.way:'single',selected:header.surfaces[state.lead].id,shown:state.kept.map(i=>header.surfaces[i].id),sameScale:state.sameScale,height:state.height,
  opacity:limit(state.opacity[several()?'overlay':'single'],.15,1),measuredLines:state.lines,camera:{yaw:turned(camera.yaw),pitch:camera.pitch,zoom:camera.zoom}
 });
 const look=()=>({opacity:state.opacity[arrangement()==='overlay'?'overlay':'single'],lines:state.lines,lit:state.lit,dark:colors.dark,cuts:state.cuts.open&&state.cuts.at?state.cuts.at.map((at,n)=>state.cuts.on[n]?at:-1):null});
 function changed(){window.clearTimeout(changing);changing=window.setTimeout(()=>onChange(view()),250);}

 // ---- drawing, only when something changed -----------------------------------
 function request(){if(!frame&&!disposed&&state)frame=window.requestAnimationFrame(step);}
 function step(now){
  frame=0;const passed=last?Math.min(.05,(now-last)/1000):.016;let moving=false;
  if(height!==null){
   const {drag}=height;height=null;stage.shape(state.height,drag);if(renderer)stage.reshape(renderer);if(!drag)explain();refreshMark();
  }
  if(tween){
   const k=Math.min(1,(now-(tween.start??=now))/420),e=1-(1-k)**3;
   for(const name of ['yaw','pitch','zoom'])camera[name]=tween.from[name]+(tween.to[name]-tween.from[name])*e;
   camera.shift=tween.from.shift.map((v,i)=>v+(tween.to.shift[i]-v)*e);if(k===1){tween=null;changed();}else moving=true;
  }else if(spin){
   camera.yaw-=spin.x*passed;camera.pitch=clampPitch(camera.pitch+spin.y*passed);const slower=Math.exp(-passed*4.5);spin.x*=slower;spin.y*=slower;if(Math.hypot(spin.x,spin.y)<.03){spin=null;changed();}else moving=true;
  }else if(state.turning&&visible){camera.yaw+=passed*.22;moving=true;}
  for(const e of stage.entries)if(e.move<1){e.move=Math.min(1,e.move+passed/.45);if(e.move<1)moving=true;}
  paint();last=moving?now:0;if(moving)request();
 }
 const nothing={render(){}};
 function paint(){stage.draw(renderer??nothing,camera,look(),colors,mark);cuts.draw(colors,ratio(),mark);placeReadout();}
 const ratio=()=>Math.min(2,window.devicePixelRatio||1);
 const sizeCanvases=(w,h,r)=>{for(const canvas of [ui.canvas,ui.overlay]){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);}stage.resize(w,h,r);};
 function measure(){
  const w=Math.round(ui.stage.clientWidth),h=Math.round(ui.stage.clientHeight),r=ratio();
  if(!w||!h||stage.size.w===w&&stage.size.h===h&&stage.size.ratio===r)return false;
  sizeCanvases(w,h,r);return true;
 }
 function go(target){
  spin=null;stopTurning();
  const to={yaw:camera.yaw,pitch:camera.pitch,zoom:camera.zoom,shift:camera.shift,...target};if(target.yaw!==undefined)to.yaw=camera.yaw+turned(target.yaw-camera.yaw);
  if(calm()){Object.assign(camera,to);tween=null;changed();}else tween={from:{...camera},to,start:null};
  request();
 }
 function stopTurning(){if(state?.turning){state.turning=false;ui.turnButton.setAttribute('aria-pressed','false');changed();}}

 // ---- what is on show ---------------------------------------------------------
 function rebuild(){
  const indices=ready();mark=null;ui.readout.hidden=true;reading=false;height=null;
  stage.show({surfaces:indices.map(i=>surfaces[i]),indices,arrangement:arrangement(),sameScale:state.sameScale,lead:state.lead,height:state.height});
  for(const e of stage.entries){if(calm())e.from=null;if(e.from)e.move=0;}
  if(renderer)stage.upload(renderer);
  const [first]=stage.entries,only=several()?null:first??null;
  if(only){const P=only.layer.prepared,key=[P.fx.n,P.fy.n,P.tube].join();if(state.cuts.key!==key){state.cuts.key=key;state.cuts.at=middleCuts(P);}}
  cuts.set(only,state.cuts);reflect();explain();say();request();
  for(const i of state.shown)fetchSurface(i);
 }
 function reflect(){ui.reflect(state,{entries:stage.entries,surfaces:header.surfaces,reducedMotion:calm()});cuts.root.hidden=several()||!state.cuts.open||!stage.entries.length;}
 // The colour scale that holds for everything on show, or the one of the leading surface.
 function legend(){
  const {entries}=stage,lead=entries.find(e=>e.layer.index===state.lead)??entries[0];if(!lead||arrangement()==='overlay')return {lead,layer:null,name:''};
  const P=lead.layer.prepared,shared=entries.every(e=>{const Q=e.layer.prepared;return Q.cmin===P.cmin&&Q.cmax===P.cmax&&Q.cyclic===P.cyclic;}),name=colorName(lead.layer,t);
  return {lead,layer:lead.layer,name:shared?name:t('onlyFor',{name,number:lead.layer.number})};
 }
 const sentences=lead=>[...lead?surfaceNotes(stage.entries.map(e=>e.layer),{arrangement:arrangement(),lead:lead.layer,lines:stage.entries.map(e=>e.lines),showLines:state.lines,translate,language}):[],...header.note?.trim()?[header.note.trim()]:[]];
 function explain(){const {lead,layer,name}=legend();ui.explain(layer,name,sentences(lead),colors,language,ratio());}
 function fetchSurface(i){
  if(status[i]||!load?.surface)return;
  status[i]='loading';const part=header.surfaces[i],own=header;say();
  Promise.resolve().then(()=>load.surface(part.id,{signal:stopLoading.signal})).then(found=>{
   if(disposed||header!==own)return;
   surfaces[i]=Array.isArray(found.heights)&&Array.isArray(found.x?.values)?found:unpackSurface(part,found);status[i]='ready';if(state.shown.includes(i))rebuild();
  }).catch(()=>{if(disposed||header!==own)return;status[i]='failed';say();});
 }

 // ---- messages and readout ----------------------------------------------------
 function say(){
  const waiting=state?.shown.find(i=>status[i]==='loading'),broken=state?.shown.find(i=>status[i]==='failed');
  const text=lost?t('paused'):failed?t('figureFailed'):broken!==undefined?t('loadFailed',{name:header.surfaces[broken].name}):waiting!==undefined?t('loading',{number:waiting+1}):notice;
  ui.message.textContent=text;ui.message.hidden=!text;
  if(!lost&&failed)ui.message.append(ui.button(t('retry'),()=>{failed=false;say();void loadFigure();}));
  else if(!lost&&broken!==undefined)ui.message.append(ui.button(t('retry'),()=>{for(const i of state.shown)if(status[i]==='failed')status[i]=undefined;for(const i of state.shown)fetchSurface(i);}));
 }
 function tell(text){notice=text;say();window.clearTimeout(noticing);noticing=window.setTimeout(()=>{notice='';say();},6000);}
 function described(found){
  const {layer}=found.entry,{surface}=layer,many=stage.entries.length>1,value=(part,v)=>t('readoutValue',{name:part.label,value:withUnit(v,part.unit,language,t)});
  const origin=found.origin==='reading'?(found.reading.text?t('originReadingText',{text:found.reading.text}):t('originReading')):originText(layer,found.origin,t);
  return [...many?[{text:t('readoutSurface',{number:layer.number,name:surface.name}),kind:'is-main'}]:[],{text:value(surface.z,found.z),kind:many?undefined:'is-main'},
   ...Number.isFinite(found.color)?[{text:value(surface.color??{label:t('paintedValue'),unit:''},found.color)}]:[],{text:value(surface.x,found.x)},{text:value(surface.y,found.y)},{text:origin,kind:'is-origin'}];
 }
 function setMark(next,aloud=false){
  mark=next||null;ui.readout.hidden=!mark;
  if(mark){
   const lines=described(mark);ui.readout.textContent='';for(const line of lines)ui.readout.append(ui.el('div',{text:line.text,class:line.kind}));
   if(aloud){window.clearTimeout(speaking);speaking=window.setTimeout(()=>{ui.live.textContent=lines.map(l=>l.text).join('. ');},180);}
  }
  request();
 }
 // After a change of height the marked place has moved with its surface.
 function refreshMark(){if(mark){const again=mark.i===undefined?null:givenValue(mark.entry,mark.i,mark.j);setMark(again&&{...again,entry:mark.entry});}}
 function placeReadout(){
  const at=mark&&stage.screen(camera,mark.entry,mark.point);if(!at)return;
  const {w,h}=stage.size,box=ui.readout,bw=box.offsetWidth,bh=box.offsetHeight,x=at.x+18+bw<w?at.x+18:at.x-18-bw,y=at.y-bh/2;
  box.style.transform='translate('+Math.round(limit(x,4,Math.max(4,w-bw-4)))+'px,'+Math.round(limit(y,4,Math.max(4,h-bh-4)))+'px)';
 }

 // ---- what the reader does ----------------------------------------------------
 const most=way=>way==='overlay'?MAX_SUPERPOSED:MAX_SIDE,tooMany=way=>tell(t(way==='overlay'?'mostSuperposed':'mostSide',{count:most(way)}));
 function show(shown,lead,kept=shown){
  state.shown=inOrder(shown);state.kept=inOrder(kept);state.lead=shown.includes(lead)?lead:state.shown[0];state.lit=null;rebuild();changed();
 }
 const handlers={
  way(way){
   const shown=several()?state.shown:state.kept;if(shown.length>most(way)){tooMany(way);return;}
   state.way=way;show(shown,state.lead);
  },
  tick(i,on){
   if(!on){if(!several())reflect();else show(state.shown.filter(k=>k!==i),state.lead);return;}
   if(state.shown.length>=most(state.way)){tooMany(state.way);reflect();return;}
   show([...state.shown,i],state.lead);
  },
  choose(i){
   if(!several()){if(state.shown[0]!==i)show([i],i,state.kept.includes(i)?state.kept:[i]);return;}
   if(!state.shown.includes(i)){if(state.shown.length>=most(state.way))tooMany(state.way);else show([...state.shown,i],i);return;}
   state.lead=i;stage.lead(i);setMark(null);reflect();explain();request();changed();
  },
  light(i){const next=i!==null&&arrangement()==='overlay'&&state.shown.includes(i)?i:null;if(next!==state.lit){state.lit=next;request();}},
  height(value,drag){state.height=value;height={drag};request();if(!drag)changed();},
  opacity(value){state.opacity[several()?'overlay':'single']=value>.995?1:value;request();changed();},
  lines(on){state.lines=on;explain();request();changed();},
  sameScale(on){state.sameScale=on;rebuild();changed();},
  turn(){if(state.turning)stopTurning();else{tween=spin=null;state.turning=true;ui.turnButton.setAttribute('aria-pressed','true');request();}},
  cuts(){state.cuts.open=!state.cuts.open;reflect();request();},
  look(name){const [yaw,pitch]=LOOKS[name]??[HOME_DIRECTION.yaw,HOME_DIRECTION.pitch];go({yaw,pitch,zoom:1,shift:[0,0,0]});},
  zoom(factor){go({zoom:limit((tween?.to.zoom??camera.zoom)*factor,NEAREST,FARTHEST)});},
  async save(){
   try{
    const url=window.URL.createObjectURL(await picture()),link=document.createElement('a');link.href=url;link.download=fileName(header.title);link.click();window.setTimeout(()=>window.URL.revokeObjectURL(url),1000);
   }catch{if(!disposed)tell(t('pictureFailed'));}
  }
 };
 // Until the figure has arrived there is nothing to act on.
 const acting=Object.fromEntries(Object.entries(handlers).map(([name,run])=>[name,(...args)=>state?run(...args):undefined]));
 function centre(found){
  const pane=found&&stage.paneOf(found.entry);if(!pane)return;
  go({shift:found.point.map((v,i)=>v-pane.home.target[i]),zoom:limit(camera.zoom*.72,NEAREST,FARTHEST)});
 }
 function startReading(){
  const entry=mark?.entry??stage.entries.find(e=>e.layer.index===state.lead)??stage.entries[0];if(!entry)return;
  const pane=stage.paneOf(entry),found=mark?.i!==undefined?mark:nearestGiven(entry,stage.cameraOf(pane,camera),pane.area.w/2,pane.area.h/2);if(!found)return;
  stopTurning();reading=true;ui.live.textContent=t('reading');setMark({...found,entry},true);
 }
 function key(e){
  const arrow=ARROWS[e.key];
  if(arrow){
   const [x,y]=arrow;
   if(e.shiftKey){stopTurning();tween=spin=null;stage.pan(camera,x*24,-y*24);request();changed();}
   else if(reading&&mark){const next=nextGiven(mark.entry,mark.i,mark.j,x,y);if(next)setMark({...next,entry:mark.entry},true);}
   else{const from=tween?.to??camera;go({yaw:from.yaw+x*.13,pitch:clampPitch(from.pitch+y*.1)});}
   return true;
  }
  if(e.key==='+'||e.key==='=')handlers.zoom(1/1.2);
  else if(e.key==='-'||e.key==='_')handlers.zoom(1.2);
  else if(e.key==='0')handlers.look('reset');
  else if(e.key==='Enter')startReading();
  else if((e.key==='c'||e.key==='C')&&mark)centre(mark);
  else if(e.key==='Escape'&&mark){reading=false;ui.live.textContent='';setMark(null);}
  else if((e.key==='['||e.key===']')&&header.surfaces.length>1){
   const list=several()?state.shown:header.surfaces.map((_,i)=>i),at=list.indexOf(state.lead);handlers.choose(list[(at+(e.key===']'?1:-1)+list.length)%list.length]);
  }else return false;
  return true;
 }
 const actions={
  stop(){tween=spin=null;stopTurning();},
  turn(x,y){camera.yaw-=x;camera.pitch=clampPitch(camera.pitch+y);request();changed();},
  pan(x,y,at){stage.pan(camera,x,y,stage.paneAt(at.x,at.y));request();changed();},
  zoom(factor,at){stage.zoom(camera,factor,at.x,at.y);request();changed();},
  hover(at){if(reading||state.turning&&at)return;const found=at&&stage.probe(camera,at.x,at.y);if(found||mark)setMark(found);},
  tap(at){reading=false;setMark(stage.probe(camera,at.x,at.y),true);},
  centre(at){centre(stage.probe(camera,at.x,at.y));},
  fling(x,y){if(!calm()&&Math.hypot(x,y)>.25){spin={x,y};request();}},key
 };

 // ---- picture -----------------------------------------------------------------
 // Drawn and copied in one go, before the browser clears the drawing area.
 async function picture(){
  if(!renderer||!stage?.entries.length)throw new Error('Nothing is drawn yet');
  const before={...stage.size},size={w:Math.max(900,before.w),h:Math.max(560,before.h)},scale=2,{lead,layer,name}=legend(),seen={...look(),lit:null},slots=surfaceSlots(stage.entries.map(e=>e.layer.index));
  sizeCanvases(size.w,size.h,scale);let made;
  try{
   made=surfacePicture({
    document,size,scale,colors,language,title:header.title,scaleLayer:layer,scaleName:name,notes:sentences(lead),
    key:arrangement()==='overlay'?stage.entries.map((e,i)=>({text:e.layer.number+'  '+e.layer.surface.name,palette:surfaceHuePalette(slots[i])})):[],
    paint(ctx){renderer.render(stage.frames(camera,seen,scale));ctx.drawImage(ui.canvas,0,0,size.w,size.h);stage.annotate(ctx,camera,seen,colors);}
   });
  }finally{sizeCanvases(before.w,before.h,before.ratio);paint();}
  return made;
 }

 // ---- life --------------------------------------------------------------------
 function open(next){
  const asked=JSON.stringify(next.view);header=next;surfaces=next.surfaces.slice();status=surfaces.map(s=>Array.isArray(s.heights)?'ready':undefined);
  if(!state||asked!==settings)adopt(next);
  else{
   // The values changed but the stored view did not: keep what the reader sees.
   const within=list=>{const left=list.filter(i=>i<surfaces.length);return left.length?left:[0];};
   state.shown=within(state.shown);if(!state.shown.includes(state.lead))state.lead=state.shown[0];state.kept=within(state.kept);if(!state.kept.includes(state.lead))state.kept=inOrder(state.shown);
  }
  settings=asked;failed=false;ui.retitle(next.title);ui.list(next.surfaces);measure();rebuild();
 }
 const onStillness=()=>{if(state){if(calm())stopTurning();reflect();}};
 const onLost=e=>{e.preventDefault();lost=true;renderer=null;say();};
 const onRestored=()=>{
  try{renderer=createSurfaceRenderer(ui.canvas);}catch{renderer=null;}
  if(renderer){lost=false;if(stage.entries.length)stage.upload(renderer);say();request();}
 };
 function begin(){
  ui=surfaceControls(document,{translate,title:'',handlers:acting,allowSave});host.append(ui.root);
  try{renderer=createSurfaceRenderer(ui.canvas);}catch{renderer=null;}
  if(!renderer){ui.root.remove();return false;}
  theme=surfaceTheme(ui.root,()=>{colors=theme.colors();if(state){explain();request();}});colors=theme.colors();
  stage=createSurfaceStage({overlay:ui.overlay,words});
  cuts=surfaceCuts({el:ui.el,button:ui.button,words,onChange:request,onClose:()=>{handlers.cuts();ui.cutsButton.focus();}});ui.work.append(cuts.root);
  input=surfaceInput(ui.canvas,Object.fromEntries(Object.entries(actions).map(([name,run])=>[name,(...args)=>state?run(...args):undefined])));
  ui.canvas.addEventListener('webglcontextlost',onLost);ui.canvas.addEventListener('webglcontextrestored',onRestored);
  const sizes=new window.ResizeObserver(()=>{if(state&&measure())paint();});sizes.observe(ui.stage);
  const sight=new window.IntersectionObserver(seen=>{visible=seen.at(-1).isIntersecting;if(visible&&state?.turning)request();});sight.observe(ui.stage);
  observers.push(sizes,sight);stillness.addEventListener('change',onStillness);return true;
 }
 async function loadFigure(){
  try{const found=await (typeof load.figure==='function'?load.figure({signal:stopLoading.signal}):load.figure);if(!disposed&&!state)open(found);}
  catch{if(!disposed){failed=true;say();}}
 }
 const working=begin();
 if(!working){if(onUnavailable)onUnavailable();else host.append(ui.el('p',{class:'sv-unavailable',text:t('unavailable')}));}
 else if(figure)open(figure);
 else if(load)void loadFigure();
 return {
  update(next){if(working&&!disposed)open(next);},
  view:()=>state?view():null,
  picture,
  dispose(){
   if(disposed)return;
   disposed=true;stopLoading.abort();window.cancelAnimationFrame(frame);for(const timer of [changing,speaking,noticing])window.clearTimeout(timer);
   if(!working){host.querySelector(':scope > .sv-unavailable')?.remove();return;}
   for(const o of observers)o.disconnect();stillness.removeEventListener('change',onStillness);
   input.stop();theme.dispose();ui.canvas.removeEventListener('webglcontextlost',onLost);ui.canvas.removeEventListener('webglcontextrestored',onRestored);
   renderer?.dispose();renderer=null;ui.root.remove();
  }
 };
}
