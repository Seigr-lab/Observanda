// The stored form of a 3D surface figure. Its values and its presentation are two
// value trees like those of other retained figures, so long packed grids are kept
// in bounded blocks and one surface is read without reading the others.
import {AppError} from './errors.js';
import {revisionText} from './web/revision-model.js';
import {validRetainedFigure,SURFACE_DOCUMENT,SURFACE_AUTHORING} from './web/retained-figure-model.js';
import {SURFACE_LIMITS,surfaceFigureIssues,surfaceFigureHeader,validSurfaceHeader,packSurface,validPackedSurface,unpackSurface,surfaceSummary,surfaceValueIssues,surfaceCSV} from './web/surface-figure-model.js';
const fail=()=>{throw new AppError('MATERIAL_MISSING');};
const same=(a,b)=>revisionText(a)===revisionText(b);
const keyed=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===keys;
export const surfaceCounts=surfaces=>({panels:1,series:surfaces.length,points:surfaces.reduce((n,surface)=>n+surface.rows*surface.columns,0),annotations:surfaces.reduce((n,surface)=>n+surface.points.length,0),ticks:0});
// Keep a complete figure; the answer is the small figure value a record holds.
// `owner` is a RetainedFigureDocuments or its blocks.
// With `draft`, texts and heights may still be missing and only a draft can hold it.
export async function retainSurfaceFigure(owner,figure,{draft=false}={}){
 const blocks=owner.blocks??owner;if(surfaceFigureIssues(figure,{draft}).length)throw new AppError('MATERIAL_INVALID');
 return blocks.withSharedMetadata(async()=>{
  const tree=blocks.tree(),surfaces=figure.surfaces.map(packSurface),header=surfaceFigureHeader(figure);
  const data={root:await tree.retain({format:'surface-data',version:1,surfaces}),index:await tree.retain({format:'surface-data-index',version:1,surfaces:figure.surfaces.map(surfaceSummary)})};
  const presentation={root:await tree.retain({format:'surface-presentation',version:1,data:data.root,header}),index:await tree.retain({format:'surface-presentation-index',version:1})};
  await blocks.flush();
  const result={id:figure.id,title:figure.title,kind:'retained',version:1,document:{format:draft?SURFACE_AUTHORING:SURFACE_DOCUMENT,version:1,data,presentation,counts:surfaceCounts(surfaces)}};
  if(!validRetainedFigure(result,{draft}))throw new AppError('MATERIAL_INVALID');return result;
 });
}
export class SurfaceFigureReader{
 constructor(blocks,document,figure){this.storage=blocks;this.tree=blocks.tree();this.document=structuredClone(document);this.figure=figure;this.draft=document.format===SURFACE_AUTHORING;}
 // Opening reads the header and the index, and for each surface only its size.
 async load(){
  const {data,presentation}=this.document;
  this.presentation=await this.tree.read(presentation.root);this.presentationIndex=await this.tree.read(presentation.index);this.dataIndex=await this.tree.read(data.index);
  if(!keyed(this.presentation,'data,format,header,version')||this.presentation.format!=='surface-presentation'||this.presentation.version!==1||this.presentation.data!==data.root||!keyed(this.presentationIndex,'format,version')||this.presentationIndex.format!=='surface-presentation-index'||this.presentationIndex.version!==1||!validSurfaceHeader(this.presentation.header,{draft:this.draft}))fail();
  if(!keyed(this.dataIndex,'format,surfaces,version')||this.dataIndex.format!=='surface-data-index'||this.dataIndex.version!==1||!Array.isArray(this.dataIndex.surfaces))fail();
  const headers=this.presentation.header.surfaces,index=this.dataIndex.surfaces,value=async path=>(await this.tree.selected(data.root,path)).value;
  if((await this.tree.propertyNames(data.root)).sort().join()!=='format,surfaces,version'||await value(['format'])!=='surface-data'||await value(['version'])!==1||await this.tree.arrayLength(data.root,['surfaces'])!==headers.length||index.length!==headers.length||this.document.counts.series!==headers.length)fail();
  let cells=0;
  for(const [i,{id}] of headers.entries()){
   const at=String(i),entry=index[i];if(!keyed(entry,'colorExtent,columns,extent,holes,id,rows')||entry.id!==id||await value(['surfaces',at,'id'])!==id||await value(['surfaces',at,'columns'])!==entry.columns||await value(['surfaces',at,'rows'])!==entry.rows)fail();
   if(![entry.columns,entry.rows].every(n=>Number.isInteger(n)&&n>=SURFACE_LIMITS.axisMinimum&&n<=SURFACE_LIMITS.axisMaximum))fail();cells+=entry.columns*entry.rows;
  }
  if(cells!==this.document.counts.points||cells>SURFACE_LIMITS.figureCells)fail();
 }
 // The record's figure names this copy; its document may be shared with others.
 #header(){const {id=this.presentation.header.id,title=this.presentation.header.title}=this.figure??{};return {...this.presentation.header,id,title};}
 async header(){return {surface:true,header:structuredClone(this.#header()),summary:{counts:structuredClone(this.document.counts),surfaces:structuredClone(this.dataIndex.surfaces)}};}
 // The header as it would be with another choice of what is shown. Choosing a
 // surface that is not among those shown shows that surface alone.
 arranged({arrangement,shown,selected}={}){
  const header=structuredClone(this.#header()),view=header.view;if(arrangement!==undefined)view.arrangement=arrangement;if(shown!==undefined)view.shown=shown;if(selected!==undefined)view.selected=selected;
  if(Array.isArray(view.shown)&&!view.shown.includes(view.selected)){if(selected===undefined)view.selected=view.shown[0];else if(shown===undefined)view.shown=[selected];}return header;
 }
 surfaces(){return structuredClone(this.presentation.header.surfaces);}
 async #packed(position){const {found,value}=await this.tree.selected(this.document.data.root,['surfaces',String(position)]);if(!found||!validPackedSurface(value)||value.id!==this.presentation.header.surfaces[position].id)fail();return value;}
 #logical(position,packed){try{return unpackSurface(this.presentation.header.surfaces[position],packed);}catch(error){if(error instanceof TypeError||error instanceof RangeError)fail();throw error;}}
 // One surface's values, packed as they are stored; null when it is not in the figure.
 async surface(id){const position=this.presentation.header.surfaces.findIndex(surface=>surface.id===id);return position<0?null:this.#packed(position);}
 async *logicalSurfaces({signal=this.storage.signal}={}){for(let i=0;i<this.presentation.header.surfaces.length;i++){signal?.throwIfAborted();yield this.#logical(i,await this.#packed(i));}}
 async logical(options){const surfaces=[];for await(const surface of this.logicalSurfaces(options))surfaces.push(surface);return {...structuredClone(this.#header()),surfaces};}
 async *json(options){
  const {surfaces,...header}=this.#header();void surfaces;yield JSON.stringify(header).slice(0,-1)+',"surfaces":[';let count=0;
  for await(const surface of this.logicalSurfaces(options))yield (count++?',':'')+JSON.stringify(surface);yield ']}';
 }
 // The picture for readers without the interactive view, drawn from the complete figure.
 // `arrangement`, `shown` and `selected` may replace the figure's own for this picture.
 async still({signal=this.storage.signal,language='en',arrangement,shown,selected,...options}={}){
  const {surfaceStillSVG}=await import('./web/surface-still.js'),{retainedFigureTranslator}=await import('./retained-figure-localization.js'),words=await retainedFigureTranslator(language);
  return surfaceStillSVG({...await this.logical({signal}),view:this.arranged({arrangement,shown,selected}).view},{translate:(key,values)=>words('surfaceViewer',key,values),...options,language});
 }
 async *csv({signal=this.storage.signal}={}){let header=true;for await(const surface of this.logicalSurfaces({signal})){yield* surfaceCSV({surfaces:[surface]},{header});header=false;}}
 async verify({signal=this.storage.signal}={}){
  const {workspace}=this.storage,counts={panels:1,series:0,points:0,annotations:0,ticks:0};
  if(typeof workspace.catalogue==='function'){const {surfaceFiguresPresent}=await import('./surface-figure-format.js');await workspace.catalogue(async store=>{if(!await surfaceFiguresPresent(store.catalogueDb??store.db))throw new AppError('CATALOGUE_DAMAGED');});}
  for(let i=0;i<this.presentation.header.surfaces.length;i++){
   signal?.throwIfAborted();const surface=this.#logical(i,await this.#packed(i));
   if(surfaceValueIssues(surface,i,{draft:this.draft}).length||!same(surfaceSummary(surface),this.dataIndex.surfaces[i]))fail();
   counts.series++;counts.points+=surface.x.values.length*surface.y.values.length;counts.annotations+=surface.points.length;
  }
  if(!same(counts,this.document.counts))fail();
  for await(const block of this.blocks({signal}))void block;
  return {...this.document.counts};
 }
 async *blocks(options={}){yield* this.storage.closure([this.document.data.root,this.document.data.index,this.document.presentation.root,this.document.presentation.index],options);}
}
