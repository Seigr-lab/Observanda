// Turns a surface mesh into a limited number of flat faces, lines and dots for a
// drawing without a graphics card: coarser cells, one shaded colour each, painted
// from back to front. Only what is drawn gets coarser, never the axes or the data.
import {project,dot} from './surface-camera.js';
import {measuredLines} from './surface-geometry.js';
import {decodeSRGB,encodeSRGB,paletteEntry,bytesColor} from './surface-colors.js';

// Surfaces nearer to each other than this share of their distance touch: about a third of a point.
const CONTACT=.0004,SHELL=.022,GREY=[59,59,59];

// Light on a matt surface, as in the interactive view but without cast shadows.
function shade(bytes,normal,toEye,ao,lights,dark,dim=1){
 const key=Math.max(0,dot(normal,lights.key)),fill=Math.max(0,dot(normal,lights.fill)),up=normal[1]*.5+.5;
 const sky=dark?[.8,.86,1]:[.93,.96,1],ground=dark?[.5,.45,.44]:[.74,.66,.58],warm=[1,.96,.9],cool=[.8,.88,1];
 const half=lights.key.map((v,i)=>v+toEye[i]),length=Math.hypot(...half)||1,shine=.1*Math.max(0,dot(normal,half)/length)**40;
 const color=bytes.map((byte,i)=>decodeSRGB(byte)*dim*((ground[i]*.75*(1-up)+sky[i]*up)*.52+warm[i]*.62*key+cool[i]*.2*fill)*ao+shine*key);
 const most=Math.max(...color),soft=most>.78?(.78+.22*(1-Math.exp(-(most-.78)/.22)))/most:1;
 return color.map(v=>encodeSRGB(v*soft));
}
// Fine positions to cut at: every required one, and even steps between them.
function cuts(n,count,required){
 const fixed=[...new Set([0,n-1,...required])].sort((a,b)=>a-b),out=[0];
 for(let i=1;i<fixed.length;i++){
  const gap=fixed[i]-fixed[i-1],parts=Math.max(1,Math.min(gap,Math.round(gap/(n-1)*count)));
  for(let s=1;s<=parts;s++)out.push(fixed[i-1]+Math.round(gap*s/parts));
 }
 return out;
}
// Cells of the drawing. A cell partly over a hole is split until its parts are whole
// or empty, so an opening keeps its shape.
function cells(mesh,us,vs,levels){
 const {W,H,mask}=mesh,w=W-1,sums=new Uint32Array(W*H),out=[];
 for(let l=0;l<H-1;l++)for(let k=0,run=0;k<w;k++){run+=mask[l*w+k];sums[(l+1)*W+k+1]=sums[l*W+k+1]+run;}
 const split=(k0,l0,k1,l1,left)=>{
  const have=sums[l1*W+k1]-sums[l0*W+k1]-sums[l1*W+k0]+sums[l0*W+k0],all=(k1-k0)*(l1-l0);
  if(!have)return;
  if(have===all){out.push([k0,l0,k1,l1]);return;}
  if(!left||all===1)return;
  const km=k1-k0>1?(k0+k1)>>1:k1,lm=l1-l0>1?(l0+l1)>>1:l1;
  split(k0,l0,km,lm,left-1);if(km<k1)split(km,l0,k1,lm,left-1);
  if(lm<l1){split(k0,lm,km,l1,left-1);if(km<k1)split(km,lm,k1,l1,left-1);}
 };
 for(let l=1;l<vs.length;l++)for(let k=1;k<us.length;k++)split(us[k-1],vs[l-1],us[k],vs[l],levels);
 return out;
}
// Edges of cells that no other cell shares, along which the thickness shows.
function rims(list,tube,W,H){
 const edges=new Map(),id=(k,l)=>(tube&&l===H-1?0:l)*W+k,key=(a,b)=>Math.min(a,b)*W*H+Math.max(a,b);
 for(const [k0,l0,k1,l1] of list)for(const [a,b,c,d] of [[k0,l0,k1,l0],[k1,l0,k1,l1],[k1,l1,k0,l1],[k0,l1,k0,l0]]){
  // Counted in single fine steps, because neighbouring cells may differ in size.
  const steps=Math.max(Math.abs(c-a),Math.abs(d-b)),dk=Math.sign(c-a),dl=Math.sign(d-b);
  for(let s=0;s<steps;s++){const e=key(id(a+dk*s,b+dl*s),id(a+dk*(s+1),b+dl*(s+1)));edges.set(e,(edges.get(e)??0)+1);}
 }
 return (a,b,c,d)=>edges.get(key(id(a,b),id(a+Math.sign(c-a),b+Math.sign(d-b))))===1;
}
// How near the drawn faces of one surface are at each point of a coarse raster, as
// 1/distance; 0 where the surface is not.
function depthRaster(faces,size){
 const scale=Math.min(1,700/size.w),w=Math.ceil(size.w*scale)+1,h=Math.ceil(size.h*scale)+1,near=new Float32Array(w*h),owner=new Int32Array(w*h).fill(-1);
 const triangle=(a,b,c,face)=>{
  const ax=a.x*scale,ay=a.y*scale,bx=b.x*scale,by=b.y*scale,cx=c.x*scale,cy=c.y*scale,area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<1e-9)return;
  const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const u=((bx-x)*(cy-y)-(by-y)*(cx-x))/area,v=((cx-x)*(ay-y)-(cy-y)*(ax-x))/area,t=1-u-v;
   if(u<-.01||v<-.01||t<-.01)continue;
   const d=u/a.w+v/b.w+t/c.w,i=y*w+x;if(d>near[i]){near[i]=d;owner[i]=face;}
  }
 };
 faces.forEach(({points:p},i)=>{for(let n=2;n<p.length;n++)triangle(p[0],p[n-1],p[n],i);});
 return {
  // The nearest face around a place, {near:0,face:-1} where the surface is not. Edges
  // are blurred by the raster, so a place just beside an edge still finds the surface.
  around(p){
   const x=Math.round(p.x*scale),y=Math.round(p.y*scale);let most=0,face=-1;
   for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const xx=x+i,yy=y+j;if(xx>=0&&yy>=0&&xx<w&&yy<h&&near[yy*w+xx]>most){most=near[yy*w+xx];face=owner[yy*w+xx];}}
   return {near:most,face};
  },
  owner(p){return owner[Math.round(p.y*scale)*w+Math.round(p.x*scale)];},
  // Between raster points, or 0 where the surface does not surround the place.
  between(p){
   const x=p.x*scale,y=p.y*scale,x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;if(x0<0||y0<0||x0+1>=w||y0+1>=h)return 0;
   const i=y0*w+x0,four=[near[i],near[i+1],near[i+w],near[i+w+1]];
   return Math.min(...four)>0?(four[0]*(1-fx)+four[1]*fx)*(1-fy)+(four[2]*(1-fx)+four[3]*fx)*fy:0;
  },
  // Whether a place on or near the surface is hidden. The farthest of the nearest
  // raster points decides, so a steep slope does not hide its own lines.
  hides(p,slack=.004){
   const x=Math.round(p.x*scale),y=Math.round(p.y*scale);let low=Infinity;
   for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const xx=x+i,yy=y+j;if(xx<0||yy<0||xx>=w||yy>=h)continue;low=Math.min(low,near[yy*w+xx]);}
   return low!==Infinity&&low*(1-slack)>1/p.w;
  }
 };
}
// One surface as faces: {points:[{x,y,w}x4],color,order,front,center}. budget is the
// most faces it may use, its thickness included.
export function surfaceFaces({layer,mesh,camera,lights,budget,dark=false,thickness=true}){
 const P=layer.prepared,{W,H,pos,nrm,ao,aoBelow,t,space}=mesh,eye=camera.eye;
 const corner=(k,l)=>{const o=(l*W+k)*3;return [pos[o],pos[o+1],pos[o+2]];};
 let list,lines,us,vs,rim;
 for(let count=Math.sqrt(budget*.94),levels=3;;count*=.9){
  lines=measuredLines(P,Math.max(4,Math.min(25,Math.floor(count/2))));us=cuts(W,count,lines.u);vs=cuts(H,count,lines.v);
  list=cells(mesh,us,vs,levels);rim=thickness?rims(list,P.tube,W,H):()=>false;
  let faces=list.length;if(faces<=budget&&thickness)for(const [k0,l0,k1,l1] of list)faces+=rim(k0,l0,k1,l0)+rim(k1,l0,k1,l1)+rim(k1,l1,k0,l1)+rim(k0,l1,k0,l0);
  if(faces<=budget||count<5)break;
  if(count<Math.sqrt(budget)*.5&&levels)levels--;
 }
 const order=P.tube?c=>Math.hypot(c[0]-eye[0],c[1]-eye[1],c[2]-eye[2]):c=>Math.abs(c[0]-eye[0])+Math.abs(c[2]-eye[2]);
 const paint=i=>t[i]<-1?GREY:paletteEntry(layer.palette,t[i]),faces=[];
 const add=(corners,normal,bytes,occluded,dim)=>{
  const c=[0,1,2].map(n=>(corners[0][n]+corners[1][n]+corners[2][n]+corners[3][n])/4),v=eye.map((e,n)=>e-c[n]),far=Math.hypot(...v),toEye=v.map(n=>n/far),front=dot(normal,toEye)>=0;
  faces.push({points:corners.map(p=>project(camera,p)),color:bytesColor(shade(bytes,front?normal:normal.map(n=>-n),toEye,occluded[front?0:1],lights,dark,dim)),order:order(c),front,center:project(camera,c)});
 };
 const inner=p=>{
  if(!P.tube)return [p[0],p[1]-SHELL,p[2]];
  const y=p[1]-space.centre,r=Math.hypot(y,p[2]),f=r>1e-9?Math.max(0,r-SHELL)/r:0;return [p[0],space.centre+y*f,p[2]*f];
 };
 for(const [k0,l0,k1,l1] of list){
  const ids=[l0*W+k0,l0*W+k1,l1*W+k1,l1*W+k0],middle=((l0+l1)>>1)*W+((k0+k1)>>1),corners=[corner(k0,l0),corner(k1,l0),corner(k1,l1),corner(k0,l1)];
  const sum=[0,1,2].map(n=>ids.reduce((s,i)=>s+nrm[i*3+n],0)+nrm[middle*3+n]),length=Math.hypot(...sum)||1,mean=list=>ids.reduce((s,i)=>s+list[i],0)/4;
  add(corners,sum.map(v=>v/length),paint(middle),[mean(ao),mean(aoBelow)],1);
  [[0,1,k0,l0,k1,l0],[1,2,k1,l0,k1,l1],[2,3,k1,l1,k0,l1],[3,0,k0,l1,k0,l0]].forEach(([a,b,...edge])=>{
   if(!rim(...edge))return;
   const A=corners[a],B=corners[b],along=B.map((v,n)=>v-A[n]),u=sum.map(v=>v/length);
   const out=[along[1]*u[2]-along[2]*u[1],along[2]*u[0]-along[0]*u[2],along[0]*u[1]-along[1]*u[0]],size=Math.hypot(...out)||1;
   add([A,B,inner(B),inner(A)],out.map(v=>v/size),paint(ids[a]),[1,1],.72);
  });
 }
 faces.sort((a,b)=>b.order-a.order);
 return {faces,lines,us,vs,depth:depthRaster(faces,camera.size)};
}
// Cuts the faces of each surface where another one passes through them, so that
// surfaces that cross meet in a line. Each part remembers on which side it lies:
// over[other] is true in front of it and false behind it.
export function cutCrossings(drawn,size){
 return drawn.map((own,s)=>{
  let parts=own.faces;
  for(let o=0;o<drawn.length;o++)if(o!==s)parts=parts.flatMap(face=>{
   const gaps=face.points.map(p=>{const near=drawn[o].depth.between(p);return near?1/p.w-near:NaN;});
   if(!gaps.some(g=>g>0)||!gaps.some(g=>g<0)||gaps.some(Number.isNaN))return [face];
   const front=[],behind=[];
   face.points.forEach((a,i)=>{
    const n=(i+1)%gaps.length,b=face.points[n];(gaps[i]>0?front:behind).push(a);
    if(gaps[i]>0===gaps[n]>0)return;
    const f=gaps[i]/(gaps[i]-gaps[n]),cut={x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,w:1/(1/a.w+(1/b.w-1/a.w)*f),cut:true};front.push(cut);behind.push(cut);
   });
   return [front,behind].map((points,side)=>{const mean=key=>points.reduce((sum,p)=>sum+key(p),0)/points.length;return {...face,points,over:{...face.over,[o]:!side},center:{x:mean(p=>p.x),y:mean(p=>p.y),w:1/mean(p=>1/p.w)}};});
  });
  return parts.length===own.faces.length?own:{...own,faces:parts,depth:depthRaster(parts,size)};
 });
}
// The order in which faces of several surfaces are painted. Surfaces that cross have
// no fixed order, so each face comes one rank after every face of another surface
// that lies behind it at its middle or a corner. Returns rank(surface,face).
export function paintRanks(drawn){
 const most=drawn.length*2+1,ranks=drawn.map(d=>new Int8Array(d.faces.length).fill(-1));
 const rank=(s,i)=>{
  if(drawn.length<2||i<0)return 0;
  if(ranks[s][i]>=0)return ranks[s][i];
  ranks[s][i]=0;let found=0;// also ends a circle of faces that cross each other
  const {center,points,over}=drawn[s].faces[i];
  for(let o=0;o<drawn.length;o++)if(o!==s&&over?.[o]!==false)for(const p of [center,...points.filter(p=>!p.cut)]){
   const near=drawn[o].depth.between(p),face=near?drawn[o].depth.owner(p):-1;
   if(face>=0&&(over?.[o]?drawn[o].faces[face].over?.[s]!==true:near<(1-CONTACT)/p.w))found=Math.max(found,rank(o,face)+1);
  }
  return ranks[s][i]=Math.min(most,found);
 };
 return rank;
}
// Measured lines as runs of screen points along the drawn cells, without the parts
// that the surface itself hides. rank(p) tells which group a part belongs to.
export function surfaceLineRuns({layer,mesh,camera,drawn,rank=()=>0,seeThrough=false}){
 const {W,pos,ok,t,mask}=mesh,runs=[],w=W-1,tube=layer.prepared.tube;
 const place=(k,l)=>{const o=(l*W+k)*3;return project(camera,[pos[o],pos[o+1],pos[o+2]]);};
 const light=i=>{const [r,g,b]=t[i]<-1?GREY:paletteEntry(layer.palette,t[i]);return .2126*decodeSRGB(r)+.7152*decodeSRGB(g)+.0722*decodeSRGB(b)<.1;};
 const filled=(k,l)=>k>=0&&l>=0&&k<w&&l<mesh.H-1&&mask[l*w+k];
 const walk=(list,at,beside)=>{
  let run=null;
  for(let i=1;i<list.length;i++){
   const [k0,l0]=at(list[i-1]),[k1,l1]=at(list[i]),a=l0*W+k0,b=l1*W+k1;
   if(!ok[a]||!ok[b]||!beside(k0,l0)){run=null;continue;}
   const A=place(k0,l0),B=place(k1,l1),parts=3;
   for(let s=0;s<parts;s++){
    const mix=f=>({x:A.x+(B.x-A.x)*f,y:A.y+(B.y-A.y)*f,w:1/(1/A.w+(1/B.w-1/A.w)*f)}),middle=mix((s+.5)/parts);
    if(!seeThrough&&drawn.depth.hides(middle)){run=null;continue;}
    const group=rank(middle),pale=light(s*2<parts?a:b),end=s===parts-1?B:mix((s+1)/parts);
    if(!run||run.group!==group||run.pale!==pale){run={group,pale,points:[s?mix(s/parts):A]};runs.push(run);}
    else if(s)run.points.pop();// straight on within the same step
    run.points.push(end);
   }
  }
 };
 for(const k of drawn.lines.u)walk(drawn.vs,l=>[k,l],(kk,l)=>filled(kk,l)||filled(kk-1,l));
 for(const l of drawn.lines.v)walk(drawn.us,k=>[k,l],(k,ll)=>filled(k,ll)||filled(k,ll-1)||tube&&(filled(k,0)||filled(k,mesh.H-2)));
 return runs;
}
