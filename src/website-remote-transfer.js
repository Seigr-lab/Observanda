import {AppError} from './errors.js';
import {githubAnswerOf} from './github-answer.js';
import {admitGithubPlan,writeGithubOwnership,writeGithubOwnedEntries} from './github-publication-plan.js';
import {recordDeploymentInventory} from './publication-live.js';
import {reviewedManifest} from './publication-live-budget.js';
import {settleSSHTransfer} from './ssh-deployment.js';
import {writeRemoteFiles} from './publishing.js';
import {LocalExportManifest} from './local-export-manifest.js';
import {contentHash,contentSize} from './file-content.js';
import {operationStage,operationAdvance,operationTransfer,operationTransferred} from './operation-progress.js';

const key=destination=>'.observanda/website-transfers/'+destination+'.json';
const terminal=new Set(['completed','settled']);
const needsSettlement=value=>!terminal.has(value.state)&&!!(value.journal.pushAttempted||value.journal.receipt||value.journal.archiveAttempted||value.journal.lockAttempted&&!value.journal.released);
async function read(target,saved){
 if(!saved.destinationKey)return null;
 const text=await target.workspace.readMetadata(key(saved.destinationKey),16*1024*1024);
 if(!text)return null;
 const value=JSON.parse(text);
 if(value.version!==1||value.destination!==saved.destinationKey||value.siteId!==target.workspace.websiteId||!['running','failed','completed','settled'].includes(value.state))throw new AppError('JOB_DAMAGED');
 return value;
}
const write=(target,value)=>target.workspace.writeMetadata(key(value.destination),JSON.stringify(value));
function summary(value){
 if(!value)return null;
 const {state,id,revision,configEtag,releaseId,kind,startedAt,updatedAt,errorCode,journal}=value;
 // githubAnswer is what GitHub answered to the request a failed transfer stopped at (older transfers have none).
 // errorReply is what the server or connection reported when a transfer failed, errorFile the website file it stopped at.
 // scope is page for one page published on its own (website-page-publication.js), with page its path.
 return {state,id,revision,configEtag,releaseId,kind,scope:value.scope==='page'?'page':'website',page:value.scope==='page'?value.page??null:null,startedAt,updatedAt,errorCode,githubAnswer:value.githubAnswer??null,errorReply:typeof value.errorReply==='string'?value.errorReply:null,errorFile:typeof value.errorFile==='string'?value.errorFile:null,uncertain:needsSettlement(value),uploaded:journal.uploadedCount??journal.uploaded?.length??0,total:journal.total??null,receipt:terminal.has(state)?journal.receipt??null:null};
}
// An attempt over SFTP or FTP is bound to the server and account it started
// with. Once the login names another server or account it cannot be resumed;
// it can only be closed before the new destination is reviewed.
export async function remoteTransferStatus(target,saved){
 const value=await read(target,saved),result=summary(value);
 if(result&&['sftp','ftp'].includes(value.kind)&&value.journal.record){
  const current=await target.serverDestination(saved.config).then(c=>target.remoteRecordKey(saved.config,c),()=>null);
  result.destinationChanged=current!==value.journal.record;
 }
 return result;
}

// Upload cursors include confirmed items from earlier attempts. The byte
// count covers only payload acknowledged during this connection's attempt.
// A transfer resumed after its upload starts at a later phase, so the first report of any phase
// also carries the number of files when no upload has given it yet.
function uploadProgress(totalFiles){
 let phase,counted=false;
 const total=()=>{if(counted)return {};counted=true;return {totalFiles,files:0,bytes:0};};
 return {start(files,totalFiles){phase='remoteUpload';counted=true;operationTransfer({phase,files,totalFiles,bytes:0});},
  phase(next){if(phase!==next){phase=next;operationTransfer({...total(),phase});}},
  placed(files){operationTransfer({...total(),placed:files});},
  verified(files){operationTransfer({...total(),files});},
  confirmed(files,bytes){operationTransferred({files,bytes});}};
}

