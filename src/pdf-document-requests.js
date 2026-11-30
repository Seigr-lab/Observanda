import {allowPdfImage,pdfFileSections} from './pdf-publication-files.js';
import {retainPdfPrintProfile} from './pdf-print-profile-requests.js';
import {pdfAudienceSummary} from './pdf-audience.js';
import {readPdfResearchImages,retainPdfResearchImage} from './pdf-research-images.js';
import {prepareSavedPdf} from './pdf-export-service.js';
import {PdfExportJobs} from './pdf-export-jobs.js';
import {PdfLayoutLibrary} from './pdf-layout-library.js';
import {PdfDocumentImages,preparePdfImage} from './pdf-document-images.js';
import {PDF_IMAGE_MAX_BYTES} from './web/pdf-image-model.js';
import {preparePdfFont,retainPdfDocumentFont,copyPdfDocumentFont,readPdfDocumentFont,describePdfDocumentFont} from './pdf-document-fonts.js';
import {WorkspaceFonts} from './workspace-fonts.js';
import {researchId} from './web/research-reference.js';
import {customFontId} from './web/font-catalogue.js';
import {readPdfResearch,retainPdfResearch} from './pdf-research-sources.js';
import {PdfDocuments} from './pdf-documents.js';
import {PdfDocumentStore} from './pdf-document-store.js';


