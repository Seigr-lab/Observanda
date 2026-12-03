import {researchId} from './research-reference.js';
import {revisionId} from './revision-model.js';
import {validProse,proseDocument,proseText} from './prose-model.js';
import {validFigure} from './figure-model.js';
import {validPdfResearchTableContent} from './pdf-research-table.js';
import {PDF_IMAGE_MAX_BYTES} from './pdf-image-model.js';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys.split(',').sort().join();
const text=(v,required=false)=>typeof v==='string'&&v.length<=2000&&(!required||!!v.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v);
export const validPdfFigures=values=>Array.isArray(values)&&values.length<=64&&new Set(values.map(v=>v?.id)).size===values.length&&values.every(value=>validFigure(value));
// A picture placed in the selected record text: it becomes a PDF image
// placement before the block it preceded, with its source bytes pinned.
const validPdfResearchPicture=(value,blocks)=>exact(value,'id,block,alt,caption,sha256,bytes')&&researchId(value.id)&&Number.isInteger(value.block)&&value.block>=0&&value.block<=blocks&&text(value.alt,true)&&!/[\n\r]/.test(value.alt)&&text(value.caption)&&revisionId(value.sha256)&&Number.isSafeInteger(value.bytes)&&value.bytes>0&&value.bytes<=PDF_IMAGE_MAX_BYTES;
export function validPdfResearchPictures(values,content){
 if(!Array.isArray(values)||values.length>64)return false;if(!values.length)return true;
 const blocks=(proseDocument(content).content??[]).length;return values.every((value,index)=>validPdfResearchPicture(value,blocks)&&(!index||values[index-1].block<=value.block));
}
export function validPdfResearch(value){
 return exact(value,'version,workspaceId,snapshotId,recordId,recordRevision,collection,itemId,title,content,figures,pictures'+(Object.hasOwn(value??{},'blockId')?',blockId':'')+(Object.hasOwn(value??{},'permissionSignature')?',permissionSignature':''))&&value.version===1&&(!Object.hasOwn(value,'permissionSignature')||/^[a-f0-9]{64}$/.test(value.permissionSignature))&&[value.workspaceId,value.recordId,value.itemId].every(researchId)&&[value.snapshotId,value.recordRevision].every(revisionId)&&['entry','body','sections','figures'].includes(value.collection)&&typeof value.title==='string'&&value.title.length<=240&&validProse(value.content)&&validPdfFigures(value.figures)&&validPdfResearchPictures(value.pictures,value.content)&&(value.collection!=='figures'||value.pictures.length===0)&&(!Object.hasOwn(value,'blockId')||value.collection!=='figures'&&value.figures.length===0&&value.pictures.length===0&&validPdfResearchTableContent(value.content,value.blockId));
}
export function pdfReferencedFigures(content){const ids=new Set();function visit(node){if(node.type==='book_figure')ids.add(node.attrs.figureId);for(const child of node.content??[])visit(child);}visit(proseDocument(content));return [...ids];}
// Take the placements of pictures (not data figures) out of selected record
// text. Each keeps the top-level block it preceded; a picture nested in a
// container is placed after that container. Emptied containers leave too.
export function splitPdfResearchPictures(content,isPicture){
 if(!content||typeof content!=='object')return {content,placements:[]};
 const found=[],strip=node=>{
  if(node.type==='book_figure'&&isPicture(node.attrs.figureId)){found.push(node);return null;}
  if(!node.content)return node;const kept=node.content.map(strip).filter(Boolean);
  return kept.length===node.content.length&&kept.every((child,i)=>child===node.content[i])?node:kept.length?{...node,content:kept}:null;
 };
 const blocks=[],placements=[];
 for(const node of content.content??[]){const at=found.length,kept=strip(node);if(kept)blocks.push(kept);for(const placed of found.slice(at))placements.push({node:placed,block:blocks.length});}
 if(!placements.length)return {content,placements};
 return {content:{...content,content:blocks.length?blocks:[{type:'paragraph',content:[]}]},placements};
}
// The picker preview shows each picture where the PDF will place it.
export function pdfResearchPreview(research){
 if(!research.pictures?.length)return research.content;
 const blocks=[...(proseDocument(research.content).content??[])];
 for(const picture of [...research.pictures].reverse())blocks.splice(picture.block,0,{type:'book_figure',attrs:{version:1,id:picture.id,figureId:picture.id,alternative:picture.alt}});
 return {type:'doc',content:blocks};
}
export function pdfResearchChanges(section,next){
 const before=section.research;
 if(!validPdfResearch(before)||!validPdfResearch(next))throw new TypeError('Invalid PDF research selection');
 return {sourceChanged:JSON.stringify([before.title,before.content,before.figures,before.pictures])!==JSON.stringify([next.title,next.content,next.figures,next.pictures]),locallyEdited:JSON.stringify([section.title,section.content,section.figures??[]])!==JSON.stringify([before.title,before.content,before.figures]),before:proseText(before.content),after:proseText(next.content),figuresChanged:JSON.stringify(before.figures)!==JSON.stringify(next.figures),picturesChanged:JSON.stringify(before.pictures)!==JSON.stringify(next.pictures)};
}
