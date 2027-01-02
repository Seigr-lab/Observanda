import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {labBookWorkspace} from './lab-book-fixture.js';
import {surfaceFixture,surfaceJSON} from './surface-figure-fixture.js';
import {RecordValues} from '../src/record-values.js';
import {RecordValueDrafts} from '../src/record-value-drafts.js';
import {ResearchDrafts} from '../src/research-drafts.js';
import {verifyResearchDrafts} from '../src/research-draft-verification.js';
import {RecordFigureCommands} from '../src/record-figure-commands.js';
import {RecordOwnerTransfer} from '../src/record-owner-transfer.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {RetainedFigureDocuments} from '../src/retained-figure-document.js';
import {retainSurfaceFigure} from '../src/surface-figure-document.js';
import {RetainedRecordDocuments} from '../src/retained-record-documents.js';
import {retainedFigureRequest} from '../src/retained-figures.js';
import {catalogueFormat,catalogueRequiresExtension} from '../src/catalogue-format.js';
import {CATALOGUE_EXTENSION_FEATURES} from '../src/catalogue-extensions.js';
import {createFigure} from '../src/web/figure-model.js';
// 3D surface figures in real lab books, saved, copied, moved and read back the way the app does it.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'run','work');
const admitted=storage=>storage.catalogue(async store=>catalogueRequiresExtension(await catalogueFormat(store.db),'surfaceFigures'));
const read=(storage,figure)=>new RetainedFigureDocuments(storage,{readOnly:true}).open(figure);
async function fixture(t){
 await mkdir(work,{recursive:true});const directory=await mkdtemp(path.join(work,'surface-figure-'));let f;
 t.after(async()=>{await f?.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 f=await labBookWorkspace(directory);const storage=f.book.storage,values=new RecordValues(storage),record=f.records[0].id;
 const target=(figureId,recordId=record)=>({workspaceId:f.book.workspaceId,recordId,field:'figure:'+figureId});
 const keep=(figure,at=storage)=>retainSurfaceFigure(new RetainedFigureDocuments(at,{write:operation=>at.withLock(operation)}),figure);
 const save=async(value,recordId=record,figureId=value.id)=>{const base=await values.read(target(figureId,recordId));return values.save({...target(figureId,recordId),expectedRevision:base.revision,value:{value}});};
 const revision=(recordId=record)=>storage.catalogue(async store=>(await store.member(await store.snapshot(),recordId)).revision);
 return {...f,storage,values,record,target,keep,save,revision,materials:new ResearchMaterials(storage)};
}

test('a lab book keeps its format until its first 3D figure, and an earlier app then refuses it as newer',{timeout:240000},async t=>{
 const f=await fixture(t),plot=createFigure();plot.series[0].points=[{x:1,y:2,error:null}];await f.save(plot);
 assert.equal(await admitted(f.storage),false,'plots alone do not need the feature');
 const figure=surfaceFixture(),saved=await f.keep(figure);await f.save(saved);
 assert.equal(await admitted(f.storage),true);assert.equal(await admitted(f.workspace),false,'the workspace around the lab book keeps its own format');
 const stored=(await f.values.read(f.target(saved.id))).value.value;assert.deepEqual(stored,saved);const reader=await read(f.storage,stored);assert.deepEqual(await reader.verify(),saved.document.counts);assert.deepEqual(await surfaceJSON(reader),figure);
 const index=CATALOGUE_EXTENSION_FEATURES.indexOf('surfaceFigures');assert.ok(index>=0);CATALOGUE_EXTENSION_FEATURES.splice(index,1);
 try{await assert.rejects(f.storage.catalogue(store=>catalogueFormat(store.db)),{code:'CATALOGUE_NEWER'});}
 finally{CATALOGUE_EXTENSION_FEATURES.splice(index,0,'surfaceFigures');}
 assert.equal(await admitted(f.storage),true);
});

test('a copied 3D figure keeps its data, and an earlier record version still shows a removed one',{timeout:240000},async t=>{
 const f=await fixture(t),figure=surfaceFixture(),saved=await f.keep(figure);await f.save(saved);
 const base=await f.values.read(f.target(saved.id)),command={workspaceId:f.book.workspaceId,recordId:f.record,id:randomUUID(),figureId:saved.id,action:'duplicate',expectedRevision:base.revision},commands=new RecordFigureCommands(f.storage),copy=await commands.run(command);
 assert.deepEqual(await commands.run(command),copy,'a repeated request makes one copy');const copied=(await f.values.read(f.target(copy.figureId))).value.value;assert.deepEqual(copied,{...saved,id:command.id});assert.deepEqual(await surfaceJSON(await read(f.storage,copied)),{...figure,id:command.id});
 const ref=await f.storage.withLock(()=>f.storage.catalogue(()=>new RetainedRecordDocuments(f.storage).pinLocked(f.record)));await commands.run({...command,id:randomUUID(),action:'remove'});assert.equal((await f.values.read(f.target(saved.id))).value.value,null);
 const selected={ref,figureId:saved.id};assert.equal((await retainedFigureRequest(f.materials,{...selected,operation:'open'})).surface,true);
 const {surface,revision}=await retainedFigureRequest(f.materials,{...selected,operation:'surface',selection:{id:figure.surfaces[0].id}});assert.equal(revision,ref.revision);assert.equal(surface.id,figure.surfaces[0].id);
 const current={workspaceId:f.book.workspaceId,recordId:f.record,figureId:copy.figureId};assert.equal((await retainedFigureRequest(f.materials,{...current,operation:'header'})).header.id,copy.figureId);
 await assert.rejects(retainedFigureRequest(f.materials,{...current,operation:'window',selection:{collection:'points'}}),{code:'INVALID'});
});

test('unfinished work with a 3D figure is kept and checked, and moving records admits the feature only where one arrives',{timeout:360000},async t=>{
 const f=await fixture(t),other=await f.addLabBook(f.project,'Second journal'),figure=surfaceFixture(),saved=await f.keep(figure);await f.save(saved);
 const changed=structuredClone(figure);changed.id=randomUUID();changed.surfaces[0].heights[4][4]=9;const draft=await f.keep(changed),base=await f.values.read(f.target(draft.id)),draftId=randomUUID(),drafts=new RecordValueDrafts(f.storage);
 await drafts.write({id:draftId,workspaceId:f.book.workspaceId,recordId:f.record,selection:{field:base.field,revision:base.revision,storageRevision:base.storageRevision},expectedRevision:null,value:{value:draft}});
 await f.storage.catalogue(store=>verifyResearchDrafts(store));
 const owner=book=>({projectId:f.project.id,labBookId:book.id,workspaceId:book.workspaceId}),transfer=new RecordOwnerTransfer(f.storage,other.storage,{registry:f.registry,sourceOwner:owner(f.book),targetOwner:owner(other)});
 const move=async recordId=>transfer.start({id:randomUUID(),workspaceId:f.book.workspaceId,recordId,sourceNotebookId:f.book.id,expectedStorageRevision:await f.revision(recordId),targetWorkspaceId:other.workspaceId,targetNotebookId:other.id});
 assert.equal((await move(f.records[2].id)).phase,'complete');assert.equal(await admitted(other.storage),false,'a record without a 3D figure changes nothing');
 assert.equal((await move(f.record)).phase,'complete');assert.equal(await admitted(other.storage),true);
 const received=(await new RecordValues(other.storage).read({workspaceId:other.workspaceId,recordId:f.record,field:'figure:'+saved.id})).value.value;assert.deepEqual(received,saved);const reader=await read(other.storage,received);await reader.verify();assert.deepEqual(await surfaceJSON(reader),figure);
 const header=await new ResearchDrafts(other.storage).read(draftId,{header:true}),value=(await new RecordValueDrafts(other.storage).read({id:draftId,workspaceId:other.workspaceId,expectedRevision:header.revision})).value.value;assert.deepEqual(value,draft);assert.deepEqual(await surfaceJSON(await read(other.storage,value)),changed);
 await other.storage.catalogue(store=>verifyResearchDrafts(store));
});
