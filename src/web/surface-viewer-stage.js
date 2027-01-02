// The drawing area of the interactive surface view: places one box for superposed
// surfaces or several side by side, draws them, and finds what is under a pointer.
// It knows nothing of buttons or messages beyond the words it is given.
import {arrangeSurfaces,surfaceField,surfaceMesh,surfaceSpace,surfaceGrid,surfaceReadings,looseValues,measuredLines} from './surface-geometry.js';
import {surfaceCamera,homeView,surfaceLights,cameraBasis,cameraRay,project,dot,FIELD_OF_VIEW} from './surface-camera.js';
import {surfaceAxes,surfaceNumbers} from './surface-axes.js';
import {decodeSRGB,paletteEntry,paletteColor} from './surface-colors.js';
import {probeSurface} from './surface-viewer-probe.js';

const smooth=t=>t*t*(3-2*t);
// The columns that leave each box the most room.
function columnsFor(n,w,h){
 let best=1,most=0;
 for(let c=1;c<=n;c++){const rows=Math.ceil(n/c),room=Math.min(w/c/1.35,h/rows-26)*(1-.04*(c*rows-n));if(room>most){most=room;best=c;}}
 return best;
}
export function paintShapes(ctx,{lines,labels},{text,muted,halo,font}){
 ctx.strokeStyle=muted;ctx.lineWidth=1.1;ctx.beginPath();for(const [a,b,c,d] of lines){ctx.moveTo(a,b);ctx.lineTo(c,d);}ctx.stroke();
 ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
 for(const label of labels){
  ctx.font=(label.bold?'600 ':'')+label.size+'px '+font;
  label.lines.forEach((line,i)=>{
   const y=label.y+(i-(label.lines.length-1)/2)*label.size*1.2;
   if(halo){ctx.strokeStyle=halo;ctx.lineWidth=label.size*.3;ctx.strokeText(line,label.x,y);}
   ctx.fillStyle=text;ctx.fillText(line,label.x,y);
  });
 }
}
export function createSurfaceStage({overlay,words}){
 const ctx=overlay.getContext('2d'),fields=new WeakMap();
 let entries=[],panes=[],size={w:300,h:300,ratio:1},scene={arrangement:'single',lead:null,height:1};
 const measure=font=>(text,px,bold)=>{ctx.font=(bold?'600 ':'')+px+'px '+font;return ctx.measureText(text).width;};
 const fieldOf=P=>{
  const key=[P.tube,P.ownColor,P.ownColor&&P.cmin,P.ownColor&&P.cmax].join();let held=fields.get(P.surface);if(!held)fields.set(P.surface,held=new Map());
  if(!held.has(key))held.set(key,surfaceField(P));return held.get(key);
 };
 // Meshes for the surfaces on show. reuse keeps the soft occlusion while the height is dragged.
 function shape(height,reuse=false){
  scene.height=height;
  for(const e of entries){
   const P=e.layer.prepared;e.mesh=surfaceMesh(P,e.field,height,reuse?e.mesh:null);
   const loose=looseValues(P,e.field,e.mesh);e.loose=loose.lines;e.readings=surfaceReadings(P,e.mesh.space);
   e.balls=loose.balls.map(b=>({at:b.at,r:.011,color:b.t<-1?[.2,.2,.2]:paletteEntry(e.layer.palette,b.t).map(decodeSRGB)}));
  }
  settle();
 }
 // surfaces: the logical surfaces on show; indices: their places in the figure.
 function show({surfaces,indices,arrangement,sameScale,lead,height}){
  const before=entries;
  entries=arrangeSurfaces(surfaces,{arrangement,sameScale,indices}).map((layer,item)=>({layer,item,field:fieldOf(layer.prepared),lines:measuredLines(layer.prepared),mesh:null,move:1}));
  scene={arrangement,lead,height};shape(height);
  // One surface giving way to another on the same grid moves into it.
  const [a]=before,[b]=entries,same=before.length===1&&entries.length===1&&a.mesh&&a.layer.prepared.tube===b.layer.prepared.tube&&['x','y'].every(k=>{const p=a.layer.surface[k].values,q=b.layer.surface[k].values;return p.length===q.length&&p.every((v,i)=>v===q[i]);});
  if(same&&a.layer.surface!==b.layer.surface)b.from=a.mesh;
  return entries;
 }
 function upload(renderer){
  renderer.setCount(entries.length);
  for(const e of entries){
   renderer.setStyle(e.item,{palette:e.layer.palette,cyclic:e.layer.prepared.cyclic,lines:e.lines,W:e.mesh.W,H:e.mesh.H});renderer.setMesh(e.item,e.from??e.mesh,e.mesh,e.layer.prepared.tube);
  }
 }
 function reshape(renderer){for(const e of entries){e.from=null;e.move=1;renderer.setMesh(e.item,e.mesh,e.mesh,e.layer.prepared.tube);}}
 // Boxes and the distance at which each object fits its box.
 function settle(){
  if(!entries.length){panes=[];return;}
  const side=scene.arrangement==='side'&&entries.length>1;
  if(!side)panes=[{x:0,y:0,w:size.w,h:size.h,entries}];
  else{
   const columns=columnsFor(entries.length,size.w,size.h),rows=Math.ceil(entries.length/columns),w=size.w/columns,h=size.h/rows;
   panes=entries.map((e,i)=>({x:i%columns*w,y:Math.floor(i/columns)*h,w,h,entries:[e],titled:true}));
  }
  for(const pane of panes){
   const small=pane.w<460||pane.h<300;pane.small=small;pane.top=pane.titled?24:0;
   const area=pane.area={w:Math.max(60,pane.w),h:Math.max(60,pane.h-pane.top)},lead=pane.entries.find(e=>e.layer.index===scene.lead)??pane.entries[0];pane.lead=lead;
   pane.space=surfaceSpace(lead.layer.prepared,scene.height);pane.home=homeView(pane.space,area,small?{x:Math.min(46,area.w*.14),y:Math.min(36,area.h*.14)}:{x:88,y:Math.min(46,area.h*.1)});
  }
 }
 function resize(w,h,ratio){size={w,h,ratio};settle();}
 const cameraOf=(pane,view)=>surfaceCamera({...view,target:pane.home.target.map((v,i)=>v+view.shift[i])},pane.area,pane.home.distance);
 const paneAt=(x,y)=>panes.find(p=>x>=p.x&&x<p.x+p.w&&y>=p.y&&y<p.y+p.h)??panes[0];
 // look: opacity, lines, cuts, lit (index of the surface brought forward), dark.
 function frames(view,look,ratio,height=size.h){
  const lights=surfaceLights(view),overlayed=scene.arrangement==='overlay'&&entries.length>1;
  return panes.map(pane=>{
   const camera=cameraOf(pane,view),lead=pane.lead.layer.prepared,grid=surfaceGrid(lead,pane.space,camera);
   const opacityOf=e=>!overlayed?(e.layer.prepared.tube?look.opacity:1):look.lit===null||look.lit===undefined?look.opacity:e.layer.index===look.lit?Math.max(look.opacity,.94):Math.min(look.opacity,.16);
   return {
    viewport:{x:Math.round(pane.x*ratio),y:Math.round((height-pane.y-pane.h)*ratio),w:Math.round(pane.area.w*ratio),h:Math.round(pane.area.h*ratio)},
    matrix:camera.matrix,eye:camera.eye,...lights,px:ratio,dark:look.dark,lines:look.lines,cuts:look.cuts&&entries.length===1?look.cuts:[-1,-1],
    surfaces:pane.entries.map(e=>({item:e.item,opacity:opacityOf(e)>.995?1:opacityOf(e),move:smooth(e.move)})),
    floor:Math.max(0,Math.min(1,(view.pitch+.02)/.2)),grid:[...(view.pitch<0?[]:grid.floor),...grid.wall],gridColor:look.dark?[.75,.78,.88,.16]:[.2,.24,.32,.17],
    loose:pane.entries.flatMap(e=>e.loose),looseColor:look.dark?[.9,.9,.92,.9]:[.15,.15,.2,.9],
    balls:pane.entries.flatMap(e=>[...e.balls,...e.readings.map(r=>({at:r.at,r:.019,color:look.dark?[.85,.83,.78]:[.035,.035,.045]}))])
   };
  });
 }
 // Axes, names, numbers and the place being read, over the surfaces.
 function annotate(target,view,look,colors,mark=null){
  const numbered=scene.arrangement==='overlay'&&entries.length>1;
  for(const pane of panes){
   const camera=cameraOf(pane,view),tick=pane.small?10.5:12,name=pane.small?11:13;
   target.save();target.beginPath();target.rect(pane.x,pane.y,pane.w,pane.h);target.clip();target.translate(pane.x,pane.y);
   if(pane.titled){
    const e=pane.entries[0];target.font='600 13px '+colors.font;target.textAlign='left';target.textBaseline='middle';target.fillStyle=colors.text;target.fillText(shorten(target,e.layer.number+'  '+e.layer.surface.name,pane.w-20),10,14);
    target.strokeStyle=colors.border;target.lineWidth=1;target.beginPath();if(pane.x>0){target.moveTo(.5,0);target.lineTo(.5,pane.h);}if(pane.y>0){target.moveTo(0,.5);target.lineTo(pane.w,.5);}target.stroke();
   }
   target.translate(0,pane.top);
   const shapes=surfaceAxes({layer:pane.lead.layer,space:pane.space,camera,measure:measure(colors.font),text:words,tick,name,nameWidth:pane.small?150:230});
   paintShapes(target,shapes,colors);
   if(numbered)for(const n of surfaceNumbers(pane.entries.map(e=>({number:e.layer.number,mesh:e.mesh})),camera,{radius:10,taken:shapes.taken})){
    const {layer}=pane.entries.find(e=>e.layer.number===n.number),color=paletteColor(layer.palette,.45);
    target.strokeStyle=color;target.lineWidth=1.4;target.beginPath();target.moveTo(...n.from);target.lineTo(n.x,n.y);target.stroke();
    target.beginPath();target.arc(n.x,n.y,n.radius,0,7);target.fillStyle=colors.surface;target.fill();target.lineWidth=2.2;target.stroke();
    target.fillStyle=colors.text;target.font='600 12px '+colors.font;target.textAlign='center';target.textBaseline='middle';target.fillText(String(n.number),n.x,n.y+.5);
   }
   if(mark&&pane.entries.includes(mark.entry)){
    const p=project(camera,mark.point);
    target.lineWidth=3.5;target.strokeStyle='rgb(10 12 18 / .65)';target.beginPath();target.arc(p.x,p.y,6.5,0,7);target.stroke();target.lineWidth=1.8;target.strokeStyle='#fff';target.stroke();
    target.fillStyle='#fff';target.beginPath();target.arc(p.x,p.y,2,0,7);target.fill();
   }
   target.restore();
  }
 }
 function shorten(target,text,width){
  if(target.measureText(text).width<=width)return text;
  let end=text.length;while(end>1&&target.measureText(text.slice(0,end)+'…').width>width)end--;return text.slice(0,end)+'…';
 }
 function draw(renderer,view,look,colors,mark){
  renderer.render(frames(view,look,size.ratio));
  ctx.setTransform(size.ratio,0,0,size.ratio,0,0);ctx.clearRect(0,0,size.w,size.h);annotate(ctx,view,look,colors,mark);
 }
 function probe(view,x,y){
  const pane=paneAt(x,y);if(!pane)return null;
  const camera=cameraOf(pane,view);let best=null,least=Infinity;
  for(const entry of pane.entries){
   const found=probeSurface(entry,camera,x-pane.x,y-pane.y-pane.top);if(!found)continue;
   const d=Math.hypot(...found.point.map((v,i)=>v-camera.eye[i]));if(d<least){least=d;best={...found,entry,px:x,py:y};}
  }
  return best;
 }
 // Where a place in space stands on the drawing area, for the readout beside it.
 function screen(view,entry,point){
  const pane=panes.find(p=>p.entries.includes(entry));if(!pane)return null;
  const p=project(cameraOf(pane,view),point);return {x:p.x+pane.x,y:p.y+pane.y+pane.top};
 }
 const paneOf=entry=>panes.find(p=>p.entries.includes(entry));
 // Move the object with the hand: dx and dy are screen units.
 function pan(view,dx,dy,pane=panes[0]){
  if(!pane)return;
  const b=cameraBasis(view.yaw,view.pitch),k=2*pane.home.distance*view.zoom*Math.tan(FIELD_OF_VIEW/2)/pane.area.h;view.shift=view.shift.map((v,i)=>v-b.right[i]*dx*k+b.up[i]*dy*k);
 }
 // Come closer or go farther, keeping the place under (x,y) where it is.
 function zoom(view,factor,x,y){
  const next=Math.max(.08,Math.min(6,view.zoom*factor)),f=next/view.zoom,pane=x===undefined?null:paneAt(x,y);
  if(pane){
   const found=probe(view,x,y),camera=cameraOf(pane,view),target=pane.home.target.map((v,i)=>v+view.shift[i]);let p=found?.point;
   if(!p){const r=cameraRay(camera,x-pane.x,y-pane.y-pane.top),n=camera.basis.back,t=dot(target.map((v,i)=>v-r.origin[i]),n)/dot(r.direction,n);p=r.origin.map((v,i)=>v+r.direction[i]*t);}
   view.shift=view.shift.map((v,i)=>p[i]+(target[i]-p[i])*f-pane.home.target[i]);
  }
  view.zoom=next;
 }
 return {
  show,shape,upload,reshape,resize,draw,frames,annotate,probe,screen,pan,zoom,paneAt,paneOf,cameraOf,
  get entries(){return entries;},get panes(){return panes;},get size(){return size;},
  lead(index){scene.lead=index;settle();}
 };
}
