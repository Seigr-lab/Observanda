import {createHash} from 'node:crypto';
import {AppError} from './errors.js';
import {FileContent,contentSize,contentHash,contentStream} from './file-content.js';
import {outputName} from './local-export-files.js';
import {hasPrivateTextStream} from './privacy-text-stream.js';
import {digest,serialize} from './storage-format.js';
import {assertPublicFiles} from './privacy.js';
import {MAX_FONT_BYTES} from './font-inspector.js';
import {eachConcurrently} from './concurrent-work.js';
import {WebsiteCheckedFiles} from './website-checked-files.js';

const FILE_CHECKS=8;

// This candidate owns saved website bytes. It has no research snapshot, reader,
// catalogue or renderer; its authority is the file store's current revision.
// An upload candidate is that revision as it was when the publication started: its
// stored files are read by their own checksums, so the website can change meanwhile
// (WebsiteFileStore.protectUpload keeps those files until the upload ends).
export class WebsiteFilesCandidate {
 constructor(store,siteId,revision,files,{blockedValues=[],upload=false}={}){
  this.store=store;this.siteId=siteId;this.revision=revision;this.files=new Map(files);this.blockedValues=blockedValues;this.upload=upload;
  this.files.delete('publication.json');
  const members=[...this.files].map(([name,value])=>({path:outputName(name),bytes:contentSize(value),sha256:contentHash(value)}));
  this.id=digest(serialize(members));this.reviewId=this.id;this.designOnly=false;this.defaultPage='index.html';
  this.files.set('publication.json',serialize({formatVersion:2,generator:'Observanda',releaseId:this.id,projects:[],entries:[],files:members}));
 }
 static async open(store,siteId,revision,options){
  const value=await store.export(siteId,{expectedRevision:revision,upload:options?.upload===true});
  return new WebsiteFilesCandidate(store,siteId,value.revision,value.files,options);
 }
 // One storage session covers the whole check: each file still confirms the site's saved
 // revision when it is read, without opening a session of its own.
 async verify(options={}){
  const checks={files:null,complete:false};
  try{await this.store.scope(()=>this.checkFiles(checks,options),{signal:options.signal});checks.complete=true;}
  // An interrupted check keeps what it confirmed, so the next one continues from there. What
  // stopped it is the error to report.
  catch(error){await checks.files?.save(checks).catch(()=>{});throw error;}
  await checks.files?.save(checks);
 }
 async checkFiles(checks,{signal,onFile}){
  if(!this.upload)await this.store.checkRevision(this.siteId,this.revision);
  checks.files=await WebsiteCheckedFiles.open(this.store,this.siteId,this.files);
  await eachConcurrently(this.files,FILE_CHECKS,async([name,content])=>{
   signal?.throwIfAborted();outputName(name);
   // The privacy scan replays text. Verify each replay as it streams rather
   // than fetching the same file from storage for a separate digest pass.
   async function* checked(){
    const hash=createHash('sha256');let size=0;
    const stream=content instanceof FileContent?content.stream(0,content.size-1,{signal}):contentStream(content);
    for await(const bytes of stream){signal?.throwIfAborted();hash.update(bytes);size+=bytes.length;yield bytes;}
    if(size!==contentSize(content)||hash.digest('hex')!==contentHash(content))throw new AppError('STALE');
   }
   if(/^fonts\/custom-[a-f0-9]{64}\.(?:woff2?|[ot]tf)$/.test(name)){
    if(contentSize(content)>MAX_FONT_BYTES)throw new AppError('FONT_INVALID');
    const chunks=[];for await(const chunk of checked())chunks.push(chunk);
    assertPublicFiles(new Map([[name,Buffer.concat(chunks,contentSize(content))]]),this.blockedValues);
   }else if(/\.(?:html|css|json|svg|csv|js|vtt|txt)$/i.test(name)){
    if(await hasPrivateTextStream(checked,this.blockedValues,{signal}))throw new AppError('PRIVACY',[{field:'website file'}]);
   }else{
    const read=async()=>{for await(const _ of checked()){ /* Validate binary assets in one pass. */ }};
    await (checks.files?checks.files.confirm(content,read):read());
   }
   await onFile?.(contentSize(content));
  });
  if(!this.upload)await this.store.checkRevision(this.siteId,this.revision);
 }
}
