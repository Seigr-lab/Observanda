// Publishing one page of a website on its own, right after it is saved, while every other
// change of the website waits for the next full publication.
//
// The page's bytes are the bytes a full publication would send: the whole website is exported
// exactly as for a full publication (menus, headers and footers, the cookie notice, record
// links and asset fingerprints are written into every page), and only this page's file and the
// files it needs are taken from that export. What is live is read from the destination's own
// record of its last delivery (the receipt's file list, or a folder's owner record), so earlier
// single-page publications are known too.
//
// Each file the page uses is unchanged (the live copy has the same bytes), sent (the page
// itself, and files not live yet or used by no other live page), or shared (a changed style
// sheet or script, or a changed picture or file that other live pages use). Shared files go only
// when the person chooses to send them, since they change how other live pages look. Published
// pages it links to that are not live yet (its language versions, a new page it points to) go with
// it, once the person has seen them named; a link to a draft, private or missing page stops the
// publication, so the live website never gets a broken link.
//
// A page publication never removes anything: the live file list is kept, with the sent files
// replaced or added, and that merged list becomes the live publication.json, the receipt and the
// deployment inventory. Generated site-wide files (sitemap, robots file) wait for the full
// publication. The release ledger records the delivery as a page update, which never counts as a
// full release (website-release-records.js).
import {parse} from 'parse5';
import {randomUUID} from 'node:crypto';
import {AppError} from './errors.js';
import {contentBuffer,contentHash,contentSize} from './file-content.js';
import {digest,serialize} from './storage-format.js';
import {websiteLocalURL,websiteHTMLByteLimit} from './website-file-policy.js';
import {websiteCSSURLs,decodedWebsiteCSS} from './web/website-css-urls.js';
import {WebsiteFilesCandidate} from './website-files-candidate.js';
import {scriptImports} from './website-scripts.js';
import {LocalExportManifest} from './local-export-manifest.js';
import {LocalExport} from './local-export.js';
import {websiteEdition,isWithdrawalRelease} from './website-withdrawal-edition.js';
import {remoteTransferStatus,publishWebsiteTransfer} from './website-remote-transfer.js';
import {websitePublishTarget} from './website-publish-target.js';
import {verifyPublicationCandidate} from './retained-publication-files.js';
import {enforcePublishingLimits,writeRemoteFiles} from './publishing.js';
import {prepareDeploymentInventory,assertDeploymentInventory,recordDeploymentInventory,verifyLiveFiles,LiveVerificationError} from './publication-live.js';
import {readGithubOwnership,githubBlobHash,protectedGithubPath,writeGithubOwnedEntries} from './github-publication-plan.js';
import {GithubPlanIndex,githubPlanReader} from './github-plan-index.js';
import {GithubBlobBody} from './github-blob-body.js';
import {githubRefusal} from './github-answer.js';
import {recordRelease} from './website-release-ledger.js';
import {assertPublicationApproval} from './website-review.js';
import {operationStage,operationAdvance,operationTotal} from './operation-progress.js';

