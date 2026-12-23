import path from 'node:path';
import {mkdir,stat} from 'node:fs/promises';
import {discardNativeFiles,withNativeExport,nativeExportFingerprint,exportDirectoryIdentity} from './local-export-native-files.js';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {AppError} from './errors.js';
import {digest,serialize} from './storage.js';
import {contentHash,contentSize} from './file-content.js';
import {researchId} from './web/research-reference.js';
import {destinationDirectory,within,outputName,sameFile,stageFiles,checkOriginals,applyFiles,cleanFiles} from './local-export-files.js';
import {LocalExportManifest,emptyExportCounts,validExportCounts} from './local-export-manifest.js';
import {withWorkspaceMetadataBatch} from './metadata-batch.js';
import {operationStage,operationAdvance} from './operation-progress.js';

const folder='.observanda/local-exports/';
const planFile=id=>{if(!researchId(id))throw new AppError('INVALID');return folder+id+'.json';};
const directoryKey=directory=>process.platform==='win32'?directory.toLowerCase():directory;
const ownerFile=directory=>folder+'owners/'+digest(directoryKey(directory))+'.json';
const reviewFile=id=>{if(!/^[a-f0-9]{64}$/.test(id??''))throw new AppError('INVALID');return folder+'reviews/'+id+'.json';};
const states=['planned','staging','applying','completed','discarded'];
const limit=16*1024*1024;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const storedDirectory=value=>typeof value==='string'&&(path.posix.isAbsolute(value)||path.win32.isAbsolute(value));

