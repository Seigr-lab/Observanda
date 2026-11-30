import {configurationBootstrap,matchingSharedStructure} from './configuration-transfer.js';
import {AppError} from '../errors.js';
import {uuid} from '../modules/validation.js';
import {researchId} from '../web/research-reference.js';
import {LabBookCreation} from '../lab-book-creation.js';
import {LabBookRegistry} from '../lab-book-registry.js';
import {LabBookRenames} from '../lab-book-rename.js';
import {LabBookStorage} from '../lab-book-storage.js';
import {readAccess,verifyAccess} from '../access.js';
import {clearVault} from '../encryption.js';
import {ExchangeIdentity,exchangeContact} from './exchange-identity.js';
import {ExchangeParts} from './exchange-parts.js';
import {readExchange,writeExchange,exchangeDeclaration} from './exchange-stream.js';
import {ContentAccess} from './content-access.js';
import {requireAdministrator} from './organization-policy.js';
import {sharedMetadata,selectedMetadata,sharedBookMetadata,validateSelection,bookParts} from './selection.js';
import {collectLabBooks,packageSelection,populateSharedLabBook} from './research-package.js';
import {identityHash} from './identity.js';
import {retainWorkingBase,readRoute,readRoutes,writeRoute,readWorking,appliedPath,requireSharedLabBooks,sharedBookCommandId} from './working-copy.js';
import {withStagingAuthority,withStagingCapacity,recoverStaging} from '../staging-reservations.js';
import {declaredStagingBytes,STAGING_FREE_BYTES} from '../staging-reservation-model.js';
import {onVaultRetire} from '../vault-lifecycle.js';

const valid=(condition,code='COLLABORATION_DENIED')=>{if(!condition)throw new AppError(code);};
class RepeatedExchange extends Error{constructor(summary){super('Previously received exchange');this.summary=summary;}}
// A lab book deleted since the grant was saved is left out of the next copy.
const gone=new Set(['LAB_BOOK_DELETED','PROJECT_DELETED','NOT_FOUND']);
const sameBooks=(a,b)=>identityHash(a.map(({labBookId,namespaceId})=>({labBookId,namespaceId})))===identityHash(b.map(({labBookId,namespaceId})=>({labBookId,namespaceId})));
// A shared lab book's structure is the owner's: its record types and settings are compared as its own store holds
// them; its title stays the member's.
export async function sameSharedBook(store,current,selection,labBookId){
 return matchingSharedStructure(store,selectedMetadata(current,[labBookId]),selectedMetadata(sharedBookMetadata(current,selection,labBookId),[labBookId]));
}

