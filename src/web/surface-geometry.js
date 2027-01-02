// Geometry of 3D surface figures: what is drawn, where, and on which scale. The
// interactive view, the still picture and published pages all use these functions,
// so they always show the same object. No DOM, no drawing, no validation.
import {finite,subdivide,interpolateHeights,interpolateColors,wrapInto} from './surface-interpolation.js';
import {surfacePalette,surfaceHuePalette,SURFACE_HUES} from './surface-colors.js';
import {SURFACE_FLOOR} from './surface-camera.js';
import {figureTicks} from './figure-scales.js';
export * from './surface-interpolation.js';
export * from './surface-colors.js';
export * from './surface-camera.js';

export const SURFACE_HEIGHT=.85,TUBE_RADIUS=.62,TUBE_HALF=1.35,MAX_SUPERPOSED=6,MAX_SIDE=9;
const TAU=2*Math.PI;
const DEGREES=/^(°(?![cf])|deg|degrees?\b)/;

// One full round of an axis counted in angles, or 0 when its unit is not one.
export function roundOfUnit(unit){
 const u=String(unit??'').toLowerCase().trim();
 return DEGREES.test(u)?360:/^(rad|radians?)\b/.test(u)?TAU:/^(turn|turns|cycle|cycles|rev|revs)$/.test(u)?1:0;
}
// How the y values close on themselves around a tube. Without a stated or known
// round, a last row equal to the first has already closed the ring; otherwise one
// average step is added after the last row.
export function surfacePeriod(surface){
 const y=surface.y.values,n=y.length,span=y[n-1]-y[0];
 const known=finite(surface.y.period)&&surface.y.period>0?surface.y.period:roundOfUnit(surface.y.unit);
 if(known&&span<=known*(1+1e-6))return known;
 const closed=n>2&&[surface.heights,surface.colors].every(grid=>!grid||grid[0].every((v,i)=>v===grid[n-1][i]));
 return closed?span:span+span/(n-1);
}
// Smallest and largest of a grid, without spreading it over the call stack.
function gridExtent(rows,positive=false){
 let min=Infinity,max=-Infinity;
 for(const row of rows)for(const v of row)if(finite(v)&&(!positive||v>0)){if(v<min)min=v;if(v>max)max=v;}
 return {min,max};
}
// Everything about one surface that depends on neither its height control nor the
// other surfaces. detail is how many fine steps each direction aims for.
export function prepareSurface(surface,{form=surface.form,detail=240}={}){
 const tube=form==='tube',xs=surface.x.values,given=surface.y.values,nx=xs.length,ny=given.length,log=surface.z.scale==='log';
 const P={surface,tube,nx,ny,log,own:{x:false,y:false,z:false}},rows=[],ys=[];
 if(tube){
  const period=P.period=surfacePeriod(surface),closed=Math.abs(given[ny-1]-given[0]-period)<period*1e-6,m=closed?ny-1:ny,pad=Math.min(2,m);
  for(let k=-pad;k<=m+pad-1;k++){const j=((k%m)+m)%m;rows.push(j);ys.push(given[j]+Math.floor(k/m)*period);}
  P.first=pad;P.last=pad+m;P.rowCount=m;
 }else{
  for(let j=0;j<ny;j++){rows.push(j);ys.push(given[j]);}
  P.first=0;P.last=ny-1;P.rowCount=ny;
 }
 P.rows=rows;P.ys=ys;
 const steps=n=>Math.max(detail,Math.min(detail*1.25,n-1));
 P.fx=subdivide(xs,steps(nx),40);P.fy=subdivide(ys.slice(P.first,P.last+1),tube?detail*.8:steps(ny),40);
 P.x0=xs[0];P.x1=xs[nx-1];P.y0=ys[P.first];P.y1=tube?P.y0+P.period:ys[P.last];
 // Ranges are as stated, widened where a value falls outside so nothing is cut off.
 let {min:low,max:high}=gridExtent(surface.heights,log);
 for(const p of surface.points??[]){
  if(finite(p.z)&&(!log||p.z>0)){low=Math.min(low,p.z);high=Math.max(high,p.z);}
  if(finite(p.x)){P.x0=Math.min(P.x0,p.x);P.x1=Math.max(P.x1,p.x);}
  if(!tube&&finite(p.y)){P.y0=Math.min(P.y0,p.y);P.y1=Math.max(P.y1,p.y);}
 }
 if(low===Infinity){low=log?1:0;high=log?10:1;}
 let min=finite(surface.z.min)&&(!log||surface.z.min>0)?Math.min(surface.z.min,low):low,max=finite(surface.z.max)?Math.max(surface.z.max,high):high;
 if(tube&&!log&&min>0)min=0;// the height is a radius: measured from the axis
 if(!(max>min)){if(log){min/=2;max*=2;}else{const pad=Math.abs(min)*.5||.5;min-=pad;max+=pad;if(tube&&low>=0)min=0;}}
 setHeightRange(P,log?Math.log10(min):min,log?Math.log10(max):max);
 const color=surface.color??{};
 P.ownColor=Boolean(surface.colors);P.cyclic=P.ownColor&&Boolean(color.cyclic);
 if(P.ownColor){
  const extent=gridExtent(surface.colors);
  P.cmin=finite(color.min)?color.min:P.cyclic||extent.min===Infinity?0:extent.min;
  P.cmax=finite(color.max)?color.max:P.cyclic?P.cmin+(roundOfUnit(color.unit)||360):extent.max;
  if(!(P.cmax>P.cmin))P.cmax=P.cmin+1;
 }
 return P;
}
function setHeightRange(P,lo,hi){
 P.lo=lo;P.hi=hi;P.zmin=P.log?10**lo:lo;P.zmax=P.log?10**hi:hi;
 if(!P.ownColor){P.cmin=P.zmin;P.cmax=P.zmax;}
}
const scaleKey=(surface,axis)=>(surface[axis].unit||'name '+surface[axis].label)+(axis==='z'&&surface.z.scale==='log'?' log':'');
const RANGE={x:['x0','x1'],y:['y0','y1'],z:['lo','hi']};
// Several surfaces in one box or in boxes of one size. An axis gets one scale where
// all of them share its unit; otherwise each surface fills the box by itself and
// `own[axis]` says that the numbers hold for one surface only.
function shareScales(layers,sameScale,around){
 const all=layers.map(l=>l.prepared);
 for(const axis of ['x','y','z']){
  const [a,b]=RANGE[axis],keys=layers.map(l=>scaleKey(l.surface,axis)),shared=keys.every(k=>k===keys[0])&&all.every(P=>P.tube===all[0].tube);
  if(shared&&sameScale&&!(axis==='y'&&around)){
   const lo=Math.min(...all.map(P=>P[a])),hi=Math.max(...all.map(P=>P[b]));
   for(const P of all)if(axis==='z')setHeightRange(P,lo,hi);else{P[a]=lo;P[b]=hi;}
  }
  const same=shared&&all.every(P=>P[a]===all[0][a]&&P[b]===all[0][b]);
  for(const P of all)P.own[axis]=!same;
 }
}
function shareColors(layers){
 const key=l=>JSON.stringify([l.surface.color?.label,l.surface.color?.unit,l.prepared.cyclic]),all=layers.map(l=>l.prepared);
 if(!all.every(P=>P.ownColor)||!layers.every(l=>key(l)===key(layers[0])))return;
 const min=Math.min(...all.map(P=>P.cmin)),max=Math.max(...all.map(P=>P.cmax));
 if(!all[0].cyclic)for(const P of all){P.cmin=min;P.cmax=max;}
}
// A surface keeps its colour while others come and go: its place in the figure
// decides, unless another surface on show already has that colour.
export function surfaceSlots(indices){
 const used=new Set(),slots=new Array(indices.length).fill(-1),n=SURFACE_HUES.length;
 indices.forEach((index,i)=>{if(!used.has(index%n)){used.add(index%n);slots[i]=index%n;}});
 return slots.map((slot,i)=>{if(slot>=0)return slot;for(let k=0;k<n;k++)if(!used.has(k)){used.add(k);return k;}return indices[i]%n;});
}
// The surfaces on show, ready to draw. `indices` are their places in the figure.
// Returns [{surface,index,number,prepared,palette,opened}].
export function arrangeSurfaces(surfaces,{arrangement='single',sameScale=true,indices=surfaces.map((_,i)=>i),detail=240}={}){
 const overlay=arrangement==='overlay',tubes=surfaces.every(s=>s.form==='tube'),slots=surfaceSlots(indices);
 const layers=surfaces.map((surface,n)=>{
  // A tube among sheets is laid open, so that all of them can share the box.
  const opened=overlay&&!tubes&&surface.form==='tube',prepared=prepareSurface(surface,{form:opened?'sheet':surface.form,detail});
  if(overlay){prepared.ownColor=prepared.cyclic=false;setHeightRange(prepared,prepared.lo,prepared.hi);}
  return {surface,index:indices[n],number:indices[n]+1,prepared,opened,palette:overlay?surfaceHuePalette(slots[n]):surfacePalette(prepared.cyclic)};
 });
 if(layers.length>1&&arrangement!=='single'){
  shareScales(layers,sameScale,tubes);
  if(!overlay&&sameScale)shareColors(layers);
 }
 return layers;
}
// Which surfaces of a figure an arrangement shows, as indices in the figure's order:
// the selected one alone, or the chosen ones with the selected one always among them.
export function shownSurfaces(figure,{arrangement=figure.view.arrangement,selected=figure.view.selected,shown=figure.view.shown}={}){
 const lead=Math.max(0,figure.surfaces.findIndex(s=>s.id===selected));
 if(arrangement==='single')return [lead];
 const most=arrangement==='overlay'?MAX_SUPERPOSED:MAX_SIDE,chosen=figure.surfaces.flatMap((s,i)=>i!==lead&&shown?.includes(s.id)?[i]:[]);
 return [lead,...chosen.slice(0,most-1)].sort((a,b)=>a-b);
}
// Fine heights (log10 on a logarithmic height) and painted values. NaN is a hole.
export function surfaceField(P){
 const {surface,fx,fy,rows,ys,first}=P;
 const nodes=rows.map(j=>surface.heights[j].map(v=>!finite(v)?NaN:!P.log?v:v>0?Math.log10(v):NaN));
 const z=interpolateHeights(nodes,surface.x.values,ys,fx,fy,first);
 const c=P.ownColor?interpolateColors(rows.map(j=>surface.colors[j].map(v=>finite(v)?v:NaN)),fx,fy,first,P.cyclic?P.cmax-P.cmin:null):null;
 return {nodes,z,c};
}
// Where a data point sits in space. Heights are log10 on a logarithmic height.
export function surfaceSpace(P,height=1){
 const xr=P.x1-P.x0,yr=P.y1-P.y0,zr=P.hi-P.lo,half=P.tube?TUBE_HALF:1,S={tube:P.tube,height};
 S.X=x=>-half+2*half*((x-P.x0)/xr);
 S.unit=h=>(h-P.lo)/zr;
 if(P.tube){
  const radius=S.radius=S.centre=TUBE_RADIUS*height;
  S.point=(x,y,h,out,o)=>{
   const angle=TAU*((y-P.y0)/yr),r=Math.max(0,S.unit(h))*radius;
   out[o]=S.X(x);out[o+1]=S.centre+r*Math.cos(angle);out[o+2]=r*Math.sin(angle);
  };
  S.box={x0:-half,x1:half,y0:0,y1:2*radius,z0:-radius,z1:radius};
 }else{
  S.Z=y=>1-2*((y-P.y0)/yr);S.Y=h=>S.unit(h)*SURFACE_HEIGHT*height;
  S.point=(x,y,h,out,o)=>{out[o]=S.X(x);out[o+1]=S.Y(h);out[o+2]=S.Z(y);};
  S.box={x0:-half,x1:half,y0:0,y1:SURFACE_HEIGHT*height,z0:-1,z1:1};
 }
 return S;
}
// Place of a value on the colour scale, 0 to 1.
export function colorFraction(P,value){
 const f=P.log&&!P.ownColor?Math.log10(value/P.cmin)/Math.log10(P.cmax/P.cmin):(value-P.cmin)/(P.cmax-P.cmin);
 return P.cyclic?f-Math.floor(f):Math.max(0,Math.min(1,f));
}
const NO_COLOR=-10;
// Mesh corners, normals, colour places (NO_COLOR where none) and soft occlusion for
// the outer face (ao) and the under face (aoBelow). `shade` reuses the occlusion of
// an earlier mesh while a control is being dragged.
export function surfaceMesh(P,field,height=1,shade=null){
 const W=P.fx.n,H=P.fy.n,N=W*H,space=surfaceSpace(P,height),{z,c}=field;
 const pos=new Float32Array(N*3),nrm=new Float32Array(N*3),ok=new Uint8Array(N),t=new Float32Array(N),mask=new Uint8Array((W-1)*(H-1));
 for(let l=0,i=0;l<H;l++)for(let k=0;k<W;k++,i++){
  if(!Number.isFinite(z[i])){t[i]=NO_COLOR;continue;}
  ok[i]=1;space.point(P.fx.at[k],P.fy.at[l],z[i],pos,i*3);
  t[i]=!P.ownColor?Math.max(0,Math.min(1,space.unit(z[i]))):Number.isFinite(c[i])?colorFraction(P,c[i]):NO_COLOR;
 }
 // Rows go round a tube: its first and last fine rows are the same place.
 const row=P.tube?l=>l<0?l+H-1:l>H-1?l-(H-1):l:l=>l<0||l>H-1?-1:l;
 for(let l=0;l<H-1;l++)for(let k=0;k<W-1;k++){const i=l*W+k;mask[l*(W-1)+k]=ok[i]&ok[i+1]&ok[i+W]&ok[i+W+1];}
 const turn=P.tube?-1:1;
 for(let l=0,i=0;l<H;l++)for(let k=0;k<W;k++,i++){
  if(!ok[i])continue;
  const before=row(l-1),after=row(l+1),a=(k>0&&ok[i-1]?i-1:i)*3,b=(k<W-1&&ok[i+1]?i+1:i)*3;
  const d=(before>=0&&ok[before*W+k]?before*W+k:i)*3,e=(after>=0&&ok[after*W+k]?after*W+k:i)*3;
  const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[e]-pos[d],vy=pos[e+1]-pos[d+1],vz=pos[e+2]-pos[d+2];
  const x=turn*(uy*vz-uz*vy),y=turn*(uz*vx-ux*vz),w=turn*(ux*vy-uy*vx),length=Math.hypot(x,y,w);
  if(length<1e-12)nrm[i*3+1]=1;else{nrm[i*3]=x/length;nrm[i*3+1]=y/length;nrm[i*3+2]=w/length;}
 }
 const mesh={W,H,pos,nrm,ok,t,mask,space,z,c,ao:shade?.ao,aoBelow:shade?.aoBelow};
 if(!shade)occlusion(mesh,row);
 return mesh;
}
// How much of the neighbourhood rises above the local surface, on each face.
function occlusion(mesh,row){
 const {W,H,pos,nrm,ok}=mesh,ao=mesh.ao=new Float32Array(W*H),below=mesh.aoBelow=new Float32Array(W*H),scale=Math.max(W,H)/300;
 const directions=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]],steps=[2,5,10,19,32].map(s=>Math.max(1,Math.round(s*scale)));
 for(let l=0,i=0;l<H;l++)for(let k=0;k<W;k++,i++){
  if(!ok[i])continue;
  const o=i*3,px=pos[o],py=pos[o+1],pz=pos[o+2],mx=nrm[o],my=nrm[o+1],mz=nrm[o+2];let up=0,down=0;
  for(const [dk,dl] of directions){
   let high=0,low=0;
   for(const step of steps){
    const kk=k+dk*step,ll=row(l+dl*step);if(kk<0||kk>=W||ll<0||ll>=H)break;
    const j=ll*W+kk;if(!ok[j])continue;
    const x=pos[j*3]-px,y=pos[j*3+1]-py,z=pos[j*3+2]-pz,length=Math.sqrt(x*x+y*y+z*z);if(length<1e-9)continue;
    const a=(x*mx+y*my+z*mz)/length/(1+length*2.2);
    if(a>high)high=a;else if(-a>low)low=-a;
   }
   up+=high;down+=low;
  }
  ao[i]=Math.max(.35,1-up/8*1.25);below[i]=Math.max(.35,1-down/8*1.25);
 }
}
export const isMeasured=(axis,i)=>!axis.measured||axis.measured.includes(i);
// Whether the figure can say which values were given and which were filled in by lines.
const everythingFitted=surface=>surface.basis==='fitted'&&!surface.x.measured&&!surface.y.measured;
// The lines to draw through given values, as fine-grid positions. At most `most`
// lines cross one way; `thinned` says that not every one of them is drawn.
export function measuredLines(P,most=25){
 const {surface}=P,px=surface.x.measured,py=surface.y.measured;let thinned=false;
 const thin=list=>{const step=Math.max(1,Math.ceil((list.length-1)/most));if(step>1)thinned=true;return list.filter((_,i)=>i%step===0);};
 const count=n=>Array.from({length:n},(_,i)=>i);
 let xi=thin(px??[]),yi=thin((py??[]).filter(j=>j<P.ny));
 if(!px&&!py&&!everythingFitted(surface)){
  // A finely sampled axis is a sweep: draw the sweeps, not a line at every sample.
  const denseX=P.nx>60,denseY=P.rowCount>60;
  xi=denseX&&!denseY?[]:thin(count(P.nx));yi=denseY&&!denseX?[]:thin(count(P.rowCount));
 }
 const rowsAt=j=>!P.tube?[P.fy.start[j]]:j===0||j>=P.rowCount?[0,P.fy.n-1]:[P.fy.start[j]];
 const sorted=list=>[...new Set(list)].sort((a,b)=>a-b);
 return {u:sorted(xi.map(i=>P.fx.start[i])),v:sorted(yi.flatMap(rowsAt)),thinned};
}
// Given values that no patch of surface can hold: single ones become small spheres
// (at most 3000), neighbours with nothing beside them become line segments.
export function looseValues(P,field,mesh){
 const {nx}=P,rows=P.rowCount,balls=[],lines=[],{W,pos,ok}=mesh;
 const value=(i,j)=>{if(P.tube)j=(j+rows)%rows;else if(j<0||j>=rows)return NaN;return i<0||i>=nx?NaN:field.nodes[j+P.first][i];};
 const has=(i,j)=>Number.isFinite(value(i,j)),cell=(i,j)=>has(i,j)&&has(i+1,j)&&has(i,j+1)&&has(i+1,j+1);
 const at=(k,l)=>{const o=l*W+k;return ok[o]?[pos[o*3],pos[o*3+1],pos[o*3+2]]:null;};
 const run=(k0,l0,k1,l1)=>{
  for(let s=0,n=Math.max(k1-k0,l1-l0);s<n;s++){
   const a=at(k0+(k1>k0?s:0),l0+(l1>l0?s:0)),b=at(k0+(k1>k0?s+1:0),l0+(l1>l0?s+1:0));if(a&&b)lines.push(...a,...b);
  }
 };
 for(let j=0;j<rows;j++)for(let i=0;i<nx;i++){
  if(!has(i,j))continue;
  const k=P.fx.start[i],l=P.fy.start[j];
  if(balls.length<3000&&!cell(i,j)&&!cell(i-1,j)&&!cell(i,j-1)&&!cell(i-1,j-1))balls.push({at:at(k,l),t:mesh.t[l*W+k]});
  if(i<nx-1&&has(i+1,j)&&!cell(i,j)&&!cell(i,j-1))run(k,l,P.fx.start[i+1],l);
  if((P.tube||j<rows-1)&&has(i,j+1)&&!cell(i,j)&&!cell(i-1,j))run(k,l,k,P.fy.start[j+1]);
 }
 return {balls,lines};
}
// Single readings that came with the surface, placed in space.
export function surfaceReadings(P,space){
 return (P.surface.points??[]).flatMap(reading=>{
  if(!finite(reading.x)||!finite(reading.y)||!finite(reading.z)||(P.log&&reading.z<=0))return [];
  const at=[0,0,0];space.point(reading.x,reading.y,P.log?Math.log10(reading.z):reading.z,at,0);return [{at,reading}];
 });
}
// Angles step by parts of a round (30, 45, 90), other axes by 1, 2 and 5.
function roundTicks(a,b,count){
 const step=[5,10,15,30,45,60,90,180,360].find(s=>(b-a)/s<=count)??360,out=[];
 for(let n=Math.ceil(a/step-1e-9);n*step<=b+step*1e-9;n++)out.push(n*step);
 return out;
}
// Round steps, closer together when fewer than three would fit.
function evenTicks(min,max,count){
 let out=[];
 for(let n=count;n<=count*4&&out.length<Math.min(3,count+1);n++){
  const raw=(max-min)/n,power=10**Math.floor(Math.log10(raw)),m=raw/power,step=(m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*power;out=[];
  for(let k=Math.ceil(min/step-1e-9);k*step<=max+step*1e-9&&out.length<40;k++)out.push(Number((k*step).toPrecision(12)));
 }
 return out.length>1?out:[min,max];
}
const ticksBetween=(min,max,log,count)=>log?figureTicks({min,max},true,count):evenTicks(min,max,count);
// Ticks of an axis between a and b: [{at,text}], text null when it is the number.
export function axisTicks(axis,a,b,count){
 if(axis.ticks?.length)return axis.ticks.filter(t=>t.at>=a-Math.abs(a)*1e-9&&t.at<=b+Math.abs(b)*1e-9);
 const angle=roundOfUnit(axis.unit)===360&&b-a>=30,values=angle?roundTicks(a,b,Math.max(3,count)):evenTicks(a,b,count);
 return values.map(at=>({at,text:null}));
}
// Ticks of the height: [{value,at}], at in the units of the fine heights.
export const heightTicks=(P,count)=>ticksBetween(P.zmin,P.zmax,P.log,Math.max(3,count)+(P.log?2:0)).map(value=>({value,at:P.log?Math.log10(value):value}));
export const colorTicks=(P,count)=>ticksBetween(P.cmin,P.cmax,P.log&&!P.ownColor,count);
// Grid lines on the floor and on the two walls away from the viewer, as segment ends.
export function surfaceGrid(P,space,camera){
 const floor=[],wall=[],box=space.box,e=.04,y=SURFACE_FLOOR,X0=box.x0-e,X1=box.x1+e,Z0=box.z0-e,Z1=box.z1+e,{surface}=P;
 const line=(list,a,b)=>list.push(...a,...b),xt=axisTicks(surface.x,P.x0,P.x1,6).map(t=>space.X(t.at));
 for(const x of xt)line(floor,[x,y,Z0],[x,y,Z1]);
 if(P.tube){for(const f of [-1,-.5,0,.5,1])line(floor,[X0,y,f*Z1],[X1,y,f*Z1]);return {floor,wall};}
 const yt=axisTicks(surface.y,P.y0,P.y1,6).map(t=>space.Z(t.at)),back=camera.basis.back;
 for(const z of yt)line(floor,[X0,y,z],[X1,y,z]);
 line(floor,[X0,y,Z0],[X1,y,Z0]);line(floor,[X0,y,Z1],[X1,y,Z1]);line(floor,[X0,y,Z0],[X0,y,Z1]);line(floor,[X1,y,Z0],[X1,y,Z1]);
 if(back[1]>-.05&&back[1]<.97){
  const wz=back[2]>=0?Z0:Z1,wx=back[0]>=0?X0:X1,top=box.y1;
  for(const t of heightTicks(P,4)){const h=space.Y(t.at);line(wall,[X0,h,wz],[X1,h,wz]);line(wall,[wx,h,Z0],[wx,h,Z1]);}
  for(const x of xt)line(wall,[x,y,wz],[x,top,wz]);
  for(const z of yt)line(wall,[wx,y,z],[wx,top,z]);
  line(wall,[wx,y,wz],[wx,top,wz]);
 }
 return {floor,wall};
}
export const tubeValue=(P,y)=>P.tube?wrapInto(y,P.surface.y.values[0],P.period):y;
