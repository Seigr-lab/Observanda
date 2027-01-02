// Two cuts through one surface, each with its graph: along x at one y, and along y at
// one x. Positions are fine-grid positions; near a given value they settle on it.
import {isMeasured,tubeValue} from './surface-geometry.js';
import {axisLabels,heightLabels,axisName,quantity,withUnit,originText} from './surface-labels.js';

const CUT_COLORS=['#e5226b','#d96a00'];
export const middleCuts=P=>[P.fy.start[Math.floor((P.fy.start.length-1)/2)],P.fx.start[Math.floor((P.nx-1)/2)]];
// The two directions of a cut: the axis it runs along and the one it is fixed on.
function directions(entry,n){
 const {prepared:P,surface}=entry.layer;
 return n===0?{along:P.fx,fixed:P.fy,a:surface.x,f:surface.y,name:'x',other:'y'}:{along:P.fy,fixed:P.fx,a:surface.y,f:surface.x,name:'y',other:'x'};
}
const givenIndex=(entry,n,at)=>{const P=entry.layer.prepared,i=(n===0?P.fy:P.fx).start.indexOf(at);return i>=0&&n===0&&P.tube?i%P.rowCount:i;};

export function surfaceCuts({el,button,words,onChange,onClose}){
 const {translate:t,language}=words,root=el('aside',{class:'sv-cuts',hidden:true,'aria-label':t('cutsLabel')});
 root.append(el('div',{class:'sv-cuts-head'},el('strong',{text:t('cuts')}),button(t('closeCuts'),onClose,{class:'sv-close'})));
 let entry=null,state=null;
 const parts=[0,1].map(n=>{
  const on=el('input',{type:'checkbox'}),name=el('span'),mark=el('span',{class:'sv-cut-mark','aria-hidden':'true'}),range=el('input',{type:'range',step:1,min:0}),at=el('div',{class:'sv-cut-at'}),graph=el('canvas',{role:'img'});mark.style.background=CUT_COLORS[n];
  on.addEventListener('change',()=>{state.on[n]=on.checked;onChange();});
  range.addEventListener('input',()=>{
   if(!entry)return;
   const v=Number(range.value),{fixed}=directions(entry,n),reach=Math.min(2,(fixed.n-1)/(fixed.start.length-1)*.3),close=fixed.start.find(s=>Math.abs(s-v)<=reach);
   state.at[n]=close??v;state.on[n]=true;onChange();
  });
  root.append(el('div',{class:'sv-cut'},el('label',{class:'sv-check'},on,mark,name),range,at,graph));return {on,name,range,at,graph};
 });
 function set(next,cuts){
  entry=next;state=cuts;if(!entry)return;
  parts.forEach((part,n)=>{
   const d=directions(entry,n),along=quantity(d.a);part.name.textContent=t('cutAlong',{name:along});part.range.setAttribute('aria-label',t('cutPosition',{name:along}));part.range.max=d.fixed.n-1;
  });
 }
 function draw(colors,ratio,mark=null){
  root.hidden=!state?.open||!entry;if(root.hidden)return;
  const {layer,mesh}=entry,P=layer.prepared,{surface}=layer;
  parts.forEach((part,n)=>{
   const d=directions(entry,n),at=state.at[n],given=givenIndex(entry,n,at),value=n===0?tubeValue(P,d.fixed.at[at]):d.fixed.at[at];
   const origin=given<0?'between':isMeasured(d.f,given)?'given':'listed',text=t('cutAt',{name:d.f.label,value:withUnit(value,d.f.unit,language,t),origin:originText(layer,origin,t)});
   part.on.checked=state.on[n];part.range.value=at;part.range.setAttribute('aria-valuetext',text);part.at.textContent=text;part.graph.hidden=!state.on[n];if(!state.on[n])return;
   const w=part.graph.clientWidth||280,h=part.graph.clientHeight||160,ctx=part.graph.getContext('2d');part.graph.width=Math.round(w*ratio);part.graph.height=Math.round(h*ratio);ctx.scale(ratio,ratio);
   const height=k=>n===0?mesh.z[at*mesh.W+k]:mesh.z[k*mesh.W+at],ticks=heightLabels(P,4,language);ctx.font='11px '+colors.font;
   const left=Math.max(30,...ticks.map(v=>ctx.measureText(v.text).width))+10,right=10,top=22,bottom=34,a0=d.along.at[0],a1=d.along.at.at(-1),X=v=>left+(v-a0)/(a1-a0)*(w-left-right),Y=v=>h-bottom-(v-P.lo)/(P.hi-P.lo)*(h-bottom-top);
   ctx.lineWidth=1;ctx.textBaseline='middle';ctx.textAlign='right';
   for(const v of ticks){ctx.fillStyle=colors.border;ctx.fillRect(left,Math.round(Y(v.at)),w-left-right,1);ctx.fillStyle=colors.muted;ctx.fillText(v.text,left-6,Y(v.at));}
   ctx.textAlign='center';let used=-Infinity;
   for(const v of axisLabels(d.a,a0,a1,4,language)){const wide=ctx.measureText(v.text).width,x=Math.max(left,Math.min(w-wide/2-1,X(v.at)));if(x-wide/2<used+6)continue;used=x+wide/2;ctx.fillText(v.text,x,h-bottom+11);}
   ctx.fillStyle=colors.text;ctx.fillText(quantity(d.a),left+(w-left-right)/2,h-7,w-left-right);ctx.textAlign='left';ctx.fillText(axisName(layer,'z',t),2,8,w-4);
   ctx.strokeStyle=CUT_COLORS[n];ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.beginPath();let pen=false,low=Infinity,high=-Infinity;
   for(let k=0;k<d.along.n;k++){
    const v=height(k);if(!Number.isFinite(v)){pen=false;continue;}
    low=Math.min(low,v);high=Math.max(high,v);if(pen)ctx.lineTo(X(d.along.at[k]),Y(v));else ctx.moveTo(X(d.along.at[k]),Y(v));pen=true;
   }
   ctx.stroke();
   // Full dots are given values, open dots were filled in by the data's own author.
   if(given>=0&&d.along.start.length<=90)d.along.start.forEach((s,i)=>{
    const v=height(s);if(!Number.isFinite(v))return;
    const row=n===1&&P.tube?i%P.rowCount:i;ctx.beginPath();ctx.arc(X(d.along.at[s]),Y(v),2.7,0,7);ctx.fillStyle=origin==='given'&&isMeasured(d.a,row)?colors.text:colors.surface;ctx.fill();ctx.strokeStyle=colors.text;ctx.lineWidth=1;ctx.stroke();
   });
   if(mark&&mark.origin!=='reading'){const x=X(n===0?mark.x:mark.y);if(x>=left&&x<=w-right){ctx.fillStyle=colors.muted;ctx.fillRect(x,top,1,h-bottom-top);}}
   const real=v=>withUnit(v===Infinity||v===-Infinity?NaN:P.log?10**v:v,surface.z.unit,language,t);part.graph.setAttribute('aria-label',t('cutGraph',{height:quantity(surface.z),name:quantity(d.a),low:real(low),high:real(high)}));
  });
 }
 return {root,set,draw};
}
