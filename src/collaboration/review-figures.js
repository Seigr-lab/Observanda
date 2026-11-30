import {AppError} from '../errors.js';
import {validRetainedFigureLanguage} from '../retained-figure-localization.js';
import {RetainedFigureDocuments} from '../retained-figure-document.js';
import {dispatchRetainedFigure,validateRetainedFigureSource} from '../retained-figures.js';
import {ResearchMaterials} from '../research-materials.js';
import {validRetainedFigure} from '../web/retained-figure-model.js';
import {allFigurePlots} from '../web/figure-provenance.js';
import {recordRevision} from '../research.js';
import {revisionId,revisionText} from '../web/revision-model.js';
import {serialize,digest} from '../storage-format.js';
import {uuid} from '../modules/validation.js';
const valid=(condition,code='COLLABORATION_DENIED')=>{if(!condition)throw new AppError(code);};

// Packet membership and current grant admission precede every read. The caller
// supplies the selected record revision, never a figure descriptor or block root.
export function sharedReviewFigure(review,data,{signal,download,exporting=false}={}){
 const allowed=['workspaceId','reviewId','recordId','version','revision','figureId','expectedRevision',...(exporting?['format']:['operation','selection','window','language'])];
 valid(data&&validRetainedFigureLanguage(data,{exporting})&&Object.keys(data).every(key=>allowed.includes(key))&&uuid(data.workspaceId)&&uuid(data.reviewId)&&uuid(data.recordId)&&uuid(data.figureId)&&['base','incoming','current'].includes(data.version)&&revisionId(data.revision),'INVALID');
 // Each version is read where it is kept: the incoming package, the base package, or the lab book store holding the
 // current research, which stays open while the figure is sent.
 return review.workspace.withCatalogueConnections(async()=>{
  const {metadata}=await review.workspace.outline();valid(metadata.id===data.workspaceId,'WORKSPACE_CHANGED');signal?.throwIfAborted();
  const record=await review.record(data.reviewId,data.recordId,data.version);valid(record);
  valid(recordRevision(record)===data.revision,'RECORD_CHANGED');
  const figure=allFigurePlots(record.figures).find(value=>value.id===data.figureId);valid(validRetainedFigure(figure));
  const {inputs,row}=await review.row(data.reviewId,data.recordId);
  return review.at(row,data.version,inputs,async(packet,store)=>{
   let reader;
   if(store){
    const {reader:opened,source}=await validateRetainedFigureSource(new ResearchMaterials(store),figure,{signal});
    const owner=source?await store.catalogue(async catalogue=>{const member=await catalogue.member(await catalogue.snapshot(),source.recordId);return member?catalogue.record(source.recordId,member.revision):null;}):record;
    valid(owner&&owner.notebookId===row.labBookId);reader=opened;
   }else{
    valid(packet);
    const adapter={readMetadata:async relative=>{
     signal?.throwIfAborted();valid(/^\.observanda\/materials\/figures\/(?:value|index)\/[a-f0-9]{64}\.json$/.test(relative));
     const part=await packet.descriptor('metadata',relative);valid(part&&part.size<=65536);
     return serialize(await packet.value('metadata',relative));
    }};
    if(figure.source){
     const ref=figure.source,pinned=await packet.value('metadata','.observanda/materials/objects/'+ref.id+'/'+ref.revision+'.json');
     valid(ref.kind==='analysis'&&pinned.kind===ref.kind&&pinned.id===ref.id&&digest(revisionText(pinned))===ref.revision&&validRetainedFigure(pinned.content?.figure)&&revisionText(pinned.content.figure.document.data)===revisionText(figure.document.data));
    }
    reader=await packet.workspace.catalogue(()=>new RetainedFigureDocuments(adapter,{readOnly:true,signal}).open(figure));
   }
   signal?.throwIfAborted();return dispatchRetainedFigure(reader,data.revision,data,{signal,download,exporting});
  });
 });
}