import {pdfRendererAvailable,pdfRendererCapabilities} from './pdf-render-service.js';
import {PdfLayoutError} from './web/pdf-layout-model.js';
import {revisionId} from './web/revision-model.js';
import {AppError} from './errors.js';
import {withRecordStore} from './record-source-store.js';
export {pdfDocumentRequest} from './pdf-route-policy.js';
export async function executePdfRequest(storage,request,data,{signal,check=async()=>{},binary,publicationFiles,publicationConversion,sourceReader,exportService}={}){
 if(storage.labBookId)throw new AppError('INVALID');await check();signal?.throwIfAborted();
 const {workspaceId,...input}=data??{},documents=new PdfDocuments(storage,workspaceId,{publicationFiles});
 if(request.pdf==='capabilities'){await documents.available();return pdfRendererCapabilities();}
 try{
  if(request.pdf.startsWith('template-'))return await documents.template(request.pdf,input,{signal,check});
  if(request.pdf==='settings-draft-save'){
   const acknowledgement=await documents.settingsDraft('prepare',input,{signal,check});
   if(acknowledgement.saved)return {revision:acknowledgement.revision,replayed:true};
   return await documents.settingsDraft('submit',input,{signal,check});
  }
  if(request.pdf.startsWith('settings-draft-'))return await documents.settingsDraft(request.pdf.slice('settings-draft-'.length),input,{signal,check});
  if(request.pdf==='exports'||request.pdf.startsWith('export-')){
   const jobs=new PdfExportJobs(documents),options={signal,check};
   if(request.pdf==='exports')return jobs.list(input,options);
   if(request.pdf==='export-start'){
    if(!exportService||!pdfRendererAvailable())throw new AppError('PDF_DESKTOP');const job=await jobs.start(input,options);if(job.state==='queued')exportService.schedule(workspaceId,job.id,{check});return job;
   }
   if(Object.keys(input).join()!=='id'||!researchId(input.id))throw new AppError('INVALID');
   if(request.pdf==='export-status')return jobs.status(input.id,options);
   if(request.pdf==='export-cancel')return jobs.cancel(input.id,options);
   if(request.pdf==='export-resume'){if(!exportService||!pdfRendererAvailable())throw new AppError('PDF_DESKTOP');const job=await jobs.resume(input.id,options);if(job.state==='queued')exportService.schedule(workspaceId,job.id,{check});return job;}
   const output=await jobs.download(input.id,options);return binary({name:'document.pdf',download:'document.pdf',mime:'application/pdf',content:output.bytes});
  }
  if(request.pdf==='print-profile-import')return retainPdfPrintProfile(documents,input,{signal,check});
  if(request.pdf==='image-import'){
   if(Object.keys(input).sort().join()!=='bytes,id'||!researchId(input.id)||typeof input.bytes!=='string'||input.bytes.length>Math.ceil(PDF_IMAGE_MAX_BYTES/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.bytes)||!await documents.available())throw new AppError('INVALID');
   await documents.read('open',{id:input.id},{signal,check});const bytes=Buffer.from(input.bytes,'base64');if(bytes.toString('base64')!==input.bytes)throw new AppError('INVALID');const prepared=await preparePdfImage(bytes,{signal});await check();
   return documents.domains.run(['pdf'],async get=>{await new PdfDocumentStore(get('pdf')).open(input.id);return new PdfDocumentImages(get('pdf'),input.id).retain(prepared,{signal});},{signal,check,write:['pdf']});
  }
  if(request.pdf==='image-read'){
   if(Object.keys(input).sort().join()!=='asset,id'||!researchId(input.id)||!revisionId(input.asset)||!await documents.available())throw new AppError('INVALID');
   const image=await documents.domains.run(['pdf'],async get=>{await new PdfDocumentStore(get('pdf')).open(input.id);if(!await allowPdfImage(get('pdf'),publicationFiles,input.id,{asset:input.asset},{signal}))throw new AppError('PDF_SOURCE_CONTENT');return new PdfDocumentImages(get('pdf'),input.id).read(input.asset,{signal});},{signal,check});await check();return binary({name:'image.png',mime:'image/png',content:image.content});
  }
  if(request.pdf==='font-read'){
   if(Object.keys(input).sort().join()!=='fontId,id,revision'||!researchId(input.id)||!revisionId(input.revision)||!customFontId(input.fontId)||!await documents.available())throw new AppError('INVALID');
   const font=await documents.domains.run(['pdf'],async get=>{const store=get('pdf'),selected=await new PdfDocumentStore(store).open(input.id,{revision:input.revision}),pin=selected.header.fonts?.find(value=>value.id===input.fontId);if(!pin)throw new AppError('NOT_FOUND');return readPdfDocumentFont(store,input.id,pin,{signal});},{signal,check});
   await check();signal?.throwIfAborted();const extension=font.faces[0].file.split('.').at(-1);return binary({name:font.faces[0].file,mime:'font/'+extension,content:font.bytes});
  }
  if(request.pdf==='fonts'){

   if(Object.keys(input).sort().join()!=='id'||input.id!==null&&!researchId(input.id))throw new AppError('INVALID');
   const available=(await new WorkspaceFonts(storage).list()).filter(font=>font.embed&&!font.restricted&&!font.hidden),retained=input.id&&await documents.available()?await documents.domains.run(['pdf'],async get=>{const store=get('pdf'),selected=await new PdfDocumentStore(store).open(input.id);return Promise.all((selected.header.fonts??[]).map(pin=>describePdfDocumentFont(store,input.id,pin,{signal})));},{signal,check}):[];
   await check();return {available,retained};
  }
  if(request.pdf==='font-retain'){
   if(Object.keys(input).sort().join()!==('commandId,expectedRevision,fontId,id'+(Object.hasOwn(input,'sourceLayout')?',sourceLayout':''))||![input.id,input.commandId].every(researchId)||!revisionId(input.expectedRevision)||!customFontId(input.fontId)||!await documents.available())throw new AppError('INVALID');
   if(input.sourceLayout&&(Object.keys(input.sourceLayout).sort().join()!=='id,revision'||!researchId(input.sourceLayout.id)||!revisionId(input.sourceLayout.revision)))throw new AppError('INVALID');
   const replay=await documents.domains.run(['pdf'],get=>get('pdf').object('pdf:command:'+input.id+':'+input.commandId),{signal,check});
   const prepared=replay||input.sourceLayout?null:await preparePdfFont(storage,input.fontId,{signal,check});
   return documents.domains.run(['pdf'],async get=>{const store=get('pdf'),owner=new PdfDocumentStore(store),selected=await owner.open(input.id,{revision:input.expectedRevision}),pin=await (async()=>{if(replay){const saved=await owner.revision(input.id,replay.revision),pin=saved.header.fonts?.find(font=>font.id===input.fontId);if(!pin)throw new AppError('MODULE_REPLAY');await describePdfDocumentFont(store,input.id,pin,{signal});return pin;}if(!input.sourceLayout)return retainPdfDocumentFont(store,input.id,prepared,{signal});const layout=await new PdfLayoutLibrary(store).value(input.sourceLayout.revision);if(layout.id!==input.sourceLayout.id||layout.fontPin?.id!==input.fontId)throw new AppError('INVALID');return copyPdfDocumentFont(store,layout.id,layout.fontPin,input.id,{signal});})(),header={...selected.header,fonts:[...(selected.header.fonts??[]).filter(font=>font.id!==pin.id),pin]};return owner.change({id:input.id,commandId:input.commandId,expectedRevision:input.expectedRevision,operation:{type:'header',header}},{signal});},{signal,check,write:['pdf']});
  }
  if(request.pdf==='selection'){if(Object.keys(input).sort().join()!=='id,revision'||!researchId(input.id)||!revisionId(input.revision)||!await documents.available())throw new AppError('INVALID');return documents.domains.run(['pdf'],async get=>{const owner=new PdfDocumentStore(get('pdf')),selected=await owner.open(input.id,{revision:input.revision});return pdfAudienceSummary(selected.header,pdfFileSections(get('pdf'),publicationFiles,input.id,owner.content(input.id,input.revision,{signal}),{signal}),{signal});},{signal,check});}
  if(request.pdf==='source-images'||request.pdf==='source-image-retain'){if(!publicationFiles)throw new AppError('PDF_SOURCE_CONTENT');return request.pdf==='source-images'?readPdfResearchImages(publicationFiles,input,{signal}):retainPdfResearchImage(documents,publicationFiles,input,{signal,check});}
  // Reviewing a source update first recaptures that record's current PDF copy, as the author asked.
  if(request.pdf==='source-refresh'){
   if(!publicationFiles||!publicationConversion)throw new AppError('PDF_SOURCE_CONTENT');
   if(Object.keys(input).sort().join()!=='recordId,sourceId'||!researchId(input.sourceId)||!researchId(input.recordId))throw new AppError('INVALID');
   const state=await publicationFiles.sourceForRecord({workspaceId:input.sourceId,recordId:input.recordId,target:'pdf'});if(!state?.visible)throw new AppError('PDF_SOURCE_CONTENT');
   // The record is read from the lab book that holds it, through the person's source reader.
   const origin=state.provenance,refresh=target=>publicationConversion.refreshRecord(target,{workspaceId:origin.workspaceId,notebookId:origin.notebookId,recordId:origin.recordId},{target:'pdf'});
   await check();
   if(sourceReader){const reader=await sourceReader({signal});try{await withRecordStore(reader,origin.workspaceId,async source=>{await check();await refresh(source);});await reader.verify();}finally{await reader.close();}}
   else await refresh(storage);
   return {refreshed:true};
  }
  if(request.pdf==='source'||request.pdf==='source-retain'){if(!publicationFiles)throw new AppError('PDF_SOURCE_CONTENT');return request.pdf==='source'?readPdfResearch(publicationFiles,input,{signal}):retainPdfResearch(documents,publicationFiles,input,{signal,check});}
  if(request.pdf==='export'||request.pdf==='preflight'||request.pdf==='composition-proof'){
   const proof=request.pdf==='composition-proof';
   if(!revisionId(input.revision)||Object.keys(input).sort().join()!==(proof?'id,revision,sectionId':'id,revision')||proof&&!researchId(input.sectionId))throw new AppError('INVALID');
   if(!pdfRendererAvailable())throw new AppError('PDF_DESKTOP');
   if(!await documents.available())throw new AppError('NOT_FOUND');
   const result=await prepareSavedPdf(documents,{documentId:input.id,revision:input.revision},{signal,check,preflightOnly:request.pdf==='preflight',compositionSectionId:proof?input.sectionId:null});
   if(request.pdf==='preflight')return {revision:input.revision,...result.preflight};
   if(!result.bytes||result.preflight?.status==='fatal')throw new AppError('PDF_PREFLIGHT',result.preflight?.findings??[]);
   return binary({name:'document.pdf',download:'document.pdf',mime:'application/pdf',content:result.bytes});
  }
  if(request.pdf==='library-prepare'){const result=await documents.prepareLibrary(input,{signal,check});await check();return result;}
  if(request.pdf==='library-details')return documents.libraryDetails(input,{signal,check});
  if(['library-labels','library-review','library-label-edit','library-batch'].includes(request.pdf)){
   const exports=request.pdf==='library-batch'&&input.review?.action==='export';
   if(exports&&(!exportService||!pdfRendererAvailable()))throw new AppError('PDF_DESKTOP');
   const result=await documents.organizeLibrary(request.pdf,input,{signal,check});await check();
   if(exports)for(const id of result.jobs)exportService.schedule(workspaceId,id,{check});
   return result;
  }
  if(request.pdf==='library-pin'){if(!await documents.available())throw new AppError('NOT_FOUND');return documents.domains.run(['pdf'],get=>new PdfDocumentStore(get('pdf')).pinDocument(input,{signal}),{signal,check,write:['pdf']});}
  const result=request.pdf==='layout-change'?await documents.changeLayout(input,{signal,check}):request.pdf==='change'?await documents.change(input,{signal,check}):await documents.read(request.pdf,input,{signal,check});await check();return result;
 }catch(error){if(error instanceof PdfLayoutError)throw new AppError(error.code,error.details);throw error;}
}
