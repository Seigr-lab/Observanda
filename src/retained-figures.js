import {validRetainedFigureLanguage,retainedFigureTranslator} from './retained-figure-localization.js';
import {AppError} from './errors.js';
import {RetainedFigureDocuments} from './retained-figure-document.js';
import {SurfaceFigureReader} from './surface-figure-document.js';
import {SURFACE_ARRANGEMENTS,validSurfaceHeader} from './web/surface-figure-model.js';
import {RetainedRecordDocuments} from './retained-record-documents.js';
import {RecordValues,selectedRecordValue} from './record-values.js';
import {RecordMemberCollections} from './record-member-collections.js';
import {validRetainedFigure,validRetainedFigureText} from './web/retained-figure-model.js';
import {validMaterialReference} from './web/material-reference.js';
import {validAuthoredPointOrigin} from './web/retained-figure-authoring-model.js';
import {researchId} from './web/research-reference.js';
import {revisionId,revisionText} from './web/revision-model.js';
import {retainedFigureSVG} from './web/retained-figure-svg.js';
import {retainedFigureTable,retainedFigureCSV} from './web/retained-figure-data.js';
const fail=()=>{throw new AppError('ANALYSIS_INVALID');};
export async function validateRetainedFigureSource(materials,figure,{signal,verify=false}={}){
 if(!validRetainedFigure(figure))fail();signal?.throwIfAborted();
 if(!figure.source){const reader=await new RetainedFigureDocuments(materials.workspace,{readOnly:true,signal}).open(figure);if(verify)await reader.verify({signal});return {reader,source:null};}
 const source=await materials.read(figure.source),stored=source.content.figure;
 if(!validRetainedFigure(stored)||revisionText(stored.document.data)!==revisionText(figure.document.data))fail();
 const reader=await new RetainedFigureDocuments(materials.workspace,{readOnly:true,signal}).open(figure);if(verify)await reader.verify({signal});return {reader,source};
}
// The request selects an admitted material or saved record member. The client
// never supplies a block root or a replacement retained descriptor.
export async function withRetainedFigure(materials,command,consume,{signal}={}){
 const run=()=>materials.readSnapshot(async()=>{
  signal?.throwIfAborted();let figure,revision=null;
  if(command.ref!==undefined){
   if(!validMaterialReference(command.ref)||!['analysis','record'].includes(command.ref.kind))fail();
   if(command.ref.kind==='analysis'){const doc=await materials.read(command.ref);figure=doc.content.figure;revision=command.ref.revision;}
   else{
    if(!researchId(command.figureId))fail();
    figure=await new RetainedRecordDocuments(materials.workspace).withDocument(command.ref,async(document,row,store)=>{
     const position=row.collections?await new RecordMemberCollections(store).position(row,'figures',command.figureId):undefined;
     return (await selectedRecordValue(document,'figure:'+command.figureId,{position,signal})).value.value;
    },{history:true,signal});revision=command.ref.revision;
   }
  }else{
   if(!researchId(command.workspaceId)||!researchId(command.recordId)||!researchId(command.figureId))fail();await materials.assertOwner(command.recordId);
   const selected=await new RecordValues(materials.workspace).read({workspaceId:command.workspaceId,recordId:command.recordId,field:'figure:'+command.figureId},{signal});figure=selected.value.value;revision=selected.revision;
  }
  if(command.expectedRevision!==undefined&&(!revisionId(command.expectedRevision)||command.expectedRevision!==revision))throw new AppError('RECORD_CHANGED');
  if(!validRetainedFigure(figure))fail();
  const reader=command.ref?.kind==='analysis'?await new RetainedFigureDocuments(materials.workspace,{readOnly:true,signal}).open(figure):(await validateRetainedFigureSource(materials,figure,{signal})).reader;
  return consume(reader,{revision,figure});
 });
 return materials.workspace.withCatalogueConnections?materials.workspace.withCatalogueConnections(run):run();
}
const selectorKeys=['ref','workspaceId','recordId','figureId','expectedRevision'];
const SOURCE_LIMIT=32,SOURCE_POINTS=512;
export function retainedFigureRequest(materials,command,{signal,download,exporting=false}={}){
 const allowed=[...selectorKeys,...(exporting?['format','language']:['operation','selection','window','language'])];
 if(!command||typeof command!=='object'||Object.keys(command).some(key=>!allowed.includes(key))||!validRetainedFigureLanguage(command,{exporting,exportLanguage:true}))throw new AppError('INVALID');
 return withRetainedFigure(materials,command,async(reader,{revision})=>{
  return dispatchRetainedFigure(reader,revision,command,{signal,download,exporting});
 },{signal});
}
// A 3D surface figure answers with whole surfaces. It has no plots, series or
// points, so the reads that window or draw those are refused.
async function dispatchSurfaceFigure(reader,revision,command,{signal,download,exporting}){
 if(exporting){
  if(typeof download!=='function'||!['svg','csv','json'].includes(command.format))throw new AppError('INVALID');
  const chunks=command.format==='svg'?(async function*(){yield await reader.still({signal,...(Object.hasOwn(command,'language')?{language:command.language}:{})});})():command.format==='csv'?reader.csv({signal}):reader.json({signal});
  return download({name:'figure.'+command.format,contentType:command.format==='svg'?'image/svg+xml':command.format==='csv'?'text/csv; charset=utf-8':'application/json; charset=utf-8',chunks});
 }
 const selection=command.selection??{},keys=selection&&typeof selection==='object'&&!Array.isArray(selection)?Object.keys(selection).sort():null;
 if(!keys||Object.hasOwn(command,'window'))throw new AppError('INVALID');
 switch(command.operation??'open'){
  case 'open':case 'header':if(keys.length)throw new AppError('INVALID');return {...await reader.header(),revision};
  case 'surface':{
   if(keys.join()!=='id'||!researchId(selection.id))throw new AppError('INVALID');
   const surface=await reader.surface(selection.id);if(!surface)throw new AppError('INVALID');return {surface,revision};
  }
  case 'surface-still':{
   if(keys.some(key=>!['arrangement','selected','shown'].includes(key))||Object.hasOwn(selection,'arrangement')&&!SURFACE_ARRANGEMENTS.includes(selection.arrangement)||!validSurfaceHeader(reader.arranged(selection)))throw new AppError('INVALID');
   const svg=await reader.still({signal,...selection,...(Object.hasOwn(command,'language')?{language:command.language}:{})});
   if(Buffer.byteLength(svg)>4*1024*1024)throw new AppError('LIMIT');return {svg,revision};
  }
  default:throw new AppError('INVALID');
 }
}
// Callers authorize and select an immutable figure before dispatching a bounded
// read or complete export. This helper never accepts a client document root.
export async function dispatchRetainedFigure(reader,revision,command,{signal,download,exporting=false}={}){
 if(!validRetainedFigureLanguage(command,{exporting,exportLanguage:reader instanceof SurfaceFigureReader}))throw new AppError('INVALID');
 if(command.expectedRevision!==undefined&&command.expectedRevision!==revision)throw new AppError('RECORD_CHANGED');
  if(reader instanceof SurfaceFigureReader)return dispatchSurfaceFigure(reader,revision,command,{signal,download,exporting});
  if(exporting){
   if(typeof download!=='function'||!['svg','csv','json'].includes(command.format))throw new AppError('INVALID');
   const chunks=command.format==='svg'?retainedFigureSVG(reader,{signal}):command.format==='csv'?retainedFigureCSV(reader,{signal}):reader.json({signal});
   return download({name:'figure.'+command.format,contentType:command.format==='svg'?'image/svg+xml':command.format==='csv'?'text/csv; charset=utf-8':'application/json; charset=utf-8',chunks});
  }
  const selection=command.selection??{};
  switch(command.operation??'open'){
   case 'open':case 'header':return {...await reader.header(selection),revision};
   case 'cells':return {...await reader.cells(selection),revision};
   case 'window':return {...await reader.window(selection),revision};
   case 'item':return {item:await reader.item(selection),revision};
   case 'source':{
    if(Object.keys(selection).sort().join()!=='plotId,pointId,seriesId'||!Object.values(selection).every(researchId))throw new AppError('INVALID');
    const item=await reader.item({collection:'points',plotId:selection.plotId,seriesId:selection.seriesId,id:selection.pointId});if(!item)throw new AppError('INVALID');
    let origin=item.value.source?.origin??null;
    const ref=reader.figure?.source??(command.ref?.kind==='analysis'?command.ref:null);if(!origin&&ref)origin={ref,seriesId:item.seriesId,pointId:item.id};
    if(origin&&!validAuthoredPointOrigin(origin))fail();return {origin,revision};
   }
   case 'sources':{
    // Figure-level calculation sources for readers: the figure's own source,
    // then distinct point origins of each panel, read within fixed bounds.
    if(Object.keys(selection).length)throw new AppError('INVALID');
    const found=new Map(),add=(ref,plotId)=>{const key=JSON.stringify([ref.kind,ref.id,ref.revision]);if(!found.has(key))found.set(key,{ref:structuredClone(ref),plotId});};
    let complete=true;if(reader.figure?.source)add(reader.figure.source,null);
    panels:for await(const panel of reader.items({collection:'panels'})){
     if(found.size>=SOURCE_LIMIT){complete=false;break;}let scanned=0;const plotId=panel.plotId??panel.value?.plotId;
     for await(const point of reader.items({collection:'points',plotId})){
      signal?.throwIfAborted();if(++scanned>SOURCE_POINTS){complete=false;break;}
      const origin=point.value.source?.origin;if(!origin)continue;if(!validAuthoredPointOrigin(origin))fail();
      add(origin.ref,plotId);if(found.size>=SOURCE_LIMIT){complete=false;break panels;}
     }
    }
    return {sources:[...found.values()],complete,revision};
   }
   case 'text':if(!validRetainedFigureText(selection))throw new AppError('INVALID');return {...await reader.text(selection),revision};
   case 'svg':{
    const window=command.window;if(!window||Object.keys(window).some(key=>!['plotId','seriesOffset','seriesLimit','pointOffset','pointLimit'].includes(key))||!researchId(window.plotId)||!['seriesOffset','pointOffset'].every(key=>Number.isSafeInteger(window[key]??0)&&(window[key]??0)>=0)||!Number.isInteger(window.seriesLimit)||window.seriesLimit<1||window.seriesLimit>16||!Number.isInteger(window.pointLimit)||window.pointLimit<1||window.pointLimit>128)throw new AppError('INVALID');
    const translate=Object.hasOwn(command,'language')?await retainedFigureTranslator(command.language):undefined;
    let svg='',bytes=0;for await(const chunk of retainedFigureSVG(reader,{signal,window,translate,...(translate?{locale:command.language}:{})})){bytes+=Buffer.byteLength(chunk);if(bytes>4*1024*1024)throw new AppError('LIMIT');svg+=chunk;}return {svg,revision,...await reader.header({plotId:window.plotId}),window,...(translate?{language:command.language}:{})};
   }
   default:throw new AppError('INVALID');
  }
}

export {retainedFigureSVG,retainedFigureTable,retainedFigureCSV};
