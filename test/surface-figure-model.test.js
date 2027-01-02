import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {surfaceFixture} from './surface-figure-fixture.js';
import {SURFACE_LIMITS,createSurface,createSurfaceFigure,surfaceFigureIssues,surfaceIssueText,surfaceFigureHeader,validSurfaceHeader,packSurfaceValues,unpackSurfaceValues,packSurface,unpackSurface,surfaceSummary,surfaceCSV} from '../src/web/surface-figure-model.js';
import {catalogueLanguages} from '../src/web/i18n/index.js';
import {translator} from '../src/web/i18n/runtime.js';
const keys=(figure,options)=>surfaceFigureIssues(figure,options).map(issue=>issue.key);
const changed=change=>{const figure=surfaceFixture();change(figure,figure.surfaces[0],figure.surfaces[1]);return keys(figure);};
const grid=(rows,columns,value=1)=>Array.from({length:rows},()=>Array(columns).fill(value));

test('a new 3D figure is a usable draft, and becomes complete with its first height',()=>{
 const figure=createSurfaceFigure();assert.deepEqual(keys(figure,{draft:true}),[]);assert.deepEqual(keys(figure),['heightsEmpty']);
 figure.surfaces[0].heights[0][0]=0;assert.deepEqual(keys(figure),[]);
 figure.title='';figure.surfaces[0].name='';assert.deepEqual(keys(figure,{draft:true}),[]);assert.deepEqual(keys(figure),['titleRequired','nameRequired']);
 assert.deepEqual(keys(surfaceFixture()),[]);
});

test('every stated rule of a 3D figure is checked, and given values are refused rather than changed',()=>{
 const cases={
  structure:[f=>{f.extra=1;},(f,s)=>{s.extra=1;},(f,s)=>{delete s.x.ticks;},(f,s)=>{f.surfaces.push(s);},f=>{f.id='figure';}],
  viewInvalid:[f=>{f.view.selected=randomUUID();},f=>{f.view.height=3;},f=>{f.view.opacity=.1;},f=>{f.view.arrangement='stack';},f=>{f.view.camera.zoom=0;},f=>{f.view.shown=[];},f=>{f.view.shown.push(f.view.shown[0]);},f=>{f.view.shown.push(randomUUID());},f=>{f.view.shown=[f.surfaces[1].id];}],
  surfaceCount:[f=>{f.surfaces=[];}],
  surfaceInvalid:[(f,s)=>{s.form='ball';},(f,s)=>{s.basis='guessed';},(f,s)=>{s.z.scale='ln';}],
  axisRising:[(f,s)=>{s.x.values[1]=s.x.values[0];},(f,s)=>{s.y.values[3]=Infinity;},(f,s)=>{s.x.values[1]='1';}],
  axisLength:[(f,s)=>{s.x.values=[1];},(f,s)=>{s.y.values=Array.from({length:401},(_,i)=>i);}],
  measuredInvalid:[(f,s)=>{s.x.measured=[2,1];},(f,s)=>{s.x.measured=[0,12];}],
  ticksInvalid:[(f,s)=>{s.x.ticks=[{at:1,text:'a'},{at:1,text:'b'}];}],
  periodInvalid:[(f,s,t)=>{t.y.period=0;}],periodShort:[(f,s,t)=>{t.y.period=90;}],
  heightRange:[(f,s)=>{s.z.min=5;s.z.max=5;},(f,s)=>{s.z.min=0;}],colorRange:[(f,s,t)=>{t.color.min=400;}],
  colorValues:[(f,s,t)=>{t.color=null;},(f,s,t)=>{t.colors=null;},(f,s,t)=>{t.colors.pop();}],
  gridShape:[(f,s)=>{s.heights.pop();},(f,s)=>{s.heights[2].push(1);}],
  numberInvalid:[(f,s)=>{s.heights[0][0]=NaN;},(f,s)=>{s.heights[0][0]=2e100;},(f,s)=>{s.heights[0][0]='1';}],
  logPositive:[(f,s)=>{s.heights[0][0]=0;},(f,s)=>{s.heights[0][0]=-1;},(f,s)=>{s.points[0].z=0;}],
  pointsInvalid:[(f,s)=>{s.points[0].x=null;},(f,s)=>{s.points=Array.from({length:2001},()=>({x:1,y:1,z:1,text:''}));}],
 };
 for(const [key,changes] of Object.entries(cases))for(const [i,change] of changes.entries())assert.deepEqual(changed(change),[key],key+' '+i);
 // A limit met exactly is allowed.
 assert.deepEqual(changed((f,s)=>{s.points=Array.from({length:2000},()=>({x:1,y:1,z:1,text:''}));}),[]);
});

test('arrangements and the total number of values stay within their limits',()=>{
 const figure=count=>createSurfaceFigure({surfaces:Array.from({length:count},(_,index)=>({...createSurface({index}),heights:grid(2,2)}))});
 for(const [arrangement,key,max] of [['overlay','overlayLimit',6],['side','sideLimit',9]]){
  const allowed=figure(max),refused=figure(max+1);
  for(const value of [allowed,refused]){value.view.arrangement=arrangement;value.view.shown=value.surfaces.map(surface=>surface.id);}
  assert.deepEqual(keys(allowed),[]);assert.deepEqual(surfaceFigureIssues(refused),[{key,values:{max}}]);
  // The limit counts the surfaces shown together, not those the figure holds.
  const some=figure(12);some.view.arrangement=arrangement;some.view.shown=some.surfaces.slice(0,3).map(surface=>surface.id);assert.deepEqual(keys(some),[]);
 }
 assert.deepEqual(keys(figure(24)),[]);assert.deepEqual(keys(figure(25)),['surfaceCount']);
 const values=Array.from({length:400},(_,i)=>i),large=figure(7),shared=grid(400,400);
 for(const surface of large.surfaces){surface.x.values=values;surface.y.values=values;surface.heights=shared;}
 assert.deepEqual(keys(large),['figureCells']);large.surfaces.pop();assert.deepEqual(keys(large),[]);
});

