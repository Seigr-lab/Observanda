// Values between the given values of a surface. Given values are never changed:
// between them the height follows a monotone cubic, which cannot overshoot, and
// painted values follow straight lines. A missing value stays missing.
export const finite=v=>typeof v==='number'&&Number.isFinite(v);

function endSlope(h0,h1,d0,d1){
 const m=((2*h0+h1)*d0-h0*d1)/(h0+h1);
 if(m*d0<=0)return 0;
 return d0*d1<=0&&Math.abs(m)>3*Math.abs(d0)?3*d0:m;
}
// Fritsch-Carlson slopes (Butland's weighted harmonic mean) over each unbroken run.
export function monotoneSlopes(x,v){
 const n=v.length,m=new Float64Array(n);
 for(let i=0;i<n;){
  if(!Number.isFinite(v[i])){i++;continue;}
  let j=i;while(j+1<n&&Number.isFinite(v[j+1]))j++;
  if(j>i){
   const h=[],d=[];
   for(let k=i;k<j;k++){h.push(x[k+1]-x[k]);d.push((v[k+1]-v[k])/(x[k+1]-x[k]));}
   const c=h.length;
   if(c===1)m[i]=m[j]=d[0];
   else{
    for(let k=1;k<c;k++)if(d[k-1]*d[k]>0){
     const a=2*h[k]+h[k-1],b=h[k]+2*h[k-1];m[i+k]=(a+b)/(a/d[k-1]+b/d[k]);
    }
    m[i]=endSlope(h[0],h[1],d[0],d[1]);m[j]=endSlope(h[c-1],h[c-2],d[c-1],d[c-2]);
   }
  }
  i=j+1;
 }
 return m;
}
export function hermite(v0,v1,m0,m1,h,t){
 const t2=t*t,t3=t2*t,r=(2*t3-3*t2+1)*v0+(t3-2*t2+t)*h*m0+(-2*t3+3*t2)*v1+(t3-t2)*h*m1;
 // Rounding guard: a monotone piece never leaves its two ends.
 return Math.min(Math.max(r,Math.min(v0,v1)),Math.max(v0,v1));
}
// Keep a blended slope inside the monotone region of one neighbouring interval.
function limitSlope(m,d){
 if(!Number.isFinite(d))return m;
 if(d===0||m*d<0)return 0;
 return Math.abs(m)>3*Math.abs(d)?3*d:m;
}
// Split each given interval so that every given value stays a mesh corner.
// start[i] is the fine position of given value i.
export function subdivide(values,target,cap){
 const n=values.length,span=values[n-1]-values[0],start=[0],at=[],cell=[],frac=[];
 for(let i=0;i<n-1;i++){
  const parts=n-1>=target?1:Math.max(1,Math.min(cap,Math.round(target*((values[i+1]-values[i])/span))));
  for(let s=0;s<parts;s++){at.push(values[i]+(values[i+1]-values[i])*(s/parts));cell.push(i);frac.push(s/parts);}
  start.push(at.length);
 }
 at.push(values[n-1]);cell.push(n-1);frac.push(0);
 return {at,cell,frac,start,n:at.length};
}
// The short way round for a value that repeats every `period`.
export const shortWay=(difference,period)=>difference-period*Math.round(difference/period);
export const wrapInto=(value,start,period)=>start+((value-start)%period+period)%period;

// Heights on the fine grid. `nodes` are rows of given heights (NaN where missing).
export function interpolateHeights(nodes,xs,ys,fx,fy,first){
 const W=fx.n,H=fy.n,R=nodes.length,out=new Float64Array(W*H);
 const along=nodes.map(row=>{
  const m=monotoneSlopes(xs,row),line=new Float64Array(W);
  for(let k=0;k<W;k++){
   const i=fx.cell[k],t=fx.frac[k];
   line[k]=t===0?row[i]:Number.isFinite(row[i])&&Number.isFinite(row[i+1])?hermite(row[i],row[i+1],m[i],m[i+1],xs[i+1]-xs[i],t):NaN;
  }
  return line;
 });
 const across=xs.map((_,i)=>monotoneSlopes(ys,nodes.map(row=>row[i]))),slope=new Float64Array(R);
 for(let k=0;k<W;k++){
  const i=fx.cell[k],a=fx.frac[k];
  for(let j=0;j<R;j++){
   let m=a===0?across[i][j]:across[i][j]*(1-a)+across[i+1][j]*a;
   if(a!==0){
    if(j>0)m=limitSlope(m,(along[j][k]-along[j-1][k])/(ys[j]-ys[j-1]));
    if(j<R-1)m=limitSlope(m,(along[j+1][k]-along[j][k])/(ys[j+1]-ys[j]));
   }
   slope[j]=m;
  }
  for(let l=0;l<H;l++){
   const j=fy.cell[l]+first,b=fy.frac[l];
   if(b===0){out[l*W+k]=along[j][k];continue;}
   const v0=along[j][k],v1=along[j+1][k];
   out[l*W+k]=Number.isFinite(v0)&&Number.isFinite(v1)?hermite(v0,v1,slope[j],slope[j+1],ys[j+1]-ys[j],b):NaN;
  }
 }
 return out;
}
// Painted values on the fine grid; `period` is set when the colours go round.
export function interpolateColors(nodes,fx,fy,first,period=null){
 const W=fx.n,H=fy.n,out=new Float64Array(W*H);
 const mix=(p,q,t)=>t===0?p:!Number.isFinite(p)||!Number.isFinite(q)?NaN:p+(period?shortWay(q-p,period):q-p)*t;
 for(let l=0;l<H;l++){
  const j=fy.cell[l]+first,b=fy.frac[l];
  for(let k=0;k<W;k++){
   const i=fx.cell[k],a=fx.frac[k],next=a?i+1:i,low=mix(nodes[j][i],nodes[j][next],a);
   out[l*W+k]=b?mix(low,mix(nodes[j+1][i],nodes[j+1][next],a),b):low;
  }
 }
 return out;
}
