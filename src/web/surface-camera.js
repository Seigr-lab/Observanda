// Camera, lights and picking shared by the interactive view and the still picture,
// so both show the same object from the same place.
export const FIELD_OF_VIEW=28*Math.PI/180;
export const HOME_DIRECTION=Object.freeze({yaw:-.62,pitch:.5});
export const SURFACE_FLOOR=-.14;
const LOWEST=1.5697;
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const clampPitch=pitch=>Math.max(-LOWEST,Math.min(LOWEST,pitch));

export function multiply(a,b){
 const o=new Float32Array(16);
 for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
 return o;
}
function perspective(fov,aspect,near,far){
 const t=1/Math.tan(fov/2);
 return new Float32Array([t/aspect,0,0,0,0,t,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
}
export const orthographic=(size,near,far)=>new Float32Array([1/size,0,0,0,0,1/size,0,0,0,0,-2/(far-near),0,0,0,-(far+near)/(far-near),1]);
export const viewMatrix=(eye,right,up,back)=>new Float32Array([right[0],up[0],back[0],0,right[1],up[1],back[1],0,right[2],up[2],back[2],0,-dot(right,eye),-dot(up,eye),-dot(back,eye),1]);
// Directions of a camera turned by yaw and pitch; valid also straight above and below.
export function cameraBasis(yaw,pitch){
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
 return {back:[sy*cp,sp,cy*cp],right:[cy,0,-sy],up:[-sy*sp,cp,-cy*sp]};
}
// view {yaw,pitch,zoom,target}; zoom multiplies the distance that fits the whole
// object, so a smaller zoom is closer. size {w,h} is the drawing area.
export function surfaceCamera(view,size,fit){
 const basis=cameraBasis(view.yaw,view.pitch),distance=fit*view.zoom,eye=view.target.map((v,i)=>v+basis.back[i]*distance);
 const projection=perspective(FIELD_OF_VIEW,size.w/size.h,Math.max(.02,distance-6),distance+10);
 return {eye,basis,distance,size,matrix:multiply(projection,viewMatrix(eye,basis.right,basis.up,basis.back))};
}
export function project(camera,p){
 const m=camera.matrix,x=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],y=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],w=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];
 return {x:(x/w*.5+.5)*camera.size.w,y:(.5-y/w*.5)*camera.size.h,w};
}
export function cameraRay(camera,px,py){
 const t=Math.tan(FIELD_OF_VIEW/2),{w,h}=camera.size,nx=(px/w*2-1)*t*w/h,ny=(1-py/h*2)*t,b=camera.basis;
 const d=[0,1,2].map(i=>-b.back[i]+b.right[i]*nx+b.up[i]*ny),length=Math.hypot(...d);
 return {origin:camera.eye,direction:d.map(v=>v/length)};
}
// Where the camera rests: far enough that the box fits from any side at the resting
// tilt, with `margin` {x,y} kept free around it for the axis labels, and as high or
// low as centres it. The view and its still picture share this, so one zoom means
// the same in both.
export function homeView(space,size,margin){
 const box=space.box,target=[0,space.tube?space.centre-.03:box.y1/2-.06,0],t=Math.tan(FIELD_OF_VIEW/2),corners=[];
 const tx=t*size.w/size.h*Math.max(.35,1-2*margin.x/size.w),ty=t*Math.max(.25,1-2*margin.y/size.h);
 for(const x of [box.x0,box.x1])for(const y of [SURFACE_FLOOR,box.y1])for(const z of [box.z0,box.z1])corners.push([x,y,z]);
 const bases=Array.from({length:space.tube?1:8},(_,a)=>cameraBasis(HOME_DIRECTION.yaw+a*Math.PI/4,HOME_DIRECTION.pitch));
 const reach=()=>{let distance=1;for(const b of bases)for(const corner of corners){const p=corner.map((v,i)=>v-target[i]);distance=Math.max(distance,dot(p,b.back)+Math.max(Math.abs(dot(p,b.right))/tx,Math.abs(dot(p,b.up))/ty));}return distance;};
 let distance=reach();
 for(let step=0;step<6;step++){
  const b=bases[0],heights=corners.map(corner=>{const p=corner.map((v,i)=>v-target[i]);return dot(p,b.up)/(distance-dot(p,b.back));});
  target[1]+=(Math.max(...heights)+Math.min(...heights))/2*distance/b.up[1];distance=reach();
 }
 return {target,distance};
}
// The lamp follows the viewer's turn; seen from below, it comes down too.
export function surfaceLights({yaw,pitch}){
 let t=Math.max(0,Math.min(1,(.05-pitch)/.4));t=t*t*(3-2*t);
 const direction=(turn,rise)=>[Math.sin(turn)*Math.cos(rise),Math.sin(rise),Math.cos(turn)*Math.cos(rise)];
 return {key:direction(yaw-.75,.92-1.7*t),fill:direction(yaw+1.25,.18-.6*t)};
}
// Nearest triangle of a mesh under a screen position, with its three weights.
export function pickMesh(mesh,camera,px,py){
 const {W,H,pos,mask}=mesh,{origin:o,direction:d}=cameraRay(camera,px,py);
 let best=Infinity,found=null;
 const triangle=(a,b,e)=>{
  const A=a*3,B=b*3,E=e*3;
  const e1x=pos[B]-pos[A],e1y=pos[B+1]-pos[A+1],e1z=pos[B+2]-pos[A+2],e2x=pos[E]-pos[A],e2y=pos[E+1]-pos[A+1],e2z=pos[E+2]-pos[A+2];
  const hx=d[1]*e2z-d[2]*e2y,hy=d[2]*e2x-d[0]*e2z,hz=d[0]*e2y-d[1]*e2x,det=e1x*hx+e1y*hy+e1z*hz;
  if(det>-1e-12&&det<1e-12)return;
  const f=1/det,sx=o[0]-pos[A],sy=o[1]-pos[A+1],sz=o[2]-pos[A+2],u=f*(sx*hx+sy*hy+sz*hz);
  if(u<-1e-6||u>1+1e-6)return;
  const qx=sy*e1z-sz*e1y,qy=sz*e1x-sx*e1z,qz=sx*e1y-sy*e1x,v=f*(d[0]*qx+d[1]*qy+d[2]*qz);
  if(v<-1e-6||u+v>1+1e-6)return;
  const t=f*(e2x*qx+e2y*qy+e2z*qz);
  if(t>0&&t<best){best=t;found=[a,b,e,1-u-v,u,v];}
 };
 for(let l=0;l<H-1;l++)for(let k=0;k<W-1;k++){
  if(!mask[l*(W-1)+k])continue;
  const i=l*W+k;triangle(i,i+1,i+W+1);triangle(i,i+W+1,i+W);
 }
 return found&&{triangle:found,distance:best,point:o.map((v,n)=>v+d[n]*best)};
}
