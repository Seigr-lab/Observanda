import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSurface,surfaceField,surfaceMesh,surfaceSpace,arrangeSurfaces,shownSurfaces,measuredLines,looseValues,colorFraction,axisTicks,heightTicks,surfaceSlots,surfacePalette,paletteColor,surfaceCamera,homeView,project,pickMesh,HOME_DIRECTION} from '../src/web/surface-geometry.js';
import {surfaceNumbers} from '../src/web/surface-axes.js';
import {exampleSurface,exampleFigure,plainSheet,holedSheet,roundTube,logSheet,threeRooms,surfaceIds} from './surface-viewer-fixture.js';

const built=surface=>{const P=prepareSurface(surface),field=surfaceField(P);return {P,field,mesh:surfaceMesh(P,field,1)};};
const close=(a,b,slack=1e-5)=>assert.ok(Math.abs(a-b)<=slack,a+' is not '+b);

test('every given value is a mesh corner and keeps its exact value',()=>{
 for(const surface of [plainSheet(),holedSheet(),roundTube(),logSheet()]){
  const {P,mesh}=built(surface);let checked=0;
  surface.y.values.forEach((_,j)=>surface.x.values.forEach((_,i)=>{
   const at=P.fy.start[j]*mesh.W+P.fx.start[i],value=surface.heights[j][i];
   if(value===null){assert.ok(Number.isNaN(mesh.z[at]));assert.equal(mesh.ok[at],0);return;}
   assert.equal(mesh.z[at],P.log?Math.log10(value):value);checked++;
   assert.equal(P.fx.at[P.fx.start[i]],surface.x.values[i]);
  }));
  assert.equal(checked,surface.heights.flat().filter(v=>v!==null).length);
 }
});
test('values between the given ones never pass beyond their neighbours',()=>{
 const steps=[0,0,0,10,10,10,3,3],surface=exampleSurface(1,'Steps',8,6,(x,y,i,j)=>steps[i]+(j>2?20:0)),{P,mesh}=built(surface);
 for(let l=0;l<mesh.H;l++)for(let k=0;k<mesh.W;k++){
  const i=Math.min(P.nx-2,P.fx.cell[k]),j=Math.min(surface.y.values.length-2,P.fy.cell[l]),around=[[i,j],[i+1,j],[i,j+1],[i+1,j+1]].map(([a,b])=>surface.heights[b][a]),z=mesh.z[l*mesh.W+k];
  assert.ok(z>=Math.min(...around)-1e-9&&z<=Math.max(...around)+1e-9,'overshoot at '+k+','+l);
 }
});
test('a hole stays a hole up to the given values around it',()=>{
 const surface=holedSheet(),{P,mesh}=built(surface),start=(i,j)=>[P.fx.start[i],P.fy.start[j]];
 const [x0,y0]=start(2,1),[x1,y1]=start(5,4);
 for(let l=y0+1;l<y1;l++)for(let k=x0+1;k<x1;k++)assert.ok(Number.isNaN(mesh.z[l*mesh.W+k]),'filled in at '+k+','+l);
 assert.ok(Number.isFinite(mesh.z[y0*mesh.W+x0])&&Number.isFinite(mesh.z[y1*mesh.W+x1]));
 assert.ok(!mesh.mask[(y0+1)*(mesh.W-1)+x0+1]);
});
test('given values that no patch of surface can hold are kept as loose values and lines',()=>{
 const surface=exampleSurface(1,'Islands',5,5,(x,y,i,j)=>i===2&&j===2?7:i===0?3:null),{P,field,mesh}=built(surface),loose=looseValues(P,field,mesh);
 assert.equal(loose.balls.length,6);assert.ok(loose.balls.every(b=>b.at.every(Number.isFinite)));
 assert.ok(loose.lines.length>0&&loose.lines.length%6===0,'values in one column are joined');
});
test('a tube closes on itself and its mesh meets without a seam',()=>{
 const {P,mesh}=built(roundTube()),{W,H,pos,nrm}=mesh;
 assert.equal(P.period,360);assert.equal(P.fy.at.at(-1)-P.fy.at[0],360);
 for(let k=0;k<W;k++)for(let n=0;n<3;n++){close(pos[k*3+n],pos[((H-1)*W+k)*3+n]);close(nrm[k*3+n],nrm[((H-1)*W+k)*3+n],1e-3);}
});
test('colours that go round take the short way past the turn',()=>{
 const surface=exampleSurface(1,'Wind',2,2,()=>1,{color:{label:'Direction',unit:'°',min:0,max:360,cyclic:true},colors:[[350,10],[350,10]]}),{P,mesh}=built(surface),middle=mesh.c[(mesh.W-1)/2];
 close(((middle+180)%360+360)%360,180,1e-6);// 0 or 360, never 180
 close(colorFraction(P,360),colorFraction(P,0));
 const ends=[0,1].map(f=>paletteColor(surfacePalette(true),f).match(/[\da-f]{2}/g).map(v=>parseInt(v,16)));ends[0].forEach((v,n)=>close(v,ends[1][n],6));
});
test('surfaces that share units share one scale, and otherwise each fills the box',()=>{
 const {surfaces}=threeRooms(),all=surfaces.flatMap(s=>s.heights.flat()),low=Math.min(...all),high=Math.max(...all);
 for(const arrangement of ['overlay','side']){
  for(const {prepared:P} of arrangeSurfaces(surfaces,{arrangement,sameScale:true})){assert.ok(P.lo<=low&&P.hi>=high);assert.deepEqual(P.own,{x:false,y:false,z:false});}
  const own=arrangeSurfaces(surfaces,{arrangement,sameScale:false});assert.ok(own.every(l=>l.prepared.own.z));assert.notEqual(own[0].prepared.hi,own[2].prepared.hi);
 }
 const other=[surfaces[0],exampleSurface(9,'Damp',6,5,x=>40+x,{z:{label:'Damp',unit:'%'}})],mixed=arrangeSurfaces(other,{arrangement:'overlay',sameScale:true});
 assert.ok(mixed[0].prepared.own.z,'different units are never put on one scale');assert.ok(!mixed[0].prepared.own.x);
});
test('a value stands at the same height for every superposed surface',()=>{
 const layers=arrangeSurfaces(threeRooms().surfaces,{arrangement:'overlay',sameScale:true}),places=layers.map(l=>{const out=[0,0,0];surfaceSpace(l.prepared,1).point(5,2,20,out,0);return out;});
 for(const place of places)place.forEach((v,n)=>close(v,places[0][n],1e-12));
});
test('a tube among sheets is laid open, and tubes alone stay round',()=>{
 const sheet=exampleSurface(8,'Wall',4,4,()=>3);
 assert.deepEqual(arrangeSurfaces([roundTube(),sheet],{arrangement:'overlay'}).map(l=>[l.opened,l.prepared.tube]),[[true,false],[false,false]]);
 assert.ok(arrangeSurfaces([roundTube(),roundTube()],{arrangement:'overlay'}).every(l=>l.prepared.tube&&!l.opened));
});
test('a logarithmic height spaces equal factors equally and ticks whole powers',()=>{
 const {P}=built(logSheet()),space=surfaceSpace(P,1),at=h=>{const o=[0,0,0];space.point(0,0,Math.log10(h),o,0);return o[1];};
 close(at(100)-at(10),at(10)-at(1),1e-9);
 const ticks=heightTicks(P,4).map(t=>t.value);assert.ok(ticks.includes(1)&&ticks.includes(100),ticks.join());
});
test('only lines through given values count as measured lines, thinned when there are many',()=>{
 const {P}=built(exampleSurface(1,'Rows',6,7,x=>x,{y:{measured:[0,3,6]}})),lines=measuredLines(P);
 assert.deepEqual([...lines.v],[0,3,6].map(j=>P.fy.start[j]));assert.equal(lines.thinned,false);
 const many=measuredLines(prepareSurface(exampleSurface(1,'Many',120,90,x=>x)));assert.ok(many.thinned&&many.u.length<=30&&many.v.length<=30);
});
test('the chosen surfaces decide what is shown, in the order of the figure',()=>{
 const surfaces=surfaceIds.map((_,i)=>exampleSurface(i+1,'Layer '+(i+1),3,3,()=>i)),figure=exampleFigure('Twelve',surfaces,{arrangement:'overlay',selected:surfaceIds[7],shown:[surfaceIds[9],surfaceIds[7],surfaceIds[1]]});
 assert.deepEqual(shownSurfaces(figure),[1,7,9]);assert.deepEqual(shownSurfaces(figure,{arrangement:'single'}),[7]);
 assert.deepEqual(shownSurfaces(figure,{shown:surfaceIds}).length,6);assert.ok(shownSurfaces(figure,{shown:surfaceIds}).includes(7));assert.equal(shownSurfaces(figure,{arrangement:'side',shown:surfaceIds}).length,9);
});
test('a surface keeps its colour while others come and go',()=>{
 assert.equal(surfaceSlots([0,1,2])[2],surfaceSlots([2])[0]);assert.equal(new Set(surfaceSlots([0,6,7,1])).size,4);
});
test('axis ticks stay inside the axis and keep the author’s own ticks',()=>{
 const axis={label:'Time',unit:'min',values:[0,40],ticks:null};for(const t of axisTicks(axis,0,40,5))assert.ok(t.at>=0&&t.at<=40);
 const own=axisTicks({...axis,ticks:[{at:10,text:'lid off'}]},0,40,5);assert.deepEqual(own.map(t=>[t.at,t.text]),[[10,'lid off']]);
});
test('a place on screen leads back to the same place on the surface',()=>{
 const {mesh}=built(plainSheet()),size={w:800,h:600},home=homeView(mesh.space,size,{x:60,y:40}),camera=surfaceCamera({...HOME_DIRECTION,zoom:1,target:home.target},size,home.distance);
 const corner=[...mesh.pos.slice(0,3)],screen=project(camera,corner);assert.ok(screen.x>0&&screen.x<size.w&&screen.y>0&&screen.y<size.h);
 const k=Math.floor(mesh.H/2)*mesh.W+Math.floor(mesh.W/2),place=[...mesh.pos.slice(k*3,k*3+3)],s=project(camera,place),hit=pickMesh(mesh,camera,s.x,s.y);
 assert.ok(hit);hit.point.forEach((v,n)=>close(v,place[n],1e-3));assert.equal(pickMesh(mesh,camera,2,2),null);
});

test('numbers of surfaces lying close together never cover each other or the axis text',()=>{
 const {mesh}=built(plainSheet()),size={w:350,h:340},home=homeView(mesh.space,size,{x:46,y:36}),camera=surfaceCamera({...HOME_DIRECTION,zoom:1,target:home.target},size,home.distance);
 const entries=[1,2,3,4].map(number=>({number,mesh})),free=surfaceNumbers(entries,camera),[first]=free,text=[first.x-30,first.from[1]-8,first.x+30,first.from[1]+8];
 for(const [marks,taken] of [[free,[]],[surfaceNumbers(entries,camera,{taken:[text]}),[text]]]){
  assert.equal(marks.length,4);
  for(const [i,a] of marks.entries()){
   for(const b of marks.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.radius+b.radius,a.number+' covers '+b.number);
   for(const t of taken)assert.ok(a.y+a.radius<=t[1]||a.y-a.radius>=t[3],a.number+' covers the text');
   assert.ok(a.y-a.radius>=0&&a.y+a.radius<=size.h);
  }
 }
});