test('packed values keep every bit, and a hole has one exact form',()=>{
 const rows=[[1/3,null,-0],[5e-324,1e100,-123.456]],text=packSurfaceValues(rows);assert.deepEqual(unpackSurfaceValues(text,2,3),rows);
 const bytes=Buffer.from(text,'base64');assert.equal(bytes.length,48);assert.equal(bytes.readDoubleLE(0),1/3);assert.equal(bytes.subarray(8,16).toString('hex'),'000000000000f87f');
 const pack=change=>{const copy=Buffer.from(bytes);change(copy);return copy.toString('base64');};
 for(const bad of [pack(b=>{b[8]=1;}),pack(b=>{b[15]=0xff;}),pack(b=>b.writeDoubleLE(Infinity,0)),pack(b=>b.writeDoubleLE(1e101,0)),text.slice(4),text+'AAAA',' '+text.slice(1),null])assert.throws(()=>unpackSurfaceValues(bad,2,3),TypeError);
 // 16 bytes end in two padding marks: the unused bits before them must be zero.
 const padded=packSurfaceValues([[1,2]]);assert.ok(padded.endsWith('=='));assert.deepEqual(unpackSurfaceValues(padded,1,2),[[1,2]]);
 const loose=padded.slice(0,-3)+String.fromCharCode(padded.charCodeAt(padded.length-3)+1)+'==';assert.throws(()=>unpackSurfaceValues(loose,1,2),TypeError);
 for(const size of [[0,3],[2,1.5],[401,400]])assert.throws(()=>unpackSurfaceValues(text,...size),RangeError);
 assert.throws(()=>packSurfaceValues([[1],[1,2]]),RangeError);assert.throws(()=>packSurfaceValues([[NaN]]),TypeError);
 const many=Array.from({length:61},(_,y)=>Array.from({length:101},(_,x)=>x===y?null:Math.sqrt(x*y)));assert.deepEqual(unpackSurfaceValues(packSurfaceValues(many),61,101),many);
});

test('a header with packed surfaces gives the complete figure back',()=>{
 const figure=surfaceFixture(),header=surfaceFigureHeader(figure);assert.ok(validSurfaceHeader(header));assert.ok(!JSON.stringify(header).includes('heights'));
 assert.deepEqual({...header,surfaces:header.surfaces.map((surface,i)=>unpackSurface(surface,packSurface(figure.surfaces[i])))},figure);
 assert.throws(()=>unpackSurface(header.surfaces[0],packSurface(figure.surfaces[1])),TypeError);assert.equal(validSurfaceHeader({...header,other:1}),false);
 const summary=surfaceSummary(figure.surfaces[0]);assert.deepEqual([summary.columns,summary.rows,summary.holes,summary.colorExtent],[12,9,2,null]);assert.equal(summary.extent.min,summary.extent.positiveMin);
 assert.deepEqual(surfaceSummary({...figure.surfaces[0],heights:[[-2,null,0,3]]}).extent,{min:-2,max:3,positiveMin:3});
});

test('the CSV keeps holes empty and tells measured values from those filled in between',()=>{
 const figure=surfaceFixture(),lines=[...surfaceCSV(figure)].join('').split('\r\n'),sheet=figure.surfaces[0];
 assert.equal(lines[0],'surface,x,y,height,colour,measured');assert.equal(lines.pop(),'');assert.equal(lines.length,1+2*12*9+2);
 assert.equal(lines[1],'"\'=Copper ""A""",0.5,2,'+sheet.heights[0][0]+',,true','a name cannot start a formula');
 assert.ok(lines[2].endsWith(',,false'),'between the measured lines');assert.equal(lines[1+12+2],'"\'=Copper ""A""",1.5,4,,,false','a hole');
 assert.equal(lines[1+108],'"\'=Copper ""A""",1,4,0.25,,true','a separate reading');assert.ok(lines.at(-1).startsWith('"Wing, upper",12,320,')&&lines.at(-1).endsWith(',false'),'a calculated surface has no measured values');
 assert.equal([...surfaceCSV({surfaces:[sheet]},{header:false})].join('').startsWith('surface'),false);
});

test('each issue has a complete message in every language',async()=>{
 const source=await readFile(new URL('../src/web/surface-figure-model.js',import.meta.url),'utf8'),issue={key:'axisLength',values:{surface:'Copper',axis:'x',min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum}};
 assert.equal(surfaceIssueText(issue),'Copper: the x axis needs from 2 to 400 values.');
 const english=JSON.parse(await readFile(new URL('../src/web/locales/en/surfaceFigure.json',import.meta.url),'utf8'));
 for(const [,key] of source.matchAll(/issue\('(\w+)'/g))assert.ok(english[key],key);
 for(const language of catalogueLanguages('surfaceFigure')){
  const messages=JSON.parse(await readFile(new URL('../src/web/locales/'+language+'/surfaceFigure.json',import.meta.url),'utf8')),translate=translator(language,messages,english);
  const text=surfaceIssueText(issue,{translate:(namespace,key,values)=>{assert.equal(namespace,'surfaceFigure');return translate(key,values);}});assert.ok(text.startsWith('Copper: ')&&text.includes('400')&&!text.includes('{'),language);
 }
});
