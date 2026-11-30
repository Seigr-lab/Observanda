import {currentWorkspaceMetadata} from '../model.js';
import {admitConfigurations,openPackageConfiguration} from './configuration-transfer.js';
import {randomUUID} from 'node:crypto';
import {AppError} from '../errors.js';
import {exact,uuid} from '../modules/validation.js';
import {identityHash} from './identity.js';
import {ExchangeParts} from './exchange-parts.js';
import {packageSelection,packageRecords,admitParts} from './research-package.js';
import {validateResearchPackage} from './package-validation.js';
import {ResearchMaterials} from '../research-materials.js';
import {ResearchRecords,recordRevision} from '../research.js';
import {MediaStore} from '../media.js';
import {receiptPath,appliedPath,matchesWorkingCopy,requireNewEdition,retainWorkingBase,writeRoute,requireSharedLabBooks} from './working-copy.js';
import {sharedBookMetadata,bookParts} from './selection.js';
import {reviewFonts} from './review-fonts.js';
import {customFontId} from '../web/font-catalogue.js';

const valid=(condition,code='COLLABORATION_PACKAGE')=>{if(!condition)throw new AppError(code);};
const reviewPath=id=>'.observanda/collaboration/reviews/'+id+'.json';
const headPath=id=>'.observanda/materials/objects/'+id+'/head.json';
async function packageHeads(parts){const heads=new Map();for await(const item of parts.items())if(item.kind==='metadata'&&item.name.endsWith('/head.json')){const head=await parts.value('metadata',item.name);heads.set(head.id,head);}return heads;}
function evidence(heads,recordId){return [...heads.values()].filter(h=>h.recordId===recordId).map(h=>({id:h.id,revision:h.revision})).sort((a,b)=>a.id.localeCompare(b.id));}
const stamp=(record,heads)=>identityHash({revision:record?.revision??null,heads});
async function currentHeads(store){const heads=new Map();for await(const head of new ResearchMaterials(store).headEntries())heads.set(head.id,head);return heads;}
async function currentRecord(catalogue,snapshot,recordId){const member=await catalogue.member(snapshot,recordId);return member?catalogue.record(recordId,member.revision):null;}

