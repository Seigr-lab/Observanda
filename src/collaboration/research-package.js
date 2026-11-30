import {collectConfigurations,admitConfigurations,configurationPartName} from './configuration-transfer.js';
import path from 'node:path';
import {AppError} from '../errors.js';
import {privateDirectory,assertRegular} from '../storage.js';
import {contentBuffer,contentStagedStream,describeContent,writeContent} from '../file-content.js';
import {ResearchMaterials} from '../research-materials.js';
import {ResearchTransfer} from './research-transfer.js';
import {validateSelection,selectedMetadata,sharedBookMetadata,partRanges,bookParts} from './selection.js';
import {recordRevision} from '../research.js';
import {identityHash} from './identity.js';
import {retainedRecordPointer} from '../retained-record-documents.js';

const fail=()=>{throw new AppError('COLLABORATION_PACKAGE');};
export async function packageSelection(parts){return validateSelection(await parts.value('description','selection'));}
export async function packageRecords(parts){
 const records=new Map();for await(const item of parts.items())if(item.kind==='record'){
  const record=await parts.value('record',item.name);if(record.id!==item.name)fail();records.set(record.id,{id:record.id,notebookId:record.notebookId,revision:recordRevision(record),title:record.title});
 }
 return records;
}
// `foreign` notes links into other lab books of the same selection (see ResearchTransfer).
export async function collectResearch(workspace,metadata,parts,{foreign=null}={}){
 await collectConfigurations(workspace,metadata,part=>parts.add(part));
 await workspace.catalogue(async store=>{
  const snapshot=await store.snapshot(),notebookIds=new Set(metadata.notebooks.map(n=>n.id)),ids=new Set();
  async function* records(){for await(const row of store.members(snapshot,{notebookIds}))yield store.record(row.id,row.revision);}
  for await(const record of records()){ids.add(record.id);await parts.add({kind:'record',name:record.id,content:JSON.stringify(record)});}
  const transfer=new ResearchTransfer(workspace,ids,notebookIds,part=>parts.add(part),{foreign});
  await transfer.copy(records(),new ResearchMaterials(workspace).headEntries());
 });
}
// The exact research a lab book carries because other lab books of the selection link to it.
async function collectReferenced(store,labBookId,refs,parts,foreign){
 await store.catalogue(async catalogue=>{
  const snapshot=await catalogue.snapshot(),ids=new Set();for await(const row of catalogue.members(snapshot,{notebookIds:new Set([labBookId])}))ids.add(row.id);
  await new ResearchTransfer(store,ids,[labBookId],part=>parts.add(part),{foreign}).copy([],(async function*(){})(),{refs});
 });
}
const refKey=ref=>ref.kind+':'+ref.id+':'+ref.revision;

