import {outsideNativeDestinations} from './native-destination.js';
import {AppError} from './errors.js';
import {digest,serialize} from './storage-format.js';
import {withRecordDocument} from './record-document.js';
import {SnapshotIndex} from './snapshot-index.js';
import {assertSnapshotOwnership} from './snapshot-ownership.js';
import {WebsiteFileStore,websiteSourceId} from './website-file-store.js';
import {sourceRecordAllowed} from './web/source-publication-permissions.js';
import {PUBLICATION_PARTS,publicationPartAllowed,figureSharingId} from './web/record-publication-privacy.js';
import {researchId} from './web/research-reference.js';
import {proseReferences} from './web/prose-model.js';
import {revisionId} from './web/revision-model.js';
import {convertPublicationRecord} from './publication-conversion-render.js';
import {recordRunMembers} from './record-run-members.js';
import {recordReferenceCandidates} from './record-reference-candidates.js';
import {listedRecordSummary,recordListsHold} from './record-lists.js';
import {RECORD_LIST_LIMIT} from './web/custom-fields.js';
import {enrichWebsiteSources} from './website-file-library.js';
import {changedFeedField,feedContentStamp} from './publication-feed-admission.js';
import {feedOwnerDeletionHooks} from './website-feed-owner.js';
import {runWebsiteUpgrade} from './website-upgrade-lease.js';
import {readFeedSource,writeLiveFeedSource,removeLiveFeedSource,releasePreviousFeedSource} from './website-feed-source.js';
import {withDeferredFeedRefresh} from './website-dynamic-feeds.js';

const channels=['website','pdf'];
// Record content saves answer the author once the research write is durable.
// Their website copies stay fenced (hidden from libraries, sites refuse to
// publish) until the rebuild below commits or a later edit recovers it.
const deferredRoutes=new Set(['/api/research/records/writing/save','/api/research/records/values/save','/api/research/records/sections','/api/research/records/figures','/api/research/records/media','/api/research/records/tags','/api/research/records/save']);
const consentKey=target=>target==='pdf'?'sharePdf':'share';
// What decides whether a record may appear in an output, read from its saved revision.
const sharing=async(doc,row,target)=>({id:row.id,notebookId:row.notebookId,status:(await doc.field(['status'])).value,[consentKey(target)]:(await doc.field([consentKey(target)])).value});
const domainFields=new Set(PUBLICATION_PARTS);
const collectionAllowed=(value,target,collection)=>target==='pdf'?value===true:collection==='sections'?value!==false:value===true;
const identity=(metadata,recordId,notebookId,target)=>{const book=metadata.notebooks.find(item=>item.id===notebookId);return book?{workspaceId:metadata.id,projectId:book.projectId,notebookId,recordId,target}:null;};
function libraryContext(metadata,provenance){
 const book=metadata.notebooks.find(b=>b.id===provenance.notebookId&&b.projectId===provenance.projectId);
 if(metadata.id!==provenance.workspaceId||!book||book.share===false)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
 const title=value=>typeof value==='string'?value.trim().slice(0,300)||null:null;
 return {projectTitle:title(metadata.projects?.find(p=>p.id===book.projectId)?.title),notebookTitle:title(book.title)};
}

// Never enumerate a research owner while opening a website. Only an explicit
// research save can reach this adapter. Ordinary edits to copied writing do
// not change the copy. Deleting its original is not a publication withdrawal.
function commandTargets(route,data){
 if(!data||typeof data!=='object')return null;
 const records=new Map(),books=new Set(),removed=new Set();let liveOnly=false,liveFields,selectedId;
 const add=(id,notebook=null)=>{if(researchId(id))records.set(id,notebook);};
 switch(route){
 case '/api/research/records/tags':add(data.recordId);break;
 case '/internal/publication/live-fields':
  if(!Array.isArray(data.fields))return null;
  if(data.fields.includes('status')){add(data.recordId);break;}
  liveOnly=!data.fields.includes('tags');liveFields=[...new Set(data.fields.map(changedFeedField).filter(Boolean))];
  if(liveOnly&&!liveFields.length)return null;selectedId=data.sectionId;add(data.recordId);break;
 case '/api/research/records/remove':add(data.recordId);removed.add(data.recordId);liveOnly=true;break;
 case '/api/research/records/values/save':{
  // Progress decides with the website and PDF choices: a draft is in neither.
  if(!['share','sharePdf','publication','status'].includes(data.field)&&!figureSharingId(data.field)&&!(typeof data.field==='string'&&data.field.startsWith('media:'))){
   const field=changedFeedField(data.field);if(!field)return null;liveOnly=true;liveFields=[field];if(field==='figures')selectedId=data.field.slice(7);
  }
  add(data.recordId);break;
 }
 case '/api/research/records/writing/save':if(!data.value)return null;
  liveOnly=!data.sectionId||!['share','sharePdf'].some(key=>Object.hasOwn(data.value,key));liveFields=[data.sectionId?'sections':'body'];selectedId=data.sectionId;add(data.recordId);break;
 case '/api/research/records/sections':liveOnly=data.action==='move';liveFields=['sections'];add(data.recordId);break;
 case '/api/research/records/figures':liveOnly=true;liveFields=['figures','results'];add(data.recordId);break;
 case '/api/research/records/preparation/save':liveOnly=true;liveFields=['attempt'];add(data.recordId);break;
 case '/api/research/records/media':add(data.recordId);break;
 case '/api/research/records/history/restore':add(data.recordId);break;
 case '/api/research/records/save':
  for(const change of data.changes??[])add(change?.id,change?.record?.notebookId);
  for(const change of data.removed??[]){add(change?.id);removed.add(change?.id);}break;
 case '/api/workspace/structure':{
  const {kind,value}=data.change??{};
  if(kind==='notebook'&&researchId(value?.id))books.add(value.id);break;
 }
 default:return null;
 }
 return records.size||books.size?{records,books,liveOnly,liveFields,selectedId,removed}:null;
}

