import {githubPlanReader,requireGithubPlanCollections} from './github-plan-index.js';
import {githubRefusal} from './github-answer.js';
import {reviewedManifest} from './publication-live-budget.js';
import {GithubBlobBody} from './github-blob-body.js';
import {buildGithubTree,verifyRemoteGithubTree} from './github-trees.js';
import {admitGithubPlan,githubPagesProtection} from './github-publication-plan.js';
import messages from './web/locales/en/githubTransfer.json' with {type:'json'};
import {digest} from './storage.js';
import {AppError} from './errors.js';
import {setTimeout as delay} from 'node:timers/promises';
import {pagesSource} from './publishing.js';
import {githubActionsEnabled} from './github/destination-check.js';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
// Both synchronous publishing and durable jobs use this one GitHub adapter.
// Checkpoints precede the branch write. Retrying a lost response reconciles it;
// content-addressed blobs, trees and explicitly dated commits are reusable.
export async function deployGithub(publisher,candidate,config,{plan=null,journal,save,guard,progress=async()=>{},signal,pushed=async()=>{},uploads}){
 if(plan)admitGithubPlan(plan);
 const c=config.github,base=`/repos/${c.owner}/${c.repository}`;
 const call=async(route,method='GET',data,missing=false)=>{signal?.throwIfAborted();await guard(method==='GET'?{phase:'read'}:undefined);return publisher.github(base+route,method,data,missing,signal);};
 const checkpoint=async()=>{await guard(journal.receipt?{phase:'receipt'}:undefined);await save(journal);};
 if(!journal.document){
  await guard();await publisher.check({plan});
  const reviewed=admitGithubPlan(plan??await publisher.buildDestinationPlan(candidate,(await publisher.read()).etag,{signal}));
  if(githubPlanReader(publisher.workspace,reviewed).count('conflicts'))throw new AppError('PUBLISH_CONFLICT');
  if(!plan&&reviewed.requiresReview)throw new AppError('PUBLISH_OWNERSHIP');
  // Recheck after hashing and tree inspection, before the first network write.
  await publisher.check({plan:reviewed});
  Object.assign(journal,{document:reviewed.document,uploadedCount:0,baseTree:reviewed.replacement?null:reviewed.baseTree,...(reviewed.replacement?{treeMode:'replace'}:{}),repositoryId:reviewed.repositoryId,parent:reviewed.head,createdAt:journal.createdAt??new Date().toISOString()});await checkpoint();
 }
 if(!Number.isSafeInteger(journal.repositoryId))throw new AppError('PUBLISH_STALE');
 requireGithubPlanCollections(journal.document);
 const reader=githubPlanReader(publisher.workspace,journal,{signal}),total=reader.count('uploads');
 if(!Number.isSafeInteger(journal.uploadedCount)||journal.uploadedCount<0||journal.uploadedCount>total)throw new AppError('PUBLISH_STALE');
 journal.total=total;const report=stage=>progress({stage,done:journal.uploadedCount,total});
 uploads?.start(journal.uploadedCount,total);
 const expected={count:reader.count('entries')+reader.count('preservedEntries'),get:async path=>await reader.get('entries',path)??await reader.get('preservedEntries',path)};
 const repo=await call('');if(repo.id!==journal.repositoryId||!repo.permissions?.push)throw new AppError('PUBLISH_STALE');
 const head=await call(`/git/ref/heads/${c.branch}`,'GET',undefined,true),current=head?.object?.sha??null;
 if(current!==journal.parent&&(!journal.commit||current!==journal.commit))throw new AppError('PUBLISH_OWNERSHIP');
 const archiveBranch=plan?.replacement?.archiveBranch;
 if(archiveBranch){
  if(archiveBranch===c.branch||!journal.parent)throw new AppError('PUBLISH_STALE');
  const route='/git/ref/heads/'+archiveBranch,existing=await call(route,'GET',undefined,true);
  if(existing){if(!journal.archiveAttempted||existing.object?.sha!==journal.parent)throw new AppError('PUBLISH_ARCHIVE_BRANCH');}
  else{
   journal.archiveAttempted=true;await checkpoint();
   await call('/git/refs','POST',{ref:'refs/heads/'+archiveBranch,sha:journal.parent});
  }
  if((await call(route)).object?.sha!==journal.parent)throw new AppError('PUBLISH_ARCHIVE_BRANCH');
  journal.archive={branch:archiveBranch,commit:journal.parent};await checkpoint();
 }
 if(!journal.commit||current!==journal.commit){
  for await(const entry of reader.values('uploads',{offset:journal.uploadedCount})){
   await report(messages.uploading);
   const source=c.directory?entry.path.slice(c.directory.length+1):entry.path;
   const body=new GithubBlobBody(await candidate.files.get(source)),blob=await call('/git/blobs','POST',body);
   if(blob.sha!==entry.sha)throw githubRefusal('upload');journal.uploadedCount++;await checkpoint();
   uploads?.confirmed(1,body.size);
  }
  uploads?.phase('remoteActivate');
  await buildGithubTree(call,journal,{reader,checkpoint,signal,onProgress:(done,total)=>progress({stage:messages.buildingTree,done,total})});
  await verifyRemoteGithubTree(call,journal.tree,expected,{signal});
  await report(messages.committing);
  if(!journal.commit){
   const identity={name:'Observanda Publisher',email:'publisher@observanda.invalid',date:journal.createdAt};
   const commit=await call('/git/commits','POST',{message:`Publish Observanda release ${candidate.id}`,tree:journal.tree,parents:journal.parent?[journal.parent]:[],author:identity,committer:identity});
   if(!sha(commit.sha))throw githubRefusal('commit');journal.commit=commit.sha;await checkpoint();
  }
  const latest=await call(`/git/ref/heads/${c.branch}`,'GET',undefined,true);
  if((await call('')).id!==journal.repositoryId)throw new AppError('PUBLISH_STALE');
  if(archiveBranch&&(await call('/git/ref/heads/'+archiveBranch,'GET',undefined,true))?.object?.sha!==journal.parent)throw new AppError('PUBLISH_ARCHIVE_BRANCH');
  if(plan?.version===3&&c.pages!==false){const latestPages=await call('/pages','GET',undefined,true);if(JSON.stringify(pagesSource(latestPages))!==JSON.stringify(plan.pages)||JSON.stringify(githubPagesProtection(latestPages))!==JSON.stringify(plan.pagesProtection))throw new AppError('PUBLISH_STALE');}
  if((latest?.object?.sha??null)!==journal.parent){if(latest?.object?.sha!==journal.commit)throw new AppError('PUBLISH_STALE');}
  else{
   // Never erase this marker on cancellation or error: the request can succeed
   // even if its response is lost. A later retry must inspect the remote head.
   journal.pushAttempted=true;await checkpoint();await report(messages.pushing);
   if(journal.parent)await call(`/git/refs/heads/${c.branch}`,'PATCH',{sha:journal.commit,force:false});
   else await call('/git/refs','POST',{ref:`refs/heads/${c.branch}`,sha:journal.commit});
  }
 }
 uploads?.phase('remoteConfirm');
 // Right after the branch moved, GitHub can still answer with its previous head for a moment: that
 // read is repeated a few times. Any other head is another writer's, and stops the publication.
 let verified=await call(`/git/ref/heads/${c.branch}`);
 for(let wait=1;verified.object?.sha!==journal.commit&&journal.parent&&verified.object?.sha===journal.parent&&wait<=4;wait++){await delay(wait*500,undefined,{signal});verified=await call(`/git/ref/heads/${c.branch}`);}
 if(verified.object?.sha!==journal.commit)throw new AppError('PUBLISH_STALE');
 journal.receipt??={releaseId:candidate.id,commit:journal.commit,at:new Date().toISOString(),status:'uploaded',...(journal.archive?{archive:journal.archive}:{})};
 Object.assign(journal.receipt,await reviewedManifest(candidate));
 await checkpoint();await pushed(journal.receipt,journal);
 await report(messages.verifying);
 await verifyRemoteGithubTree(call,journal.tree,expected,{signal});
 if(c.pages===false){
  journal.receipt.status='uploaded-repository-only';await checkpoint();await pushed(journal.receipt,journal);
  await report(messages.repositoryVerified);return journal.receipt;
 }
 const pages=await call('/pages','GET',undefined,true);
 const protection=plan?.pagesProtection,protectedSettings=p=>!protection||JSON.stringify(githubPagesProtection(p))===JSON.stringify(protection);
 if(!protectedSettings(pages))throw new AppError('PUBLISH_PAGES');
 const matches=p=>p?.build_type==='legacy'&&p.source?.branch===c.branch&&p.source?.path==='/';
 if(pages&&!matches(pages)&&(!plan||JSON.stringify(pagesSource(pages))!==JSON.stringify(plan.pages)))throw new AppError('PUBLISH_PAGES');
 journal.receipt.status='uploaded-awaiting-pages';
 if(!matches(pages)){
  // Keep authorization errors outside the provider's optional Pages fallback.
  await guard();signal?.throwIfAborted();
  try{
   await publisher.github(base+'/pages',pages?'PUT':'POST',{source:{branch:c.branch,path:'/'},build_type:'legacy'},false,signal);
   const updated=await call('/pages');
   if(!matches(updated)||!protectedSettings(updated))throw new AppError('PUBLISH_PAGES');
  }catch(error){signal?.throwIfAborted();if(['JOB_LEASE','JOB_CANCELLED','PUBLISH_STALE'].includes(error.code))throw error;journal.receipt.status='uploaded-pages-setup-required';}
  // Turning Pages on for a branch that is already pushed does not always start a
  // build, so ask for one. It is only a request: when GitHub cannot build (for
  // example with Actions off), the live check says why.
  if(journal.receipt.status==='uploaded-awaiting-pages'){
   try{await call('/pages/builds','POST');}
   catch(error){signal?.throwIfAborted();if(['JOB_LEASE','JOB_CANCELLED','PUBLISH_STALE'].includes(error.code))throw error;}
  }
 }
 await checkpoint();await pushed(journal.receipt,journal);await report(messages.livePending);return journal.receipt;
}