const fontLibrary='.observanda/fonts/library.json';
// A shared selection reads each lab book in its own store, one at a time (an open store cannot open another), and
// notes the parts each lab book uses so a recipient admits them into that lab book only. Font libraries are merged
// into one part that every lab book using a font lists. A link into another lab book of the selection is carried by
// that lab book: its exact research is read there and listed with it (`refs`). `check(store,metadata,book)` runs
// before a lab book is read; a lab book `skip(error)` accepts (deleted since the grant) is left out.
export async function collectLabBooks(books,parts,forward,{check=async()=>{},skip=()=>false}={}){
 const fonts=new Map(),users=[],state=new Map(books.map(book=>[book.namespaceId,{book,indexes:new Set(),noted:[],carried:new Map(),metadata:null,skipped:false}]));
 const sink=entry=>({add:async part=>{
  if(part.kind==='metadata'&&part.name===fontLibrary){for(const font of JSON.parse(part.content)){const prior=fonts.get(font.id);if(prior&&JSON.stringify(prior.faces)!==JSON.stringify(font.faces))fail();fonts.set(font.id,font);}users.push(entry.indexes);return;}
  const item=await parts.add(part);entry.indexes.add(item.index);return item;
 }});
 const foreign=entry=>new Map([...state.values()].filter(other=>other!==entry).map(other=>[other.book.namespaceId,other.noted]));
 for(const entry of state.values()){
  const {book}=entry;
  try{await forward(book.namespaceId,async store=>{
   const current=await store.catalogue(async catalogue=>(await catalogue.snapshot()).metadata);if(current.notebooks[0]?.id!==book.labBookId)throw new AppError('COLLABORATION_SCOPE');
   await check(store,current,book);entry.metadata=selectedMetadata(current,[book.labBookId]);await collectResearch(store,entry.metadata,sink(entry),{foreign:foreign(entry)});
  });}catch(error){if(skip(error)){entry.skipped=true;continue;}throw error;}
 }
 // Carrying linked research can link further; repeat until every noted reference is carried.
 for(let changed=true;changed;){
  changed=false;
  for(const entry of state.values()){
   const refs=entry.noted.filter(ref=>!entry.carried.has(refKey(ref)));if(!refs.length)continue;
   if(entry.skipped)throw new AppError('COLLABORATION_DEPENDENCY');changed=true;for(const ref of refs)entry.carried.set(refKey(ref),ref);
   await forward(entry.book.namespaceId,store=>collectReferenced(store,entry.book.labBookId,refs,sink(entry),foreign(entry)));
  }
 }
 const collected=[...state.values()].filter(entry=>!entry.skipped);
 if(fonts.size){if(fonts.size>64)throw new AppError('FONT_LIMIT');const {index}=await parts.add({kind:'metadata',name:fontLibrary,content:JSON.stringify([...fonts.values()].sort((a,b)=>a.id.localeCompare(b.id)))});for(const indexes of users)indexes.add(index);}
 return collected.map(({book,metadata,indexes,carried})=>({book:{labBookId:book.labBookId,namespaceId:book.namespaceId,parts:partRanges(indexes),refs:[...carried.values()].sort((a,b)=>refKey(a).localeCompare(refKey(b)))},metadata}));
}

