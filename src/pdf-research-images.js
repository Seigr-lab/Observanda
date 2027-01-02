// Keep the retained-provenance verifier independent of research-owner loading.
// Source access modules are opened only by an authorized async read/retain.
import {AppError} from './errors.js';
import {digest,serialize} from './storage-format.js';
import {researchId} from './web/research-reference.js';
import {revisionId} from './web/revision-model.js';
import {PDF_IMAGE_MAX_BYTES,pdfImagePlacement} from './web/pdf-image-model.js';
const prefix='pdf-source-image:';
const copiedPrefix='pdf-copy-image:';
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===keys.split(',').sort().join();
const hash=value=>digest(serialize(value));
const invalid=()=>{throw new AppError('INVALID');},bad=()=>{throw new AppError('CATALOGUE_DAMAGED');};
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const text=(value,required=false)=>typeof value==='string'&&value.length<=2000&&(!required||!!value.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value);
const bytes=value=>Number.isSafeInteger(value)&&value>0&&value<=PDF_IMAGE_MAX_BYTES;
const rasterName=value=>typeof value==='string'&&/\.(?:png|jpe?g|webp|bmp|tiff?)$/i.test(value);
export function validPdfResearchImageSource(value){
 return exact(value,'version,workspaceId,snapshotId,recordId,recordRevision,collection,itemId,itemRevision,sha256,bytes')&&value.version===1&&[value.workspaceId,value.recordId,value.itemId].every(researchId)&&[value.snapshotId,value.recordRevision,value.sha256].every(revisionId)&&['attachments','artifacts'].includes(value.collection)&&(value.collection==='attachments'?value.itemRevision===null:revisionId(value.itemRevision))&&bytes(value.bytes);
}
function validCommand(value){return exact(value,'id,commandId,expectedRevision,sectionId,imageId,source,alt,caption')&&[value.id,value.commandId,value.sectionId,value.imageId].every(researchId)&&revisionId(value.expectedRevision)&&validPdfResearchImageSource(value.source)&&text(value.alt,true)&&text(value.caption);}
// A picture placed in record text that the author brought into a PDF section
// keeps the same receipt, with the block it was placed before and whether the
// section was appended or replaced by that command.
function validPictureCommand(value){return exact(value,'id,commandId,expectedRevision,sectionId,imageId,source,alt,caption,block,replace')&&[value.id,value.commandId,value.sectionId,value.imageId].every(researchId)&&revisionId(value.expectedRevision)&&validPdfResearchImageSource(value.source)&&value.source.collection==='attachments'&&text(value.alt,true)&&text(value.caption)&&natural(value.block)&&value.block<=12000&&typeof value.replace==='boolean';}
const picture=command=>Object.hasOwn(command,'block');
const pictureId=(...parts)=>{const h=hash(parts);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);};
const receiptKey=(id,imageId)=>prefix+id+':'+imageId;
function checkedReceipt(value,id,imageId){
 if(!exact(value,'version,command,fingerprint,asset,revision')||value.version!==1||!(Object.hasOwn(value.command??{},'block')?validPictureCommand(value.command):validCommand(value.command))||value.command.id!==id||value.command.imageId!==imageId||value.fingerprint!==hash(value.command)||![value.asset,value.revision].every(revisionId))bad();return value;
}
async function copiedGrant(store,id,imageId){
 const value=await store.object(copiedPrefix+id+':'+imageId);
 if(value===null)return null;
 if(!exact(value,'version,origin,asset')||value.version!==1||!researchId(value.origin)||value.origin===id||!revisionId(value.asset))bad();
 const original=checkedReceipt(await store.object(receiptKey(value.origin,imageId)),value.origin,imageId);
 if(original.asset!==value.asset)bad();
 return {imageId,asset:value.asset,source:original.command.source,origin:value.origin,research:picture(original.command)};
}
export async function pdfImageGrant(store,id,imageId){
 const value=await store.object(receiptKey(id,imageId));
 if(value===null)return copiedGrant(store,id,imageId);
 const original=checkedReceipt(value,id,imageId);
 return {imageId,asset:original.asset,source:original.command.source,origin:id,research:picture(original.command)};
}
export async function* pdfImageGrants(store,id,{signal}={}){
 for(const type of [prefix,copiedPrefix]){
  const start=type+id+':';
  for await(const key of store.objectIdEntries(start,{signal})){
   signal?.throwIfAborted();const imageId=key.slice(start.length);
   if(!researchId(imageId))bad();
   const grant=type===prefix?await pdfImageGrant(store,id,imageId):await copiedGrant(store,id,imageId);
   if(!grant)bad();
   yield grant;
  }
 }
}
// Record the original permission for every retained asset, including an
// image reused as decorative artwork or under another placement identity.
export async function copyPdfImageGrants(store,sourceId,destinationId,{signal}={}){
 for await(const grant of pdfImageGrants(store,sourceId,{signal})){
  if(await store.object('pdf:image:'+destinationId+':'+grant.asset))
   await store.putObject(copiedPrefix+destinationId+':'+grant.imageId,{version:1,origin:grant.origin,asset:grant.asset});
 }
}
export {pdfFileImages as readPdfResearchImages} from './pdf-publication-files.js';
import {pdfFileImageBytes} from './pdf-publication-files.js';
// The language of the document a picture is brought into, read only for pictures that have several.
const documentLanguage=(documents,{id,expectedRevision},options)=>async()=>(await documents.read('open',{id,revision:expectedRevision},options)).header.language;
export async function retainPdfResearchImage(documents,publicationFiles,input,{signal,check=async()=>{}}={}){
 if(!validCommand(input))invalid();input={...input,source:{...input.source}};await check();signal?.throwIfAborted();if(!await documents.available())throw new AppError('NOT_FOUND');const fingerprint=hash(input),[{PdfDocumentStore},{PdfDocumentImages,preparePdfImage}]=await Promise.all([import('./pdf-document-store.js'),import('./pdf-document-images.js')]);
 const replay=store=>async()=>{const value=await store.object(receiptKey(input.id,input.imageId));if(value===null){if(await copiedGrant(store,input.id,input.imageId))throw new AppError('EXISTS');return null;}const receipt=checkedReceipt(value,input.id,input.imageId);if(receipt.fingerprint!==fingerprint)throw new AppError('MODULE_REPLAY');await new PdfDocumentStore(store).revision(input.id,receipt.revision);return {revision:receipt.revision,replayed:true};};
 const prior=await documents.domains.run(['pdf'],get=>replay(get('pdf'))(),{signal,check});if(prior){await pdfFileImageBytes(publicationFiles,input.source,{signal});return prior;}
 await documents.read('section',{id:input.id,sectionId:input.sectionId,revision:input.expectedRevision},{signal,check});const original=await pdfFileImageBytes(publicationFiles,input.source,{signal,language:documentLanguage(documents,input,{signal})});let prepared;try{prepared=await preparePdfImage(original,{signal,approvedSvg:true});}finally{original.fill(0);}await check();signal?.throwIfAborted();
 return documents.domains.run(['pdf'],async get=>{
  const store=get('pdf'),previous=await replay(store)();if(previous)return previous;const owner=new PdfDocumentStore(store),selected=await owner.section(input.id,input.sectionId,{revision:input.expectedRevision});if(selected.section.images?.some(image=>image.id===input.imageId))throw new AppError('EXISTS');
  const asset=await new PdfDocumentImages(store,input.id).retain(prepared,{signal}),image=pdfImagePlacement(asset,{id:input.imageId,alt:input.alt,caption:input.caption}),section={...selected.section,images:[...(selected.section.images??[]),image]},result=await owner.change({id:input.id,commandId:input.commandId,expectedRevision:input.expectedRevision,operation:{type:'section',section}},{signal});
  await store.putObject(receiptKey(input.id,input.imageId),{version:1,command:input,fingerprint,asset:asset.asset,revision:result.revision});signal?.throwIfAborted();return result;
 },{signal,check,write:['pdf']});
}
// Pictures placed in record text brought into a PDF section take the same
// path as an image the author chooses: bytes pinned to the PDF source
// revision, the same preparation, and a permission receipt for each placement.
// Identities derive from the command, so an exact retry repeats them.
export async function preparePdfResearchPictures(publicationFiles,research,input,{signal,documents}={}){
 const {preparePdfImage}=await import('./pdf-document-images.js'),pictures=[];
 for(const [n,value] of (research.pictures??[]).entries()){
  signal?.throwIfAborted();const source={version:1,workspaceId:research.workspaceId,snapshotId:research.snapshotId,recordId:research.recordId,recordRevision:research.recordRevision,collection:'attachments',itemId:value.id,itemRevision:null,sha256:value.sha256,bytes:value.bytes};
  const command={id:input.id,commandId:input.commandId,expectedRevision:input.expectedRevision,sectionId:input.sectionId,imageId:pictureId('pdf-research-picture',input.id,input.commandId,n),source,alt:value.alt,caption:value.caption,block:value.block,replace:input.replace};if(!validPictureCommand(command))invalid();
  const original=await pdfFileImageBytes(publicationFiles,source,{signal,...(documents?{language:documentLanguage(documents,input,{signal})}:{})});let prepared;try{prepared=await preparePdfImage(original,{signal,approvedSvg:true});}finally{original.fill(0);}
  pictures.push({command,prepared,image:pdfImagePlacement(prepared,{id:command.imageId,alt:command.alt,caption:command.caption,block:command.block})});
 }
 return pictures;
}
// Inside the PDF change's transaction: retain the prepared pictures, apply the
// change and record each placement's permission receipt.
export async function retainPdfResearchPictures(store,documentId,pictures,change,{signal}={}){
 const {PdfDocumentImages}=await import('./pdf-document-images.js'),images=new PdfDocumentImages(store,documentId);
 for(const {prepared} of pictures)await images.retain(prepared,{signal});
 const result=await change();
 if(!result.replayed)for(const {command,prepared} of pictures)await store.putObject(receiptKey(documentId,command.imageId),{version:1,command,fingerprint:hash(command),asset:prepared.asset,revision:result.revision});
 signal?.throwIfAborted();return result;
}
// A reviewed replacement brings the record's current pictures; the ones an
// earlier capture of record text placed leave with it. Chosen images stay.
export async function withoutPdfResearchPictures(store,documentId,images=[]){
 const kept=[];for(const image of images)if(!(await pdfImageGrant(store,documentId,image.id))?.research)kept.push(image);return kept;
}
// Retained provenance is authenticated locally. Historical PDF verification
// never needs the selected research owner to remain open or even available.
export async function verifyPdfResearchImages(store,{signal}={}){
 if(store.domain!=='pdf')invalid();let images=0;const [{PdfDocumentStore},{PdfDocumentImages}]=await Promise.all([import('./pdf-document-store.js'),import('./pdf-document-images.js')]),owner=new PdfDocumentStore(store);
 for await(const key of store.objectIdEntries(prefix,{signal})){
  signal?.throwIfAborted();const parts=key.slice(prefix.length).split(':');if(parts.length!==2||!parts.every(researchId))bad();const receipt=checkedReceipt(await store.object(key),...parts),command=receipt.command,value=await owner.revision(command.id,receipt.revision),entry=await owner.index(command.id).find({root:value.sections},command.sectionId);if(!entry)bad();
  const {section}=await owner.sectionRow(command.id,entry.revision,command.sectionId),image=section.images?.find(image=>image.id===command.imageId);let asset;try{asset=await new PdfDocumentImages(store,command.id).descriptor(receipt.asset);}catch(error){if(error.code==='NOT_FOUND')bad();throw error;}if(!image||serialize(image)!==serialize(pdfImagePlacement(asset,{id:command.imageId,alt:command.alt,caption:command.caption,...(picture(command)?{block:command.block}:{})})))bad();
  // The store adds only a placement review flag to a replaced section.
  const type=picture(command)&&!command.replace?'append':'section',{placementReview,...unflagged}=section,candidates=picture(command)&&placementReview?[section,unflagged]:[section];
  const saved=await store.object('pdf:command:'+command.id+':'+command.commandId);if(saved?.revision!==receipt.revision||!candidates.some(value=>saved.fingerprint===hash({id:command.id,expectedRevision:command.expectedRevision,operation:{type,section:value}})))bad();images++;
 }
 for await(const key of store.objectIdEntries(copiedPrefix,{signal})){
  const parts=key.slice(copiedPrefix.length).split(':');if(parts.length!==2||!parts.every(researchId))bad();
  const [id,imageId]=parts,grant=await copiedGrant(store,id,imageId);await owner.head(id,{removed:true});
  if(!grant||await store.object(receiptKey(id,imageId)))bad();
  await new PdfDocumentImages(store,id).descriptor(grant.asset);images++;
 }
 return {images};
}
