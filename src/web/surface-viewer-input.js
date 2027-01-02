// Pointer, touch, wheel and keyboard of the interactive surface view. Everything
// listens on the drawing area itself, so nothing stays behind when it is removed.
//  act: turn(dx,dy), pan(dx,dy,at), zoom(factor,at), hover(at|null), tap(at),
//       centre(at), fling(vx,vy), stop(), key(event) -> whether it was used
export function surfaceInput(canvas,act){
 const pointers=new Map();let drag=null,lastTap=null,waiting=null,queued=0;
 const view=canvas.ownerDocument.defaultView,place=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 const pinch=()=>{const [a,b]=[...pointers.values()];return {d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2};};
 const on=(name,listener,options)=>canvas.addEventListener(name,listener,options);
 on('contextmenu',e=>e.preventDefault());
 on('pointerdown',e=>{
  canvas.setPointerCapture(e.pointerId);const p=place(e);pointers.set(e.pointerId,p);act.stop();
  if(pointers.size===1)drag={mode:e.button===1||e.button===2||e.shiftKey?'pan':'turn',...p,start:p,moved:0,t:e.timeStamp,vx:0,vy:0};
  else if(pointers.size===2&&drag){drag.mode='pinch';drag.moved=99;drag.pinch=pinch();}
  canvas.classList.add('is-dragging');
 });
 on('pointermove',e=>{
  const p=place(e);
  if(!drag||!pointers.has(e.pointerId)){
   if(e.pointerType!=='mouse')return;
   waiting=p;queued||=view.requestAnimationFrame(()=>{queued=0;if(waiting&&!drag)act.hover(waiting);});return;
  }
  pointers.set(e.pointerId,p);
  if(drag.mode==='pinch'){
   if(pointers.size<2)return;
   const now=pinch(),was=drag.pinch;act.pan(now.x-was.x,now.y-was.y,now);if(was.d>5&&now.d>5)act.zoom(was.d/now.d,now);drag.pinch=now;return;
  }
  if(drag.mode==='done')return;
  const dx=p.x-drag.x,dy=p.y-drag.y,dt=Math.max(8,e.timeStamp-drag.t)/1000;drag.moved+=Math.abs(dx)+Math.abs(dy);Object.assign(drag,{x:p.x,y:p.y,t:e.timeStamp});
  if(drag.moved<4)return;
  act.hover(null);
  if(drag.mode==='pan'){act.pan(dx,dy,p);return;}
  act.turn(dx*.008,dy*.008);drag.vx=drag.vx*.4+dx*.008/dt*.6;drag.vy=drag.vy*.4+dy*.008/dt*.6;
 });
 const release=e=>{
  if(!pointers.delete(e.pointerId))return;
  if(pointers.size){if(drag)drag.mode='done';return;}
  const d=drag;drag=null;canvas.classList.remove('is-dragging');if(!d)return;
  if(d.mode==='turn'&&d.moved>=4&&e.timeStamp-d.t<90)act.fling(Math.max(-6,Math.min(6,d.vx)),Math.max(-4,Math.min(4,d.vy)));
  if(d.moved>=4||e.type!=='pointerup')return;
  const p=place(e);
  if(lastTap&&e.timeStamp-lastTap.t<350&&Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<25){lastTap=null;act.centre(p);}else{lastTap={...p,t:e.timeStamp};act.tap(p);}
 };
 on('pointerup',release);on('pointercancel',release);
 on('pointerleave',e=>{if(e.pointerType==='mouse'&&!drag){waiting=null;act.hover(null);}});
 // The page scrolls past the view until the reader has chosen it; then the wheel zooms.
 on('wheel',e=>{
  if(!e.ctrlKey&&canvas.ownerDocument.activeElement!==canvas)return;
  e.preventDefault();act.stop();const d=e.deltaY*(e.deltaMode===1?33:e.deltaMode===2?300:1);act.zoom(Math.exp(Math.max(-300,Math.min(300,d))*(e.ctrlKey?.008:.0014)),place(e));
 },{passive:false});
 on('keydown',e=>{if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&act.key(e))e.preventDefault();});
 return {stop(){if(queued)view.cancelAnimationFrame(queued);queued=0;waiting=null;}};
}