// Copy authenticated parts through native storage owners. Immutable names may
// be reused only for identical bytes; head changes are reviewed separately.
export async function admitParts(workspace,parts,{heads=true,only=null}={}){
 for await(const item of parts.items()){
  if(only&&!only(item.index))continue;
  if(item.kind==='metadata'){
   if(configurationPartName(item.name))continue;
   if(!heads&&item.name.endsWith('/head.json'))continue;
   const raw=(await contentBuffer(parts.content(item),{maxBytes:16*1024*1024})).toString('utf8'),old=await workspace.readMetadata(item.name,16*1024*1024);
   if(old!==null&&!item.name.endsWith('/head.json')&&item.name!==fontLibrary){
    if(item.name.startsWith('.observanda/media-imports/')){
     const incoming=JSON.parse(raw),prior=JSON.parse(old);if(Object.keys(incoming).some(key=>identityHash(incoming[key])!==identityHash(prior[key])))fail();
    }else if(item.name.startsWith('.observanda/materials/records/')&&retainedRecordPointer(JSON.parse(old))){
     const incoming=JSON.parse(raw),match=/^\.observanda\/materials\/records\/([^/]+)\/([a-f0-9]{64})\.json$/.exec(item.name);
     if(!match||incoming.id!==match[1]||recordRevision(incoming)!==match[2])fail();
     await new ResearchMaterials(workspace).checkReference({kind:'record',id:match[1],revision:match[2]});
    }else if(identityHash(JSON.parse(old))!==identityHash(JSON.parse(raw)))fail();
    continue;
   }
   if(item.name===fontLibrary){
    // A lab book lists only the fonts whose files it holds.
    const incoming=[];for(const font of JSON.parse(raw)){const file=only?await parts.descriptor('metadata','.observanda/fonts/'+font.id+'.json'):true;if(file&&(!only||only(file.index)))incoming.push(font);}
    const merged=new Map((old?JSON.parse(old):[]).map(f=>[f.id,f]));for(const font of incoming){const prior=merged.get(font.id);if(prior&&JSON.stringify(prior.faces)!==JSON.stringify(font.faces))fail();if(!prior)merged.set(font.id,font);}
    if(merged.size>64)throw new AppError('FONT_LIMIT');await workspace.writeMetadata(item.name,JSON.stringify([...merged.values()]));
   }else await workspace.writeMetadata(item.name,raw);
  }else if(item.kind==='original'){
   const file=workspace.metadataPath(item.name);
   if(await assertRegular(file,{missing:true})){const old=await describeContent(workspace,file);if(old.size!==item.size||old.sha256!==item.sha256)fail();continue;}
   await privateDirectory(workspace.root,path.posix.dirname(item.name));
   await writeContent(workspace,file,contentStagedStream(parts.content(item)),{maxBytes:item.size||1,expected:{size:item.size,sha256:item.sha256}});
  }
 }
}
// Fills one lab book's own store with its part of a shared selection: the lab book's settings, its records (or the
// chosen ones) and the parts it lists. The first copy proves that every listed part belongs to the lab book's
// reachable evidence, so a valid signature cannot smuggle unrelated material, records, settings or files into it.
export async function populateSharedLabBook(store,parts,labBookId,{records:chosen=null}={}){
 const populate=()=>populateSharedLabBookFromSource(store,parts,labBookId,chosen);
 // Reuse only the packet owner's connection; each read keeps a fresh snapshot.
 return parts.workspace.withCatalogueConnections(populate);
}
async function populateSharedLabBookFromSource(store,parts,labBookId,chosen){
 const selection=await packageSelection(parts),only=bookParts(selection,labBookId),records=new Map();
 for(const record of (await packageRecords(parts)).values()){
  const listed=only((await parts.descriptor('record',record.id)).index);if(listed!==(record.notebookId===labBookId))fail();
  if(listed)records.set(record.id,record);
 }
 const current=await store.catalogue(async catalogue=>(await catalogue.snapshot()).metadata),metadata=sharedBookMetadata(current,selection,labBookId);
 await admitConfigurations(store,parts,metadata,{only});
 await admitParts(store,parts,{only});
 await store.catalogue(async catalogue=>{
  const head=await catalogue.head(),snapshot=await catalogue.snapshot(head);if(snapshot.count||snapshot.metadata.id!==current.id)fail();
  async function* changed(){for(const record of records.values())if(!chosen||chosen.has(record.id))yield parts.value('record',record.id);}
  const next={...sharedBookMetadata(snapshot.metadata,selection,labBookId),revision:snapshot.metadata.revision};await catalogue.validateMetadata(snapshot,next);
  await catalogue.commitChanges(head,snapshot,next,changed());
  await new ResearchMaterials(store).index.ensureLocked();
 });
 if(chosen)return selection;
 const book=selection.books.find(b=>b.labBookId===labBookId),foreign=new Map(selection.books.filter(b=>b!==book).map(b=>[b.namespaceId,[]]));
 const seen=new Set(),transfer=new ResearchTransfer(store,new Set(records.keys()),[labBookId],async part=>{
  const item=await parts.descriptor(part.kind,part.name);if(!item||!only(item.index))fail();
  const {contentSize,contentHash}=await import('../file-content.js');
  if(part.name!==fontLibrary&&(contentSize(part.content)!==item.size||contentHash(part.content)!==item.sha256))fail();seen.add(part.kind+':'+part.name);
 },{foreign});
 async function* values(){for(const record of records.values())yield parts.value('record',record.id);}
 await transfer.copy(values(),new ResearchMaterials(store).headEntries(),{refs:book.refs});
 for await(const item of parts.items())if(only(item.index)&&['metadata','original'].includes(item.kind)&&!configurationPartName(item.name)&&!seen.has(item.kind+':'+item.name))fail();
 return selection;
}