// Returned changes and owner updates are reviewed per lab book: each row names the lab book store (namespaceId) that
// holds its current research. The owner's base is the copy the owner prepared, kept in the workspace; a member's
// base is kept in each shared lab book. The workspace keeps the review and, last, the receipt.
export class ChangeReview{
 constructor(exchange){this.exchange=exchange;this.workspace=exchange.workspace;}
 async inputs(id,{baseId}={}){
  const parts=new ExchangeParts(this.workspace,id),head=await parts.open(),selection=await packageSelection(parts);valid(head.direction==='incoming');
  let route=null,base=null,books;
  if(selection.kind==='changes'){await this.exchange.currentGrant(selection,{write:true});base=new ExchangeParts(this.workspace,selection.baseId);await base.open();books=selection.books.map(({labBookId,namespaceId})=>({labBookId,namespaceId,local:true}));}
  else{
   route=await this.exchange.route(selection.grant.id);valid(matchesWorkingCopy(route,selection),'COLLABORATION_DENIED');
   valid(selection.recipient.identity.id===(await this.exchange.identity.signer.public()).id,'COLLABORATION_DENIED');
   // A lab book the owner added is created in the copy's project when the review is applied; one the owner
   // removed stays in the member's project and leaves the copy.
   books=selection.books.map(({labBookId,namespaceId})=>({labBookId,namespaceId,local:route.books.some(b=>b.namespaceId===namespaceId&&b.labBookId===labBookId)}));
  }
  return {parts,base,selection,route,books,baseId:selection.kind==='changes'?selection.baseId:baseId??route.selection.id};
 }
 // Opens the store holding a lab book's current research with the base it was shared from.
 withBook(book,inputs,consume){
  if(!book.local)return consume(null,null);
  return this.exchange.store(book.namespaceId,async store=>{const base=inputs.base??new ExchangeParts(store,inputs.baseId);await base.open();return consume(store,base);});
 }
 // A row's record in one version: `consume(source,store)` receives the package holding it, or for the current
 // version the lab book store holding it.
 at(row,version,inputs,consume){
  if(version==='incoming')return consume(inputs.parts,null);
  if(version==='base'&&inputs.base)return consume(inputs.base,null);
  if(!row.local)return consume(null,null);
  return this.exchange.store(row.namespaceId,async store=>{if(version==='current')return consume(null,store);const base=new ExchangeParts(store,inputs.baseId);await base.open();return consume(base,null);});
 }
 async saved(reviewId){
  const raw=await this.workspace.readMetadata(reviewPath(reviewId),16*1024*1024);valid(raw);const review=JSON.parse(raw);
  return {review,inputs:await this.inputs(review.packageId,{baseId:review.baseId})};
 }
 async row(reviewId,recordId){valid(uuid(reviewId)&&uuid(recordId),'INVALID');const {review,inputs}=await this.saved(reviewId),row=review.rows.find(r=>r.id===recordId);valid(row);return {review,inputs,row};}
 // Package and workspace reads share one connection scope instead of reopening the workspace catalogue per part.
 review(id){return this.workspace.withCatalogueConnections(()=>this.reviewValue(id));}
 async reviewValue(id){
  const first=await this.inputs(id);await validateResearchPackage(first.parts);
  const prior=await this.workspace.readMetadata(receiptPath(first.selection.id),16*1024*1024);if(prior)return {receipt:JSON.parse(prior)};
  const inputs=await this.inputs(id),{parts,selection,route,books}=inputs;if(route)requireNewEdition(route,selection);
  const after=await packageRecords(parts),afterHeads=await packageHeads(parts),rows=[];
  for(const record of after.values())valid(selection.books.some(b=>b.labBookId===record.notebookId));
  // Current research is read lab book by lab book before the workspace lock is taken.
  for(const book of books)await this.withBook(book,inputs,async(store,base)=>{
   const before=new Map([...(base?await packageRecords(base):[])].filter(([,r])=>r.notebookId===book.labBookId)),incoming=new Map([...after].filter(([,r])=>r.notebookId===book.labBookId));
   const baseHeads=base?await packageHeads(base):new Map(),current=store?await currentHeads(store):new Map();
   const read=async(catalogue,snapshot)=>{
    for(const recordId of new Set([...before.keys(),...incoming.keys()])){
     const previous=before.get(recordId),next=incoming.get(recordId),beforeStamp=stamp(previous,evidence(baseHeads,recordId)),afterStamp=stamp(next,evidence(afterHeads,recordId));if(beforeStamp===afterStamp)continue;
     // A record keeps its lab book: a record moved between shared lab books is a structure change for the owner.
     valid(!rows.some(r=>r.id===recordId),'COLLABORATION_STRUCTURE');
     const record=catalogue?await currentRecord(catalogue,snapshot,recordId):null;valid(!record||record.notebookId===book.labBookId,'COLLABORATION_DENIED');
     const value=record?{revision:recordRevision(record)}:null,currentStamp=stamp(value,evidence(current,recordId));
     rows.push({id:recordId,namespaceId:book.namespaceId,labBookId:book.labBookId,local:book.local,title:next?.title??previous?.title,kind:next?previous?'changed':'added':'removed',conflict:currentStamp!==beforeStamp&&currentStamp!==afterStamp,currentStamp,incomingRevision:next?.revision??null,baseRevision:previous?.revision??null,currentRevision:value?.revision??null,evidence:evidence(afterHeads,recordId).length});
    }
   };
   if(store)await store.catalogue(async catalogue=>read(catalogue,await catalogue.snapshot()));else await read(null,null);
  });
  const structure=route?{title:route.selection.metadata.title===selection.metadata.title?null:{before:route.selection.metadata.title,after:selection.metadata.title},books:[...new Set([...route.selection.metadata.notebooks,...selection.metadata.notebooks].map(n=>n.id))].map(id=>({before:route.selection.metadata.notebooks.find(n=>n.id===id)??null,after:selection.metadata.notebooks.find(n=>n.id===id)??null})).filter(row=>identityHash(row.before)!==identityHash(row.after))}:null;
  return this.workspace.withLock(async()=>{
   const receipt=await this.workspace.readMetadata(receiptPath(selection.id),16*1024*1024);if(receipt)return {receipt:JSON.parse(receipt)};
   const review={id:randomUUID(),packageId:id,exchangeId:selection.id,kind:selection.kind,baseId:inputs.baseId,createdAt:new Date().toISOString(),structure,rows},raw=JSON.stringify(review);valid(Buffer.byteLength(raw)<=16*1024*1024,'LIMIT');await this.workspace.writeMetadata(reviewPath(review.id),raw);return review;
  });
 }
 async record(reviewId,recordId,version){
  valid(['base','incoming','current'].includes(version),'INVALID');const {inputs,row}=await this.row(reviewId,recordId);
  return this.at(row,version,inputs,async(source,store)=>{
   if(store)return store.catalogue(async catalogue=>{const record=await currentRecord(catalogue,await catalogue.snapshot(),recordId);valid(!record||record.notebookId===row.labBookId,'COLLABORATION_DENIED');return record;});
   return source&&await source.descriptor('record',recordId)?source.value('record',recordId):null;
  });
 }
 // A lab book's record types in the base or incoming edition of an owner update.
 async configuration(data){
  const basic=['workspaceId','reviewId','notebookId','version','operation'];
  valid(data&&uuid(data.workspaceId)&&uuid(data.reviewId)&&uuid(data.notebookId)&&['base','incoming'].includes(data.version)&&['open','window','item'].includes(data.operation),'INVALID');
  const collection=data.collection,selected=data.operation!=='open';
  if(selected)valid(['profiles','sections','fields','choices'].includes(collection),'INVALID');
  const context=selected&&['fields','choices'].includes(collection)?['sectionId',...(collection==='choices'?['fieldKey']:[])]:[];
  const required=[...basic,...(selected?['collection',...context]:[]),...(data.operation==='item'?['key']:[])],optional=data.operation==='window'?['offset','limit']:[];
  valid(required.every(key=>Object.hasOwn(data,key))&&Object.keys(data).every(key=>required.includes(key)||optional.includes(key)),'INVALID');
  if(data.operation==='window')valid(Number.isSafeInteger(data.offset??0)&&(data.offset??0)>=0&&Number.isSafeInteger(data.limit??20)&&(data.limit??20)>=1&&(data.limit??20)<=20,'INVALID');
  const {review,inputs}=await this.saved(data.reviewId);
  valid(review.id===data.reviewId&&review.exchangeId===inputs.selection.id&&review.kind===inputs.selection.kind&&review.baseId===inputs.baseId);
  const side=data.version==='base'?'before':'after',row=review.structure?.books.find(value=>value.before?.id===data.notebookId||value.after?.id===data.notebookId);
  const read=async source=>{
   const pinned=await packageSelection(source),book=pinned.metadata.notebooks.find(value=>value.id===data.notebookId);
   valid(book&&row?.[side]?.id===data.notebookId&&identityHash(row[side])===identityHash(book),'COLLABORATION_SCOPE');
   return source.workspace.catalogue(async()=>{
    const reader=await openPackageConfiguration(source,pinned,data.notebookId);
    if(data.operation==='open')return {header:reader?await reader.header():null};
    valid(reader,'NOT_FOUND');const query={collection,...Object.fromEntries(context.map(key=>[key,data[key]]))};
    if(data.operation==='item')return {item:await reader.item({...query,key:data.key})};
    return reader.window({...query,offset:data.offset??0,limit:data.limit??20});
   });
  };
  if(data.version==='incoming')return read(inputs.parts);
  const book=inputs.route?.books.find(b=>b.labBookId===data.notebookId);valid(book,'COLLABORATION_SCOPE');
  return this.exchange.store(book.namespaceId,async store=>{const base=new ExchangeParts(store,inputs.baseId);await base.open();return read(base);});
 }
 async materials(reviewId,recordId,version){
  await this.record(reviewId,recordId,version);const {inputs,row}=await this.row(reviewId,recordId);
  return this.at(row,version,inputs,async(source,store)=>{
   if(!source&&!store)return [];
   const materials=store?new ResearchMaterials(store):null,heads=store?await materials.heads():[...(await packageHeads(source)).values()],items=[];
   for(const head of heads)if(head.recordId===recordId){
    const doc=store?await materials.read(head):await source.value('metadata','.observanda/materials/objects/'+head.id+'/'+head.revision+'.json');
    items.push({id:head.id,kind:head.kind,title:head.title,revision:head.revision,...(head.kind==='artifact'?{name:doc.content.name,size:doc.content.size,sha256:doc.content.sha256,sourcePath:doc.content.sourcePath??null,sourcePurpose:doc.content.sourcePurpose??null}: {})});
   }
   return items;
  });
 }
 // `serve(file)` sends the file while the lab book store holding it is open.
 async file(reviewId,recordId,version,kind,id,serve=value=>value){
  valid(['media','artifact','font'].includes(kind)&&(kind==='font'?customFontId(id):uuid(id)),'INVALID');const record=await this.record(reviewId,recordId,version),{inputs,row}=await this.row(reviewId,recordId);
  return this.at(row,version,inputs,async(source,store)=>serve(await this.fileAt(source,store,record,recordId,kind,id)));
 }
 async fileAt(source,store,record,recordId,kind,id){
   if(!source&&!store)throw new AppError('NOT_FOUND');
   if(kind==='font'){const font=await reviewFonts(store,store?null:source,record).get(id);return {content:font.bytes,mime:'font/'+font.faces[0].file.split('.').at(-1),name:font.faces[0].file};}
   if(kind==='media'){
    valid(record?.attachments.some(a=>a.id===id),'NOT_FOUND');
    if(store){const media=await new MediaStore(store).get(id,{streamed:true});return {content:media.bytes,mime:media.mime,name:id+'.'+media.extension};}
    for await(const item of source.items())if(item.kind==='original'&&item.name.startsWith('.observanda/media/'+id+'/')&&/public\.(png|wav|mp4)$/.test(item.name))return {content:source.content(item),mime:item.name.endsWith('.png')?'image/png':item.name.endsWith('.wav')?'audio/wav':'video/mp4',name:id+'.'+item.name.split('.').at(-1)};
   }else{
    const materials=store?new ResearchMaterials(store):null,head=store?await materials.current(id):await source.value('metadata',headPath(id));valid(head?.recordId===recordId&&head.kind==='artifact','NOT_FOUND');
    if(store){const {doc,content}=await materials.artifact(head);return {content,mime:'application/octet-stream',name:doc.content.name};}
    const doc=await source.value('metadata','.observanda/materials/objects/'+id+'/'+head.revision+'.json'),folder='.observanda/materials/originals/'+(doc.content.originalId??id)+'/',name=folder+(doc.content.storageId?doc.content.storageId+'.original':'original'),item=await source.descriptor('original',name);valid(item,'NOT_FOUND');
    return {content:source.content(item),mime:'application/octet-stream',name:doc.content.name};
   }
   throw new AppError('NOT_FOUND');
 }
 async fonts(reviewId,recordId,version){
  const record=await this.record(reviewId,recordId,version),{inputs,row}=await this.row(reviewId,recordId);
  return this.at(row,version,inputs,(source,store)=>source||store?reviewFonts(store,store?null:source,record).list():[]);
 }
 // The lab book store holding a row's current research, for readers that work inside it.
 async current(reviewId,recordId,consume){const {row}=await this.row(reviewId,recordId);valid(row.local,'NOT_FOUND');return this.exchange.store(row.namespaceId,store=>consume(store,row));}
 // Every lab book's current research is checked before any lab book is written. Each lab book then takes its own
 // lock, checks again, writes and marks the review applied (so an interrupted apply resumes); the workspace's
 // receipt (and a member's route) is written last, under the workspace lock.
 apply(command){return this.workspace.withCatalogueConnections(()=>this.applyValue(command));}
 async applyValue({reviewId,choices}){
  valid(uuid(reviewId)&&Array.isArray(choices)&&choices.length<=100000&&new Set(choices.map(c=>c.id)).size===choices.length&&choices.every(c=>exact(c,['id','choice'])&&uuid(c.id)&&['incoming','current'].includes(c.choice)),'INVALID');
  const {review,inputs}=await this.saved(reviewId),{parts,selection,route,books}=inputs,requestHash=identityHash({reviewId,choices});
  const prior=await this.workspace.readMetadata(receiptPath(selection.id),16*1024*1024);if(prior){const receipt=JSON.parse(prior);valid(receipt.requestHash===requestHash,'CONFLICT');return {...receipt,replayed:true};}
  if(route){valid(review.baseId===route.selection.id,'STALE');requireNewEdition(route,selection);}
  valid(choices.length===review.rows.length&&choices.every(c=>review.rows.some(r=>r.id===c.id)),'INVALID');
  const chosen=new Set(choices.filter(c=>c.choice==='incoming').map(c=>c.id)),heads=await packageHeads(parts),marker={reviewId,requestHash};
  // An owner applies only lab books with changed rows; a member's update reaches every shared lab book.
  const targets=books.filter(book=>route||review.rows.some(r=>r.namespaceId===book.namespaceId));
  const applied=async store=>{const raw=await store.readMetadata(appliedPath(selection.id),4096);if(!raw)return false;valid(JSON.parse(raw).requestHash===requestHash,'CONFLICT');return true;};
  const check=async(store,book)=>{
   const rows=review.rows.filter(r=>r.namespaceId===book.namespaceId),current=await currentHeads(store);
   await store.catalogue(async catalogue=>{const snapshot=await catalogue.snapshot();for(const row of rows){const record=await currentRecord(catalogue,snapshot,row.id);valid(stamp(record?{revision:recordRevision(record)}:null,evidence(current,row.id))===row.currentStamp,'RECORD_CHANGED');}});
  };
  for(const book of targets)if(book.local)await this.exchange.store(book.namespaceId,async store=>{if(!await applied(store))await check(store,book);});
  for(const book of targets){
   const rows=review.rows.filter(r=>r.namespaceId===book.namespaceId);
   if(!book.local){await this.exchange.createBook(route.projectId,parts,selection,book,{records:new Set(rows.filter(r=>chosen.has(r.id)).map(r=>r.id)),applied:marker});continue;}
   await this.exchange.store(book.namespaceId,store=>store.withLock(async()=>{
    if(await applied(store))return;await check(store,book);await this.applyBook(store,inputs,book,rows,chosen,heads);
    await requireSharedLabBooks(store);await store.writeMetadata(appliedPath(selection.id),JSON.stringify(marker));
   }));
  }
  // A lab book the owner renamed is renamed in the member's project through its storage rename.
  if(route)for(const book of targets){const before=route.selection.metadata.notebooks.find(n=>n.id===book.labBookId),after=selection.metadata.notebooks.find(n=>n.id===book.labBookId);if(book.local&&before&&after&&before.title!==after.title)await this.exchange.renameBook(route.projectId,selection,book,after.title);}
  return this.workspace.withLock(async()=>{
   const again=await this.workspace.readMetadata(receiptPath(selection.id),16*1024*1024);if(again){const receipt=JSON.parse(again);valid(receipt.requestHash===requestHash,'CONFLICT');return {...receipt,replayed:true};}
   if(route)await writeRoute(this.workspace,{...route,books:selection.books.map(({labBookId,namespaceId})=>({labBookId,namespaceId})),selection,receivedAt:new Date().toISOString()});
   const receipt={id:selection.id,reviewId,requestHash,acceptedAt:new Date().toISOString(),accepted:choices.filter(c=>c.choice==='incoming').map(c=>c.id),kept:choices.filter(c=>c.choice==='current').map(c=>c.id)};await this.workspace.writeMetadata(receiptPath(selection.id),JSON.stringify(receipt));return receipt;
  });
 }
 // One lab book's part of an applied review, under its own lock.
 async applyBook(store,{parts,selection,route},book,rows,chosen,heads){
  const mine=new Set(rows.filter(r=>chosen.has(r.id)).map(r=>r.id)),only=bookParts(selection,book.labBookId),materials=new ResearchMaterials(store),current=await currentHeads(store);let stagedBase=null;
  try{
   await store.catalogue(async catalogue=>{
    const head=await catalogue.head(),snapshot=await catalogue.snapshot(head);
    // Immutable history remains available for exact links, including retained
    // incoming variants the reviewer elects not to make current.
    if(mine.size){await admitParts(store,parts,{heads:false,only});await materials.index.ensureLocked();}
    for(const old of current.values())if(mine.has(old.recordId)&&!heads.has(old.id)){await store.removeMetadata(headPath(old.id));await materials.index.removeHead(old);}
    for(const incoming of heads.values())if(mine.has(incoming.recordId)){
     const prior=current.get(incoming.id);valid(!prior||prior.recordId===incoming.recordId&&prior.kind===incoming.kind);
     await store.writeMetadata(headPath(incoming.id),JSON.stringify(incoming));await materials.index.changed(incoming,await materials.read(incoming));
    }
    const removed=rows.filter(r=>mine.has(r.id)&&r.kind==='removed').map(r=>r.id);
    // A member's lab book takes the owner's lab book settings with the update; its title stays the member's.
    const shared=route?sharedBookMetadata(snapshot.metadata,selection,book.labBookId):null;if(shared)await admitConfigurations(store,parts,shared,{only});
    const metadata=currentWorkspaceMetadata(shared?{...shared,revision:snapshot.metadata.revision}:structuredClone(snapshot.metadata)),service=new ResearchRecords(store,new MediaStore(store));
    async function* changed(){
     for(const row of rows)if(mine.has(row.id)&&row.kind!=='removed'){
      const record=await parts.value('record',row.id),previous=await currentRecord(catalogue,snapshot,row.id);
      record.share=previous?.share??false;for(const attachment of record.attachments)attachment.share=previous?.attachments.find(a=>a.id===attachment.id)?.share??false;
      await service.prepare({...metadata,entries:previous?[previous]:[],partialRecords:true},{workspaceId:metadata.id,changes:[{id:record.id,expectedRevision:previous?recordRevision(previous):null,record}]});yield record;
     }
    }
    await catalogue.validateMetadata(snapshot,metadata,{removed});
    if(mine.size||route)await catalogue.commitChanges(head,snapshot,metadata,changed(),{removed});
    if(mine.size||route)await catalogue.verifySnapshot(await catalogue.head(),metadata.id,{stableSnapshot:true,once:(_identity,check)=>check()},snapshot);
   });
   if(route){stagedBase=new ExchangeParts(store,selection.id);await retainWorkingBase(store,parts,selection,{only});}
  }catch(error){await stagedBase?.discardUncommitted();throw error;}
 }
}