// Site-wide files a full publication generates from every page; a page publication never sends them.
export const PAGE_PUBLICATION_HELD=new Set(['publication.json','sitemap.xml','robots.txt']);
const pageName=name=>/\.html?$/i.test(name);
export function pageFileKind(name){
 if(/\.css$/i.test(name))return 'stylesheet';
 if(/\.m?js$/i.test(name))return 'script';
 if(/\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i.test(name))return 'picture';
 if(/\.(?:mp4|webm|ogv|ogg|mp3|wav|m4a|aac|flac|opus|vtt)$/i.test(name))return 'media';
 return pageName(name)?'page':'file';
}
// A reference written in a page, as the name of a website file: the query (a stylesheet's ?v=
// fingerprint) and fragment are not part of the file; a folder address names its index page.
// Website file names never hold spaces or escapes, so an escaped reference names no website file,
// as everywhere else in the editor (websiteLocalURL).
export function pageLocalName(value,from){
 if(typeof value!=='string')return null;
 let plain=value.trim().split('#')[0].split('?')[0];
 if(!plain)return null;
 if(plain.endsWith('/'))plain+='index.html';
 return websiteLocalURL(plain,from);
}
function* elements(root){
 const pending=[root];
 while(pending.length){const node=pending.pop();if(node.tagName)yield node;if(node.content)pending.push(node.content);for(const child of node.childNodes??[])pending.push(child);}
}
const attribute=(node,name)=>node.attrs?.find(row=>row.name===name)?.value;
const candidates=value=>String(value??'').split(',').map(part=>part.trim().split(/\s+/)[0]).filter(Boolean);
// The website files a page uses and the site pages it links to, by their names.
export function pageReferences(html,page){
 const files=new Set(),links=new Set(),styles=[];
 const use=value=>{const name=pageLocalName(value,page);if(!name||name===page)return;if(pageName(name))links.add(name);else files.add(name);};
 for(const node of elements(parse(html))){
  const tag=node.tagName;
  if(tag==='a'||tag==='area')use(attribute(node,'href'));
  else if(tag==='link'){
   const rel=(attribute(node,'rel')??'').toLowerCase().split(/\s+/);
   if(['stylesheet','icon','apple-touch-icon','preload','manifest'].some(kind=>rel.includes(kind)))use(attribute(node,'href'));
  }
  else if(tag==='img'||tag==='source'){use(attribute(node,'src'));for(const value of candidates(attribute(node,'srcset')))use(value);}
  else if(['audio','video','track','script','embed','iframe'].includes(tag)){use(attribute(node,'src'));if(tag==='video')use(attribute(node,'poster'));}
  else if(tag==='object')use(attribute(node,'data'));
  if(tag==='style')styles.push((node.childNodes??[]).map(child=>child.value??'').join(''));
  const inline=attribute(node,'style');if(inline)styles.push(inline);
 }
 for(const css of styles)for(const url of websiteCSSURLs(decodedWebsiteCSS(css))){const name=pageLocalName(url,page);if(name&&!pageName(name))files.add(name);}
 return {files,links};
}
const same=(a,b)=>!!a&&!!b&&a.bytes===b.bytes&&a.sha256===b.sha256;
const describe=(name,content)=>({path:name,kind:pageFileKind(name),bytes:contentSize(content),sha256:contentHash(content)});
const text=async(content,signal)=>(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8');

// Which files of the exported website this page needs, and how each stands against what is live.
// files: the full export (name → content); live: what the destination holds (name → {bytes,sha256});
// pages: the website's saved pages ({path,title}).
export async function classifyPagePublication({path,files,live,pages=[],signal}){
 const titleOf=name=>pages.find(row=>row.path===name)?.title||name;
 if(!files.has(path)){
  // A draft or private page is not part of the publication: there is nothing to send.
  if(pages.some(row=>row.path===path))return {state:'private',path,title:titleOf(path)};
  throw new AppError('NOT_FOUND');
 }
 const sheets=new Map();
 const sheetFiles=async name=>{
  if(!sheets.has(name)){
   const found=new Set();
   for(const url of websiteCSSURLs(decodedWebsiteCSS(await text(files.get(name),signal)))){const target=pageLocalName(url,name);if(target&&!pageName(target))found.add(target);}
   sheets.set(name,found);
  }
  return sheets.get(name);
 };
 const scripts=new Map();
 const scriptFiles=async name=>{
  if(!scripts.has(name))scripts.set(name,/\.js$/.test(name)?scriptImports(await text(files.get(name),signal),name):new Set());
  return scripts.get(name);
 };
 // A page uses what it names and what its style sheets name.
 const uses=async name=>{
  const found=pageReferences(await text(files.get(name),signal),name);
  for(const ref of [...found.files])if(pageFileKind(ref)==='stylesheet'&&files.has(ref))for(const inner of await sheetFiles(ref))found.files.add(inner);
  // An author's script brings the modules it imports, like a style sheet the files it names.
  const pending=[...found.files].filter(ref=>pageFileKind(ref)==='script'&&files.has(ref));
  while(pending.length)for(const inner of await scriptFiles(pending.pop()))if(!found.files.has(inner)){found.files.add(inner);if(files.has(inner))pending.push(inner);}
  return found;
 };
 // The page, and every published page it links to that is not live yet, with the pages those link
 // to in turn: they go together, so the live website never gets a broken link. Links to a draft,
 // private or missing page still stop it, named with the page that holds the link.
 const together=new Map([[path,await uses(path)]]),blockers=[],named=new Set();
 for(const [from,found] of together)for(const name of [...found.links].sort()){
  if(together.has(name)||files.has(name)&&live.has(name))continue;
  if(files.has(name)){signal?.throwIfAborted();together.set(name,await uses(name));continue;}
  if(named.has(name))continue;named.add(name);
  const known=pages.some(row=>row.path===name);
  blockers.push({path:name,title:titleOf(name),reason:known?'private':'missing',...(from===path?{}:{from:{path:from,title:titleOf(from)}})});
 }
 const own=new Set();for(const found of together.values())for(const ref of found.files)own.add(ref);
 const others=[...files.keys()].filter(name=>!together.has(name)&&pageName(name)&&live.has(name)),usedBy=new Map();
 for(const name of others){signal?.throwIfAborted();for(const ref of (await uses(name)).files)usedBy.set(ref,(usedBy.get(ref)??0)+1);}
 const page={...describe(path,files.get(path))};page.changed=!same(live.get(path),page);
 const linked=[...together.keys()].filter(name=>name!==path).sort().map(name=>({...describe(name,files.get(name)),title:titleOf(name)}));
 const send=[],shared=[],unchanged=[];
 for(const name of [...own].sort()){
  if(PAGE_PUBLICATION_HELD.has(name)||!files.has(name))continue;
  const file=describe(name,files.get(name)),current=live.get(name);
  if(same(current,file)){unchanged.push(file);continue;}
  if(!current){send.push(file);continue;}
  const otherPages=usedBy.get(name)??0;
  if(file.kind==='stylesheet'||file.kind==='script'||otherPages>0)shared.push({...file,otherPages,everyPage:others.length>0&&otherPages===others.length});
  else send.push(file);
 }
 const nothing=!page.changed&&!linked.length&&!send.length&&!shared.length;
 return {state:blockers.length?'blocked':nothing?'current':'ready',path,title:titleOf(path),page,linked,send,shared,unchanged,blockers,livePages:others.length};
}

// The live file list after the publication: every live file stays, the sent files replace or join them.
export function mergedPageManifest(live,sent){
 const members=[],replaced=new Map(sent.map(file=>[file.path,file]));
 for(const [path,row] of live){
  if(path==='publication.json')continue;
  const next=replaced.get(path)??row;replaced.delete(path);
  members.push({path,bytes:next.bytes,sha256:next.sha256});
 }
 for(const file of replaced.values())if(file.path!=='publication.json')members.push({path:file.path,bytes:file.bytes,sha256:file.sha256});
 return members;
}

// The files one page publication sends, with the merged publication.json. Its id names the
// whole live edition after the publication, as a full candidate's id names its edition.
export class WebsitePageCandidate extends WebsiteFilesCandidate{
 constructor(full,path,names,members){
  super(full.store,full.siteId,full.revision,names.map(name=>[name,full.files.get(name)]),{blockedValues:full.blockedValues,upload:full.upload});
  this.id=digest(serialize(members));this.reviewId=this.id;this.edition='website';this.scope='page';this.page=path;this.defaultPage=path;
  // The live edition holds every member, not only the files sent (publication-live-budget.js).
  this.manifestFiles=members.length;
  this.files.set('publication.json',serialize({formatVersion:2,generator:'Observanda',releaseId:this.id,projects:[],entries:[],files:members}));
 }
}

async function liveRows(metadata,ref){
 const rows=new Map();for await(const row of new LocalExportManifest(metadata).entries(ref))rows.set(row.path,{bytes:row.bytes,sha256:row.sha256});return rows;
}
const remoteLabel=config=>config.publicUrl||(config.kind==='github'?config.github.owner+'/'+config.github.repository+(config.github.directory?'/'+config.github.directory:''):config[config.kind]?.directory??'');
// What the website's current destination holds, from its own record of the last delivery.
export async function livePagePublication(target){
 const metadata=target.workspace;
 const selected=await websitePublishTarget(metadata,async()=>{const saved=await target.read();return {...saved,transfer:await remoteTransferStatus(target,saved)};});
 if(selected.kind==='folder'){
  const owner=await new LocalExport(metadata).delivered(selected.directory);
  if(owner?.pending)throw new AppError('PUBLISH_PENDING');
  if(!owner?.releaseId||isWithdrawalRelease(owner.releaseId))throw new AppError('PAGE_PUBLISH_FIRST');
  return {basis:{kind:'folder',directory:selected.directory,releaseId:owner.releaseId},destination:{kind:'folder',label:selected.directory},rows:await liveRows(metadata,owner.files)};
 }
 if(selected.kind!=='remote')throw new AppError('PAGE_PUBLISH_DESTINATION');
 const {receipt,config,etag,destinationKey,transfer}=selected.destination;
 // An earlier transfer whose outcome is open is settled first, as before any upload to this destination.
 if(transfer?.uncertain)throw new AppError('PUBLISH_PENDING');
 if(!receipt?.fileInventory||isWithdrawalRelease(receipt.releaseId))throw new AppError('PAGE_PUBLISH_FIRST');
 return {basis:{kind:config.kind,destinationKey,configEtag:etag,releaseId:receipt.releaseId,commit:receipt.commit??null},destination:{kind:config.kind,label:remoteLabel(config)},rows:await liveRows(metadata,receipt.fileInventory)};
}

const brief=file=>({path:file.path,kind:file.kind,bytes:file.bytes});
function planSummary(revision,live,result,full){
 const base={revision,path:result.path,title:result.title,state:result.state,destination:live.destination,basedOn:live.basis.releaseId,editionId:full.id};
 if(result.state==='private')return {...base,id:digest(serialize({revision,path:result.path,basis:live.basis,state:'private'})),page:null,linked:[],send:[],shared:[],unchanged:0,blockers:[]};
 const id=digest(serialize({revision,path:result.path,basis:live.basis,page:result.page.sha256,linked:result.linked.map(f=>[f.path,f.sha256]),send:result.send.map(f=>[f.path,f.sha256]),shared:result.shared.map(f=>[f.path,f.sha256]),blockers:result.blockers.map(f=>f.path)}));
 return {...base,id,page:{path:result.page.path,changed:result.page.changed,bytes:result.page.bytes},linked:result.linked.map(file=>({...brief(file),title:file.title})),send:result.send.map(brief),
  shared:result.shared.map(file=>({...brief(file),otherPages:file.otherPages,everyPage:file.everyPage})),unchanged:result.unchanged.length,blockers:result.blockers,livePages:result.livePages};
}

// GitHub: one commit on top of the branch head the last delivery left, changing only the sent paths.
async function deployGithubPage(target,candidate,config,{journal,save,signal,uploads,basis,previous}){
 const c=config.github,base='/repos/'+c.owner+'/'+c.repository,prefix=c.directory?c.directory+'/':'';
 const call=(route,method='GET',data,missing=false)=>{signal?.throwIfAborted();return target.github(base+route,method,data,missing,signal);};
 if(!journal.parent){
  const repo=await call('');if(!repo.permissions?.push||!Number.isSafeInteger(repo.id))throw new AppError('PUBLISH_REMOTE');
  const ownership=await readGithubOwnership(target,config,previous);if(!ownership||ownership.repositoryId!==repo.id)throw new AppError('PUBLISH_OWNERSHIP');
  const head=(await call('/git/ref/heads/'+c.branch,'GET',undefined,true))?.object?.sha??null;
  // The branch must still be where the last delivery left it.
  if(!head||head!==basis.commit)throw new AppError('PAGE_PUBLISH_CHANGED');
  for(const name of candidate.files.keys())if(protectedGithubPath(prefix+name))throw new AppError('PUBLISH_CONFLICT');
  const commit=await call('/git/commits/'+head);if(typeof commit?.tree?.sha!=='string')throw githubRefusal('commit');
  Object.assign(journal,{repositoryId:repo.id,parent:head,baseTree:commit.tree.sha,ownership:ownership.document,entries:[],uploadedCount:0,total:candidate.files.size,createdAt:new Date().toISOString()});await save(journal);
 }
 uploads?.start(journal.uploadedCount,candidate.files.size);
 let position=0;
 for(const [name,content] of candidate.files){
  if(position++<journal.uploadedCount)continue;
  const body=new GithubBlobBody(content),expected=await githubBlobHash(content,{signal}),blob=await call('/git/blobs','POST',body);
  if(blob?.sha!==expected)throw githubRefusal('upload');
  journal.entries.push({path:prefix+name,mode:'100644',type:'blob',sha:blob.sha});journal.uploadedCount++;await save(journal);uploads?.confirmed(1,body.size);
 }
 uploads?.phase('remoteActivate');
 // The files Observanda owns in the branch after the commit, recorded before the branch moves.
 if(!journal.owned){
  const owned=githubPlanReader(target.workspace,{document:journal.ownership},{signal}),next=new GithubPlanIndex(target.workspace,{version:1,collections:{entries:null}},{signal});
  const replaced=new Map(journal.entries.map(entry=>[entry.path,entry]));
  for await(const entry of owned.values('entries')){const value=replaced.get(entry.path)??entry;replaced.delete(entry.path);await next.add('entries',value.path,value);}
  for(const entry of replaced.values())await next.add('entries',entry.path,entry);
  journal.owned=(await next.finish()).collections.entries;await save(journal);
 }
 if(!journal.tree){const tree=await call('/git/trees','POST',{base_tree:journal.baseTree,tree:journal.entries});if(typeof tree?.sha!=='string')throw githubRefusal('tree');journal.tree=tree.sha;await save(journal);}
 if(!journal.commit){
  const identity={name:'Observanda Publisher',email:'publisher@observanda.invalid',date:journal.createdAt};
  const commit=await call('/git/commits','POST',{message:'Publish page '+candidate.page+' (Observanda release '+candidate.id+')',tree:journal.tree,parents:[journal.parent],author:identity,committer:identity});
  if(!/^[a-f0-9]{40}$/.test(commit?.sha??''))throw githubRefusal('commit');journal.commit=commit.sha;await save(journal);
 }
 const latest=(await call('/git/ref/heads/'+c.branch,'GET',undefined,true))?.object?.sha??null;
 if(latest===journal.parent){
  // Never erased: the branch may have moved even if the answer was lost (settleWebsiteTransfer).
  journal.pushAttempted=true;await save(journal);
  await call('/git/refs/heads/'+c.branch,'PATCH',{sha:journal.commit,force:false});
 }else if(latest!==journal.commit)throw new AppError('PAGE_PUBLISH_CHANGED');
 uploads?.phase('remoteConfirm');
 if((await call('/git/ref/heads/'+c.branch)).object?.sha!==journal.commit)throw new AppError('PUBLISH_STALE');
 const status=c.pages===false?'uploaded-repository-only':previous?.status==='uploaded-pages-setup-required'?previous.status:'uploaded-awaiting-pages';
 return {releaseId:candidate.id,commit:journal.commit,at:new Date().toISOString(),status};
}

// Sends the page to a remote destination without removing anything there. Runs inside the
// website's transfer writer (publishWebsiteTransfer), so it never overlaps another publication.
async function deployRemotePage(target,candidate,config,key,basis,{journal,save,signal,uploads,fileInventory}){
 const receipts=await target.readFile(target.receiptsFile,{}),previous=receipts[key]??null;
 if(!journal.liveInventory&&(previous?.releaseId!==basis.releaseId||(previous?.commit??null)!==basis.commit))throw new AppError('PAGE_PUBLISH_CHANGED');
 await verifyPublicationCandidate(candidate,{signal,remoteProgress:true});
 await enforcePublishingLimits(candidate,config);
 await target.authorizeCandidate(candidate);
 if((await target.read()).etag!==basis.configEtag)throw new AppError('PAGE_PUBLISH_CHANGED');
 const rows=new LocalExportManifest(target.workspace);
 const paths=async function*(){for await(const row of rows.entries(fileInventory))yield row.path;};
 const prepared=journal.liveInventory??await prepareDeploymentInventory(target.workspace,key,paths());
 await assertDeploymentInventory(target.workspace,key,prepared,journal.receipt);
 if(!journal.liveInventory){journal.liveInventory=prepared;await save(journal);}
 const options={journal,save,guard:async()=>{},signal,uploads},owner=await target.workspace.deploymentOwnerId();
 let receipt;
 if(config.kind==='ssh'){
  // A new release made on the server from the current one, with the sent files written over it,
  // then switched in as the existing SSH publication switches every release.
  const checksums=async function*(){for await(const row of rows.entries(fileInventory)){signal?.throwIfAborted();yield row.sha256+'  '+row.path+'\n';}};
  receipt=await target.ssh.deploy(await target.serverDestination(config),candidate,owner,{...options,indexedFiles:true,staging:target.staging(),base:{files:fileInventory.root.count,checksums,release:basis.releaseId}});
 }else if(config.kind==='sftp'||config.kind==='ftp'){
  receipt=await target.deployRemote(config,candidate,owner,{...options,keepOthers:true});
 }else if(config.kind==='github')receipt=await deployGithubPage(target,candidate,config,{...options,basis,previous});
 else throw new AppError('PUBLISH_CONFIG');
 receipt={...receipt,fileInventory};journal.receipt=receipt;await save(journal);
 await target.workspace.withPublicationMetadataBatch(async()=>{
  if(config.kind==='sftp'||config.kind==='ftp')await writeRemoteFiles(target.workspace,journal.record,journal.remote);
  if(config.kind==='github')await writeGithubOwnedEntries(target.workspace,key,{entries:journal.owned,repositoryId:journal.repositoryId,commit:receipt.commit,releaseId:receipt.releaseId});
  await recordDeploymentInventory(target.workspace,key,receipt,journal.liveInventory);
  const latest=await target.readFile(target.receiptsFile,{});latest[key]=receipt;await target.workspace.writeMetadata('.observanda/publishing-receipts.json',serialize(latest));
 });
 return receipt;
}

// The sent files and the new publication.json, read over HTTPS from the live website.
async function checkLivePage(target,candidate,config,signal){
 const base=target.liveBase(config);if(!base)return {state:'noAddress'};
 const builder=new LocalExportManifest(target.workspace).builder('files');
 for(const [path,content] of candidate.files)await builder.append({path,bytes:contentSize(content),sha256:contentHash(content)});
 const manifest=candidate.files.get('publication.json');
 const expected={releaseId:candidate.id,manifestHash:contentHash(manifest),manifestBytes:contentSize(manifest),manifestFiles:candidate.files.size-1,fileInventory:await builder.finish()};
 try{
  let done=0,total;
  const verification=await operationStage('remoteLiveCheck',{unit:'files'},()=>verifyLiveFiles(target.liveRequest,base,expected,{fileManifest:new LocalExportManifest(target.workspace),removedCount:0,signal,
   progress:value=>{if(total===undefined){total=value.total;operationTotal(total);}operationAdvance(value.done-done);done=value.done;}}));
  return {state:'verified',files:verification.files,at:verification.at,hostAdded:verification.hostAdded};
 }catch(error){
  if(!(error instanceof LiveVerificationError))throw error;
  // GitHub Pages builds the website after the push, so a page can need a moment to show.
  return {state:'notLive',issue:error.issue,building:config.kind==='github'&&config.github.pages!==false};
 }
}

// One page of one website, for the editor and for agents: plan() says what would go, publish()
// sends it. ctx: {store,siteId,revision,path,target (the website's Publisher),blockedValues,signal,
// uploadSignal,ownerId,version,check,withPublication,recordRemote(transfer),afterSend(paths,versions)}.
export function websitePagePublication(ctx){
 const {store,siteId,revision,path,target,signal}=ctx;
 if(typeof path!=='string'||!pageName(path)||!/^[a-f0-9]{64}$/.test(revision??''))throw new AppError('INVALID');
 async function prepare(){
  const live=await livePagePublication(target);
  const full=await websiteEdition(store,siteId,revision,'website',{blockedValues:ctx.blockedValues??[],upload:true});
  const pages=await store.scope(async()=>(await store.current(siteId,revision)).pages.map(page=>({path:page.path,title:page.title??''})),{signal});
  const result=await classifyPagePublication({path,files:full.files,live:live.rows,pages,signal});
  return {live,full,result,summary:planSummary(revision,live,result,full)};
 }
 async function sendFolder(prepared,candidate){
  const metadata=target.workspace,directory=prepared.live.basis.directory;let verified=false;
  const local=new LocalExport(metadata,{fileOwner:{
   locked:(_directory,task)=>store.scope(task,{publication:siteId,signal}),
   completed:plan=>recordRelease(metadata,{releaseId:plan.releaseId,revision,version:ctx.version??null,edition:'website',scope:'page',page:path,destination:{kind:'folder',directory:plan.directory},completedAt:plan.completedAt}),
   candidate:async reviewId=>{
    if(reviewId!==candidate.reviewId)throw new AppError('STALE');
    if(!verified){await operationStage('folderVerify',{unit:'files',total:candidate.files.size},()=>candidate.verify({signal,onFile:()=>operationAdvance()}));verified=true;}
    return candidate;
   }}});
  const planned=await operationStage('folderCompare',{unit:'files'},()=>local.plan({reviewId:candidate.reviewId,directory,page:{path,releaseId:prepared.live.basis.releaseId}}));
  // A file changed in the folder by hand since the last publication is never overwritten.
  if(planned.counts.conflict){await local.discard({id:planned.id}).catch(()=>{});throw new AppError('LOCAL_EXPORT_CHANGED');}
  const applied=await operationStage('folderWrite',{unit:'files'},()=>local.apply({id:planned.id,reviewed:true}));
  return {receipt:{releaseId:applied.releaseId,at:applied.completedAt,directory:applied.directory},live:{state:'folder'}};
 }
 async function sendRemote(prepared,candidate){
  const saved=await target.read(),basis=prepared.live.basis;
  if(!saved.configured||saved.etag!==basis.configEtag||saved.destinationKey!==basis.destinationKey)throw new AppError('PAGE_PUBLISH_CHANGED');
  const manifest=candidate.files.get('publication.json'),builder=new LocalExportManifest(target.workspace).builder('files');
  for(const member of prepared.members)await builder.append(member);
  await builder.append({path:'publication.json',bytes:contentSize(manifest),sha256:contentHash(manifest)});
  const fileInventory=await builder.finish();
  const run=()=>publishWebsiteTransfer(target,candidate,{configEtag:saved.etag,id:randomUUID(),ownerId:ctx.ownerId,signal:ctx.uploadSignal,
   page:{path,fileInventory,deploy:options=>deployRemotePage(target,candidate,saved.config,saved.destinationKey,basis,options)}});
  let result;
  try{result=await (ctx.withPublication??(work=>work()))(run);}
  catch(error){if(error?.code==='GITHUB_PUBLICATION_BUSY')throw new AppError('PAGE_PUBLISH_BUSY');throw error;}
  await ctx.recordRemote?.(result.transfer);
  // Cloudflare's cache of the sent files is cleared before the live check (ctx.afterSend); its outcome never fails the page.
  const cloudflare=await ctx.afterSend?.([...candidate.files.keys()],new Map([...candidate.files].filter(([name])=>/\.(?:css|m?js)$/i.test(name)).map(([name,content])=>[name,contentHash(content)])))??null;
  return {receipt:result.receipt,transfer:result.transfer,...(cloudflare?{cloudflare}:{}),live:await checkLivePage(target,candidate,saved.config,signal)};
 }
 return {
  async plan(){const prepared=await prepare();await store.checkRevision(siteId,revision);return prepared.summary;},
  // planId: the plan the person saw; without one, the page goes only when nothing needs a choice
  // (no linked pages going with it, no shared files, no blockers), and otherwise the plan comes back
  // to be shown.
  async publish({planId=null,includeShared=false}={}){
   if(planId!==null&&!/^[a-f0-9]{64}$/.test(planId??'')||typeof includeShared!=='boolean')throw new AppError('INVALID');
   return store.protectUpload(new Map(),async protect=>{
    const prepared=await prepare(),{summary,result,full}=prepared;protect(full.files);
    if(planId!==null&&planId!==summary.id)throw new AppError('PAGE_PUBLISH_CHANGED');
    if(summary.state==='private'||summary.state==='current')return {sent:false,plan:summary};
    if(summary.state==='blocked'){if(planId===null)return {sent:false,plan:summary};throw new AppError('PAGE_PUBLISH_BLOCKED');}
    if(planId===null&&(summary.shared.length||summary.linked.length))return {sent:false,plan:summary};
    await ctx.check?.();
    await assertPublicationApproval(target.workspace,full);
    const chosen=[result.page,...result.linked,...result.send,...(includeShared?result.shared:[])];
    prepared.members=mergedPageManifest(prepared.live.rows,chosen);
    const candidate=new WebsitePageCandidate(full,path,chosen.map(file=>file.path),prepared.members);
    const sent=prepared.live.basis.kind==='folder'?await sendFolder(prepared,candidate):await sendRemote(prepared,candidate);
    return {sent:true,plan:summary,releaseId:candidate.id,files:chosen.map(brief),waiting:includeShared?[]:summary.shared,...sent};
   });
  }
 };
}
