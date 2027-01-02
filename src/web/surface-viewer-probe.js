// What lies under a place on screen, and the given values one by one. An entry is one
// prepared surface on show: {layer,field,mesh,lines,readings}. Results:
//  {point,x,y,z,color,origin,i,j}  origin as in originText; i and j when it is a given value
//  {point,x,y,z,reading,origin:'reading'}  a single reading
import {project,pickMesh} from './surface-camera.js';
import {finite,shortWay,wrapInto,tubeValue} from './surface-geometry.js';
import {givenAt} from './surface-labels.js';

function nearestIndex(values,v){
 let a=0,b=values.length-1;
 while(b-a>1){const m=(a+b)>>1;if(values[m]<=v)a=m;else b=m;}
 return v-values[a]<=values[b]-v?a:b;
}
function nearestRow(P,y){
 const values=P.surface.y.values;if(!P.tube)return nearestIndex(values,y);
 let best=0,least=Infinity;
 for(let j=0;j<P.rowCount;j++){const d=Math.abs(shortWay(y-values[j],P.period));if(d<least){least=d;best=j;}}
 return best;
}
const alongAxis=(axis,u)=>{const k=Math.max(0,Math.min(axis.n-2,Math.floor(u)));return axis.at[k]+(axis.at[k+1]-axis.at[k])*(u-k);};
// One given value, or null where there is a hole.
export function givenValue(entry,i,j){
 const {layer,field,mesh}=entry,P=layer.prepared,{surface}=layer,node=field.nodes[j+P.first]?.[i];if(!Number.isFinite(node))return null;
 const point=[0,0,0];mesh.space.point(surface.x.values[i],surface.y.values[j],node,point,0);
 return {point,i,j,x:surface.x.values[i],y:tubeValue(P,surface.y.values[j]),z:surface.heights[j][i],color:P.ownColor?surface.colors[j][i]:null,origin:givenAt(surface,i,j)?'given':'listed'};
}
// The next given value from (i,j) in one direction, passing over holes. Round a tube
// the rows continue; elsewhere the edge is the end.
export function nextGiven(entry,i,j,di,dj){
 const P=entry.layer.prepared,rows=P.rowCount;
 for(let n=1;n<=Math.max(P.nx,rows);n++){
  const a=i+di*n;let b=j+dj*n;if(P.tube)b=((b%rows)+rows)%rows;
  if(a<0||a>=P.nx||b<0||b>=rows)return null;
  const found=givenValue(entry,a,b);if(found)return found;
 }
 return null;
}
// The given value nearest to a place on screen that is not hidden in a hole.
export function nearestGiven(entry,camera,px,py){
 const P=entry.layer.prepared,step=Math.max(1,Math.floor(Math.sqrt(P.nx*P.rowCount/2500)));let best=null,least=Infinity;
 for(let j=0;j<P.rowCount;j+=step)for(let i=0;i<P.nx;i+=step){
  const found=givenValue(entry,i,j);if(!found)continue;
  const s=project(camera,found.point),d=Math.hypot(s.x-px,s.y-py)+s.w*.01;if(d<least){least=d;best=found;}
 }
 return best;
}
export function probeSurface(entry,camera,px,py){
 let reading=null,least=10;
 for(const r of entry.readings){const s=project(camera,r.at),d=Math.hypot(s.x-px,s.y-py);if(d<least){least=d;reading=r;}}
 if(reading)return {point:reading.at,x:reading.reading.x,y:reading.reading.y,z:reading.reading.z,color:null,reading:reading.reading,origin:'reading'};
 const {layer,mesh,field,lines}=entry,P=layer.prepared,hit=pickMesh(mesh,camera,px,py);if(!hit)return null;
 const t=hit.triangle,{W,pos,ok,z,c}=mesh;let u=0,v=0,h=0,color=null;
 for(let n=0;n<3;n++){const id=t[n],w=t[n+3];u+=id%W*w;v+=((id/W)|0)*w;h+=z[id]*w;}
 if(c&&[0,1,2].every(n=>Number.isFinite(c[t[n]]))){
  const period=P.cmax-P.cmin,base=c[t[0]];color=0;
  for(let n=0;n<3;n++)color+=(P.cyclic?base+shortWay(c[t[n]]-base,period):c[t[n]])*t[n+3];
  if(P.cyclic)color=wrapInto(color,P.cmin,period);
 }
 const x=alongAxis(P.fx,u),y=alongAxis(P.fy,v),i=nearestIndex(layer.surface.x.values,x),j=nearestRow(P,y),given=givenValue(entry,i,j);
 if(given){const s=project(camera,given.point);if(Math.hypot(s.x-px,s.y-py)<12)return given;}
 const near=(list,at,row)=>list.some(line=>{
  if(Math.abs(at-line)>8)return false;
  const o=row?line*W+Math.round(u):Math.round(v)*W+line;if(!ok[o])return false;
  const s=project(camera,[pos[o*3],pos[o*3+1],pos[o*3+2]]);return Math.hypot(s.x-px,s.y-py)<5||Math.abs(at-line)<.6;
 });
 return {point:hit.point,x,y:tubeValue(P,y),z:P.log?10**h:h,color:finite(color)?color:null,origin:near(lines.u,u,false)||near(lines.v,v,true)?'line':'between'};
}