async function visibleParts(document,field,target){
 const keys=[];for await(const item of document.items([field])){
  const flag=(await document.tree.selected(item.value,[consentKey(target)])).value;
  if(collectionAllowed(flag,target,field))keys.push((await document.tree.selected(item.value,['id'])).value);
 }return keys.sort();
}
async function status(metadata,row,document,target,options={}){
 const {tagsOnly=false,trackLive=false,liveOnly=false}=options;
 const record=await sharing(document,row,target);
 const provenance=identity(metadata,row.id,record.notebookId,target);if(!provenance)throw new AppError('CATALOGUE_DAMAGED');
 const visible=sourceRecordAllowed(record,metadata,target);let permissions=null,tagsRevision=null,liveSignature=null;
 if(visible&&tagsOnly){
  if((await document.field(['publication',target,'tags'])).value!==false)tagsRevision=await document.reference(['tags']);
  permissions={tags:!!tagsRevision};
 }else if(visible){
  const publication=(await document.field(['publication'])).value;
  if(!liveOnly&&publicationPartAllowed({publication},'tags',target))tagsRevision=await document.reference(['tags']);
  if(trackLive&&target==='website')liveSignature=await feedContentStamp(document,publication,options);
  permissions={parts:PUBLICATION_PARTS.filter(key=>publicationPartAllowed({publication},key,target))};
  if(!liveOnly){permissions.sections=await visibleParts(document,'sections',target);permissions.attachments=await visibleParts(document,'attachments',target);}
  if(permissions.parts.includes('figures')&&publication?.[target]?.hiddenFigures?.length)permissions.hiddenFigures=[...publication[target].hiddenFigures].sort();
 }
 return {provenance,sourceId:websiteSourceId(provenance),visible,signature:digest(serialize(permissions)),revision:row.revision,tagsRevision,liveSignature};
}

