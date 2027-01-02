import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {surfaceFixture,surfaceJSON} from './surface-figure-fixture.js';
import {RetainedFigureDocuments} from '../src/retained-figure-document.js';
import {RetainedFigureAuthoring} from '../src/retained-figure-authoring.js';
import {retainSurfaceFigure,SurfaceFigureReader} from '../src/surface-figure-document.js';
import {hasSurfaceFigures,surfaceFigureDocument,surfaceFigureMetadata} from '../src/surface-figure-format.js';
import {hasAuthoredFigure,authoredFigureDocument} from '../src/figure-authoring-format.js';
import {hasRetainedFigure} from '../src/record-retained-figures.js';
import {dispatchRetainedFigure} from '../src/retained-figures.js';
import {changeRetainedFigure} from '../src/retained-figure-presentation.js';
import {figureCalculationFingerprint} from '../src/record-figure-calculation.js';
import {retainedFigureRootTarget,hasRetainedFigureTarget,retainedFigureTargetPage} from '../src/retained-figure-targets.js';
import {RecordDocument} from '../src/record-document.js';
import {validRetainedFigure,isSurfaceFigure} from '../src/web/retained-figure-model.js';
import {createFigure,figureIssues} from '../src/web/figure-model.js';
import {createComposition} from '../src/web/figure-composition.js';
import {unpackSurface,packSurface,packSurfaceValues} from '../src/web/surface-figure-model.js';
const fixture=()=>{const files=new Map(),f={files,reads:0,workspace:{async readMetadata(name){f.reads++;return files.get(name)??null;},async writeMetadata(name,text){files.set(name,text);}}};return f;};
const open=(f,figure)=>new RetainedFigureDocuments(f.workspace,{readOnly:true}).open(figure);
const keep=async(figure=surfaceFixture(),f=fixture())=>({f,figure,saved:await retainSurfaceFigure(new RetainedFigureDocuments(f.workspace),figure)});
// The same stored figure with one of its roots written again from a changed value.
async function rewritten({f,saved},part,change){
 const blocks=new RetainedFigureDocuments(f.workspace).blocks,tree=blocks.tree(),copy=structuredClone(saved),write=async(group,slot,edit)=>{const value=await tree.read(copy.document[group][slot]);edit(value);copy.document[group][slot]=await tree.retain(value);};
 await write(...part,change);if(part.join()==='data,root')await write('presentation','root',value=>{value.data=copy.document.data.root;});await blocks.flush();return copy;
}

test('a stored 3D figure keeps every value, hole, colour, reading and choice',async()=>{
 const {f,figure,saved}=await keep();assert.ok(validRetainedFigure(saved));assert.ok(isSurfaceFigure(saved));assert.deepEqual(figureIssues(saved),[]);
 assert.deepEqual(saved.document.counts,{panels:1,series:2,points:216,annotations:2,ticks:0});assert.equal(validRetainedFigure({...saved,source:{kind:'analysis',id:randomUUID(),revision:'a'.repeat(64)}}),false);
 const reader=await open(f,saved);assert.ok(reader instanceof SurfaceFigureReader);assert.deepEqual(await surfaceJSON(reader),figure);assert.deepEqual(await reader.verify(),saved.document.counts);
 const {surface,header,summary}=await reader.header();assert.equal(surface,true);assert.equal(header.kind,undefined);assert.equal(header.surfaces[0].heights,undefined);assert.equal(summary.surfaces[0].holes,2);
 const packed=await reader.surface(figure.surfaces[1].id);assert.deepEqual(packed,packSurface(figure.surfaces[1]));assert.deepEqual(unpackSurface(header.surfaces[1],packed),figure.surfaces[1]);assert.equal(await reader.surface(randomUUID()),null);
 const again=await retainSurfaceFigure(new RetainedFigureDocuments(f.workspace),structuredClone(figure));assert.deepEqual(again,saved,'the same figure has the same stored form');
});

test('a large surface is kept in bounded blocks, and one surface is read without the other',async()=>{
 const {f,figure,saved}=await keep(surfaceFixture({columns:200,rows:180}));for(const text of f.files.values())assert.ok(Buffer.byteLength(text)<=65536);
 const reader=await open(f,saved);f.reads=0;await reader.surface(figure.surfaces[0].id);const one=f.reads;assert.ok(one>0&&one<f.files.size*.7,'only the chosen surface is read');assert.deepEqual(await surfaceJSON(reader),figure);
});

