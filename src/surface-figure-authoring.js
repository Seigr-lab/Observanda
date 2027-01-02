// Edits of a 3D surface figure that is still a draft. Each operation names what
// changes and carries the values of at most one surface, so a figure of a million
// values is kept in requests of ordinary size and nothing else is rewritten.
//
//   {type:'figure',patch:{title?,description?,note?,view?}}
//   {type:'surface',surface:<surface header>,values?:{x,y,columns,rows,heights},position?}
//   {type:'surface-colors',id,colors}            packed values, one for each height
//   {type:'surface-points',id,points}
//   {type:'surface-cells',id,part:'heights'|'colors',cells:[{column,row,value}]}
//   {type:'surface-copy',id,newId,name}
//   {type:'surface-move',id,position}
//   {type:'surface-remove',id}
//
// `values` is needed for a new surface. Without it only the settings change.
import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {validRetainedFigure,isSurfaceFigure,isSurfaceDraft,SURFACE_AUTHORING} from './web/retained-figure-model.js';
import {SURFACE_LIMITS,createSurface,createSurfaceFigure,surfaceHeader,surfaceHeaderFigureIssues,surfaceValueIssues,surfaceFigureIssues,packSurface,packSurfaceValues,unpackSurfaceValues,unpackSurface,surfaceSummary} from './web/surface-figure-model.js';
import {RetainedFigureDocuments} from './retained-figure-document.js';
import {retainSurfaceFigure} from './surface-figure-document.js';
import {RecordDocument} from './record-document.js';
export const SURFACE_EDIT_CELLS=2000;
const invalid=()=>{throw new AppError('INVALID');};
const refuse=issues=>{if(issues.length)throw new AppError('MATERIAL_INVALID',issues.map(({key,values})=>({field:key,values})));};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const only=(value,keys)=>object(value)&&Object.keys(value).every(key=>keys.includes(key));
const has=(value,keys)=>keys.every(key=>Object.hasOwn(value,key));
const exact=(value,keys)=>only(value,keys)&&has(value,keys);
const position=value=>Number.isInteger(value)&&value>=0&&value<SURFACE_LIMITS.surfaces;
const PATCH=['title','description','note','view'],VALUES=['x','y','columns','rows','heights'];
export function validSurfaceOperation(value){
 if(!object(value))return false;
 switch(value.type){
  case 'figure':return exact(value,['type','patch'])&&only(value.patch,PATCH)&&Object.keys(value.patch).length>0;
  case 'surface':return only(value,['type','surface','values','position'])&&researchId(value.surface?.id)&&(!Object.hasOwn(value,'values')||exact(value.values,VALUES))&&(!Object.hasOwn(value,'position')||position(value.position));
  case 'surface-colors':return exact(value,['type','id','colors'])&&researchId(value.id)&&typeof value.colors==='string';
  case 'surface-points':return exact(value,['type','id','points'])&&researchId(value.id)&&Array.isArray(value.points);
  case 'surface-cells':return exact(value,['type','id','part','cells'])&&researchId(value.id)&&['heights','colors'].includes(value.part)&&Array.isArray(value.cells)&&value.cells.length>0&&value.cells.length<=SURFACE_EDIT_CELLS&&value.cells.every(cell=>exact(cell,['column','row','value']));
  case 'surface-copy':return exact(value,['type','id','newId','name'])&&researchId(value.id)&&researchId(value.newId)&&typeof value.name==='string';
  case 'surface-move':return exact(value,['type','id','position'])&&researchId(value.id)&&position(value.position);
  case 'surface-remove':return exact(value,['type','id'])&&researchId(value.id);
  default:return false;
 }
}
const usable=operation=>{try{return operation();}catch(error){if(error instanceof TypeError||error instanceof RangeError)invalid();throw error;}};
const emptyGrid=(rows,columns)=>Array.from({length:rows},()=>new Array(columns).fill(null));
const summarySize=entry=>entry.columns*entry.rows;
export class SurfaceFigureAuthoring{
 constructor(workspace,options={}){this.documents=new RetainedFigureDocuments(workspace,options);this.signal=options.signal;this.readOnly=!!options.readOnly;}
 check(){this.signal?.throwIfAborted();if(this.readOnly)invalid();}
 open(figure){return this.documents.open(figure,{draft:true});}
 // A new figure starts with one empty surface. A saved one keeps every value.
 async start(input,{id=input?.id}={}){
  this.check();if(!researchId(id))invalid();
  if(input===null)return retainSurfaceFigure(this.documents,createSurfaceFigure({id,surfaces:[createSurface()]}),{draft:true});
  if(!isSurfaceFigure(input)||!validRetainedFigure(input,{draft:true}))invalid();
  if(isSurfaceDraft(input)&&input.id===id)return input;
  return retainSurfaceFigure(this.documents,{...await (await this.open(input)).logical({signal:this.signal}),id},{draft:true});
 }
 async change(figure,operation){
  this.check();if(!isSurfaceDraft(figure)||!validSurfaceOperation(operation))invalid();
  const reader=await this.open(figure);
  return this.documents.blocks.withSharedMetadata(()=>new SurfaceEdit(this,reader).apply(operation));
 }
 // Only a complete figure can be finished; what is missing is named.
 async finish(figure){
  this.check();if(!isSurfaceDraft(figure))invalid();
  const logical=await (await this.open(figure)).logical({signal:this.signal});refuse(surfaceFigureIssues(logical));
  return retainSurfaceFigure(this.documents,logical);
 }
}
class SurfaceEdit{
 constructor(owner,reader){
  this.owner=owner;this.reader=reader;this.blocks=owner.documents.blocks;this.figure=reader.figure;this.header=structuredClone(reader.presentation.header);this.header.id=this.figure.id;this.header.title=this.figure.title;
  this.index=structuredClone(reader.dataIndex.surfaces);this.data=new RecordDocument(this.blocks,reader.document.data.root,{mutable:true});this.readings=reader.document.counts.annotations;
 }
 at(id){const position=this.header.surfaces.findIndex(surface=>surface.id===id);if(position<0)invalid();return position;}
 async packed(position){return structuredClone(await this.reader.surface(this.header.surfaces[position].id));}
 // The header of the whole figure is checked before any value is unpacked or kept.
 checkHeader(){refuse(surfaceHeaderFigureIssues(this.header,{draft:true}));}
 async surface(position,packed,{insert=false}={}){
  const surface=usable(()=>unpackSurface(this.header.surfaces[position],packed));refuse(surfaceValueIssues(surface,position,{draft:true}));
  const summary=surfaceSummary(surface),value=packSurface(surface),signal=this.owner.signal;
  if(insert)this.index.splice(position,0,summary);else this.index[position]=summary;
  if(this.index.reduce((sum,entry)=>sum+summarySize(entry),0)>SURFACE_LIMITS.figureCells)refuse([{key:'figureCells',values:{max:SURFACE_LIMITS.figureCells}}]);
  this.data=insert?await this.data.splice(['surfaces'],position,0,[value],{signal}):await this.data.replace(['surfaces',String(position)],value,{signal});
 }
 async apply(operation){
  const {header}=this,{view}=header;
  switch(operation.type){
   case 'figure':Object.assign(header,structuredClone(operation.patch));this.checkHeader();break;
   case 'surface':{
    const {surface,values}=operation,current=header.surfaces.findIndex(item=>item.id===surface.id),insert=current<0;
    if(insert&&(!values||header.surfaces.length>=SURFACE_LIMITS.surfaces))invalid();
    const target=insert?Math.min(operation.position??header.surfaces.length,header.surfaces.length):current,before=insert?null:header.surfaces[current];
    if(insert)header.surfaces.splice(target,0,structuredClone(surface));else header.surfaces[current]=structuredClone(surface);
    this.checkHeader();
    const old=insert?null:await this.packed(target),packed=values?{id:surface.id,...structuredClone(values),colors:old?.colors??null,points:old?.points??[]}:old;
    // Colours belong to the places of the grid: with another grid they start empty.
    if(surface.color===null)packed.colors=null;
    else if(packed.colors===null||before?.color===null||packed.columns!==old.columns||packed.rows!==old.rows){if(![packed.rows,packed.columns].every(n=>Number.isInteger(n)&&n>=SURFACE_LIMITS.axisMinimum&&n<=SURFACE_LIMITS.axisMaximum))invalid();packed.colors=packSurfaceValues(emptyGrid(packed.rows,packed.columns));}
    await this.surface(target,packed,{insert});
    if(!insert&&operation.position!==undefined&&operation.position!==target)await this.move(target,operation.position);
    break;
   }
   case 'surface-colors':{
    const target=this.at(operation.id);if(header.surfaces[target].color===null)invalid();
    await this.surface(target,{...await this.packed(target),colors:operation.colors});break;
   }
   case 'surface-points':{
    const target=this.at(operation.id),packed=await this.packed(target);this.readings+=operation.points.length-packed.points.length;
    await this.surface(target,{...packed,points:structuredClone(operation.points)});break;
   }
   case 'surface-cells':{
    const target=this.at(operation.id),packed=await this.packed(target),{columns,rows}=packed;if(packed[operation.part]===null)invalid();
    const grid=unpackSurfaceValues(packed[operation.part],rows,columns);
    for(const {column,row,value} of operation.cells){if(!Number.isInteger(column)||column<0||column>=columns||!Number.isInteger(row)||row<0||row>=rows)invalid();grid[row][column]=value;}
    await this.surface(target,{...packed,[operation.part]:usable(()=>packSurfaceValues(grid))});break;
   }
   case 'surface-copy':{
    const source=this.at(operation.id);if(header.surfaces.length>=SURFACE_LIMITS.surfaces)refuse([{key:'surfaceCount',values:{max:SURFACE_LIMITS.surfaces}}]);
    const packed=await this.packed(source);header.surfaces.splice(source+1,0,{...structuredClone(header.surfaces[source]),id:operation.newId,name:operation.name});this.checkHeader();
    await this.surface(source+1,{...packed,id:operation.newId},{insert:true});this.readings+=packed.points.length;break;
   }
   case 'surface-move':await this.move(this.at(operation.id),Math.min(operation.position,header.surfaces.length-1));break;
   case 'surface-remove':{
    const target=this.at(operation.id);if(header.surfaces.length===1)refuse([{key:'surfaceCount',values:{max:SURFACE_LIMITS.surfaces}}]);
    this.readings-=(await this.packed(target)).points.length;header.surfaces.splice(target,1);this.index.splice(target,1);
    this.data=await this.data.splice(['surfaces'],target,1,[],{signal:this.owner.signal});
    view.shown=view.shown.filter(id=>id!==operation.id);if(!view.shown.length)view.shown=[header.surfaces[Math.min(target,header.surfaces.length-1)].id];if(!view.shown.includes(view.selected))view.selected=view.shown[0];
    this.checkHeader();break;
   }
   default:invalid();
  }
  return this.keep();
 }
 async move(from,to){
  const {surfaces}=this.header;to=Math.min(to,surfaces.length-1);if(from===to)return;const {signal}=this.owner,value=(await this.data.field(['surfaces',String(from)])).value;
  surfaces.splice(to,0,...surfaces.splice(from,1));this.index.splice(to,0,...this.index.splice(from,1));
  this.data=await this.data.splice(['surfaces'],from,1,[],{signal});this.data=await this.data.splice(['surfaces'],to,0,[value],{signal});
 }
 async keep(){
  const tree=this.blocks.tree(),{header}=this,data={root:this.data.root,index:await tree.retain({format:'surface-data-index',version:1,surfaces:this.index})};
  const presentation={root:await tree.retain({format:'surface-presentation',version:1,data:data.root,header}),index:await tree.retain({format:'surface-presentation-index',version:1})};
  await this.blocks.flush();
  const result={id:header.id,title:header.title,kind:'retained',version:1,document:{format:SURFACE_AUTHORING,version:1,data,presentation,counts:{panels:1,series:this.index.length,points:this.index.reduce((sum,entry)=>sum+summarySize(entry),0),annotations:this.readings,ticks:0}}};
  if(!validRetainedFigure(result,{draft:true}))throw new AppError('MATERIAL_INVALID');return result;
 }
}
// What a caller sends to add or replace a surface: its settings and its values apart.
export const surfaceOperation=(surface,position)=>{const {x,y,columns,rows,heights}=packSurface(surface);return {type:'surface',surface:surfaceHeader(surface),values:{x,y,columns,rows,heights},...(position===undefined?{}:{position})};};