async function states(storage,targets,workspaceId,selectedChannels=channels){
 return storage.catalogue(async store=>{
  const snapshotId=await store.head(),snapshot=await store.snapshot(snapshotId),metadata=snapshot.metadata;if(workspaceId&&metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
  const rows=new Map(),result=new Map();
  for(const notebookId of targets.books){
   await assertSnapshotOwnership(store,snapshot);const index=new SnapshotIndex(store);
   for await(const row of index.members(snapshot.membership,{notebookId}))rows.set(row.id,row);
  }
  for(const [id] of targets.records)if(!rows.has(id)){const row=await store.member(snapshot,id);if(row)rows.set(id,row);}
  for(const row of rows.values())await withRecordDocument(store,row.id,row.revision,async doc=>{for(const target of selectedChannels){const value=await status(metadata,row,doc,target,targets);result.set(value.sourceId,{...value,snapshotId});}});
  // A new entry or a move may introduce a second identity that also needs a
  // write fence before the research transaction can commit.
  for(const [id,notebookId] of targets.records)if(notebookId)for(const target of selectedChannels){const provenance=identity(metadata,id,notebookId,target);if(!provenance)continue;const sourceId=websiteSourceId(provenance);if(!result.has(sourceId))result.set(sourceId,{sourceId,provenance,visible:false,signature:null,revision:null});}
  return result;
 });
}

// Shared records a website copy links to, read in the copy's own snapshot. A
// link to one of them keeps its words and becomes a record link; a private or
// missing record stays unnamed. PDF output links to no other record.
const LINKED_RECORDS=200;
const shareAllowed=async(doc,row,metadata)=>sourceRecordAllowed(await sharing(doc,row,'website'),metadata,'website');
// Shared runs of a record, read from the catalogue's run index in the same
// snapshot: runs link to their record, so a copy finds them by this index. The
// first LINKED_RECORDS shared runs are the ones a website copy can list.
async function sharedRuns(store,snapshot,recordId,{signal,read}={}){
 const runs=[];
 for await(const row of recordRunMembers(store,snapshot,recordId,{signal})){
  if(runs.length>=LINKED_RECORDS)break;if(row.id===recordId)continue;
  const value=await withRecordDocument(store,row.id,row.revision,async doc=>await shareAllowed(doc,row,snapshot.metadata)?{row,record:read?await read(doc,row):null}:null);
  if(value)runs.push(value);
 }
 return runs;
}
const runsDigest=rows=>digest(serialize(rows.map(row=>row.id+'@'+row.revision).sort()));
// The digest of the shared runs a website copy of this record lists. A copy
// stores it as provenance.linkedRuns; a copy without one listed no runs.
// The records the given records belong to as runs. Their website copies list their shared runs.
async function runParents(storage,records){
 if(!records?.size)return [];
 return storage.catalogue(async store=>{
  const snapshot=await store.snapshot(),parents=[];
  for(const id of records.keys()){const row=await store.member(snapshot,id);for(const target of row?.runOf??[])parents.push(target.id);}
  return parents;
 });
}
export async function websiteLinkedRuns(store,snapshot,recordId,{signal}={}){return runsDigest((await sharedRuns(store,snapshot,recordId,{signal})).map(run=>run.row));}
export const storedLinkedRuns=provenance=>typeof provenance?.linkedRuns==='string'?provenance.linkedRuns:runsDigest([]);
// The version of how a website copy is made. A copy made by an earlier version
// is offered for update like a changed record (version 2: its runs, and an
// excerpt from the record's own text; version 3: the records that refer to it
// follow its own content; version 4: a picture shown in its own proportions
// keeps them, at up to its own size; version 5: a link field's value is a link, and fields are named
// without the editor's notes on their format; version 6: a link field's web address opens in a new tab;
// version 7: a list of records lists its shared records).
export const WEBSITE_COPY_VERSION=7;
export const currentWebsiteCopy=provenance=>(provenance?.copyVersion??1)===WEBSITE_COPY_VERSION;
async function linkedRecords(store,snapshot,record,target){
 if(target!=='website')return {linked:[],...await listedRecords(store,snapshot,record,target)};
 const ids=new Set(),add=value=>{if(value?.kind==='record'&&value.workspaceId===snapshot.metadata.id&&value.id!==record.id&&ids.size<LINKED_RECORDS)ids.add(value.id);};
 for(const value of [record.body,...(record.sections??[]).map(section=>section.body)])for(const reference of proseReferences(value))add(reference);
 for(const link of record.relations??[])add(link.target);
 const linked=[];
 for(const id of ids){
  const row=await store.member(snapshot,id);if(!row)continue;
  const value=await withRecordDocument(store,row.id,row.revision,async doc=>await shareAllowed(doc,row,snapshot.metadata)?{...await permittedOriginal(doc,'website'),revision:row.revision}:null);
  if(value)linked.push(value);
 }
 // Records that link to this one as its runs follow its own links, within the
 // same limit; a run it already links to is listed once.
 const present=new Set(linked.map(item=>item.id));
 const runs=await sharedRuns(store,snapshot,record.id,{read:async(doc,row)=>{if(linked.length<LINKED_RECORDS&&!present.has(row.id)){present.add(row.id);linked.push({...await permittedOriginal(doc,'website'),revision:row.revision});}return null;}});
 return {linked,linkedRuns:runsDigest(runs.map(run=>run.row)),...await listedRecords(store,snapshot,record,target)};
}
// The records a record's lists hold, as its copy may show them: each shared record's title and,
// when that record publishes its type's fields, its type and length; never a field it keeps
// private. A record not shared to the output is left out. The digest names the records shown at
// their revisions, so a change to any of them is seen (provenance.listedRecords).
const LIST_OWNERS=200;
async function listedRecords(store,snapshot,record,target){
 const ids=[],seen=new Set();
 for(const field of record.template?.fields??[]){
  if(field.type!=='records'||field.private===true)continue;
  for(const item of Array.isArray(record.template.values?.[field.key])?record.template.values[field.key]:[])if(item?.kind==='record'&&item.workspaceId===snapshot.metadata.id&&item.id!==record.id&&!seen.has(item.id)&&ids.length<RECORD_LIST_LIMIT){seen.add(item.id);ids.push(item.id);}
 }
 const listed=[],rows=[];
 for(const id of ids){
  const row=await store.member(snapshot,id);if(!row)continue;
  const value=await withRecordDocument(store,row.id,row.revision,async doc=>sourceRecordAllowed(await sharing(doc,row,target),snapshot.metadata,target)?listedRecordSummary(doc,{publicOnly:target}):null);
  if(value){listed.push({id,...value});rows.push(row);}
 }
 return {listed,listedRecords:runsDigest(rows)};
}
// Only a record's type and its values, as its copy may publish them: what its lists hold.
async function publishedTemplate(doc,id,target){
 const publication=(await doc.field(['publication'])).value;
 return {id,...(publicationPartAllowed({publication},'template',target)?{template:(await doc.field(['template'])).value}:{})};
}
export const storedListedRecords=provenance=>typeof provenance?.listedRecords==='string'?provenance.listedRecords:runsDigest([]);
// The records whose lists hold any of the given records, found through the reference index.
async function listOwners(storage,records){
 if(!records?.size)return [];
 return storage.catalogue(async store=>{
  const snapshot=await store.snapshot(),owners=new Set(),notebooks=snapshot.metadata.notebooks.map(book=>book.id);
  for(const id of records.keys()){
   let read=0;
   for await(const row of recordReferenceCandidates({store,snapshot,notebooks,workspaceId:snapshot.metadata.id},id)){
    if(++read>LIST_OWNERS)break;if(row.id===id||owners.has(row.id)||records.has(row.id))continue;
    if(await withRecordDocument(store,row.id,row.revision,doc=>recordListsHold(doc,id)))owners.add(row.id);
   }
  }
  return [...owners];
 });
}
async function permittedOriginal(doc,target){
 const record={},publication=(await doc.field(['publication'])).value;
 for(const key of await doc.tree.propertyNames(doc.root)){
  if(key==='publication'){record.publication=publication;continue;}
  if(key==='sections'||key==='attachments'){
   const values=[];for await(const item of doc.items([key])){const flag=(await doc.tree.selected(item.value,[consentKey(target)])).value;if(collectionAllowed(flag,target,key))values.push(await doc.tree.read(item.value));}record[key]=values;
  }else if(domainFields.has(key)&&!publicationPartAllowed({publication},key,target)){
   if(['contributors','tags','figures','relations'].includes(key))record[key]=[];else if(['body','outcome'].includes(key))record[key]='';
  }else if(key==='figures'&&publication?.[target]?.hiddenFigures?.length){
   const hidden=new Set(publication[target].hiddenFigures),figures=[];
   for await(const item of doc.items(['figures']))if(!hidden.has((await doc.tree.selected(item.value,['id'])).value))figures.push(await doc.tree.read(item.value));
   record.figures=figures;
  }else record[key]=(await doc.field([key])).value;
 }
 return record;
}

const SEED_GROUP=16;
export class PublicationConversion{
 constructor(workspace,{store=new WebsiteFileStore(workspace)}={}){this.files=store;this.rebuilds=new Set();}
 // Wait for website copies still being rebuilt after answered saves.
 async settled(){while(this.rebuilds.size)await Promise.allSettled([...this.rebuilds]);}
 deletionHooks(){return feedOwnerDeletionHooks(this.files);}
 // A physically relocated book is frozen until its journals admit the new
 // owner. Retire affected files before committing that owner's metadata. A
 // retry derives the same identities even after an interrupted withdrawal.
 async withdrawReparentedEntry(workspaceId,notebookId,recordId,projectIds,pending,possible){
  for(const projectId of projectIds)for(const target of channels){
   const provenance={workspaceId,notebookId,recordId,projectId,target},sourceId=websiteSourceId(provenance);
   if(!pending.has(sourceId)&&!possible(sourceId))continue;
   const prior=await this.files.sourceStatus(sourceId);
   if(!prior.source?.visible&&!prior.pending&&!pending.has(sourceId))continue;
   const token=await this.files.beginSourceUpdate({sourceId,target,provenance});
   await this.capture(null,{sourceId,provenance,visible:false,revision:null},token);
  }
 }
 async fenceRecordMove(storage,{workspaceId,notebookId,recordId},signal){
  const provenances=await storage.catalogue(async store=>{
   const snapshot=await store.snapshot();if(snapshot.metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
   return channels.map(target=>identity(snapshot.metadata,recordId,notebookId,target));
  });
  if(provenances.some(value=>!value))throw new AppError('CATALOGUE_DAMAGED');
  const pending=new Map();
  for(const provenance of provenances){
   const sourceId=websiteSourceId(provenance),token=await this.files.beginSourceUpdate({sourceId,target:provenance.target,provenance,signal});
   pending.set(sourceId,{token,provenance,sourceId,visible:false,revision:null});
  }
  return pending;
 }
 async settleRecordMove(storage,pending,{incoming=false,signal}={}){
  const first=pending.values().next().value.provenance;
  const current=incoming?await states(storage,{records:new Map([[first.recordId,first.notebookId]]),books:new Set()},first.workspaceId):null;
  for(const [id,state] of pending){signal?.throwIfAborted();await this.capture(storage,current?.get(id)??state,state.token);}
 }
 async composition(storage,state){
  const {sourceId,provenance}=state,target=provenance.target;
  const {metadata,record,linked,linkedRuns,listed,listedRecords:listing}=await storage.catalogue(async store=>{
   const snapshot=await store.snapshot(),row=await store.member(snapshot,provenance.recordId);if(!row||row.revision!==state.revision)throw new AppError('RECORD_CHANGED');
   const record=await withRecordDocument(store,row.id,row.revision,doc=>permittedOriginal(doc,target));
   return {metadata:snapshot.metadata,record,...await linkedRecords(store,snapshot,record,target)};
  });
  const output=await convertPublicationRecord(storage,metadata,record,{target,linked,listed});if(!output.visible)throw new AppError('RECORD_CHANGED');
  return {sourceId,target,provenance:{...provenance,revision:state.revision,recordRevision:state.revision,snapshotId:state.snapshotId??null,...(target==='website'?{feedCompositionVersion:1,linkedRuns,listedRecords:listing,copyVersion:WEBSITE_COPY_VERSION}:{permissionSignature:state.signature})},pickerContext:target==='website'?libraryContext(metadata,provenance):undefined,title:record.title,...output};
 }
 // A caller may pass the composition it already made for this state.
 async capture(storage,state,token,composed){
  const {sourceId,provenance}=state,target=provenance.target;
  if(!state.visible)return this.files.putSource({sourceId,target,provenance:{...provenance,revision:state.revision,recordRevision:state.revision,snapshotId:state.snapshotId??null},title:'Private entry',visible:false},{token});
  return this.files.putSource(composed??await this.composition(storage,state),{token});
 }
 async captureLive(storage,state,token,composed){
  return this.commitLive(state.sourceId,composed??await this.composition(storage,state),token);
 }
 async commitLive(sourceId,output,token,signal){
  return this.files.scope(async()=>{
   const {source:base,pending}=await this.files.sourceStatus(sourceId);
   if(pending?.token!==token||!base?.visible||!pending.previous?.visible||pending.previous.revision!==base.revision)throw new AppError('CONFLICT');
   const {live,retired,retained}=output?await writeLiveFeedSource(this.files,base,{...output,context:output.pickerContext,signal}):await removeLiveFeedSource(this.files,base,{signal});
   const {refreshFeedSubscriptions,afterFeedRefresh}=await import('./website-dynamic-feeds.js');
   await refreshFeedSubscriptions(this.files,live,{signal});
   await afterFeedRefresh(this.files,()=>releasePreviousFeedSource(this.files,retired,retained,signal));
   await this.files.finishSourceUpdate(sourceId,'website',signal);
  },{write:true,signal});
 }
 async captureTags(storage,state,token,{refreshLive=false,liveOutput:composed}={}){
  const {provenance,sourceId,revision}=state,target=provenance.target;
  const {tags,metadata}=await storage.catalogue(async store=>{
   const snapshot=await store.snapshot(),row=await store.member(snapshot,provenance.recordId);
   if(!row||row.revision!==revision)throw new AppError('RECORD_CHANGED');
   return withRecordDocument(store,row.id,revision,async document=>{
    const admission=await status(snapshot.metadata,row,document,target,{tagsOnly:true});
    if(!admission.visible||admission.sourceId!==sourceId||!admission.tagsRevision||admission.tagsRevision!==state.tagsRevision)throw new AppError('RECORD_CHANGED');
    return {tags:(await document.field(['tags'])).value,metadata:snapshot.metadata};
   });
  });
  const liveOutput=refreshLive&&target==='website'?composed??await this.composition(storage,state):undefined;
  // Only the tags of the kept copy change, so it still lists the runs it listed.
  const previous=target==='website'?(await this.files.sourceStatus(sourceId)).pending?.previous?.provenance:undefined,kept=previous?.linkedRuns;
  return this.files.updateSourceTags(sourceId,{token,tags,liveOutput,provenance:{...provenance,revision,recordRevision:revision,snapshotId:state.snapshotId,...(typeof kept==='string'?{linkedRuns:kept}:{}),...(typeof previous?.listedRecords==='string'?{listedRecords:previous.listedRecords}:{}),...(previous?.copyVersion?{copyVersion:previous.copyVersion}:{})},pickerContext:target==='website'?libraryContext(metadata,provenance):undefined});
 }
 async reconcileFeed(store,row,metadata,snapshotId,storage,source,context,signal,{repairPermissions=false}={}){
  const sourceId=source.id;
  const observed=await this.files.scope(async()=>{
   const {pending}=await this.files.sourceStatus(sourceId);if(pending&&!pending.feedBackfill)throw new AppError('CONFLICT');
   const live=await readFeedSource(this.files,sourceId,null,{signal,pending:!!pending,includeWithdrawn:true});
   return {live,pending};
  },{signal});
  repairPermissions||=Boolean(observed.pending&&!observed.pending.liveOnly);
  const snapshot=await store.snapshot(snapshotId);
  // An unchanged record is still recomposed when the shared runs it lists changed.
  if(!repairPermissions&&!observed.pending&&observed.live.visible&&observed.live.provenance.feedCompositionVersion===1&&observed.live.provenance.recordRevision===row.revision&&currentWebsiteCopy(observed.live.provenance)&&storedLinkedRuns(observed.live.provenance)===await websiteLinkedRuns(store,snapshot,row.id,{signal}))return source;
  const captured=observed.live.provenance?.recordRevision;
  if(captured&&captured!==row.revision){
   const index=store.historyIndex(row.id),head=await index.head(),old=await index.lookup(head,'version',captured,{optional:true}),now=await index.lookup(head,'version',row.revision);
   if(!old||old.ordinal>now.ordinal)throw new AppError('RECORD_CHANGED');
  }
  const token=await this.files.scope(async()=>{
   const {source:base,pending}=await this.files.sourceStatus(sourceId);if(!base?.visible||base.revision!==source.revision||pending?.token!==observed.pending?.token)throw new AppError('CONFLICT');
   await readFeedSource(this.files,sourceId,observed.live.revision,{signal,pending:!!pending,includeWithdrawn:true});
   return this.files.beginSourceUpdate({sourceId,target:'website',provenance:source.provenance,liveOnly:!repairPermissions,feedBackfill:true,signal});
  },{write:true,signal});
  const record=await withRecordDocument(store,row.id,row.revision,doc=>permittedOriginal(doc,'website'));
  const {linked,linkedRuns,listed,listedRecords:listing}=await linkedRecords(store,snapshot,record,'website');
  const output=await convertPublicationRecord(storage,metadata,record,{signal,target:'website',linked,listed});if(!output.visible)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
  const composition={title:record.title,provenance:{...source.provenance,revision:row.revision,recordRevision:row.revision,snapshotId,feedCompositionVersion:1,linkedRuns,listedRecords:listing,copyVersion:WEBSITE_COPY_VERSION},pickerContext:context,...output};
  if(repairPermissions){
   await this.files.putSource({sourceId,target:'website',...composition,signal},{token});
   return this.files.scope(()=>this.files.source(sourceId),{signal});
  }
  await this.commitLive(sourceId,composition,token,signal);return source;
 }
 async historicalDisposition(catalogue,snapshot,pointer){
  const row=await catalogue.member(snapshot,pointer.recordId);if(!row)return 'removed';
  const book=snapshot.metadata.notebooks.find(book=>book.id===pointer.notebookId);
  if(!book||book.projectId!==pointer.projectId||book.share===false)return 'withdrawn';
  return withRecordDocument(catalogue,row.id,row.revision,async document=>{
   const record=await sharing(document,row,'website');
   return record.notebookId!==pointer.notebookId||!sourceRecordAllowed(record,snapshot.metadata)?'withdrawn':null;
  });
 }
 async withdrawHistoricalMembership(reader,namespace,pointer,signal){
  const {sourceId}=pointer;
  const reserved=await this.files.scope(async()=>{
   const {source,pending}=await this.files.sourceStatus(sourceId);
   if(!source?.visible)return null;
   if(pending&&!pending.feedBackfill)throw new AppError('CONFLICT');
   if(source.provenance.workspaceId!==namespace||source.provenance.recordId!==pointer.recordId||source.provenance.projectId!==pointer.projectId||source.provenance.notebookId!==pointer.notebookId)throw new AppError('CONFLICT');
   const token=await this.files.beginSourceUpdate({sourceId,target:'website',provenance:source.provenance,feedBackfill:true,signal});
   return {sourceId,provenance:source.provenance,token,pending};
  },{write:true,signal});
  if(!reserved)return;
  const {value:state}=await reader.use(namespace,undefined,async(catalogue,snapshot,context)=>({disposition:await this.historicalDisposition(catalogue,snapshot,pointer),snapshotId:context.snapshotId}));
  if(state.disposition==='removed')await this.commitLive(sourceId,null,reserved.token,signal);
  else if(state.disposition==='withdrawn')await this.capture(null,{sourceId,provenance:reserved.provenance,visible:false,revision:null,snapshotId:state.snapshotId},reserved.token);
  else{if(!reserved.pending)await this.files.cancelSourceUpdate({sourceId,token:reserved.token,signal});throw new AppError('RECORD_CHANGED');}
 }
 // A record save fences these sources under its owner's producer lease (change
 // below). Seeding takes the same lease before it fences and before its research
 // snapshot, so a save and a seed take turns: the seed reads the saved record
 // and its committed source instead of meeting the save's fence. The lease is
 // named by the owner storage's vault, which only the owner reader knows.
 async seedWebsites(provenances,withOwner,options={}){
  let owner;await withOwner(async(store,snapshot,{storage})=>{owner=storage;});
  return this.withProducer(owner??{},()=>this.seedSources(provenances,withOwner,options),{signal:options.signal});
 }
 async seedSources(provenances,withOwner,{signal,onSource,refreshHistoricalLive=false}={}){
  const pending=new Map(),sources=new Map(),existing=[];
  try{
   // Fence before taking the research snapshot. One owner can contain many
   // selected entries; its grant and snapshot cover them all.
   await this.files.scope(()=>this.files.batchFences(async()=>{
    const fenced=await this.files.pendingSources();
    for(const provenance of provenances){
     signal?.throwIfAborted();const sourceId=websiteSourceId(provenance),{source,pending:journal}=await this.files.sourceStatus(sourceId);
     if(source&&(!journal||refreshHistoricalLive&&journal.feedBackfill&&source.visible)){
      if(fenced.has(sourceId)&&!journal?.feedBackfill)throw new AppError('CONFLICT');
      if(source.target!=='website')throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
      if(source.visible)existing.push({source,provenance});
      else{
       // A tombstone is an authenticated prior withdrawal. Only a fresh
       // permission check under the owner below can create its replacement.
       const token=await this.files.beginSourceUpdate({sourceId,target:'website',provenance,ifAbsent:true,resumeSeed:true,reviveRevision:source.revision,signal});
       pending.set(sourceId,{token,provenance});
      }
     }else{
      const reviveRevision=journal?.seed&&journal.previous?.visible===false?journal.previous.revision:undefined;
      const token=await this.files.beginSourceUpdate({sourceId,target:'website',provenance,ifAbsent:true,resumeSeed:true,reviveRevision,signal});
      pending.set(sourceId,{token,provenance});
     }
    }
   },{signal}),{write:true,signal});
   if(existing.length||pending.size)await withOwner(async(store,snapshot,{storage,snapshotId})=>{
    if(existing.length){
     const rows=[],metadata=snapshot.metadata;
     // Live feed reconciliation checks each existing source in website storage; one
     // writer scope per group replaces a storage scope per entry.
     const check=async entry=>{
      let {source}=entry;const {provenance}=entry;let repairPermissions=false;
      signal?.throwIfAborted();const context=libraryContext(metadata,provenance),row=await store.member(snapshot,provenance.recordId);
      const captured=source.provenance?.recordRevision??source.provenance?.revision;
      if(!row||!captured||websiteSourceId(source.provenance)!==source.id)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
      const current=await withRecordDocument(store,row.id,row.revision,async doc=>{
       const notebookId=row.notebookId;
       if(notebookId!==provenance.notebookId||!await shareAllowed(doc,row,metadata))throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
       return row.revision!==captured?status(metadata,row,doc,'website'):null;
      });
      if(current){
       // Ordinary edits do not replace an independently authored website
       // copy. A different grant can never endorse its old section selection.
       const prior=await withRecordDocument(store,row.id,captured,doc=>status(metadata,{id:row.id,notebookId:row.notebookId,revision:captured},doc,'website'));
       if(!prior.visible||prior.sourceId!==current.sourceId)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
       if(prior.signature!==current.signature){if(!refreshHistoricalLive)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');repairPermissions=true;}
      }
      if(refreshHistoricalLive)source=await this.reconcileFeed(store,row,metadata,snapshotId,storage,source,context,signal,{repairPermissions});
      rows.push({source,context});
     };
     for(let start=0;start<existing.length;start+=SEED_GROUP){
      const group=existing.slice(start,start+SEED_GROUP);
      if(refreshHistoricalLive)await this.files.scope(async()=>{for(const entry of group)await check(entry);},{write:true,signal});
      else for(const entry of group)await check(entry);
     }
     await this.files.scope(async()=>{
      const fenced=await this.files.pendingSources();
      for(const {source} of rows){
       const current=await this.files.source(source.id,{pending:true});
       if(fenced.has(source.id)||!current?.visible||current.revision!==source.revision||current.target!=='website')throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
      }
      await enrichWebsiteSources(this.files,rows,signal);
     },{write:true,signal});
     for(const {source} of rows){
      sources.set(source.provenance.recordId,{id:source.id,revision:source.revision,assets:source.assets.map(file=>({path:file.name,sha256:file.sha256}))});
      await onSource?.();
     }
    }
    // Convert a bounded group, then save its sources under one website writer scope:
    // opening the website storage once per entry dominated seeding.
    const entries=[...pending];
    for(let start=0;start<entries.length;start+=SEED_GROUP){
     const group=[];
     for(const [sourceId,{token,provenance}] of entries.slice(start,start+SEED_GROUP)){
      signal?.throwIfAborted();
      const row=await store.member(snapshot,provenance.recordId),metadata=snapshot.metadata;
      if(!row||metadata.id!==provenance.workspaceId)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
      const record=await withRecordDocument(store,row.id,row.revision,async doc=>{
       const book=row.notebookId;
       if(book!==provenance.notebookId||!metadata.notebooks.some(item=>item.id===book&&item.projectId===provenance.projectId)||
        !await shareAllowed(doc,row,metadata))throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
       return permittedOriginal(doc,'website');
      });
      const {linked,linkedRuns,listed,listedRecords:listing}=await linkedRecords(store,snapshot,record,'website');
      const output=await convertPublicationRecord(storage,metadata,record,{target:'website',signal,linked,listed});
      if(!output.visible)throw new AppError('PUBLICATION_PERMISSIONS_CHANGED');
      group.push({sourceId,token,provenance,row,metadata,record,output,linkedRuns,listing});
     }
     await this.files.scope(()=>this.files.batchFences(async()=>{
      for(const {sourceId,token,provenance,row,metadata,record,output,linkedRuns,listing} of group){
       signal?.throwIfAborted();
       const saved=await this.files.putSource({sourceId,target:'website',title:record.title,provenance:{...provenance,revision:row.revision,recordRevision:row.revision,snapshotId,feedCompositionVersion:1,linkedRuns,listedRecords:listing,copyVersion:WEBSITE_COPY_VERSION},pickerContext:libraryContext(metadata,provenance),...output,signal},{token});
       pending.delete(sourceId);sources.set(provenance.recordId,{id:saved.id,revision:saved.revision,assets:output.assets.map(asset=>({path:asset.path,sha256:asset.path.slice(7,71)}))});
       await onSource?.();
      }
     },{signal}),{write:true,signal});
    }
   });
   return sources;
  }catch(error){
   // Tokens are checked against the current fence. A concurrent permission
   // withdrawal cannot be cancelled by an interrupted initial materialization.
   for(const [sourceId,{token}] of pending)await this.files.cancelSourceUpdate({sourceId,token}).catch(()=>{});
   throw error;
  }
 }
 async mutate(storage,{route,data},operation,{background=false,failAfterAnswer,continueAfterAnswer}={}){
  const targets=commandTargets(route,data);if(!targets)return operation();
  if(!background||!deferredRoutes.has(route)){
   // The answer states what was stored. Once the change is committed, a failure while its copies are
   // rebuilt (a network share that stopped answering, a site changed meanwhile) leaves those copies
   // held for update and is retried after the answer; the "saved, but" refusals still reach the author.
   let committed=false,saved;
   try{return await this.withProducer(storage,()=>this.mutateTargets(storage,{route,data},targets,operation,{committed:result=>{committed=true;saved=result;}}));}
   catch(error){
    if(!committed||['WEBSITE_COPY_FAILED','WEBSITE_COPY_PRIVATE'].includes(error?.code))throw error;
    const rebuild=this.recover(storage,{route,data})?.catch(failure=>failAfterAnswer?.(failure)).finally(()=>this.rebuilds.delete(rebuild));
    if(rebuild){this.rebuilds.add(rebuild);continueAfterAnswer?.(rebuild);}
    return saved;
   }
  }
  // The producer lease is held until the rebuild finishes, so the next edit
  // of this owner waits for it; the author's request returns at the commit.
  let committed=false,answer;const answered=new Promise(resolve=>answer=resolve);
  const work=this.withProducer(storage,()=>this.mutateTargets(storage,{route,data},targets,operation,{committed:result=>{committed=true;answer(result);}}));
  // A rebuild that still fails once resumed is reported to the author, who was already answered.
  const rebuild=work.then(()=>{},async()=>{if(committed)await this.recover(storage,{route,data}).catch(error=>failAfterAnswer?.(error));}).finally(()=>this.rebuilds.delete(rebuild));
  this.rebuilds.add(rebuild);continueAfterAnswer?.(rebuild);
  return Promise.race([answered,work]);
 }
 // An interrupted rebuild leaves its fence pending. Changing nothing on the
 // same targets resumes that fence with the current committed record.
 recover(storage,{route,data}){
  const targets=commandTargets(route,data);if(!targets)return;
  return this.withProducer(storage,()=>this.mutateTargets(storage,{route,data},targets,async()=>undefined));
 }
 withProducer(storage,operation,{signal}={}){
  const id=storage.vault?.id;if(!researchId(id))throw new AppError('ACCESS_LOCKED');
  const name='publication-writer-'+id;
  // The research DB commit and the subsequent saved-file publication share
  // this owner lease. A second editor cannot supersede the first token
  // between those two commits. Other research owners remain independent.
  return runWebsiteUpgrade(this.files,name,()=>outsideNativeDestinations(operation),{shareResult:false,signal});
 }
 async mutateTargets(storage,{route,data},targets,operation,hooks={}){
  targets.tagsOnly=route==='/api/research/records/tags';
  const basis=targets.books.size&&route==='/api/workspace/structure'?data.etag:null;
  return this.change(storage,targets,data.workspaceId,operation,basis,hooks);
 }
 async mutateNotebook(storage,notebookId,operation){if(!researchId(notebookId))throw new AppError('INVALID');return this.withProducer(storage,()=>this.change(storage,{records:new Map(),books:new Set([notebookId])},null,operation));}
 async mutateRecord(storage,{workspaceId,notebookId,recordId},operation){
  if(![workspaceId,notebookId,recordId].every(researchId))throw new AppError('INVALID');
  return this.withProducer(storage,()=>this.change(storage,{records:new Map([[recordId,notebookId]]),books:new Set()},workspaceId,operation));
 }
 // A record saved after it was placed keeps its website or PDF copy until the
 // author asks to update it. This recaptures the record's current permitted
 // content for that one channel; websites keep their own edits, and a PDF
 // document still reviews the new copy before retaining it.
 async refreshRecord(storage,{workspaceId,notebookId,recordId},{target='website'}={}){
  if(![workspaceId,notebookId,recordId].every(researchId)||!channels.includes(target))throw new AppError('INVALID');
  return this.withProducer(storage,()=>this.change(storage,{records:new Map([[recordId,notebookId]]),books:new Set(),refresh:target},workspaceId,async()=>undefined));
 }
 async change(storage,targets,workspaceId,operation,basis,{committed}={}){
  targets={...targets,trackLive:!targets.tagsOnly};
  const selectedChannels=targets.liveOnly?['website']:channels;
  const deleting=state=>targets.removed?.has(state.provenance.recordId);
  const affected=state=>deleting(state)?state.visible&&state.provenance.target==='website':targets.liveOnly?state.visible&&state.liveSignature:targets.tagsOnly?state.tagsRevision:true;
  const before=await states(storage,targets,workspaceId,selectedChannels),pending=new Map();
  const parentsBefore=targets.refresh?[]:await runParents(storage,targets.records);
  if(targets.removed?.size)await this.files.scope(async()=>{
   for(const id of await this.files.pendingSources()){
    if(before.has(id))continue;
    const {pending:journal}=await this.files.sourceStatus(id),prior=journal?.previous;
    if(journal?.feedRemoval&&prior?.visible&&prior.target==='website'&&(!workspaceId||prior.provenance.workspaceId===workspaceId)&&deleting(prior))before.set(id,{sourceId:id,provenance:prior.provenance,visible:true,signature:null,revision:prior.provenance.recordRevision});
   }
  });
  // A previous attempt may have committed the new project and stopped before
  // clearing the old HTML/PDF fence. Its authenticated snapshot identifies the
  // old addresses even though today's notebook has already changed owners.
  if(revisionId(basis)){
   const fenced=await this.files.scope(()=>this.files.pendingSources());
   if(fenced.size)await storage.catalogue(async store=>{
    if(await store.head()===basis)return;
    const original=await store.snapshot(basis),index=new SnapshotIndex(store);
    if(workspaceId&&original.metadata.id!==workspaceId)throw new AppError('WORKSPACE_CHANGED');
    for(const notebookId of targets.books)for await(const row of index.members(original.membership,{notebookId})){
     for(const target of channels){
      const provenance=identity(original.metadata,row.id,notebookId,target);if(!provenance)throw new AppError('CATALOGUE_DAMAGED');
      const sourceId=websiteSourceId(provenance);if(fenced.has(sourceId)&&!before.has(sourceId))before.set(sourceId,{sourceId,provenance,visible:false,signature:null,revision:null});
     }
    }
   });
  }
  // After this point every affected site fails closed until its new website
  // files are committed. A lost response can be retried on the same source.
  // Fences are set a group at a time under one website writer: one write of the
  // shared fence list per group instead of a writer and a list write per copy. Every
  // group is committed before the research change below.
  const fencing=[...before].filter(([,state])=>affected(state));
  try{for(let start=0;start<fencing.length;start+=SEED_GROUP)await this.files.scope(()=>this.files.batchFences(async()=>{
   for(const [id,state] of fencing.slice(start,start+SEED_GROUP)){
    const prior=await this.files.sourceStatus(id),removal=deleting(state);
    if(removal&&prior.pending&&!prior.pending.feedRemoval)throw new AppError('CONFLICT');
    const token=await this.files.beginSourceUpdate({sourceId:id,target:state.provenance.target,provenance:state.provenance,tagsOnly:targets.tagsOnly,liveOnly:targets.liveOnly||removal,feedRemoval:removal,policySignature:state.signature,tagsRevision:state.tagsRevision});
    pending.set(id,{prior,token,state});
   }
  }),{write:true});}
  catch(error){await Promise.allSettled([...pending].filter(([,item])=>!item.prior.pending).map(([sourceId,{token}])=>this.files.cancelSourceUpdate({sourceId,token})));throw error;}
  let result,error;try{result=await operation();}catch(failure){error=failure;}
  if(!error)committed?.(result);
  const after=await states(storage,targets,workspaceId,selectedChannels);
  for(const [id,value] of after)if(!pending.has(id)&&value.visible&&affected(value))throw new AppError('CONFLICT');
  const plan=(id,{prior,state})=>{
   const next=after.get(id)??{...state,visible:false,signature:null,revision:null};
   const samePermissions=next.visible===state.visible&&next.signature===state.signature;
   const liveChanged=next.provenance.target==='website'&&!targets.tagsOnly&&next.liveSignature!==state.liveSignature;
   const tagsChanged=next.tagsRevision!==state.tagsRevision;
   const recover=prior.pending&&(prior.pending.liveOnly||prior.pending.policySignature===next.signature);
   const removed=!after.has(id)&&targets.removed?.has(state.provenance.recordId);
   if(removed&&prior.source?.visible&&state.provenance.target==='website')return {next,run:'remove'};
   if(removed&&state.provenance.target==='pdf'&&!prior.pending)return {next,run:'cancel'};
   if(targets.refresh&&!error&&!prior.pending&&prior.source?.visible&&next.visible&&next.provenance.target===targets.refresh)return {next,run:'capture'};
   // A copy withdrawn because it could not be made is made again by the record's next change.
   if(!error&&next.visible&&prior.source&&!prior.source.visible&&prior.source.provenance?.copyFailed===true)return {next,run:'capture'};
   if(!prior.pending&&samePermissions&&!tagsChanged&&!liveChanged&&(error||prior.source||!next.visible))return {next,run:'cancel'};
   if(prior.source?.visible&&next.visible&&samePermissions&&(!prior.pending||recover||targets.tagsOnly&&prior.pending.tagsOnly)){
    // The record's readable content changed: every page and list that shows it takes the new
    // copy, so a website draft always shows the record as it is now (pages keep their own edits).
    // A resumed full update cannot tell what changed since its copy was made (the change it held is
    // already in the state read now), so it takes the whole copy again.
    if(liveChanged||prior.pending&&!prior.pending.liveOnly&&!prior.pending.tagsOnly&&!targets.tagsOnly)return {next,run:'capture'};
    const retryTags=prior.pending?.tagsOnly||prior.pending?.policySignature===next.signature&&prior.pending.tagsRevision!==next.tagsRevision;
    if(next.tagsRevision&&(tagsChanged||retryTags))return {next,run:'tags',refreshLive:liveChanged||!!recover&&!targets.tagsOnly};
    return {next,run:next.provenance.target==='website'?'live':'capture'};
   }
   if(!next.visible&&!prior.source&&!prior.pending)return {next,run:'cancel'};
   return {next,run:'capture'};
  };
  const apply=async(id,{token},{next,run,refreshLive,output})=>{
   if(run==='remove')return this.commitLive(id,null,token);
   if(run==='cancel')return this.files.cancelSourceUpdate({sourceId:id,token});
   if(run==='tags')return this.captureTags(storage,next,token,{refreshLive,liveOutput:output});
   if(run==='live')return this.captureLive(storage,next,token,output);
   return this.capture(storage,next,token,output);
  };
  // Copies are converted a group at a time outside the website writer, then the group
  // is saved under one writer. Its fences are released together after its record
  // lists are refreshed, so no list shows a withdrawn copy once its fence is gone.
  const settling=[...pending];let copyFailed=null;
  for(let start=0;start<settling.length;start+=SEED_GROUP){
   const group=[];
   for(const [id,item] of settling.slice(start,start+SEED_GROUP)){
    let step=plan(id,item);const website=step.next.provenance.target==='website';
    if(step.run==='live'||step.run==='capture'&&step.next.visible||step.run==='tags'&&step.refreshLive&&website){
     try{step.output=await this.composition(storage,step.next);}
     catch(failure){
      // A record that changed again, or work that was stopped, keeps its fence: the next
      // attempt resumes it. Any other failure means this copy cannot be made from the saved
      // record, so it is withdrawn from websites and PDFs rather than left fenced, which would
      // stop every list of its lab book; the record's next save makes it again.
      if(failure?.code==='RECORD_CHANGED'||failure?.name==='AbortError')throw failure;
      step={next:{...step.next,visible:false,provenance:{...step.next.provenance,copyFailed:true}},run:'capture'};copyFailed??=failure;
     }
    }
    group.push([id,item,step]);
   }
   await this.files.scope(()=>this.files.batchFences(()=>withDeferredFeedRefresh(this.files,async()=>{for(const [id,item,step] of group)await apply(id,item,step);})),{write:true});
  }
  if(error)throw error;
  // Text that looks private blocks the copy on every save until it is changed, so the author is
  // told which record and part to change rather than to save again.
  if(copyFailed?.code==='PRIVACY')throw Object.assign(new AppError('WEBSITE_COPY_PRIVATE',copyFailed.details),{cause:copyFailed});
  if(copyFailed)throw Object.assign(new AppError('WEBSITE_COPY_FAILED'),{cause:copyFailed});
  if(!targets.refresh){
   const parents=new Set([...parentsBefore,...await runParents(storage,targets.records),...await listOwners(storage,targets.records)]);
   for(const id of targets.records.keys())parents.delete(id);
   if(parents.size)await this.refreshDependentCopies(storage,workspaceId,parents);
  }
  return result;
 }
 // A record's website copy lists its shared runs and the shared records its lists hold. When a save
 // changed which of them it would show, or one of them itself, the record's copy is taken again,
 // on every page that shows it.
 async refreshDependentCopies(storage,workspaceId,ids){
  const rows=await storage.catalogue(async store=>{
   const snapshot=await store.snapshot(),found=[];
   for(const id of ids){
    const row=await store.member(snapshot,id),provenance=row&&identity(snapshot.metadata,row.id,row.notebookId,'website');
    if(provenance)found.push({row,sourceId:websiteSourceId(provenance),runs:await websiteLinkedRuns(store,snapshot,row.id),listing:(await listedRecords(store,snapshot,await withRecordDocument(store,row.id,row.revision,doc=>publishedTemplate(doc,row.id,'website')),'website')).listedRecords});
   }
   return found;
  });
  for(const {row,sourceId,runs,listing} of rows){
   const {source,pending}=await this.files.sourceStatus(sourceId);
   if(!source?.visible||pending||storedLinkedRuns(source.provenance)===runs&&storedListedRecords(source.provenance)===listing)continue;
   await this.change(storage,{records:new Map([[row.id,row.notebookId]]),books:new Set(),refresh:'website'},workspaceId,async()=>undefined);
  }
 }
}