// page, for one page published on its own: {path,fileInventory,deploy(options)}. Its transfer is recorded
// here like any other, so a page and a full publication never overlap and an open outcome is settled the same way.
export async function publishWebsiteTransfer(target,candidate,{configEtag,id,validateSSH,ownerId,signal,retryPages=false,page=null}){
 return target.workspace.withTransferLease(async()=>{
  const saved=await target.read();if(!saved.configured||saved.etag!==configEtag)throw new AppError('PUBLISH_STALE');
  let value=await read(target,saved);
  if(value?.id===id){
   if(value.revision!==candidate.revision||value.releaseId!==candidate.id||value.configEtag!==configEtag||value.state==='settled')throw new AppError('PUBLISH_STALE');
   // Verify the current permission and revision even if delivery was already acknowledged.
   await target.authorizeCandidate(candidate);
   if(value.state==='completed'&&!(retryPages&&value.kind==='github'&&value.journal.receipt?.status==='uploaded-pages-setup-required'))return {receipt:value.journal.receipt,transfer:summary(value)};
  }else{
   if(retryPages)throw new AppError('PUBLISH_STALE');
   if(value&&needsSettlement(value))throw new AppError('PUBLISH_PENDING');
   const plan=!page&&saved.config.kind==='github'?await target.readDestinationPlan(candidate,configEtag,{destinationReview:id,destinationReviewed:true}):null;
   let fileInventory;
   if(page)fileInventory=page.fileInventory;
   else if(['ssh','sftp','ftp'].includes(saved.config.kind))fileInventory=(await validateSSH()).inventory;
   else{
    const builder=new LocalExportManifest(target.workspace).builder('files');
    await operationStage('remoteIndexFiles',{unit:'files',total:candidate.files.size},async()=>{for(const [path,content] of candidate.files){signal?.throwIfAborted();await builder.append({path,bytes:contentSize(content),sha256:contentHash(content)});operationAdvance();}});
    fileInventory=await builder.finish();
   }
   const now=new Date().toISOString();
   value={version:1,siteId:candidate.siteId,id,revision:candidate.revision,releaseId:candidate.id,configEtag,destination:saved.destinationKey,kind:saved.config.kind,startedAt:now,updatedAt:now,state:'running',plan,journal:{},manifest:await reviewedManifest(candidate),fileInventory,...(page?{scope:'page',page:page.path}:{})};
  }
  value.state='running';value.errorCode=null;delete value.githubAnswer;delete value.errorReply;delete value.errorFile;await write(target,value);
  const save=async journal=>{value.journal=journal;value.updatedAt=new Date().toISOString();await write(target,value);};
  try{
   const receipt=page?await page.deploy({journal:value.journal,save,signal,fileInventory:value.fileInventory,uploads:uploadProgress(candidate.files.size)})
    :await target.deploy(candidate,configEtag,ownerId,{destinationReviewed:true},{plan:value.plan,journal:value.journal,save,signal,fileInventory:value.fileInventory,uploads:uploadProgress(candidate.files.size)});
   value.journal.receipt=receipt;value.state='completed';await save(value.journal);
   return {receipt,transfer:summary(value)};
  }catch(error){
   value.state='failed';value.errorCode=error instanceof AppError?error.code:'PUBLISH_REMOTE';
   const answer=githubAnswerOf(error);if(answer)value.githubAnswer=answer;
   const details=Array.isArray(error?.details)?error.details:[],reply=details.find(item=>typeof item?.reply==='string')?.reply,file=details.find(item=>typeof item?.file==='string')?.file;
   if(reply)value.errorReply=reply.slice(0,300);if(file)value.errorFile=file.slice(0,1024);
   await save(value.journal);throw error;
  }
 });
}

