// Axes, tick text, surface numbers and colour scales as plain shapes in screen
// units. The interactive view paints them on a canvas, the still picture writes
// them as SVG, so a label stands in the same place in both.
//  lines  [x1,y1,x2,y2]
//  labels {lines,x,y,size,bold}, centred on x and y
import {project,dot,SURFACE_FLOOR} from './surface-camera.js';
import {TUBE_HALF,colorFraction} from './surface-geometry.js';
import {axisLabels,heightLabels,colorLabels,ownAxisName,surfaceNumber} from './surface-labels.js';
import {paletteColor} from './surface-colors.js';
import {wrapFigureText} from './figure-text-layout.js';

const overlaps=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];

// Places text where it covers nothing else. Tick text that would collide is left
// out; a name must appear, so it moves aside until it is free.
function labelPlacer(size,measure,avoid){
 const taken=[...avoid],labels=[];
 const box=(x,y,w,h)=>[x-w/2-2,y-h/2,x+w/2+2,y+h/2],clash=b=>taken.find(t=>overlaps(b,t));
 const put=(lines,x,y,w,h,font,extra)=>{taken.push(box(x,y,w,h));labels.push({lines,x,y,...font,...extra});};
 return {
  taken,labels,
  tick(text,x,y,font){
   const w=measure(text,font.size,false),h=font.size*1.15;
   if(x-w/2<0||x+w/2>size.w||y-h/2<0||y+h/2>size.h||clash(box(x,y,w,h)))return false;
   put([text],x,y,w,h,font);return true;
  },
  name(text,x,y,font,width){
   if(x<-60||x>size.w+60||y<-60||y>size.h+60)return;// its axis is out of view
   const lines=wrapFigureText(text,width,font.size*.78),w=Math.max(...lines.map(t=>measure(t,font.size,true))),h=lines.length*font.size*1.2;
   const inside=()=>{x=Math.max(w/2+4,Math.min(size.w-w/2-4,x));y=Math.max(h/2+2,Math.min(size.h-h/2-2,y));};
   inside();const start=y;
   for(let k=0;k<16&&clash(box(x,y,w,h));k++){y=start+(k%2?-1:1)*Math.ceil((k+1)/2)*font.size*1.1;inside();}
   put(lines,x,y,w,h,font);
  }
 };
}
// layer {surface,prepared,number}, mesh.space, camera; text {translate,language}.
// tick and name are font sizes; avoid lists boxes already in use.
export function surfaceAxes({layer,space,camera,measure,text,tick=12,name=12.5,nameWidth=210,avoid=[]}){
 const P=layer.prepared,{surface}=layer,{translate,language}=text,box=space.box,{size}=camera,u=tick/12,lines=[],e=.04;
 const place=labelPlacer(size,measure,avoid),tickFont={size:tick,bold:false},nameFont={size:name,bold:true},at=p=>project(camera,p);
 const center=at([0,P.tube?space.centre:box.y1/2,0]),title=axis=>ownAxisName(layer,axis,translate);
 const spacing=u*(size.w<600*u?50:70),count=(A,B)=>{const a=at(A),b=at(B);return Math.max(2,Math.min(8,Math.round(Math.hypot(b.x-a.x,b.y-a.y)/spacing)));};
 const outward=(a,b)=>{
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1,n={x:-dy/length,y:dx/length};
  return n.x*((a.x+b.x)/2-center.x)+n.y*((a.y+b.y)/2-center.y)<0?{x:-n.x,y:-n.y}:n;
 };
 // One straight axis between two places in space; ticks [{f:0..1,text}].
 const straight=(A,B,ticks,label,above)=>{
  const a=at(A),b=at(B);if(Math.hypot(b.x-a.x,b.y-a.y)<45*u||a.w<0||b.w<0)return;
  const n=outward(a,b);let reach=0;lines.push([a.x,a.y,b.x,b.y]);
  for(const t of ticks){
   const p=at(A.map((v,i)=>v+(B[i]-v)*t.f)),half=Math.abs(n.x)*measure(t.text,tick,false)/2+Math.abs(n.y)*7*u,off=9*u+half;
   lines.push([p.x,p.y,p.x+n.x*5*u,p.y+n.y*5*u]);reach=Math.max(reach,off+half);
   place.tick(t.text,p.x+n.x*off,p.y+n.y*off,tickFont);
  }
  if(above){const top=a.y<b.y?a:b;place.name(label,top.x,top.y-16*u,nameFont,nameWidth);return;}
  const wrapped=wrapFigureText(label,nameWidth,name*.78),off=reach+8*u+Math.abs(n.x)*Math.max(...wrapped.map(t=>measure(t,name,true)))/2+Math.abs(n.y)*(wrapped.length*name*.6);
  place.name(label,(a.x+b.x)/2+n.x*off,(a.y+b.y)/2+n.y*off,nameFont,nameWidth);
 };
 // Of two parallel edges, the one nearer the reader.
 const nearer=edges=>edges.map(edge=>{const mid=edge[0].map((v,i)=>(v+edge[1][i])/2);return {edge,score:at(mid).y+2*dot(mid,camera.basis.back)};}).sort((a,b)=>b.score-a.score)[0].edge;
 const z=box.z1+e,along=nearer([[[box.x0,SURFACE_FLOOR,z],[box.x1,SURFACE_FLOOR,z]],[[box.x0,SURFACE_FLOOR,-z],[box.x1,SURFACE_FLOOR,-z]]]);
 const fractions=(ticks,a,b)=>ticks.map(t=>({f:(t.at-a)/(b-a),text:t.text}));
 if(P.tube)around();else{
  const X=box.x1+e,across=nearer([[[X,SURFACE_FLOOR,1],[X,SURFACE_FLOOR,-1]],[[-X,SURFACE_FLOOR,1],[-X,SURFACE_FLOOR,-1]]]);
  // The height stands on the upright edge furthest to the left.
  if(Math.abs(Math.asin(Math.max(-1,Math.min(1,camera.basis.back[1]))))<1.35){
   const corner=[[-X,-z],[-X,z],[X,-z],[X,z]].map(q=>{const p=at([q[0],box.y1/2,q[1]]);return {q,x:p.x+.001*p.w};}).sort((a,b)=>a.x-b.x)[0].q;
   const low=[corner[0],0,corner[1]],high=[corner[0],box.y1,corner[1]];
   straight(low,high,heightLabels(P,count(low,high),language).map(t=>({f:space.unit(t.at),text:t.text})),title('z'),true);
  }
  straight(...across,fractions(axisLabels(surface.y,P.y0,P.y1,count(...across),language),P.y0,P.y1),title('y'));
 }
 straight(...along,fractions(axisLabels(surface.x,P.x0,P.x1,count(...along),language),P.x0,P.x1),title('x'));
 return {lines,labels:place.labels,taken:place.taken};

 // Around a tube: a ring at the end nearer the reader, and an upright ruler for the
 // radius just clear of the other end.
 function around(){
  const back=camera.basis.back,side=back[0]>.05?1:-1,end=side*(TUBE_HALF+.24),r=space.radius*1.04,c=space.centre,mid=at([end,c,0]);
  for(let i=0,before=null;i<=72;i++){const a=i/72*2*Math.PI,p=at([end,c+r*Math.cos(a),r*Math.sin(a)]);if(before)lines.push([before.x,before.y,p.x,p.y]);before=p;}
  const inward=at([end-side*.6,c,0]),ax=inward.x-mid.x,ay=inward.y-mid.y,al=Math.hypot(ax,ay),rim=at([end,c+r,0]),rimLength=Math.hypot(rim.x-mid.x,rim.y-mid.y);
  for(const t of axisLabels(surface.y,P.y0,P.y1,8,language)){
   if(t.at>=P.y1-Math.abs(P.y1-P.y0)*1e-9)continue;
   const a=2*Math.PI*(t.at-P.y0)/P.period,radial=[0,Math.cos(a),Math.sin(a)];
   if(Math.abs(back[0])<.35&&dot(radial,back)<-.2)continue;
   const p=at([end,c+r*radial[1],r*radial[2]]),ox=p.x-mid.x,oy=p.y-mid.y,ol=Math.hypot(ox,oy)||1,qx=p.x+ox/ol*18*u,qy=p.y+oy/ol*14*u;
   // Text that would lie on the tube itself is left out.
   if(al>40*u&&((qx-mid.x)*ax+(qy-mid.y)*ay)/al>.7*rimLength)continue;
   lines.push([p.x,p.y,p.x+ox/ol*6*u,p.y+oy/ol*6*u]);place.tick(t.text,qx,qy,tickFont);
  }
  const top=at([end,c+r*1.34,0]);place.name(title('y'),top.x,top.y-4*u,nameFont,nameWidth);
  const far=-side*TUBE_HALF,base=at([far,c,0]),up=at([far,c+space.radius,0]),length=Math.hypot(up.x-base.x,up.y-base.y);if(length<=45*u)return;
  const away=at([far-side*.6,c,0]).x>=base.x?1:-1;let edge=base.x;
  for(let i=0;i<48;i++){const a=i/48*2*Math.PI,p=at([far,c+space.radius*Math.cos(a),space.radius*Math.sin(a)]);edge=away>0?Math.max(edge,p.x):Math.min(edge,p.x);}
  const room=(size.w<600*u?44:90)*u,x=Math.max(44*u,Math.min(size.w-room,edge+away*16*u));lines.push([x,base.y,x,base.y-length]);
  for(const t of heightLabels(P,Math.max(2,Math.min(6,Math.round(length/(40*u)))),language)){
   const f=space.unit(t.at);if(f<-1e-6||f>1+1e-6)continue;
   const y=base.y-length*f;lines.push([x,y,x+away*5*u,y]);place.tick(t.text,x+away*(9*u+measure(t.text,tick,false)/2),y,tickFont);
  }
  place.name(title('z'),x,base.y-length-16*u,nameFont,nameWidth);
 }
}
// Numbers that name superposed surfaces in the picture itself, so that colour is
// never the only way to tell them apart. Each stands beside the rightmost edge of
// its surface. entries [{number,mesh}] -> [{number,x,y,from:[x,y],radius}].
export function surfaceNumbers(entries,camera,{radius=10,taken=[]}={}){
 const found=entries.flatMap(({number,mesh})=>{
  const {W,H,pos,ok}=mesh;let best=null;
  const look=i=>{if(!ok[i])return;const p=project(camera,[pos[i*3],pos[i*3+1],pos[i*3+2]]);if(p.w>0&&(!best||p.x>best.x))best=p;};
  for(let k=0;k<W;k+=Math.max(1,W>>5)){look(k);look((H-1)*W+k);}
  for(let l=0;l<H;l+=Math.max(1,H>>5)){look(l*W);look(l*W+W-1);}
  look(W-1);look((H-1)*W+W-1);
  return best&&best.x>0&&best.x<camera.size.w&&best.y>0&&best.y<camera.size.h?[{number,from:[best.x,best.y],x:Math.min(camera.size.w-radius-2,best.x+radius*2.6),y:best.y,radius}]:[];
 }).sort((a,b)=>a.y-b.y);
 const gap=radius*2+3;
 for(let pass=0;pass<8;pass++)for(let i=1;i<found.length;i++){
  const a=found[i-1],b=found[i],short=gap-(b.y-a.y);if(short>0&&Math.abs(a.x-b.x)<gap){a.y-=short/2;b.y+=short/2;}
 }
 const placed=[...taken];
 for(const n of found){
  const low=radius+2,high=Math.max(low,camera.size.h-radius-2),start=Math.max(low,Math.min(high,n.y)),box=y=>[n.x-radius-1,y-radius-1,n.x+radius+1,y+radius+1];
  n.y=start;
  // The nearest free height: clear of the axis text and of the numbers already placed.
  for(let k=0;k<80;k++){
   const y=start+(k%2?-1:1)*Math.ceil(k/2)*radius/2;
   if(y>=low&&y<=high&&!placed.some(t=>overlaps(box(y),t))){n.y=y;break;}
  }
  placed.push(box(n.y));
 }
 return found;
}
// The colour scale of one surface as shapes: a bar with ticks, or a ring for values
// that go round. Returns {width,height,cells:[{d|x,y,w,h,color}],lines,labels}.
export function surfaceColorScale(layer,{language,measure,width=240,size=11}){
 const P=layer.prepared,cells=[],lines=[],labels=[],u=size/11,text=(value,x,y)=>labels.push({lines:[value],x,y,size,bold:false});
 if(P.cyclic){
  const cx=66*u,cy=46*u,outer=31*u,inner=19*u,n=48,point=(a,r)=>(cx+r*Math.sin(a)).toFixed(1)+' '+(cy-r*Math.cos(a)).toFixed(1);
  for(let i=0;i<n;i++){
   const a=i/n*2*Math.PI,b=(i+1.15)/n*2*Math.PI;
   cells.push({d:'M'+point(a,outer)+'L'+point(b,outer)+'L'+point(b,inner)+'L'+point(a,inner)+'Z',color:paletteColor(layer.palette,i/n)});
  }
  const names=[0,.25,.5,.75].map(f=>surfaceNumber(P.cmin+(P.cmax-P.cmin)*f,language));
  text(names[0],cx,cy-outer-8*u);text(names[1],cx+outer+6*u+measure(names[1],size,false)/2,cy);
  text(names[2],cx,cy+outer+9*u);text(names[3],cx-outer-6*u-measure(names[3],size,false)/2,cy);
  return {width:132*u,height:94*u,cells,lines,labels};
 }
 const n=64,bar=13*u;
 for(let i=0;i<n;i++)cells.push({x:i/n*width,y:0,w:width/n+.6,h:bar,color:paletteColor(layer.palette,(i+.5)/n)});
 cells.at(-1).w=width/n;let last=-Infinity;
 for(const t of colorLabels(P,4,language)){
  const x=colorFraction(P,t.at)*width,w=measure(t.text,size,false),at=Math.max(w/2,Math.min(width-w/2,x));
  if(at-w/2<last+6*u)continue;
  lines.push([x,bar,x,bar+4*u]);text(t.text,at,bar+12*u);last=at+w/2;
 }
 return {width,height:bar+20*u,cells,lines,labels};
}
