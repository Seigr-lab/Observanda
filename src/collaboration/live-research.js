import {liveFigure} from './live-figures.js';
import {LivePreparations,livePreparationOperations} from './live-preparations.js';
import {ContentAccess} from './content-access.js';
import {LiveDocuments} from './live-documents.js';
import {identityHash} from './identity.js';
import {liveValid as valid} from './live-protocol.js';
import {organizationTransaction} from './transaction.js';
import {ResearchRecords,recordRevision} from '../research.js';
import {MediaStore} from '../media.js';
import {uuid,exact} from '../modules/validation.js';
import {ResearchMaterials} from '../research-materials.js';
import {onlineDetailFieldsFor,onlineDetails,onlineDetailValue,setOnlineDetail} from '../web/online-details-model.js';
import {LiveRecordCreation} from './live-record-creation.js';
import {LiveRelationships} from './live-relationships.js';
import {LiveAttempts} from './live-attempts.js';
import {LiveEvidence} from './live-evidence.js';
import {authorizeLive,liveRecord,liveRecordWithoutAttempt} from './live-access.js';
import {auditLive} from './live-audit.js';
import {AppError} from '../errors.js';

const prefix='.observanda/collaboration/live/';
// A lab book that cannot be opened now (its own password is locked, or it was deleted or moved) is listed as unavailable.
const unavailable=new Set(['NOT_FOUND','PROJECT_DELETED','PROJECT_MOVED','ACCESS_LOCKED','ACCESS_DENIED','ACCESS_WAIT','AUTH','DEVICE_UNKNOWN','LAB_BOOK_DELETED']);
// The workspace keeps the host, its certificate, cards, organizations and grants; each shared lab book keeps its
// records and their live data (receipts, comments, activity, document states). `forward(namespaceId,consume)` opens a
// lab book with the session that started hosting.
export class LiveResearch{
 constructor(workspace,{forward=null}={}){this.workspace=workspace;this.forward=forward;this.access=new ContentAccess(workspace);this.presence=new Map();this.places=new Map();}
 store(namespaceId,consume){if(!this.forward)throw new AppError('COLLABORATION_SCOPE');return this.forward(namespaceId,consume);}
 // The granted lab book holding a record, found by member lookup and remembered; liveRecord checks it again.
 async locate(identity,scope,{recordId,notebookId}={}){
  const access=await this.authorized(identity,scope);
  if(notebookId!==undefined){valid(uuid(notebookId));const book=access.books.find(b=>b.labBookId===notebookId);valid(book,'COLLABORATION_DENIED');return book;}
  valid(uuid(recordId));const known=this.places.get(recordId);if(known&&access.books.some(b=>b.namespaceId===known.namespaceId))return known;
  for(const book of access.books){
   let found=false;try{found=await this.store(book.namespaceId,lab=>lab.catalogue(async store=>!!await store.member(await store.snapshot(),recordId)));}catch(error){if(!unavailable.has(error.code))throw error;}
   if(found){if(this.places.size>=10000)this.places.clear();this.places.set(recordId,book);return book;}
  }
  throw new AppError('COLLABORATION_DENIED');
 }
 // Content is read and written in the lab book's own transaction. Its lock is taken first and the workspace's second,
 // the order every lab book operation uses (a lab book lock is never taken after the workspace lock), and the grant is
 // checked while both are held, so a revocation waits for the operation or the operation sees it. `after(result,lab)`
 // runs with the lab book still open but no lock held (sending a file).
 within(book,identity,scope,{write=false}={},operation,after=null){
  return this.store(book.namespaceId,async lab=>{
   const result=await organizationTransaction(lab,()=>lab.catalogue(store=>this.granted(identity,scope,write,async access=>{
    valid(access.books.some(b=>b.namespaceId===book.namespaceId&&b.labBookId===book.labBookId),'COLLABORATION_DENIED');
    return operation(store,access,lab,{...scope,workspaceId:(await store.snapshot()).metadata.id});
   })));
   return after?after(result,lab):result;
  });
 }
 // Holds the workspace's organization transaction (and so its grants) while `consume` runs in the caller's lab book.
 async granted(identity,scope,write,consume){
  let admit,release,result;const admitted=new Promise((resolve,reject)=>{admit={resolve,reject};}),done=new Promise(resolve=>{release=resolve;});
  const held=organizationTransaction(this.workspace,()=>this.workspace.catalogue(async()=>{try{admit.resolve(await this.authorized(identity,scope,{write}));}catch(error){admit.reject(error);return;}await done;}));
  held.catch(error=>admit.reject(error));
  try{result=await consume(await admitted);}catch(error){release();await held.catch(()=>{});throw error;}
  release();await held;return result;
 }
 async authorized(identity,scope,{write=false}={}){
  return authorizeLive(this.workspace,identity,scope,{write});
 }
 async record(store,access,id){
  return liveRecord(store,access,id);
 }
 async audit(lab,access,recordId,operation,detail){
  return auditLive(lab,access,recordId,operation,detail);
 }
 figure(identity,scope,data,options={}){return liveFigure(this,identity,scope,data,options);}
 async dispatch(identity,scope,operation,data={}){
  if(operation==='figure')return this.figure(identity,scope,data);
  valid([...livePreparationOperations,'list','read','details','document','steps','fields','comments','comment','activity','evidence','evidence-read','evidence-page','evidence-uploads','evidence-upload','evidence-start','evidence-chunk','evidence-finish','creation','creationFields','creationChoices','create','link-targets','link-read','link-write','links','attempt','attempt-pin','attempt-read','attempt-page','attempt-append'].includes(operation));
  const write=['preparation-rebase','preparation-change','preparation-save','preparation-remove','steps','fields','comment','creation','creationFields','creationChoices','create','link-write','attempt-pin','attempt-append','evidence-start','evidence-chunk','evidence-finish'].includes(operation);
  if(operation==='list')return this.list(identity,scope,data);
  // Authorization and the actual access/mutation share a transaction, including
  // grants, current team membership and records moved out of the shared scope.
  const creating=['creation','creationFields','creationChoices','create'].includes(operation),book=await this.locate(identity,scope,creating?{notebookId:data.notebookId}:{recordId:data.recordId});
  const execute=()=>this.within(book,identity,scope,{write},async(store,access,lab,local)=>{
   const audit=(...args)=>this.audit(lab,...args);
   if(creating){
    const creation=new LiveRecordCreation(lab);
    if(operation==='creation')return creation.options(store,access,data.notebookId,data);
    if(operation==='creationFields'||operation==='creationChoices')return creation.window(store,access,data,{choices:operation==='creationChoices'});
    return creation.create(store,access,local,data,audit);
   }
   // The room names its workspace; the lab book's own values and drafts are kept under the lab book's store.
   if(livePreparationOperations.includes(operation))return new LivePreparations(lab,this.record.bind(this)).dispatch(store,access,local,operation,data.workspaceId===scope.workspaceId?{...data,workspaceId:local.workspaceId}:data,audit);
   if(operation==='attempt-append'&&['event','assessment'].includes(data.kind))return new LivePreparations(lab,this.record.bind(this)).append(store,access,local,data,audit);
   valid(data.pagedAttempt===undefined||data.pagedAttempt===true&&['read','document','steps','comments'].includes(operation));
   const partial=data.pagedAttempt===true?await liveRecordWithoutAttempt(store,access,data.recordId):null,record=partial?.record??await this.record(store,access,data.recordId),revision=partial?.revision??recordRevision(record);
   if(operation.startsWith('evidence-'))return new LiveEvidence(lab,{authority:this.workspace}).dispatch(store,identity,access,scope,record,operation,data);
   const relationships=new LiveRelationships(lab,this.record.bind(this));
   if(operation==='links')return {relations:record.relations,revision,role:access.grant.role};
   if(operation==='link-targets')return relationships.targets(store,access,data);
   if(operation==='link-read')return relationships.linked(store,access,record,data.linkId);
   if(operation==='link-write')return relationships.write(store,access,local,record,data,audit);
   const attempts=new LiveAttempts(lab,this.record.bind(this));
   if(operation==='attempt')return {attempt:record.attempt??null,relations:record.relations,revision,role:access.grant.role};
   if(operation==='attempt-pin')return attempts.pin(store,access,local,record,data.ref);
   if(operation==='attempt-read')return attempts.read(store,access,record,data.ref,data.trail);
   if(operation==='attempt-page')return attempts.page(store,access,record,data);
   if(operation==='attempt-append')return attempts.append(store,access,local,record,data,audit);
   // A room names its host workspace; the lab book store holding the record stays internal to the host.
   if(operation==='read')return {record,revision,role:access.grant.role,workspaceId:scope.workspaceId,...(partial?{attemptRevision:partial.storageRevision}:{})};
   if(operation==='details')return {values:onlineDetails(record),revision,role:access.grant.role};
   if(operation==='document'||operation==='steps'){
    valid(operation==='steps'||data.steps===undefined);
    const result=await new LiveDocuments(lab).update(local.workspaceId,record,data,partial?{access,revision}:{});
    if(result.saved)await audit(access,record.id,'document',{field:data.field,before:revision,after:result.revision});
    const {saved,...response}=result;void saved;
    return {...response,role:access.grant.role,details:onlineDetails(record),relations:record.relations,...(partial?{attemptRevision:(await store.member(await store.snapshot(),record.id)).revision}:{attempt:record.attempt??null}),presence:await this.present(identity,scope,access,record.id,data.clientId)};
   }
   if(operation==='fields'){
    const editable=onlineDetailFieldsFor(record);
    valid(uuid(data.id)&&Array.isArray(data.changes)&&data.changes.length>0&&data.changes.length<=editable.length&&new Set(data.changes.map(c=>c.field)).size===data.changes.length&&data.changes.every(c=>exact(c,['field','before','value'])&&editable.includes(c.field)));
    const receipt=prefix+'receipts/'+access.principalId+'/'+data.id+'.json',hash=identityHash(data),raw=await lab.readMetadata(receipt,2048);
    if(raw){const prior=JSON.parse(raw);valid(prior.hash===hash,'CONFLICT');return prior;}
    const next=structuredClone(record);
    for(const change of data.changes){valid(identityHash(onlineDetailValue(record,change.field))===identityHash(change.before),'RECORD_CHANGED');setOnlineDetail(next,change.field,change.value);}
    next.updatedAt=new Date().toISOString();
    await new ResearchRecords(lab,new MediaStore(lab)).saveLocked({workspaceId:local.workspaceId,changes:[{id:record.id,expectedRevision:revision,record:next}]},{receipt:true});
    const response={hash,revision:recordRevision(next)};await lab.writeMetadata(receipt,JSON.stringify(response));await audit(access,record.id,'fields',{fields:data.changes.map(c=>c.field),before:revision,after:response.revision});return response;
   }
   if(operation==='activity'){
    const raw=await lab.readMetadata(prefix+'activity/'+record.id+'/index.json',1024),count=raw?JSON.parse(raw).count:0,before=data.before??count;valid(Number.isSafeInteger(before)&&before>=0&&before<=count);
    const items=[];for(let i=before-1;i>=Math.max(0,before-50);i--)items.push(JSON.parse(await lab.readMetadata(prefix+'activity/'+record.id+'/'+i+'.json',8192)));
    return {items,before:Math.max(0,before-50)||null};
   }
   if(operation==='comments'||operation==='comment'){
    const file=prefix+'comments/'+record.id+'/index.json',raw=await lab.readMetadata(file,1024);let count=raw?JSON.parse(raw).count:0;
    if(operation==='comment'){
     valid(uuid(data.id)&&typeof data.text==='string'&&data.text.trim().length>0&&data.text.length<=10000);
     const receipt=prefix+'comments/'+record.id+'/ids/'+data.id+'.json',existing=await lab.readMetadata(receipt,32768);
     if(existing){const prior=JSON.parse(existing);valid(prior.principalId===access.principalId&&prior.text===data.text,'CONFLICT');return prior;}
     const comment={id:data.id,text:data.text,at:new Date().toISOString(),principalId:access.principalId,name:access.name,recordRevision:revision,index:count};
     await lab.writeMetadata(receipt,JSON.stringify(comment));await lab.writeMetadata(prefix+'comments/'+record.id+'/'+count+'.json',JSON.stringify(comment));await lab.writeMetadata(file,JSON.stringify({count:++count}));return comment;
    }
    const before=data.before??count;valid(Number.isSafeInteger(before)&&before>=0&&before<=count);const start=Math.max(0,before-50),items=[];
    for(let i=start;i<before;i++)items.push(JSON.parse(await lab.readMetadata(prefix+'comments/'+record.id+'/'+i+'.json',32768)));
    return {items,before:start||null,count};
   }
   const materials=new ResearchMaterials(lab),items=[];await materials.index.ensureLocked();
   const page=await materials.index.page({recordId:record.id,cursor:data.cursor??null,limit:20});
   for(const head of page.items){valid(head?.recordId===record.id,'MATERIAL_MISSING');const doc=await materials.read(head);items.push({id:head.id,kind:head.kind,title:head.title,revision:head.revision,...(head.kind==='artifact'?{name:doc.content.name,size:doc.content.size,sha256:doc.content.sha256,sourcePath:doc.content.sourcePath??null,sourcePurpose:doc.content.sourcePurpose??null,provenance:doc.content.provenance??''}:{})});}
   return {items,next:page.next};
  });
  const feedFields=operation==='fields'&&Array.isArray(data.changes)?data.changes.map(change=>change?.field):
   operation==='steps'&&Array.isArray(data.steps)?[data.field==='body'?'body':'sections']:
   operation==='attempt-append'||operation==='preparation-save'||operation==='preparation-remove'?['attempt']:
   operation==='link-write'?['relations']:null;
  if(feedFields?.length){
   // Check current record membership before fencing any copied content. The
   // actual write independently rechecks the grant in its own transaction.
   // The publication fence is held on the lab book that holds the record.
   await this.authorized(identity,scope,{write:true});const {PublicationConversion}=await import('../publication-conversion.js');
   const route=feedFields.length===1&&feedFields[0]==='tags'?'/api/research/records/tags':'/internal/publication/live-fields';
   return this.store(book.namespaceId,async lab=>{
    await lab.catalogue(async store=>{const row=await store.member(await store.snapshot(),data.recordId);valid(row&&row.notebookId===book.labBookId,'COLLABORATION_DENIED');});
    return new PublicationConversion(this.workspace).mutate(lab,{route,data:{workspaceId:book.namespaceId,recordId:data.recordId,fields:feedFields,sectionId:operation==='steps'&&data.field?.startsWith('section:')?data.field.slice(8):null}},execute);
   });
  }
  return execute();
 }
 // The rooms list merges the granted lab books, each read in its own store; one that cannot be opened is reported.
 async list(identity,scope,data){
  const access=await this.authorized(identity,scope);
  valid(data.after===undefined||data.after===null||uuid(data.after));valid(data.notebookId===undefined||access.notebookIds.includes(data.notebookId),'COLLABORATION_DENIED');
  const records=[],notebooks=[],missing=[];
  for(const book of access.books){
   if(data.notebookId&&book.labBookId!==data.notebookId)continue;
   try{await this.store(book.namespaceId,lab=>lab.catalogue(async store=>{
    const snapshot=await store.snapshot(),rows=[];notebooks.push(...snapshot.metadata.notebooks.filter(n=>n.id===book.labBookId).map(({id,title})=>({id,title})));
    for await(const row of store.members(snapshot,{notebookIds:new Set([book.labBookId])}))if(!data.after||row.id>data.after){rows.push(row);rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);if(rows.length>101)rows.pop();}
    for(const row of rows){const history=store.historyIndex(row.id),found=await history.lookup(await history.head(),'version',row.revision),display=await history.display(found.item);records.push({id:row.id,notebookId:row.notebookId,title:display.title,status:display.status,revision:display.revision});}
   }));}catch(error){if(!unavailable.has(error.code))throw error;missing.push(book.labBookId);}
  }
  records.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);const page=records.slice(0,100);
  return {role:access.grant.role,notebooks,unavailable:missing,records:page,next:records.length>100?page.at(-1).id:null};
 }
 async present(identity,scope,access,recordId,clientId){
  valid(uuid(clientId));const now=Date.now();for(const [key,item] of this.presence)if(item.at<now-15000)this.presence.delete(key);
  const key=identity.id+':'+clientId;valid(this.presence.has(key)||this.presence.size<256,'LIMIT');this.presence.set(key,{identity,scope,recordId,name:access.name,at:now});
  const names=new Set();for(const [key,item] of this.presence)if(item.recordId===recordId){try{const current=await this.authorized(item.identity,item.scope);if(current.notebookIds.some(id=>access.notebookIds.includes(id)))names.add(item.name);}catch{this.presence.delete(key);}}
  return [...names];
 }
 // `serve(file)` sends the file with its lab book still open, after the transaction.
 async file(identity,scope,{recordId,kind,id,linkId,revision,artifactRevision,attemptRef,attemptTrail,evidenceRef,evidenceTrail},serve=value=>value){
  return this.within(await this.locate(identity,scope,{recordId}),identity,scope,{},async(store,access,lab)=>{
   let record=await this.record(store,access,recordId);valid(uuid(id));
   if(attemptRef!==undefined||evidenceRef!==undefined){
    valid(linkId===undefined&&!(attemptRef!==undefined&&evidenceRef!==undefined));const retained=attemptRef!==undefined?await new LiveAttempts(lab,this.record.bind(this)).read(store,access,record,attemptRef,attemptTrail):await new LiveEvidence(lab,{authority:this.workspace}).read(store,access,record,evidenceRef,evidenceTrail);
    if(kind==='artifact'){valid(retained.reference.kind==='artifact'&&retained.reference.id===id,'COLLABORATION_DENIED');const {doc,content}=await new ResearchMaterials(lab).artifact(retained.reference);return {content,name:doc.content.name,mime:'application/octet-stream'};}
    valid(kind==='media'&&retained.record,'COLLABORATION_DENIED');record=retained.record;
   }
   if(linkId!==undefined){valid(kind==='media');const linked=await new LiveRelationships(lab,this.record.bind(this)).linked(store,access,record,linkId);valid(linked.revision===revision,'RECORD_CHANGED');record=linked.record;}
   if(kind==='media'){valid(record.attachments.some(a=>a.id===id),'COLLABORATION_DENIED');const value=await new MediaStore(lab).get(id,{streamed:true});return {content:value.bytes,name:id+'.'+value.extension,mime:value.mime};}
   valid(kind==='artifact');const materials=new ResearchMaterials(lab),head=await materials.current(id);valid(head?.recordId===recordId&&head.kind==='artifact','COLLABORATION_DENIED');const {doc,content}=await materials.artifact({...head,revision:artifactRevision??head.revision});valid(doc.recordId===recordId,'COLLABORATION_DENIED');return {content,name:doc.content.name,mime:'application/octet-stream'};
  },serve);
 }
}