// An edited or withdrawn revision cannot be replayed. Establish which remote
// switch occurred and preserve its ownership before a fresh review can start.
export async function settleWebsiteTransfer(target,{configEtag,id,signal}){
 return target.workspace.withTransferLease(async()=>{
  const saved=await target.read(),value=await read(target,saved);
  if(!value||value.id!==id||value.configEtag!==configEtag||saved.etag!==configEtag)throw new AppError('PUBLISH_STALE');
  if(terminal.has(value.state))return summary(value);
  const {journal}=value;let active=false;
  if(value.kind==='ssh'&&journal.lockAttempted){
   const owner=await target.workspace.deploymentOwnerId();
   const inventory=new LocalExportManifest(target.workspace);
   const checksums=async function*(){for await(const row of inventory.entries(value.fileInventory)){signal?.throwIfAborted();yield row.sha256+'  '+row.path+'\n';}};
   active=await settleSSHTransfer(target.ssh,await target.serverDestination(saved.config),owner,value,{signal,checksums});
  }else if(['sftp','ftp'].includes(value.kind)&&journal.lockAttempted){
   // Files already put in place stay recorded, so a later publication removes
   // or replaces them; the publication counts as delivered only with its receipt.
   active=!!journal.receipt;
  }else if(value.kind==='github'&&(journal.pushAttempted||journal.archiveAttempted)){
   // A page published on its own has no reviewed plan: its journal names the repository and parent commit.
   const c=saved.config.github,base='/repos/'+c.owner+'/'+c.repository,plan=value.scope==='page'?null:admitGithubPlan(value.plan);
   const repo=await target.github(base,'GET',undefined,false,signal);
   if(repo.id!==(plan?plan.repositoryId:journal.repositoryId)||!repo.permissions?.push)throw new AppError('PUBLISH_STALE');
   if(journal.archiveAttempted){
    const name=plan?.replacement?.archiveBranch;if(!name)throw new AppError('JOB_DAMAGED');
    const archive=await target.github(base+'/git/ref/heads/'+name,'GET',undefined,true,signal);
    if(archive&&archive.object?.sha!==journal.parent||!archive&&journal.archive)throw new AppError('PUBLISH_ARCHIVE_BRANCH');
    if(archive)journal.archive={branch:name,commit:journal.parent};
   }
   const head=(await target.github(base+'/git/ref/heads/'+c.branch,'GET',undefined,true,signal))?.object?.sha??null;
   active=!!journal.pushAttempted&&!!journal.commit&&head===journal.commit;
   if(!active&&head!==journal.parent)throw new AppError('PUBLISH_STALE');
  }
  if(journal.receipt&&!active)throw new AppError('PUBLISH_STALE');
  return target.workspace.withPublicationMetadataBatch(async()=>{
   if(['sftp','ftp'].includes(value.kind)&&journal.remote&&journal.record)await writeRemoteFiles(target.workspace,journal.record,journal.remote);
   if(active){
    journal.receipt??={releaseId:value.releaseId,commit:journal.commit,at:new Date().toISOString(),status:value.kind==='ssh'?'uploaded-remote-verified':value.kind==='sftp'||value.kind==='ftp'?'uploaded-remote':saved.config.github.pages===false?'uploaded-repository-only':'uploaded',...value.manifest};
    journal.receipt.fileInventory=value.fileInventory;
    if(value.kind==='github'&&value.scope==='page')await writeGithubOwnedEntries(target.workspace,value.destination,{entries:journal.owned,repositoryId:journal.repositoryId,commit:journal.receipt.commit,releaseId:journal.receipt.releaseId});
    else if(value.kind==='github')await writeGithubOwnership(target.workspace,value.destination,journal);
    await recordDeploymentInventory(target.workspace,value.destination,journal.receipt,journal.liveInventory);
    const receipts=await target.readFile(target.receiptsFile,{});
    receipts[value.destination]=journal.receipt;await target.workspace.writeMetadata('.observanda/publishing-receipts.json',JSON.stringify(receipts));
   }
   value.state='settled';value.errorCode=null;value.updatedAt=new Date().toISOString();await write(target,value);return summary(value);
  });
 });
}
