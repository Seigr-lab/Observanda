// A 3D surface figure is a retained figure whose document has its own format:
// whole grids of values instead of plots, series and points. It is stored only in
// a catalogue that admits the surfaceFigures feature, so an earlier app refuses the
// workspace as newer instead of reading the figure as damaged. A catalogue without
// such a figure keeps its format. Detection reads figure kinds and document formats
// only, never values.
import {catalogueFormat,catalogueRequiresExtension,requireCatalogueExtension} from './catalogue-format.js';
import {isSurfaceFigure,isSurfaceDocument} from './web/retained-figure-model.js';
export const SURFACE_FIGURES='surfaceFigures';
export const hasSurfaceFigure=figure=>isSurfaceFigure(figure)||figure?.kind==='panels'&&figure.panels?.some(panel=>isSurfaceFigure(panel.figure))===true;
export const hasSurfaceFigures=record=>record?.figures?.some(hasSurfaceFigure)===true;
// Every stored surface figure writes this block, so writing one anywhere admits the feature.
export const surfaceFigureMetadata=(relative,value)=>/^\.observanda\/materials\/figures\/value\/[a-f0-9]{64}\.json$/.test(relative)&&value?.type==='inline'&&value.value?.format==='surface-presentation-index';
export async function surfaceFigureDocument(document,{signal}={}){
 signal?.throwIfAborted();
 if(!await document.tree.select(document.root,['figures']))return false;
 const surface=async(root,path=[])=>(await document.tree.selected(root,[...path,'kind'])).value==='retained'&&isSurfaceDocument({format:(await document.tree.selected(root,[...path,'document','format'])).value});
 for await(const item of document.items(['figures'],{signal})){
  signal?.throwIfAborted();if(await surface(item.value))return true;
  if((await document.tree.selected(item.value,['kind'])).value==='panels')for await(const panel of document.items(['figures',String(item.index),'panels'],{signal})){
   signal?.throwIfAborted();if(await surface(panel.value,['figure']))return true;
  }
 }
 return false;
}
export const surfaceFiguresPresent=async db=>catalogueRequiresExtension(await catalogueFormat(db),SURFACE_FIGURES);
export const requireSurfaceFigures=db=>requireCatalogueExtension(db,SURFACE_FIGURES);
