import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {labBookWorkspace,backupLabBook} from './lab-book-fixture.js';
import {surfaceFixture,surfaceJSON} from './surface-figure-fixture.js';
import {RecordFigureDrafts} from '../src/record-figure-drafts.js';
import {RecordValueDrafts} from '../src/record-value-drafts.js';
import {RecordValues} from '../src/record-values.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {RetainedFigureDocuments} from '../src/retained-figure-document.js';
import {retainedFigureRequest} from '../src/retained-figures.js';
import {surfaceOperation} from '../src/surface-figure-authoring.js';
import {catalogueFormat,catalogueRequiresExtension} from '../src/catalogue-format.js';
import {validRetainedFigure} from '../src/web/retained-figure-model.js';
import {SURFACE_LIMITS,createSurface,packSurfaceValues,unpackSurface} from '../src/web/surface-figure-model.js';
import {addSurface,nextSurfaceStep,removeSurface} from '../src/web/surface-edit-model.js';
// 3D figures written in parts: each request carries one surface at most and can be asked again.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'run','work'),REQUEST=2*1024*1024;
const admitted=storage=>storage.catalogue(async store=>catalogueRequiresExtension(await catalogueFormat(store.db),'surfaceFigures'));
async function fixture(t){
 await mkdir(work,{recursive:true});const directory=await mkdtemp(path.join(work,'surface-drafts-'));let lab;
 t.after(async()=>{await lab?.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 lab=await labBookWorkspace(directory);const storage=lab.book.storage,workspaceId=lab.book.workspaceId,recordId=lab.records[0].id,values=new RecordValues(storage);
 // One draft of one figure, driven as the editor drives it.
 const draft=async(figureId=randomUUID())=>{
  const target={workspaceId,recordId,field:'figure:'+figureId},base=await values.read(target),id=randomUUID(),selection={field:target.field,revision:base.revision,storageRevision:base.storageRevision};
  const d={id,target,base,saved:null,drafts:new RecordFigureDrafts(storage),
   command:more=>({id,workspaceId,recordId,selection,expectedRevision:d.saved?.revision??null,operationId:randomUUID(),...more}),
   start:async create=>{const command=d.command({create});d.saved=await d.drafts.start(command);return command;},
   change:async operation=>{const command=d.command({operation});assert.ok(Buffer.byteLength(JSON.stringify(command))<REQUEST,'one step fits one request');d.saved=await d.drafts.change(command);return command;},
   finish:async()=>{const command=d.command();d.saved=await d.drafts.finish(command);return command;},
   read:(operation,selection={},drafts=d.drafts)=>drafts.read({id,workspaceId,expectedRevision:d.saved.revision,operation,selection}),
   figure:async drafts=>{const {header}=await d.read('header',{},drafts),surfaces=[];for(const item of header.surfaces)surfaces.push(unpackSurface(item,(await d.read('surface',{id:item.id},drafts)).surface));return {...header,surfaces};},
   save:async()=>values.save({...target,expectedRevision:base.revision,value:d.saved.value})};
  return d;
 };
 return {...lab,lab,storage,workspaceId,recordId,values,draft,materials:new ResearchMaterials(storage)};
}

test('a 3D figure is written one surface at a time, recovered as it stood and saved only when complete',{timeout:240000},async t=>{
 const f=await fixture(t),d=await f.draft();assert.equal(await admitted(f.storage),false,'choosing a place for a figure changes nothing');
 const started=await d.start('surface');assert.deepEqual(await d.drafts.start(started),d.saved,'the same request gives the same draft');assert.equal(await admitted(f.storage),true);
 assert.equal(d.saved.value.value.document.format,'surface-authoring');assert.equal(validRetainedFigure(d.saved.value.value),false);assert.equal(validRetainedFigure(d.saved.value.value,{draft:true}),true);
 await assert.rejects(d.drafts.finish(d.command()),error=>error.code==='MATERIAL_INVALID'&&error.details.some(({field})=>field==='heightsEmpty'));
 await assert.rejects(f.values.save({...d.target,expectedRevision:d.base.revision,value:d.saved.value}),'a draft is not a saved figure');
 let held=await d.figure();const given=surfaceFixture(),empty=held.surfaces[0].id;let wanted=held;for(const surface of given.surfaces)wanted=addSurface(wanted,surface);wanted=removeSurface({...wanted,title:given.title,description:given.description,view:given.view},empty);
 let command=null,before=null;for(let step;(step=nextSurfaceStep(held,wanted));){before=d.saved;command=await d.change(step.operation);held=step.held;}
 assert.deepEqual(await d.figure(),wanted);assert.deepEqual(await d.drafts.change(command),d.saved,'a step asked twice is done once');assert.notEqual(before.revision,d.saved.revision);
 await assert.rejects(d.drafts.change({...command,operationId:randomUUID()}),{code:'DRAFT_CHANGED'});
 // The app starts again: a new owner finds the same draft, and so does a copy of the lab book.
 const again=new RecordFigureDrafts(f.storage);assert.deepEqual(await d.figure(again),wanted);
 assert.deepEqual((await new RecordValueDrafts(f.storage).read({id:d.id,workspaceId:f.workspaceId,expectedRevision:d.saved.revision})).value,d.saved.value);
 const copy=await backupLabBook(f.storage,f.lab.project,'recovered');assert.deepEqual(await d.figure(new RecordFigureDrafts(copy)),wanted);
 const finishing=await d.finish();assert.deepEqual(await d.drafts.finish(finishing),d.saved);assert.equal(validRetainedFigure(d.saved.value.value),true);await d.save();
 const stored=(await f.values.read(d.target)).value.value,reader=await new RetainedFigureDocuments(f.storage,{readOnly:true}).open(stored);assert.deepEqual(await surfaceJSON(reader),wanted);
 await f.storage.catalogue(store=>store.verifySnapshot(undefined,f.workspaceId));await f.materials.verify();
});

test('single values, settings, readings, copies and order change in a saved figure without the rest',{timeout:240000},async t=>{
 const f=await fixture(t),given=surfaceFixture(),d=await f.draft();await d.start('surface');const [blank]=(await d.figure()).surfaces;
 for(const surface of given.surfaces){await d.change(surfaceOperation(surface));if(surface.colors)await d.change({type:'surface-colors',id:surface.id,colors:packSurfaceValues(surface.colors)});if(surface.points.length)await d.change({type:'surface-points',id:surface.id,points:surface.points});}
 await d.change({type:'surface-remove',id:blank.id});await d.change({type:'figure',patch:{title:given.title}});await d.finish();await d.save();
 const e=await f.draft(d.target.field.slice(7));await e.start(null);const [sheet,tube]=given.surfaces,newId=randomUUID();
 await e.change({type:'surface-cells',id:sheet.id,part:'heights',cells:[{column:0,row:0,value:5},{column:1,row:0,value:null}]});await e.change({type:'surface-cells',id:tube.id,part:'colors',cells:[{column:0,row:0,value:12}]});
 await e.change({type:'surface-copy',id:sheet.id,newId,name:'Second run'});await e.change({type:'surface-move',id:tube.id,position:0});
 const figure=await e.figure();assert.deepEqual(figure.surfaces.map(surface=>surface.id),[tube.id,sheet.id,newId]);assert.deepEqual(figure.surfaces[1].heights[0].slice(0,3),[5,null,sheet.heights[0][2]]);assert.deepEqual(figure.surfaces[1].heights.slice(1),sheet.heights.slice(1));
 assert.equal(figure.surfaces[0].colors[0][0],12);assert.deepEqual(figure.surfaces[2],{...figure.surfaces[1],id:newId,name:'Second run'});
 for(const operation of [{type:'surface-cells',id:sheet.id,part:'heights',cells:[{column:99,row:0,value:1}]},{type:'surface-cells',id:sheet.id,part:'colors',cells:[{column:0,row:0,value:1}]},{type:'surface-remove',id:randomUUID()},{type:'unknown'}])await assert.rejects(e.drafts.change(e.command({operation})),{code:'INVALID'});
 assert.deepEqual(await e.figure(),figure,'a refused step changes nothing');
 // The record keeps the earlier figure until the draft is saved.
 const saved=(await f.values.read(d.target)).value.value,reader=await new RetainedFigureDocuments(f.storage,{readOnly:true}).open(saved);assert.equal((await surfaceJSON(reader)).surfaces.length,2);
 const still=await retainedFigureRequest(f.materials,{workspaceId:f.workspaceId,recordId:f.recordId,figureId:saved.id,format:'svg',language:'ca'},{exporting:true,download:async({chunks})=>{let source='';for await(const chunk of chunks)source+=chunk;return source;}});assert.match(still,/<svg/);
});

test('a figure over its limits is refused and its draft stays as it was',{timeout:300000},async t=>{
 const f=await fixture(t),d=await f.draft();await d.start('surface');const size=SURFACE_LIMITS.axisMaximum,axis=Array.from({length:size},(_,i)=>i),large=createSurface({name:'Large'}),[blank]=(await d.figure()).surfaces;
 large.x.values=axis;large.y.values=axis;large.heights=axis.map(y=>axis.map(x=>x+y/7));await d.change(surfaceOperation(large));await d.change({type:'surface-remove',id:blank.id});
 const fits=Math.floor(SURFACE_LIMITS.figureCells/SURFACE_LIMITS.cells);for(let i=1;i<fits;i++)await d.change({type:'surface-copy',id:large.id,newId:randomUUID(),name:'Large '+i});
 const {revision}=d.saved;await assert.rejects(d.drafts.change(d.command({operation:{type:'surface-copy',id:large.id,newId:randomUUID(),name:'One too many'}})),error=>error.code==='MATERIAL_INVALID'&&error.details[0].field==='figureCells');
 const wide=createSurface({name:'Wide'});wide.x.values=[...axis,size];wide.y.values=[0,1];wide.heights=wide.y.values.map(()=>wide.x.values.map(()=>1));
 await assert.rejects(d.drafts.change(d.command({operation:surfaceOperation(wide)})),error=>['INVALID','MATERIAL_INVALID'].includes(error.code));
 assert.equal((await d.read('header')).revision,revision);assert.equal((await d.read('header')).header.surfaces.length,fits);await d.finish();assert.equal(d.saved.value.value.document.counts.points,fits*SURFACE_LIMITS.cells);
});