export class LocalExport {
 constructor(workspace,{checkpoint=async()=>{},fileOwner}={}){this.workspace=workspace;this.fileOwner=fileOwner;this.checkpoint=checkpoint;this.manifest=new LocalExportManifest(workspace);}
 async read(file){const raw=await this.workspace.readMetadata(file,limit);if(raw===null)return null;try{return JSON.parse(raw);}catch{throw new AppError('LOCAL_EXPORT_DAMAGED');}}
 async save(plan,owner){
  if(Buffer.byteLength(serialize(plan))>16384)throw new AppError('LIMIT');
  await this.workspace.withLock(()=>withWorkspaceMetadataBatch(this.workspace,async()=>{
   await this.workspace.writeMetadata(planFile(plan.id),serialize(plan));
   if(owner)await this.workspace.writeMetadata(ownerFile(plan.directory),serialize(owner));
   await this.workspace.writeMetadata(reviewFile(plan.reviewId),serialize({id:plan.id}));
   if(owner&&plan.state==='completed'&&!plan.cleaned)await this.fileOwner?.completed?.(plan);
  }));
 }
 async directory(value){
  const workspace=await destinationDirectory(this.workspace.root),application=fileURLToPath(new URL('..',import.meta.url));
  // A source checkout's git-ignored test/run folder holds what test runs
  // create, not application files, so a destination strictly inside it is
  // not part of the application. The folder itself stays protected.
  const localArea=path.join(application,'test','run');
  const unsafe=directory=>within(workspace,directory)||within(directory,workspace)||within(application,directory)&&!(directory!==localArea&&within(localArea,directory))||within(directory,application)||path.resolve(os.homedir())===directory;
  // A folder typed in that does not exist yet is made, once its place is known to be allowed, as
  // site builders make their output folder; every check below then runs on the made folder.
  if(typeof value==='string'&&path.isAbsolute(value)&&!value.includes('\0')){
   const wanted=path.resolve(value);
   if(!await stat(wanted).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;})){
    if(unsafe(wanted)||path.parse(wanted).root===wanted)throw new AppError('UNSAFE');
    await mkdir(wanted,{recursive:true});
   }
  }
  const directory=await destinationDirectory(value);
  if(unsafe(directory))throw new AppError('UNSAFE');
  return directory;
 }
 // Folder publishing belongs to one website made in the website editor. Its
 // owner holds that website's lock and supplies the reviewed edition.
 async locked(directory,operation){if(!this.fileOwner)throw new AppError('INVALID');return this.fileOwner.locked(directory,operation);}
 async candidate(id,{fresh=false}={}){if(!this.fileOwner)throw new AppError('INVALID');return this.fileOwner.candidate(id,{fresh});}
 // page, when given ({path,releaseId}), plans one page published on its own (website-page-publication.js):
 // only the candidate's files change, nothing is removed, and the folder must still hold that release.
 async plan({reviewId,directory,page=null}){
  if(page!==null&&(typeof page?.releaseId!=='string'||typeof page.path!=='string'))throw new AppError('INVALID');if(page)outputName(page.path);
  const candidate=await this.candidate(reviewId,{fresh:true});directory=await this.directory(directory);
  return this.locked(directory,()=>withNativeExport({directory},async root=>{
   const owner=await this.read(ownerFile(directory))??{version:2,directory,directoryIdentity:root.identity,files:{version:1,type:'files',root:null},pending:null};
   this.validateOwner(owner,directory);
   if(owner.directoryIdentity!==root.identity)throw new AppError('LOCAL_EXPORT_CHANGED');
   if(owner.pending){
    const prior=await this.get(owner.pending);
    if(prior.state!=='planned'){if(page)throw new AppError('PUBLISH_PENDING');return {...this.summary(prior),lastRecordedRelease:owner.releaseId??null};}
   }
   if(page&&owner.releaseId!==page.releaseId)throw new AppError('PAGE_PUBLISH_CHANGED');
   let before=owner.files;
   const changes=this.manifest.builder('changes'),counts=emptyExportCounts();
   const add=async(name,previous,next)=>{
    const actual=await nativeExportFingerprint(root,name),kind=!sameFile(actual,previous)?'conflict':sameFile(previous,next)?'unchanged':!previous?'added':!next?'removed':'replaced';
    await changes.append({path:name,kind,before:previous,after:next});counts[kind]++;operationAdvance(1,'folderCompare');
   };
   for await(const [name,content] of this.fileWindow(candidate.files)){
    outputName(name);const previous=await this.manifest.find(before,name);
    // A case-only replacement cannot be represented as two independent owned
    // paths on every supported filesystem. Do not adopt either spelling.
    if(previous&&previous.path!==name)throw new AppError('UNSAFE');
    await add(name,previous?{bytes:previous.bytes,sha256:previous.sha256}:null,{bytes:contentSize(content),sha256:contentHash(content)});
   }
   if(!page)for await(const previous of this.manifest.entries(before))if(!await candidate.files.has(previous.path))await add(previous.path,{bytes:previous.bytes,sha256:previous.sha256},null);
   const plan={version:2,id:randomUUID(),reviewId,releaseId:candidate.id,defaultPage:candidate.defaultPage,directory,directoryIdentity:root.identity,state:'planned',createdAt:new Date().toISOString(),changes:await changes.finish(),counts,cleaned:false,applied:0,...(page?{page:page.path}:{})};
   await this.save(plan,{...owner,version:2,directoryIdentity:root.identity,files:before,pending:plan.id});
   return {...this.summary(plan),lastRecordedRelease:owner.releaseId??null};
  }));
 }
 async *fileWindow(files){
  if(this.fileOwner){yield* files;return;}
  // Leave each read transaction before the journal writes its next batch.
  // Retain at most 64 file handles; file bodies remain streamed and verified.
  const iterator=files[Symbol.asyncIterator]?.()??files[Symbol.iterator]();let done=false;
  try{while(!done){const window=await this.workspace.catalogue(async()=>{const items=[];while(items.length<64){const item=await iterator.next();if(item.done){done=true;break;}items.push(item.value);}return items;});yield* window;}}
  finally{await iterator.return?.();}
 }
 async get(id){
  const plan=await this.read(planFile(id));if(!plan)throw new AppError('NOT_FOUND');
  if(plan.version!==2||plan.id!==id||!states.includes(plan.state)||!hash(plan.reviewId)||!hash(plan.releaseId)||!storedDirectory(plan.directory)||typeof plan.cleaned!=='boolean'||!Number.isSafeInteger(plan.applied)||plan.applied<0)throw new AppError('LOCAL_EXPORT_DAMAGED');
  if(!exportDirectoryIdentity(plan.directoryIdentity))throw new AppError('LOCAL_EXPORT_DAMAGED');
  this.manifest.validate(plan.changes,'changes');if(!validExportCounts(plan.counts,this.total(plan)))throw new AppError('LOCAL_EXPORT_DAMAGED');
  if(plan.applied>this.total(plan))throw new AppError('LOCAL_EXPORT_DAMAGED');outputName(plan.defaultPage);if(plan.page!==undefined)outputName(plan.page);
  const entry=await this.manifest.find(plan.changes,plan.defaultPage);
  if(!entry?.after||entry.path!==plan.defaultPage)throw new AppError('LOCAL_EXPORT_DAMAGED');
  return plan;
 }
 total(plan){return plan.changes.root?.count??0;}
 changes(plan){return this.fileWindow(this.manifest.entries(plan.changes));}
 counts(plan){return plan.counts;}
 validateOwner(owner,directory){
  if(!owner||owner.version!==2||!storedDirectory(owner.directory)||owner.directory!==directory||owner.pending!==null&&!researchId(owner.pending)||owner.releaseId!==undefined&&!hash(owner.releaseId))throw new AppError('LOCAL_EXPORT_DAMAGED');
  if(!exportDirectoryIdentity(owner.directoryIdentity))throw new AppError('LOCAL_EXPORT_DAMAGED');
  else this.manifest.validate(owner.files,'files');
 }
 async verifyPlan(plan){
  const counts=emptyExportCounts();for await(const item of this.changes(plan))counts[item.kind]++;
  if(!validExportCounts(counts,this.total(plan))||Object.keys(counts).some(kind=>counts[kind]!==this.counts(plan)[kind]))throw new AppError('LOCAL_EXPORT_DAMAGED');
 }
 summary(plan){
  return {id:plan.id,reviewId:plan.reviewId,releaseId:plan.releaseId,previewUrl:'/preview/'+plan.reviewId+'/'+plan.defaultPage,directory:plan.directory,state:plan.state,createdAt:plan.createdAt,completedAt:plan.completedAt??null,cleaned:plan.cleaned,counts:this.counts(plan),total:this.total(plan),applied:plan.applied,...(plan.page?{page:plan.page}:{})};
 }
 async current({reviewId}){const pointer=await this.read(reviewFile(reviewId));return {plan:pointer?this.summary(await this.get(pointer.id)):null};}
 async deliveredMember(directory,name){
  outputName(name);
  const owner=await this.read(ownerFile(directory));
  if(!owner)return null;
  this.validateOwner(owner,directory);
  if(!owner.releaseId||owner.pending)return {state:'unconfirmed'};
  const member=await this.manifest.find(owner.files,name);
  return {state:'confirmed',releaseId:owner.releaseId,sha256:member?.sha256??null};
 }
 // The last completed edition this workspace wrote to a folder, and whether a
 // later preparation is still unfinished there. Files are read from disk only
 // when a plan compares them; this summary reports the recorded receipt.
 async delivered(directory){
  const owner=await this.read(ownerFile(directory));
  if(!owner)return null;
  this.validateOwner(owner,directory);
  const pending=owner.pending?await this.get(owner.pending):null;
  return {releaseId:owner.releaseId??null,files:owner.files,pending:pending&&pending.state!=='completed'&&pending.state!=='discarded'?this.summary(pending):null};
 }
 async page({id,offset=0}){
  if(!Number.isSafeInteger(offset)||offset<0)throw new AppError('INVALID');const plan=await this.get(id);
  const files=await this.manifest.page(plan.changes,{offset});
  return {...this.summary(plan),offset,files,next:offset+50<this.total(plan)?offset+50:null};
 }
 async apply({id,reviewed}){
  if(reviewed!==true)throw new AppError('LOCAL_EXPORT_REVIEW');
  let plan=await this.get(id);if(plan.state==='completed'&&plan.cleaned)return this.summary(plan);const directory=await this.directory(plan.directory);
  return this.locked(directory,()=>withNativeExport(plan,async root=>{
   plan=await this.get(id);const owner=await this.read(ownerFile(directory));
   this.validateOwner(owner,directory);const changes=()=>this.changes(plan);await this.verifyPlan(plan);
   if(owner.directoryIdentity!==root.identity)throw new AppError('LOCAL_EXPORT_CHANGED');
   if(plan.state==='completed'){
    if(!plan.cleaned){await cleanFiles(plan,changes);plan.cleaned=true;await this.save(plan,owner?.pending===id?{...owner,pending:null}:null);}return this.summary(plan);
   }
   if(plan.state==='discarded'||owner?.pending!==id||this.counts(plan).conflict)throw new AppError('LOCAL_EXPORT_CHANGED');
   const candidate=await this.candidate(plan.reviewId,{fresh:plan.state==='planned'});
   if(candidate.id!==plan.releaseId)throw new AppError('LOCAL_EXPORT_DAMAGED');
   if(plan.state!=='applying'){
    await checkOriginals(plan,changes);
    plan.state='staging';await this.save(plan);
    const stage=()=>stageFiles(plan,candidate,(step,file)=>{
     if(step==='staged')operationAdvance(1,'folderStage');return this.checkpoint(step,file);
    },changes);
    try{if(this.fileOwner)await operationStage('folderStage',{unit:'files'},stage);else await stage();}
    catch(error){if(['ENOSPC','EDQUOT'].includes(error.code))throw new AppError('STORAGE_FULL');throw error;}
    await checkOriginals(plan,changes);
    plan.state='applying';await this.save(plan);await this.checkpoint('ready');
   }
   // File fingerprints, retained originals and no-clobber stage links prove
   // the unfinished tail on recovery. Checkpoint small batches instead of
   // rewriting the journal for every file; always retain the final position.
   let observed=0;
   await applyFiles(plan,this.checkpoint,async count=>{operationAdvance(count-observed,'folderWrite');observed=count;if(count-plan.applied>=32||count===this.total(plan)&&count>plan.applied){plan.applied=count;await this.save(plan);}},changes);
   await this.checkpoint('verified');
   plan.state='completed';plan.completedAt=new Date().toISOString();
   const files=this.manifest.builder('files');
   if(plan.page){
    // One page published on its own: every file the folder held stays recorded, with the written ones replaced or added.
    const written=new Map();for await(const change of changes())if(change.after)written.set(change.path,change.after);
    for await(const row of this.manifest.entries(owner.files)){const after=written.get(row.path);written.delete(row.path);await files.append({path:row.path,...(after??{bytes:row.bytes,sha256:row.sha256})});}
    for(const [path,after] of written)await files.append({path,...after});
   }else for await(const change of changes())if(change.after)await files.append({path:change.path,...change.after});
   const receipt={version:2,directory,directoryIdentity:root.identity,releaseId:plan.releaseId,files:await files.finish(),pending:id};
   await this.save(plan,receipt);await this.checkpoint('committed');
   await cleanFiles(plan,changes);plan.cleaned=true;await this.save(plan,{...receipt,pending:null});return this.summary(plan);
  }));
 }
 async discard({id}){
  let plan=await this.get(id);const directory=await this.directory(plan.directory);
  return this.locked(directory,()=>withNativeExport(plan,async root=>{
   plan=await this.get(id);const owner=await this.read(ownerFile(directory));
   this.validateOwner(owner,directory);await this.verifyPlan(plan);
   if(owner.directoryIdentity!==root.identity)throw new AppError('LOCAL_EXPORT_CHANGED');
   if(!['planned','staging','discarded'].includes(plan.state))throw new AppError('LOCAL_EXPORT_RECOVER');
   await discardNativeFiles(plan,()=>this.changes(plan));
   plan.state='discarded';plan.cleaned=true;await this.save(plan,owner?.pending===id?{...owner,pending:null}:null);return this.summary(plan);
  }));
 }
}