test('a damaged, changed or inconsistent stored figure is refused',async()=>{
 const kept=await keep(surfaceFixture({columns:60,rows:60})),{f,saved}=kept,missing={code:'MATERIAL_MISSING'},verify=async value=>(await open(f,value)).verify();
 for(const [part,change] of [
  [['data','index'],v=>{v.surfaces[0].holes++;}],[['data','index'],v=>{v.surfaces[0].extent.max++;}],[['data','index'],v=>{v.surfaces[1].colorExtent=null;}],
  [['data','root'],v=>{const bytes=Buffer.from(v.surfaces[0].heights,'base64');bytes.writeDoubleLE(NaN,0);bytes[0]=1;v.surfaces[0].heights=bytes.toString('base64');}],
  [['data','root'],v=>{v.surfaces[0].heights=v.surfaces[0].heights.slice(4);}],[['data','root'],v=>{v.surfaces[0].x=packSurfaceValues([Array(60).fill(1)]);}],
  [['data','root'],v=>{v.surfaces[0].points[0].z=-1;}],[['data','root'],v=>{v.surfaces[1].colors=null;}],
 ])await assert.rejects(verify(await rewritten(kept,part,change)),missing);
 for(const [part,change] of [
  [['data','index'],v=>{v.other=1;}],[['data','index'],v=>{v.surfaces[0].columns=59;}],[['data','root'],v=>{v.other=1;}],[['data','root'],v=>{v.version=2;}],[['data','root'],v=>{v.surfaces.reverse();}],
  [['presentation','root'],v=>{v.header.view.height=9;}],[['presentation','root'],v=>{v.header.extra='';}],[['presentation','root'],v=>{v.data='a'.repeat(64);}],[['presentation','index'],v=>{v.version=2;}],
 ])await assert.rejects(rewritten(kept,part,change).then(value=>open(f,value)),missing);
 await assert.rejects(verify({...saved,document:{...saved.document,counts:{...saved.document.counts,annotations:3}}}),missing);await assert.rejects(open(f,{...saved,document:{...saved.document,counts:{...saved.document.counts,points:3}}}),missing);
 await assert.rejects(open(f,{...saved,document:{...saved.document,version:2}}),{code:'MATERIAL_INVALID'});await assert.rejects(retainSurfaceFigure(new RetainedFigureDocuments(f.workspace),{...kept.figure,title:''}),{code:'MATERIAL_INVALID'});
 const [name,text]=[...f.files].find(([,value])=>value.includes('"bytes"'));f.files.set(name,text.replace(/"value": "./,'"value": "_'));await assert.rejects(verify(saved),missing);f.files.delete(name);await assert.rejects(verify(saved),missing);
});

test('a copy has its own identity and the same data, and editing as a plot is refused',async()=>{
 const {f,figure,saved}=await keep(),authoring=new RetainedFigureAuthoring(f.workspace),id=randomUUID(),mapped=[],copy=await authoring.duplicate(saved,{id,onMapped:value=>{mapped.push(value);}});
 assert.deepEqual(copy,{...saved,id});assert.deepEqual(mapped,[{sourceId:saved.id,targetId:id}]);assert.deepEqual(await surfaceJSON(await open(f,copy)),{...figure,id});
 assert.equal(await figureCalculationFingerprint(f.workspace,copy),await figureCalculationFingerprint(f.workspace,saved));
 const other=structuredClone(figure);other.surfaces[0].heights[3][3]*=2;assert.notEqual(await figureCalculationFingerprint(f.workspace,(await keep(other,f)).saved),await figureCalculationFingerprint(f.workspace,saved));
 const invalid={code:'MATERIAL_INVALID'};await assert.rejects(authoring.start(saved),invalid);await assert.rejects(authoring.finish(saved),invalid);await assert.rejects(authoring.extract(saved,saved.id),invalid);
 await assert.rejects(authoring.import(await authoring.start(null,{kind:'panels'}),saved,{mode:'panel'}),invalid);await assert.rejects(changeRetainedFigure(new RetainedFigureDocuments(f.workspace),saved,{type:'patch'}),invalid);assert.deepEqual(await authoring.verify(saved),saved.document.counts);
 const plot=createFigure();plot.series[0].points=[{x:1,y:2,error:null}];assert.ok(figureIssues(createComposition([plot,saved])).length,'a surface is not a panel');
 assert.deepEqual(await retainedFigureRootTarget(f.workspace,saved),{id:saved.id,title:figure.title,hasPanels:false});assert.equal(await hasRetainedFigureTarget(f.workspace,saved,figure.surfaces[0].id),false);assert.equal((await retainedFigureTargetPage(f.workspace,saved)).total,0);
});

test('reads answer with whole surfaces and refuse what only plots have',async()=>{
 const {f,figure,saved}=await keep(),reader=await open(f,saved),run=command=>dispatchRetainedFigure(reader,'r1',command);
 for(const operation of ['open','header']){const value=await run({operation});assert.deepEqual(Object.keys(value).sort(),['header','revision','summary','surface']);}
 const id=figure.surfaces[0].id;assert.deepEqual(await run({operation:'surface',selection:{id}}),{surface:packSurface(figure.surfaces[0]),revision:'r1'});
 for(const operation of ['window','item','text','cells','svg','source','sources','other'])await assert.rejects(run({operation,selection:{}}),{code:'INVALID'});
 for(const selection of [{},{id:randomUUID()},{id,other:1},[]])await assert.rejects(run({operation:'surface',selection}),{code:'INVALID'});
 for(const selection of [{arrangement:'stack'},{selected:randomUUID()},{shown:[]},{shown:'all'},{width:10}])await assert.rejects(run({operation:'surface-still',selection}),{code:'INVALID'});
 await assert.rejects(run({operation:'surface',selection:{id},language:'ca'}),{code:'INVALID'});await assert.rejects(run({operation:'open',window:{}}),{code:'INVALID'});await assert.rejects(run({operation:'open',expectedRevision:'r2'}),{code:'RECORD_CHANGED'});
 const text=async format=>dispatchRetainedFigure(reader,'r1',{format},{exporting:true,download:async({name,chunks})=>{assert.equal(name,'figure.'+format);let value='';for await(const chunk of chunks)value+=chunk;return value;}});
 assert.deepEqual(JSON.parse(await text('json')),figure);const csv=(await text('csv')).split('\r\n');assert.equal(csv.length,1+216+2+1);assert.equal(csv.filter(line=>line.startsWith('surface,')).length,1);
 await assert.rejects(dispatchRetainedFigure(reader,'r1',{format:'png'},{exporting:true,download(){}}),{code:'INVALID'});
});

test('a still picture is drawn for each language and arrangement',async()=>{
 const {f,figure,saved}=await keep(),reader=await open(f,saved),run=options=>dispatchRetainedFigure(reader,'r1',{operation:'surface-still',...options});
 const first=await run({});assert.deepEqual(Object.keys(first),['svg','revision']);assert.match(first.svg,/^<svg\b/);assert.equal((await run({})).svg,first.svg);
 for(const language of ['ca','es','nb','nn'])assert.match((await run({language})).svg,/^<svg\b/);
 for(const arrangement of ['side','overlay'])assert.notEqual((await run({selection:{arrangement,shown:figure.surfaces.map(surface=>surface.id)}})).svg,first.svg);assert.notEqual((await run({selection:{selected:figure.surfaces[1].id}})).svg,first.svg);
});

test('surface figures are recognised without reading their values, and are not authored plots',async()=>{
 const {f,saved}=await keep(),plot=createFigure(),tree=new RetainedFigureDocuments(f.workspace).blocks.tree(),document=async value=>new RecordDocument({tree:()=>tree},await tree.retain(value));
 for(const [record,expected] of [[{},false],[{figures:[plot]},false],[{figures:[plot,saved]},true],[{figures:[{kind:'retained',document:{format:'figure-document'}}]},false]]){assert.equal(hasSurfaceFigures(record),expected);assert.equal(await surfaceFigureDocument(await document(record)),expected);}
 assert.equal(hasRetainedFigure(saved),true);assert.equal(hasAuthoredFigure(saved),false);assert.equal(await authoredFigureDocument(await document({figures:[saved]})),false);assert.equal(hasAuthoredFigure({kind:'retained',document:{format:'figure-document'}}),true);
 const marked=[...f.files].filter(([name,text])=>surfaceFigureMetadata(name,JSON.parse(text)));assert.equal(marked.length,1,'one block of each stored figure admits the feature');assert.ok(marked[0][0].endsWith(saved.document.presentation.index+'.json'));
});
