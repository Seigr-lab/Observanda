// Publishes a website into a host's web folder over a file transfer protocol
// (SFTP without a server shell, FTP or FTPS), as shared hosting provides it.
// The folder is the web root itself, so a release cannot be switched with one
// link: every new or changed file is first uploaded into this operation's own
// upload folder and only then renamed into place, so visitors never see a
// half-written file. Files are removed only when this destination's own record
// shows Observanda published them; nothing placed there by hand is touched.
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {AppError} from './errors.js';
import {contentHash,contentSize} from './file-content.js';
import {verifyPublicationCandidate} from './retained-publication-files.js';
import {publicationText} from './web/publication-messages.js';
import {reviewedManifest} from './publication-live-budget.js';

export const REMOTE_OWNER_MARKER='.observanda-owner';
const UPLOAD_PREFIX='.observanda-upload-';
const BATCH=50;
// Files are put in place in small batches, so the author sees the count move.
const PLACE_BATCH=10;
const owner=value=>/^[a-f0-9-]{36}$/.test(value);
const hash=value=>/^[a-f0-9]{64}$/.test(value);
// Published names are relative POSIX paths without empty, dot or private parts.
export function remoteSitePath(value){
 if(typeof value!=='string'||!value||value.length>1024||value.startsWith('/')||/[\\\x00-\x1f]/.test(value))return false;
 const parts=value.split('/');return parts.every(part=>part&&part!=='.'&&part!=='..')&&parts[0]!==REMOTE_OWNER_MARKER&&!parts[0].startsWith(UPLOAD_PREFIX);
}
// The destination's record: every file this destination holds from Observanda,
// with the hash and size of the bytes that were confirmed in place.
export function validRemoteFiles(value){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([name,row])=>remoteSitePath(name)&&Array.isArray(row)&&row.length===2&&hash(row[0])&&Number.isSafeInteger(row[1])&&row[1]>=0);
}
const parents=name=>{const result=[];let parent=path.posix.dirname(name);while(parent!=='.'){result.unshift(parent);parent=path.posix.dirname(parent);}return result;};
const join=(root,name)=>root==='/'?'/'+name:root+'/'+name;
// Pages are put in place last. A page asks for its stylesheets and scripts by an address that
// names their content (style.css?v=…, website-asset-fingerprints.js); placed before them, it could
// be read while the old file still answers that new address, and a browser or Cloudflare would keep
// the old file under it. A publication started by an earlier version keeps the order it began with.
async function* placingOrder(files,pagesLast){
 const page=name=>name.endsWith('.html');
 if(!pagesLast){yield* files;return;}
 for await(const item of files)if(!page(item[0]))yield item;
 for await(const item of files)if(page(item[0]))yield item;
}
// Reading a website file for upload can fail for a passing reason; it is tried again after a pause.
const RETRY_READ=new Set(['STORAGE_INTERRUPTED','MEDIA_INVALID']),READ_RETRIES=3;
const retryPause=(attempt,signal)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(done,2000*2**attempt);function done(){signal?.removeEventListener('abort',stop);resolve();}
 function stop(){clearTimeout(timer);reject(signal.reason);}signal?.addEventListener('abort',stop,{once:true});
});
// A refused upload names the website file it stopped at and how many files the server already holds.
function stoppedAt(error,file,uploaded,total){
 if(!(error instanceof AppError))return error;
 error.details=[...(Array.isArray(error.details)?error.details:[]),{file,uploaded,total}];return error;
}