// The workspace keeps organizations, grants, editions, staging, routes and receipts; lab books keep their research.
// `forward(namespaceId,consume)` opens a lab book or project store of this workspace, `project(projectId,consume)` a
// project's store, and `register(projectId,entry)` lists a new lab book in the workspace's directory.
export class ResearchExchange{
 constructor(workspace,device,{forward=null,project=null,register=null}={}){this.workspace=workspace;this.device=device;this.identity=new ExchangeIdentity(device);this.access=new ContentAccess(workspace);this.forward=forward;this.project=project;this.register=register;}
 async contact(){return this.identity.contact();}
 store(namespaceId,consume){if(!this.forward)throw new AppError('COLLABORATION_SCOPE');return this.forward(namespaceId,consume);}
 route(grantId){return readRoute(this.workspace,grantId);}
 routes(){return readRoutes(this.workspace);}
 async prepareOffer({grantId,contact}){
  valid(uuid(grantId),'INVALID');exchangeContact(contact);
  // Lab books are read before the workspace lock is taken: a lab book's lock may come before the workspace's, never
  // after. The edition and the prepared file are claimed under the workspace lock.
  const parts=new ExchangeParts(this.workspace,undefined,{write:operation=>this.workspace.withLock(operation)});
  try{
   const authority=await this.access.organizations.load(),actor=this.access.organizations.principal(authority,await this.identity.signer.public()),principalId=this.access.organizations.principal(authority,contact.identity);
   const grant=(await this.access.load()).grants.find(g=>g.id===grantId);valid(grant);requireAdministrator(authority,grant.organizationId,actor);
   const {books}=await this.access.authorize({organizationId:grant.organizationId,principalId,grantId});parts.reserveFirst();
   const collected=await withStagingCapacity(this.workspace,()=>collectLabBooks(books,parts,(id,consume)=>this.store(id,consume),{skip:error=>gone.has(error.code)}));valid(collected.length,'COLLABORATION_SCOPE');
   return await this.workspace.withLock(async()=>{
    const current=(await this.access.load()).grants.find(g=>g.id===grantId);valid(current?.active&&current.generation===grant.generation,'CONFLICT');
    const {metadata}=await this.workspace.outline(),editionFile='.observanda/collaboration/editions/'+grant.id+'.json',editionRaw=await this.workspace.readMetadata(editionFile,1024),edition=editionRaw?JSON.parse(editionRaw).edition+1:1;valid(Number.isSafeInteger(edition)&&edition>=1,'COLLABORATION_DAMAGED');
    const selection=validateSelection({version:3,kind:'offer',id:parts.id,baseId:null,edition,createdAt:new Date().toISOString(),grant:{id:grant.id,generation:grant.generation,organizationId:grant.organizationId,principalId,role:grant.role},owner:await this.contact(),recipient:contact,metadata:sharedMetadata(metadata,collected.map(c=>c.metadata)),books:collected.map(c=>c.book)});
    await parts.addFirst({kind:'description',name:'selection',content:JSON.stringify(selection)},{write:operation=>operation()});
    await parts.finish({direction:'outgoing',selectionHash:identityHash(selection)},{write:operation=>operation()});
    await this.workspace.writeMetadata(editionFile,JSON.stringify({edition}));
    return this.summary(parts,selection);
   });
  }catch(error){await parts.discardUncommitted();throw error;}
 }
 summary(parts,selection){return {id:parts.id,kind:selection.kind,createdAt:selection.createdAt,role:selection.grant.role,notebooks:selection.metadata.notebooks.map(({id,title})=>({id,title})),bytes:parts.bytes,parts:parts.count};}
 async currentGrant(selection,{write=false}={}){
  const authority=await this.access.organizations.load(),principalId=this.access.organizations.principal(authority,selection.recipient.identity);valid(principalId===selection.grant.principalId);
  const result=await this.access.authorize({organizationId:selection.grant.organizationId,principalId,grantId:selection.grant.id,generation:selection.grant.generation,write});
  valid(selection.books.every(b=>result.books.some(r=>r.namespaceId===b.namespaceId&&r.labBookId===b.labBookId)));return result;
 }
 async outgoing(id){
  const parts=new ExchangeParts(this.workspace,id),head=await parts.open(),selection=await packageSelection(parts);valid(head.direction==='outgoing');
  if(selection.kind==='offer')await this.currentGrant(selection);
  else{const route=await this.route(selection.grant.id);valid(route&&route.selection.id===selection.baseId&&route.selection.grant.role==='editor');}
  const recipient=selection.kind==='offer'?selection.recipient:selection.owner;
  const declaration=await exchangeDeclaration(parts.items(),selection);
  return writeExchange(this.identity,recipient,parts.entries(),{id:selection.id,declaration});
 }
 async receive(source,{signal,check=async()=>{}}={}){
  if(typeof check!=='function')throw new AppError('INVALID');await check();const workspace=this.workspace;if(!workspace.vault?.key)throw new AppError('ACCESS_LOCKED');const controller=new AbortController();signal=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  let drained;const done=new Promise(resolve=>{drained=resolve;}),retire=onVaultRetire(workspace.vault,()=>{controller.abort(new AppError('ACCESS_LOCKED'));return done;});
  try{return await withStagingAuthority(workspace,async authority=>{
   let claim,admitted,sender;const parts=new ExchangeParts(workspace,undefined,{capacity:async options=>{await check();if(!claim)throw new AppError('COLLABORATION_PACKAGE');return claim.capacity(options);},write:operation=>workspace.withLock(async()=>{await check();await claim.check();await this.authorizeIncoming(admitted,sender);return operation();})});
   try{
    const result=await readExchange(this.identity,source,(info,content,options)=>parts.receive(info,content,{...options,reserveBytes:STAGING_FREE_BYTES}),{signal,requireDeclaration:true,authorizeDeclaration:async declaration=>{
     admitted=validateSelection(declaration.declaration.selection);sender=declaration.sender;valid(admitted.id===declaration.id,'COLLABORATION_PACKAGE');await workspace.withLock(async()=>{await check();return this.authorizeIncoming(admitted,sender);});await recoverStaging(workspace,{signal});
     await workspace.withLock(async()=>{await check();await this.authorizeIncoming(admitted,sender);claim=await authority.reserve({id:parts.id,principalId:admitted.grant.principalId,ownerId:(await workspace.outline()).metadata.id,grantGeneration:admitted.grant.generation,entries:declaration.declaration.entries,expectedBytes:declaredStagingBytes(declaration.declaration.bytes,declaration.declaration.entries),expiresAt:declaration.expiresAt});});
    }}),selection=await packageSelection(parts);valid(selection.id===result.id,'COLLABORATION_PACKAGE');await check();await claim.preparing();
    const summary=await workspace.withLock(async()=>{
     await check();await claim.check();await this.authorizeIncoming(selection,result.sender);
     // Complete stream attestation and current authority precede publication.
     // The claim remains live until this database transaction has committed.
     const receiptPath='.observanda/collaboration/received/'+selection.id+'.json',raw=await workspace.readMetadata(receiptPath,8192),receipt={id:parts.id,sender:result.sender.id,selectionHash:identityHash(selection),manifestHash:result.attestation.value.manifestHash};
     if(raw){const previous=JSON.parse(raw);valid(previous.sender===receipt.sender&&previous.selectionHash===receipt.selectionHash&&previous.manifestHash===receipt.manifestHash,'COLLABORATION_PACKAGE');const retained=new ExchangeParts(workspace,previous.id);await retained.open();throw new RepeatedExchange(this.summary(retained,selection));}
     await check();await parts.finish({direction:'incoming',selectionHash:receipt.selectionHash,sender:result.sender.id,signatureHash:result.signatureHash,attestation:result.attestation},{write:operation=>operation()});await workspace.writeMetadata(receiptPath,JSON.stringify(receipt));await check();return this.summary(parts,selection);
    });await claim.committed();await recoverStaging(workspace,{id:parts.id,signal});await check();return summary;
   }catch(error){
    await claim?.close();if(workspace.vault?.key)await recoverStaging(workspace,{id:parts.id});
    if(error instanceof RepeatedExchange){await check();return {...error.summary,replayed:true};}throw error;
   }finally{await claim?.close();}
  },{signal});}finally{retire();drained();}
 }
 async authorizeIncoming(selection,sender){
   const local=(await this.identity.signer.public()).id;
   if(selection.kind==='offer'){
    valid(selection.recipient.identity.id===local&&selection.owner.identity.id===sender.id);
    let enrolled=false;
    for await(const file of this.workspace.metadataNames('.observanda/organizations/enrollments')){
     const e=JSON.parse(await this.workspace.readMetadata('.observanda/organizations/enrollments/'+file,20000));
     if(e.acceptedAt&&e.authorityFingerprint===sender.id&&e.authorityId===selection.metadata.id&&e.organizationId===selection.grant.organizationId&&e.recipient===local&&e.principalId===selection.grant.principalId)enrolled=true;
    }
    // Subsequent editions can also arrive in an existing working copy.
    const route=await this.route(selection.grant.id);if(route&&route.selection.owner.identity.id===sender.id&&route.selection.grant.principalId===selection.grant.principalId&&route.selection.metadata.id===selection.metadata.id)enrolled=true;
    valid(enrolled);
   }else{
    valid(selection.owner.identity.id===local&&selection.recipient.identity.id===sender.id);
    const base=new ExchangeParts(this.workspace,selection.baseId);await base.open();const offered=await packageSelection(base);
    valid(offered.kind==='offer'&&offered.edition===selection.edition&&identityHash(offered.grant)===identityHash(selection.grant)&&identityHash(offered.recipient)===identityHash(selection.recipient)&&identityHash(offered.owner)===identityHash(selection.owner)&&identityHash(offered.metadata)===identityHash(selection.metadata)&&sameBooks(offered.books,selection.books));
    await this.currentGrant(offered,{write:true});
   }
 }
 // The member's copy is one lab book per shared lab book, in a project the member chose, keeping the owner's lab
 // book and record identities. Each lab book is filled in its first transaction and keeps its own base; the
 // workspace's route, written last, names them. Repeating the copy resumes the lab books already created.
 async acceptCopy(id,{projectId}){
  const parts=new ExchangeParts(this.workspace,id),head=await parts.open(),selection=await packageSelection(parts);valid(head.direction==='incoming'&&selection.kind==='offer');
  valid(selection.recipient.identity.id===(await this.identity.signer.public()).id);valid(researchId(projectId)&&this.project&&this.register,'INVALID');
  const existing=await this.route(selection.grant.id);valid(!existing||existing.selection.id===selection.id&&existing.projectId===projectId,'EXISTS');
  for(const book of selection.books)await this.createBook(projectId,parts,selection,book);
  await this.workspace.withLock(()=>writeRoute(this.workspace,{version:1,projectId,books:selection.books.map(({labBookId,namespaceId})=>({labBookId,namespaceId})),selection,receivedAt:new Date().toISOString()}));
  return {projectId,notebooks:selection.metadata.notebooks.map(({id,title})=>({id,title}))};
 }
 // Creates one shared lab book in the project, or resumes its creation. `records` limits it to the chosen records;
 // `applied` marks the review that added it.
 async createBook(projectId,parts,selection,book,{records=null,applied=null}={}){
  const notebook=selection.metadata.notebooks.find(n=>n.id===book.labBookId),only=bookParts(selection,book.labBookId),shell={...configurationBootstrap({projects:[],notebooks:[notebook]}).notebooks[0],projectId};
  return this.project(projectId,project=>new LabBookCreation(project,this.device,{publish:entry=>this.register(projectId,entry)}).create({id:sharedBookCommandId(selection.id,book.labBookId,projectId),username:'',password:'',book:shell},{populate:{id:'shared-lab-book-v1:'+selection.id,namespaceId:book.namespaceId,run:async store=>{
   await populateSharedLabBook(store,parts,book.labBookId,{records});await retainWorkingBase(store,parts,selection,{only});
   if(applied){await requireSharedLabBooks(store);await store.writeMetadata(appliedPath(selection.id),JSON.stringify(applied));}
  }}}));
 }
 // Renames a shared lab book's folder and title in the member's project as the app renames lab books. A copy created
 // without a password is opened with the device; a lab book the member has since protected, or a name already used in
 // the project, keeps its own title.
 async renameBook(projectId,selection,book,name){
  return this.project(projectId,async project=>{
   const entry=await new LabBookRegistry(project).locate(book.labBookId);if(entry.namespaceId!==book.namespaceId)throw new AppError('COLLABORATION_SCOPE');
   const vault=await verifyAccess(await readAccess(entry.root),'','',{deviceStore:this.device}).catch(error=>{if(['ACCESS_DENIED','ACCESS_LOCKED','AUTH'].includes(error.code))return null;throw error;});if(!vault)return;
   try{await new LabBookRenames(project).run(new LabBookStorage(entry.root,book.labBookId,vault),{id:sharedBookCommandId('rename',selection.id,book.labBookId),name,expectedName:entry.directory});}
   catch(error){if(!['EXISTS','FOLDER_NAME','STORAGE_NAME'].includes(error.code))throw error;}
   finally{await clearVault(vault);}
  });
 }
 // The member's returned changes: each shared lab book is read in its own store, checked against the base it keeps.
 async prepareChanges({grantId}){
  const route=await this.route(grantId);valid(route&&route.selection.grant.role==='editor');valid(route.selection.recipient.identity.id===(await this.identity.signer.public()).id);
  const parts=new ExchangeParts(this.workspace,undefined,{write:operation=>this.workspace.withLock(operation)});
  try{
   parts.reserveFirst();
   // The owner controls structure and publishing. Changed research uses the
   // original shared structure, making changed lab book settings a review error.
   const collected=await withStagingCapacity(this.workspace,()=>collectLabBooks(route.selection.books,parts,(id,consume)=>this.store(id,consume),{check:async(store,current,book)=>{
    valid((await readWorking(store))?.selection.id===route.selection.id,'STALE');valid(current.id===book.namespaceId&&await sameSharedBook(store,current,route.selection,book.labBookId),'COLLABORATION_STRUCTURE');
   }}));
   return await this.workspace.withLock(async()=>{
    valid((await this.route(grantId))?.selection.id===route.selection.id,'STALE');
    const selection=validateSelection({...route.selection,kind:'changes',id:parts.id,baseId:route.selection.id,createdAt:new Date().toISOString(),books:collected.map(c=>c.book)});
    await parts.addFirst({kind:'description',name:'selection',content:JSON.stringify(selection)},{write:operation=>operation()});
    await parts.finish({direction:'outgoing',selectionHash:identityHash(selection)},{write:operation=>operation()});return this.summary(parts,selection);
   });
  }catch(error){await parts.discardUncommitted();throw error;}
 }
}