export async function deployRemoteSite(transport,c,candidate,ownerId,{journal={},save=async()=>{},guard=async()=>{},progress=async()=>{},signal,uploads,previousFiles=null,allowExisting=false,indexedFiles=true,keepOthers=false}={}){
 await verifyPublicationCandidate(candidate,{signal,remoteProgress:!!uploads});
 if(!owner(ownerId))throw new AppError('PUBLISH_CONFIG');
 const checkpoint=async()=>{await guard(journal.receipt?{phase:'receipt'}:undefined);signal?.throwIfAborted();await save(structuredClone(journal));};
 const step=async phase=>{await guard(phase?{phase}:undefined);signal?.throwIfAborted();};
 const report=key=>progress({stage:publicationText(key),done:journal.uploadedCount??0,total:candidate.files.size});
 if(!journal.nonce){
  if(previousFiles!==null&&!validRemoteFiles(previousFiles))throw new AppError('JOB_DAMAGED');
  Object.assign(journal,{nonce:randomUUID(),releaseId:candidate.id,total:candidate.files.size,phase:'claim',uploadedCount:0,activatedCount:0,pagesLast:true,remote:structuredClone(previousFiles??{}),lockAttempted:true});
  await checkpoint();
 }
 if(journal.releaseId!==candidate.id||!/^[a-f0-9-]{36}$/.test(journal.nonce)||!validRemoteFiles(journal.remote)||!['claim','upload','activate','remove','clean','done'].includes(journal.phase)||![journal.uploadedCount,journal.activatedCount].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=candidate.files.size)||journal.emptied!==undefined&&!(Array.isArray(journal.emptied)&&journal.emptied.every(remoteSitePath)))throw new AppError('JOB_DAMAGED');
 const root=c.directory,upload=join(root,UPLOAD_PREFIX+journal.nonce);
 // A file needs no transfer when this destination's record shows exactly
 // these bytes were confirmed in place by an earlier publication.
 const unchanged=(name,content)=>{const row=journal.remote[name];return !!row&&row[0]===contentHash(content)&&row[1]===contentSize(content);};
 await step('read');
 const session=await transport.open(c,{signal});
 try{
  if(journal.phase==='claim'){
   await report('remoteClaim');
   const marker=await session.readText(join(root,REMOTE_OWNER_MARKER),{missing:true});
   if(marker===null){
    await session.ensureDirectory(root);
    const entries=(await session.list(root)).filter(entry=>!entry.name.startsWith(UPLOAD_PREFIX));
    // An unclaimed folder that already holds files is used only when the
    // author chose to publish into it: same-named files are replaced, others kept.
    if(entries.length&&!allowExisting)throw new AppError('PUBLISH_OWNERSHIP');
    await step();await session.writeText(join(root,REMOTE_OWNER_MARKER),ownerId);
   }else if(marker.trim()!==ownerId)throw new AppError('PUBLISH_OWNERSHIP');
   // An interrupted earlier publication may have left its own upload folder.
   for(const entry of await session.list(root))if(entry.directory&&entry.name.startsWith(UPLOAD_PREFIX)&&entry.name!==UPLOAD_PREFIX+journal.nonce){await step();await session.removeTree(join(root,entry.name),{signal});}
   journal.phase='upload';await checkpoint();
  }
  if(journal.phase==='upload'){
   await report('remoteUpload');uploads?.start(journal.uploadedCount,candidate.files.size);
   const made=new Set();let batch=[],position=0;
   const flush=async()=>{
    if(!batch.length)return;
    const directories=[upload,...new Set(batch.flatMap(([name])=>parents(name).map(parent=>join(upload,parent))))].filter(directory=>!made.has(directory));
    await step();if(directories.length){await session.ensureDirectories(directories);for(const directory of directories)made.add(directory);}
    const items=batch.filter(([name,content])=>!unchanged(name,content));
    await step();
    // Files go up one at a time, so a refusal names its file. A file that could not be read for a
    // passing reason (the workspace drive stopped answering, or it changed while it was read) is
    // read again a few times; uploading the same name again replaces any partial copy.
    for(const [index,[name,content]] of items.entries()){
     for(let attempt=0;;attempt++){
      try{await session.upload([{content,target:join(upload,name)}],{signal});break;}
      catch(error){
       signal?.throwIfAborted();
       if(RETRY_READ.has(error?.code)&&attempt<READ_RETRIES){await retryPause(attempt,signal);continue;}
       throw stoppedAt(error,name,journal.uploadedCount+batch.indexOf(items[index]),candidate.files.size);
      }
     }
    }
    journal.uploadedCount+=batch.length;await checkpoint();
    uploads?.confirmed(batch.length,items.reduce((bytes,[,content])=>bytes+contentSize(content),0));batch=[];
   };
   for await(const item of candidate.files){
    if(position++<journal.uploadedCount)continue;
    if(!remoteSitePath(item[0]))throw new AppError('PUBLISH_CONFIG');
    batch.push(item);if(batch.length===BATCH)await flush();
   }
   await flush();
   if(journal.uploadedCount!==candidate.files.size)throw new AppError('JOB_DAMAGED');
   journal.phase='activate';await checkpoint();
  }
  if(journal.phase==='activate'){
   // From here the site changes: every write still passes today's consent.
   journal.pushAttempted=true;await checkpoint();uploads?.phase('remoteActivate');uploads?.placed?.(journal.activatedCount);await report('remoteActivate');
   const made=new Set();let batch=[],position=0;
   const flush=async()=>{
    if(!batch.length)return;
    const directories=[...new Set(batch.flatMap(([name])=>parents(name).map(parent=>join(root,parent))))].filter(directory=>!made.has(directory));
    await step();if(directories.length){await session.ensureDirectories(directories);for(const directory of directories)made.add(directory);}
    const moves=batch.filter(([name,content])=>!unchanged(name,content));
    await step();if(moves.length)await session.replace(moves.map(([name])=>({from:join(upload,name),to:join(root,name)})),{signal});
    for(const [name,content] of moves)journal.remote[name]=[contentHash(content),contentSize(content)];
    journal.activatedCount+=batch.length;await checkpoint();uploads?.placed?.(journal.activatedCount);batch=[];
   };
   for await(const item of placingOrder(candidate.files,journal.pagesLast===true)){if(position++<journal.activatedCount)continue;batch.push(item);if(batch.length===PLACE_BATCH)await flush();}
   await flush();
   journal.phase='remove';await checkpoint();
  }
  if(journal.phase==='remove'){
   await report('remoteRemove');
   // A page published on its own (keepOthers) leaves every other published file in place.
   const gone=[];if(!keepOthers)for(const name of Object.keys(journal.remote))if(!await candidate.files.has(name))gone.push(name);
   // The folders those files may leave empty, recorded before any is removed so a resumed publication still knows them.
   if(!journal.emptied){journal.emptied=[...new Set(gone.flatMap(parents))];await checkpoint();}
   for(let at=0;at<gone.length;at+=BATCH){
    const part=gone.slice(at,at+BATCH);await step();await session.remove(part.map(name=>join(root,name)),{signal});
    for(const name of part)delete journal.remote[name];await checkpoint();
   }
   journal.phase='clean';await checkpoint();
  }
  if(journal.phase==='clean'){
   const emptied=(journal.emptied??[]).toSorted((a,b)=>b.split('/').length-a.split('/').length);
   if(emptied.length){await step();await session.removeEmptyFolders(emptied.map(name=>join(root,name)),{signal});}
   await step();await session.removeTree(upload,{signal});journal.phase='done';await checkpoint();
  }
  uploads?.verified(candidate.files.size);
  if(!journal.receipt){
   journal.commit=candidate.id;
   journal.receipt={releaseId:candidate.id,commit:candidate.id,previousRelease:null,at:new Date().toISOString(),status:'uploaded-remote',...await reviewedManifest(candidate)};
   await checkpoint();
  }
  journal.released=true;await checkpoint();await report('remoteConfirmed');
  return journal.receipt;
 }finally{await session.close();}
}
