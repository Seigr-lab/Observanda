import {githubPlanReader,githubReviewKinds,githubRemovedPaths} from './github-plan-index.js';
import {verifyPublicationCandidate} from './retained-publication-files.js';
import {liveManifestReceipt} from './publication-live-budget.js';
import {LocalExportManifest} from './local-export-manifest.js';
import {deploymentInventory,recordDeploymentInventory,prepareDeploymentInventory,assertDeploymentInventory,deploymentInventoryPaths,verifyLiveFiles,LiveVerificationError} from './publication-live.js';
import {publicationText} from './web/publication-messages.js';
import {deploymentUncertain} from './publication-deployment-state.js';
import {indexedGithubFilePlan,githubPlanReview,admitGithubPlan,githubDirectory,githubPagesProtection,githubArchiveBranch,readGithubOwnership,writeGithubOwnership} from './github-publication-plan.js';
import {githubTreeRecords} from './github-trees.js';
import {deployGithub} from './github-deployment.js';
import {GithubBlobBody} from './github-blob-body.js';
import {contentSize} from './file-content.js';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import { Workspace, digest, serialize } from './storage.js';
import { AppError } from './errors.js';
import {githubRefusal,githubRequestStep} from './github-answer.js';
import { SSHHost } from './ssh-host.js';
import {deployRemoteSite,validRemoteFiles} from './remote-site-publishing.js';
import {SFTPTransport,sftpPath} from './sftp-transfer.js';
import {FTPTransport} from './ftp-transfer.js';
import {ServerLogins,serverIdentity,ftpPasswordIdentity} from './server-logins.js';
import {publicHttpsRequest} from './public-https.js';
import {githubActionsEnabled} from './github/destination-check.js';

export const defaultPublishing = () => ({ kind: 'github', github: { owner: '', repository: '', branch: 'main', pages: false, directory: '' }, ssh: { login: '', directory: '' }, sftp: { login: '', directory: '', allowExisting: false }, ftp: { login: '', directory: '', allowExisting: false }, publicUrl: '' });
// A server destination names one of the workspace's server logins (shared by
// every website, server-logins.js) and this website's own folder on it.
export const SERVER_KINDS=['ssh','sftp','ftp'];
// Logins belong to the whole workspace: a website's publication workspace
// keeps its own metadata apart, so they are always read from its base.
const serverLoginsOf=workspace=>new ServerLogins(workspace.baseWorkspace??workspace);
// Hosts reached over SFTP (no server shell needed) or FTP/FTPS publish into
// their web folder in place (remote-site-publishing.js).
export const REMOTE_SITE_KINDS=['sftp','ftp'];
const loginId=value=>value===''||/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
// SSH runs shell commands in the folder, so its names are restricted further.
// SSH publishes releases beside a link, so it needs a folder of its own. FTP and SFTP
// publish into the web folder itself, which on shared hosting is often the account's
// top folder /; publishing there removes only files its own record lists.
const serverFolder=(kind,value)=>kind==='ssh'?/^\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+$/.test(value):sftpPath(value);
// The shape of a server destination; whether its values are usable is checked
// field by field (destinationIssues) when it is the chosen destination.
const serverShape=(kind,v)=>keys(v,kind==='ssh'?['login','directory']:['login','directory','allowExisting'])&&loginId(v.login)&&string(v.directory,1000)&&(kind==='ssh'||typeof v.allowExisting==='boolean');
export const pagesSource = pages => pages ? {build_type:pages.build_type,branch:pages.source?.branch??null,path:pages.source?.path??null,cname:pages.cname??null} : null;
const keys = (v, list) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === list.length && list.every(k => Object.hasOwn(v, k));
const string = (s, n = 500) => typeof s === 'string' && s.length <= n && !/[\x00-\x1f]/.test(s);
const part = s => string(s, 100) && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(s) && !['.', '..'].includes(s);
// Each unusable value of a destination, as {field, problem}: field is the
// value's place in the configuration (github.owner, sftp.directory, publicUrl)
// and problem names what is wrong, so the editor can mark and explain it.
function destinationIssues(c){
  const issues=[],add=(field,problem)=>issues.push({field,problem}),hidden=()=>{throw new AppError('PUBLISH_CONFIG');};
  if(c.kind==='github'){
    for(const key of ['owner','repository'])if(!c.github[key])add('github.'+key,'required');else if(!part(c.github[key]))add('github.'+key,'name');
    if(!c.github.branch)add('github.branch','required');else if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(c.github.branch))add('github.branch','branch');
  }else{
    // Values of a destination that is not chosen are kept, but must stay well formed.
    if(!['owner','repository','branch'].every(k=>string(c.github[k],100)))hidden();
    const v=c[c.kind];
    if(v.login==='')add(c.kind+'.login','required');
    if(!v.directory)add(c.kind+'.directory','required');
    else if(!serverFolder(c.kind,v.directory)||v.directory.split('/').some(p=>p==='.'||p==='..'))add(c.kind+'.directory',c.kind==='ssh'?'serverPath':'folder');
  }
  if(Object.hasOwn(c.github,'directory')&&!githubDirectory(c.github.directory)){if(c.kind==='github')add('github.directory','directory');else hidden();}
  if(c.publicUrl){
    let url=null;try{if(string(c.publicUrl,1000))url=new URL(c.publicUrl);}catch{}
    if(!url)add('publicUrl','address');
    else if(url.protocol!=='https:')add('publicUrl','https');
    else if(url.username||url.password||url.search||url.hash)add('publicUrl','address');
  }
  return issues;
}
export function validatePublishing(c) {
  if(c?.limits){if(!['github','ssh'].every(k=>Object.hasOwn(c.limits,k))||Object.keys(c.limits).some(k=>!['github','ssh',...REMOTE_SITE_KINDS].includes(k))||!Object.values(c.limits).every(v=>keys(v,['maxFileBytes','maxTotalBytes'])&&Object.values(v).every(n=>Number.isSafeInteger(n)&&n>=0)))throw new AppError('PUBLISH_CONFIG');}
  const fields=Object.keys(c??{}).filter(key=>key!=='limits'&&!REMOTE_SITE_KINDS.includes(key));
  if (!c || typeof c!=='object' || fields.length!==4 || !['kind', 'github', 'ssh', 'publicUrl'].every(k=>Object.hasOwn(c,k)) || !['github', ...SERVER_KINDS].includes(c.kind) || SERVER_KINDS.some(kind=>(Object.hasOwn(c,kind)||c.kind===kind)&&!serverShape(kind,c[kind])) || !c.github || !['owner','repository','branch'].every(k=>Object.hasOwn(c.github,k)) || Object.keys(c.github).some(k=>!['owner','repository','branch','pages','directory'].includes(k)) || Object.hasOwn(c.github,'pages')&&typeof c.github.pages!=='boolean' || ['owner','repository','branch','directory'].some(k=>Object.hasOwn(c.github,k)&&typeof c.github[k]!=='string') || typeof c.publicUrl!=='string') throw new AppError('PUBLISH_CONFIG');
  const issues=destinationIssues(c);if(issues.length)throw new AppError('PUBLISH_CONFIG',issues);
  return c;
}

export class Publisher {
  constructor(root, { request = fetch, liveRequest = publicHttpsRequest, ssh = new SSHHost(), sftp=null, ftp=new FTPTransport(), hostCredentials=null, connection=null, workspace=null, authorizeCandidate=null } = {}, vault = null) {
    this.workspace = workspace??new Workspace(root,vault); this.request = request; this.liveRequest = liveRequest; this.ssh = ssh; this.token = null; this.connection=connection;
    this.sftp=sftp; this.ftp=ftp; this.hostCredentials=hostCredentials;
    this.authorizeCandidate=authorizeCandidate;
    this.settingsFile = path.join(root, '.observanda', 'publishing.json');
    this.receiptsFile = path.join(root, '.observanda', 'publishing-receipts.json');
  }
  async readFile(file, fallback, limit=1024*1024) {
    try {
      const raw=await this.workspace.readMetadata(path.relative(this.workspace.root,file).split(path.sep).join('/'),limit);
      return raw===null?fallback:JSON.parse(raw);
    } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  }
  async read() {
    const config = await this.readFile(this.settingsFile, null);
    if (config) validatePublishing(config);
    const receipts=await this.readFile(this.receiptsFile,{}),receipt=config?receipts[this.destinationKey(config)]??null:null,etag=config?digest(serialize(config)):'new';
    // A check of one public URL/configuration cannot verify a later one. Keep
    // the historical receipt on disk, but do not present it as current proof.
    if(receipt?.verification?.configEtag!==etag&&receipt)delete receipt.verification;
    const account=this.connection?await this.connection.summary():null;
    let server=null;
    if(config&&SERVER_KINDS.includes(config.kind)&&config[config.kind].login){
      const login=(await serverLoginsOf(this.workspace).read()).logins.find(item=>item.id===config[config.kind].login&&item.protocol===config.kind)??null;
      server=login?{id:login.id,name:login.name,protocol:login.protocol,host:login.host,port:login.port,user:login.user,...(login.protocol==='ftp'?{security:login.security,password:this.hostCredentials?{saved:await this.hostCredentials.has(ftpPasswordIdentity(login)),persistent:this.hostCredentials.persistent()}:null}:{})}:{missing:true};
    }
    return { receipt, config: config ?? defaultPublishing(), etag, destinationKey:config?this.destinationKey(config):null, configured: !!config, connected: !!this.token||!!account?.connected, temporaryToken:!!this.token, account:account?.selected??null, server };
  }
  async save(config, etag) {
    validatePublishing(config);
    return this.workspace.withLock(async () => {
      const current=await this.read();if(current.etag!==etag)throw new AppError('PUBLISH_STALE');
      if(current.configured){
        const active=await this.workspace.readMetadata('.observanda/deployment-active/'+this.destinationKey(current.config)+'.json',4096);
        if(active){const {id}=JSON.parse(active);if(!/^[a-f0-9-]{36}$/.test(id))throw new AppError('JOB_DAMAGED');
          const deployment=JSON.parse(await this.workspace.readMetadata('.observanda/deployments/'+id+'.json',16*1024*1024)),job=JSON.parse(await this.workspace.readMetadata('.observanda/jobs/'+id+'.json',1048576));
          if(['queued','running'].includes(job.state)||deploymentUncertain(deployment.journal,deployment.intent.config.kind)&&this.destinationKey(config)===this.destinationKey(current.config))throw new AppError('PUBLISH_PENDING');
        }
      }
      await this.workspace.writeMetadata('.observanda/publishing.json', serialize(config)); return this.read();
    });
  }
  async github(route, method = 'GET', data, allowMissing = false, signal) {
    const token=this.token??await this.connection?.token();if (!token) throw new AppError('PUBLISH_AUTH');
    let response,sourceError;const streaming=data instanceof GithubBlobBody,controller=streaming?new AbortController():null,requestSignal=AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(30000)]);
    async function* stream(){try{yield* data.chunks({signal:AbortSignal.any([requestSignal,controller.signal])});}catch(error){sourceError=error;throw error;}}
    const body=streaming?stream():data?JSON.stringify(data):undefined;
    try { response = await this.request('https://api.github.com' + route, { method, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Observanda', ...(data ? { 'Content-Type': 'application/json' } : {}),...(streaming?{'Content-Length':String(data.length)}:{}) }, ...(data ? { body } : {}),...(streaming?{duplex:'half'}:{}), redirect: 'error', signal:requestSignal }); } catch { signal?.throwIfAborted(); if(sourceError)throw sourceError;throw new AppError('PUBLISH_REMOTE'); }
    finally{if(streaming){controller.abort();await body.return().catch(()=>{});}}
    if(response.status===401&&!this.token){await this.connection?.reject();throw new AppError('GITHUB_RECONNECT');}
    // A refusal keeps the step it stopped and GitHub's own message, so the transfer says which request was denied and why.
    if(response.status===403){const answer=await response.json().catch(()=>null);throw new AppError(response.headers.get('X-GitHub-SSO')?.includes('required')?'GITHUB_ORGANIZATION_AUTH':response.headers.get('X-RateLimit-Remaining')==='0'?'GITHUB_RATE_LIMIT':'GITHUB_PERMISSION',githubRefusal(githubRequestStep(method,route),403,answer?.message).details);}
    if (response.status === 404 && allowMissing) return null;
    if (response.status === 409 && method === 'GET' && route.includes('/git/ref/heads/')) {
      const detail=await response.json().catch(()=>null);
      if(detail?.message==='Git Repository is empty.')throw new AppError('PUBLISH_EMPTY_REPO');
    }
    if (response.status === 401) throw new AppError('PUBLISH_AUTH');
    if (!response.ok) { const answer = await response.json().catch(() => null); throw githubRefusal(githubRequestStep(method, route), response.status, answer?.message); }
    if (response.status === 204) return {};
    return response.json();
  }
  // Observanda's GitHub App reaches only the owners it is installed on; null when the account
  // did not sign in with the app (a temporary token or Git Credential Manager reach everything).
  async githubInstallation(owner){return this.token?null:await this.connection?.installation?.(owner)??null;}
  async githubInstallationReaches(installation,repositoryId){return this.token?null:await this.connection?.reaches?.(installation,repositoryId)??null;}
  async githubInstallations(){return this.token?null:await this.connection?.installations?.()??null;}
  // Where the app is installed on owner, and whether that installation reaches the repository: null
  // when the account did not sign in with the app; GITHUB_APP_NOT_INSTALLED when it is not on owner.
  async githubAppReach(owner,repositoryId){
    const installation=await this.githubInstallation(owner);if(!installation)return null;
    return {installation,reaches:await this.connection.reaches(installation,repositoryId)};
  }
  async grantRepository(installation,repositoryId){if(installation&&!this.token)await this.connection.grant(installation,repositoryId);}
  async connect(token) {
    if (typeof token !== 'string' || !/^[a-zA-Z0-9_]{20,255}$/.test(token)) throw new AppError('PUBLISH_AUTH');
    this.token = token;
    try { const user = await this.github('/user'); return { connected: true, account: user.login }; }
    catch (e) { this.token = null; throw e; }
  }
  async buildDestinationPlan(candidate, configEtag, {signal,replaceExisting=false,archiveBranch=null,onProgress=async()=>{},write}={}) {
    if(typeof replaceExisting!=='boolean'||archiveBranch!==null&&(!replaceExisting||!githubArchiveBranch(archiveBranch)))throw new AppError('INVALID');
    signal?.throwIfAborted();
    const remote=(route,missing=false)=>{signal?.throwIfAborted();return this.github(route,'GET',undefined,missing,signal);};
    await verifyPublicationCandidate(candidate,{signal,remoteProgress:this.workspace.websiteContext===true});
    const saved=await this.read();
    if(!saved.configured||saved.etag!==configEtag||saved.config.kind!=='github')throw new AppError('PUBLISH_STALE');
    const c=saved.config.github,base=`/repos/${c.owner}/${c.repository}`,repo=await remote(base);
    if(!repo.permissions?.push||!Number.isSafeInteger(repo.id))throw new AppError('PUBLISH_REMOTE');
    const ref=await remote(base+'/git/ref/heads/'+c.branch,true),head=ref?.object?.sha??null;
    let files=[],baseTree=null;
    if(head){
      const commit=await remote(base+'/git/commits/'+head);baseTree=commit.tree?.sha;
      files=githubTreeRecords(route=>remote(base+route),baseTree,{signal});
    }else{
      const initial=await remote(base+'/git/ref/heads/'+encodeURIComponent(repo.default_branch),true);
      if(!initial)throw new AppError('PUBLISH_EMPTY_REPO');
    }
    if(archiveBranch&&(!head||archiveBranch===c.branch||await remote(base+'/git/ref/heads/'+archiveBranch,true)))throw new AppError('PUBLISH_ARCHIVE_BRANCH');
    const remotePages=c.pages===false?null:await remote(base+'/pages',true),pages=pagesSource(remotePages);
    const previous=(await this.readFile(this.receiptsFile,{}))[this.destinationKey(saved.config)];
    const setup=await this.readFile(path.join(this.workspace.root,'.observanda/repository-setup.json'),null);
    let initialized=false;
    if(setup&&/^[a-f0-9-]{36}$/.test(setup.id)){
      const operation=await this.readFile(path.join(this.workspace.root,'.observanda/repository-setups/'+setup.id+'.json'),null),job=await this.readFile(path.join(this.workspace.root,'.observanda/jobs/'+setup.id+'.json'),null);
      initialized=job?.state==='completed'&&operation?.journal.repositoryId===repo.id&&operation?.journal.initialHead===head;
    }
    const ownership=await readGithubOwnership(this,saved.config,previous);
    if(ownership&&ownership.repositoryId!==repo.id)throw new AppError('PUBLISH_OWNERSHIP');
    const changes=await indexedGithubFilePlan(this.workspace,candidate,files,ownership,c.directory??'',{signal,replaceExisting,onProgress,write});
    return admitGithubPlan({version:replaceExisting?3:2,...(replaceExisting?{replacement:{policy:1,directory:c.directory??'',archiveBranch},pagesProtection:githubPagesProtection(remotePages)}:{}),id:randomUUID(),releaseId:candidate.id,configEtag,repositoryId:repo.id,baseTree,head,pages,requiresReview:replaceExisting||!!head&&head!==previous?.commit&&!initialized||!!pages&&(pages.build_type!=='legacy'||pages.branch!==c.branch||pages.path!=='/')||changes.counts.conflicts>0||changes.counts.removed>0,...changes});
  }
  async reviewDestination(candidate,configEtag,{signal,replaceExisting=false,archiveBranch=null,onProgress=async()=>{},beforeCommit=async()=>{},write}={}){
    const plan=await this.buildDestinationPlan(candidate,configEtag,{signal,replaceExisting,archiveBranch,onProgress,write}),saved=await this.read();
    await (write??(operation=>this.workspace.withLock(operation)))(async()=>{
      signal?.throwIfAborted();
      if((await this.read()).etag!==configEtag)throw new AppError('PUBLISH_STALE');
      signal?.throwIfAborted();
      await beforeCommit();
      await this.workspace.writeMetadata('.observanda/publishing-plan/'+this.destinationKey(saved.config)+'.json',serialize(plan));
    });
    return githubPlanReview(this.workspace,plan);
  }
  async readDestinationPlan(candidate,configEtag,{destinationReview,destinationReviewed}={}) {
    if(destinationReview===undefined)return null;
    const saved=await this.read(),plan=await this.readFile(path.join(this.workspace.root,'.observanda/publishing-plan/'+this.destinationKey(saved.config)+'.json'),null,16*1024*1024);
    if(!plan||![2,3].includes(plan.version)||plan.id!==destinationReview||plan.configEtag!==configEtag||saved.etag!==configEtag||plan.releaseId!==candidate.id||plan.requiresReview&&destinationReviewed!==true)throw new AppError('PUBLISH_STALE');
    if(plan.version===3&&(plan.replacement.directory!==(saved.config.github.directory??'')||destinationReviewed!==true))throw new AppError('PUBLISH_STALE');
    if(githubPlanReader(this.workspace,plan).count('conflicts'))throw new AppError('PUBLISH_CONFLICT');
    return admitGithubPlan(plan);
  }
  async destinationPlanPage({id,configEtag,kind,offset=0},expectedReleaseId){
    if(!githubReviewKinds.includes(kind))throw new AppError('INVALID');
    const saved=await this.read(),plan=await this.readFile(path.join(this.workspace.root,'.observanda/publishing-plan/'+this.destinationKey(saved.config)+'.json'),null,16*1024*1024);
    if(!plan||plan.id!==id||saved.etag!==configEtag||plan.configEtag!==configEtag||expectedReleaseId!==undefined&&plan.releaseId!==expectedReleaseId)throw new AppError('PUBLISH_STALE');
    const page=await githubPlanReader(this.workspace,admitGithubPlan(plan)).page(kind,{offset});return {...page,items:page.items.map(row=>row.path)};
  }
  async check({plan=null,reviewExisting=false}={}) {
    const saved = await this.read(); if (!saved.configured) throw new AppError('PUBLISH_CONFIG');
    const c = saved.config;
    if (c.kind === 'ssh') { await this.ssh.check(await this.serverDestination(c)); return { message: 'SSH authentication and required server tools verified. Upload has not started.' }; }
    if (REMOTE_SITE_KINDS.includes(c.kind)) return this.checkRemoteSite(c);
    const base = `/repos/${c.github.owner}/${c.github.repository}`;
    const repo = await this.github(base);
    // A public repository reads well for an app that may not change it: say so before anything is sent.
    if(repo?.permissions?.push){const reach=await this.githubAppReach(c.github.owner,repo.id);if(reach?.reaches===false)throw new AppError('GITHUB_APP_REPOSITORY');}
    const ref = await this.github(`${base}/git/ref/heads/${c.github.branch}`, 'GET', undefined, true);
    const receipts = await this.readFile(this.receiptsFile, {}), previous = receipts[this.destinationKey(c)];
    if (plan && ((ref?.object?.sha??null)!==plan.head||repo.id!==plan.repositoryId)) throw new AppError('PUBLISH_STALE');
    if (ref && ref.object?.sha !== previous?.commit && !plan && !reviewExisting) throw new AppError('PUBLISH_OWNERSHIP');
    if (!repo.permissions?.push) throw new AppError('PUBLISH_REMOTE');
    // Git's reference API cannot initialize a repository with no commits.
    if (!ref) { const initial = await this.github(`${base}/git/ref/heads/${encodeURIComponent(repo.default_branch)}`, 'GET', undefined, true); if (!initial) throw new AppError('PUBLISH_EMPTY_REPO'); }
    const pages = c.github.pages===false ? null : await this.github(`${base}/pages`, 'GET', undefined, true);
    if(plan?.replacement?.archiveBranch&&(plan.replacement.archiveBranch===c.github.branch||await this.github(base+'/git/ref/heads/'+plan.replacement.archiveBranch,'GET',undefined,true)))throw new AppError('PUBLISH_ARCHIVE_BRANCH');
    if(plan?.version===3&&JSON.stringify(githubPagesProtection(pages))!==JSON.stringify(plan.pagesProtection))throw new AppError('PUBLISH_STALE');
    if (plan && JSON.stringify(pagesSource(pages))!==JSON.stringify(plan.pages)) throw new AppError('PUBLISH_STALE');
    const pagesChange=pages&&(pages.build_type!=='legacy'||pages.source?.branch!==c.github.branch||pages.source?.path!=='/');
    if(pagesChange&&!plan&&!reviewExisting)throw new AppError('PUBLISH_PAGES');
    return { message: `${repo.private ? 'Private' : 'Public'} repository verified. ${ref ? ref.object.sha===previous?.commit?'Publication branch verified.':'Existing branch files will be reviewed before the first upload.' : 'The selected branch will be created.'} ${c.github.pages===false ? 'Upload only; Pages settings will not be changed.' : pagesChange ? 'Review the Pages source change before publishing.' : pages ? 'Pages source verified.' : 'Pages will be enabled on publication.'}` };
  }
  // The public address the destination serves: the configured one, or the GitHub Pages address.
  liveBase(c){return c.publicUrl || (c.kind === 'github' ? `https://${c.github.owner}.github.io/${c.github.repository.toLowerCase() === c.github.owner.toLowerCase() + '.github.io' ? '' : c.github.repository + '/'}${c.github.directory?c.github.directory+'/':''}` : '');}
  async verifyLive({configEtag,commit,deploymentId,signal,progress,beforeCommit=async()=>{}}={}) {
    const saved = await this.read(); if (!saved.configured) throw new AppError('PUBLISH_CONFIG');
    const receipts = await this.readFile(this.receiptsFile, {}), receipt = receipts[this.destinationKey(saved.config)];
    if (!receipt) throw new AppError('PUBLISH_REMOTE');
    if(configEtag!==undefined&&configEtag!==saved.etag||commit!==undefined&&commit!==receipt.commit)throw new AppError('PUBLISH_STALE');
    const c = saved.config, base = this.liveBase(c);
    if (!base) throw new AppError('PUBLISH_CONFIG');
    const key=this.destinationKey(c),inventory=await deploymentInventory(this.workspace,key);
    if(inventory&&(inventory.commit!==receipt.commit||inventory.releaseId!==receipt.releaseId))throw new AppError('PUBLISH_STALE');
    const store=async verification=>this.workspace.withLock(async()=>{
      signal?.throwIfAborted();await beforeCommit();
      const current=await this.read(),latest=await this.readFile(this.receiptsFile,{});
      if(current.etag!==saved.etag||latest[key]?.commit!==receipt.commit||latest[key]?.releaseId!==receipt.releaseId||deploymentId!==undefined&&(latest[key]?.deploymentId??null)!==deploymentId)throw new AppError('PUBLISH_STALE');
      verification.configEtag=saved.etag;latest[key]={...latest[key],verification};await this.workspace.writeMetadata('.observanda/publishing-receipts.json',serialize(latest));
      if(/^[a-f0-9-]{36}$/.test(receipt.deploymentId??''))await this.workspace.writeMetadata('.observanda/deployment-verifications/'+receipt.deploymentId+'.json',serialize(verification));
    });
    try{
      const fileOnly=this.workspace.websiteContext===true;
      if(fileOnly&&(!receipt.fileInventory||inventory?.version!==2))throw new LiveVerificationError('publication.json','metadata');
      const expected=fileOnly?receipt:await liveManifestReceipt(this.workspace,key,receipt);if(!expected)throw new LiveVerificationError('publication.json','metadata');
      const verification=await verifyLiveFiles(this.liveRequest,base,expected,{removed:deploymentInventoryPaths(this.workspace,inventory,'removed'),signal,progress,
        ...(fileOnly?{fileManifest:new LocalExportManifest(this.workspace),removedCount:inventory.removed.root?.count??0}:{})});
      await store(verification);return {verification,message:publicationText(verification.hostAdded?'liveVerifiedHostAdded':'liveVerified',{count:verification.files,removed:verification.removed,pages:verification.hostAdded})};
    }catch(error){
      if(!(error instanceof LiveVerificationError))throw error;
      await store({at:new Date().toISOString(),failed:true,issue:error.issue});
      // A GitHub Pages site that is not live because GitHub Actions is off says so.
      if(c.kind==='github'&&c.github.pages!==false&&await githubActionsEnabled(route=>this.github(`/repos/${c.github.owner}/${c.github.repository}`+route,'GET',undefined,true,signal))===false)throw new AppError('GITHUB_PAGES_ACTIONS_OFF');
      throw new AppError('PUBLISH_NOT_LIVE',[error.issue]);
    }
  }

  // A website's server destination: its login, resolved from the workspace's
  // server logins, with this website's folder. A missing or different login
  // asks the author to choose one again.
  // Local copies made for an upload stay inside this workspace.
  staging(){return path.join(this.workspace.root,'.observanda','publishing-staging');}
  async serverDestination(config){
    const target=config[config.kind],login=await serverLoginsOf(this.workspace).get(target.login);
    if(login.protocol!==config.kind)throw new AppError('PUBLISH_LOGIN');
    const {id,name,protocol,...access}=login;void id;void name;void protocol;
    return {...access,directory:target.directory,...(config.kind==='ssh'?{}:{allowExisting:target.allowExisting})};
  }
  // The protocol access of an SFTP or FTP destination. An FTP password is read
  // from this computer's credentials only when a session opens.
  async remoteSite(config){
    const c=await this.serverDestination(config);
    if(config.kind==='sftp')return {c,transport:this.sftp??new SFTPTransport({staging:this.staging()})};
    if(config.kind==='ftp'){const ftp=this.ftp,credentials=this.hostCredentials;return {c,transport:{open:async(value,options)=>{if(!credentials)throw new AppError('PUBLISH_PASSWORD');return ftp.open(value,{...options,password:await credentials.read(ftpPasswordIdentity(value))});}}};}
    throw new AppError('PUBLISH_CONFIG');
  }
  // The file record belongs to this website and to the server it was made on.
  remoteRecordKey(config,c){return this.destinationKey(config)+'-'+digest(serialize(serverIdentity({protocol:config.kind,...c}))).slice(0,16);}
  async deployRemote(config,candidate,owner,options){
    const {c,transport}=await this.remoteSite(config),record=this.remoteRecordKey(config,c),previousFiles=options.journal?.nonce?null:await readRemoteFiles(this.workspace,record);
    // The caller stores the record with the receipt, inside its own lock.
    options.journal.record??=record;if(options.journal.record!==record)throw new AppError('PUBLISH_STALE');
    return deployRemoteSite(transport,c,candidate,owner,{...options,previousFiles,allowExisting:c.allowExisting});
  }
  async checkRemoteSite(config){
    const {c,transport}=await this.remoteSite(config),session=await transport.open(c);
    try{
      const marker=await session.readText((c.directory==='/'?'':c.directory)+'/.observanda-owner',{missing:true});
      const entries=marker===null?await session.list(c.directory).catch(()=>[]):[];
      if(marker===null&&entries.length&&!c.allowExisting)throw new AppError('PUBLISH_OWNERSHIP');
      return {message:publicationText(marker===null?entries.length?'remoteCheckExisting':'remoteCheckEmpty':'remoteCheckOwned')};
    }finally{await session.close();}
  }
  destinationKey(config) {
    const destination=config.kind==='github'?Object.fromEntries(Object.entries(config.github).filter(([key,value])=>key!=='pages'&&(key!=='directory'||value!==''))):{login:config[config.kind].login,directory:config[config.kind].directory};
    return digest(serialize({kind:config.kind,destination}));
  }
  async deploy(candidate, expectedConfigEtag, workspaceId, review={},transfer) {
    const saved = await this.read();
    if (!saved.configured || saved.etag !== expectedConfigEtag) throw new AppError('PUBLISH_STALE');
    const config = saved.config;
    // The native SSH protocol verifies the candidate inside the writer lease
    // before contacting the host. Avoid reading every saved asset twice.
    if(!transfer||config.kind!=='ssh'||this.ssh.deploy!==SSHHost.prototype.deploy)await verifyPublicationCandidate(candidate,{signal:transfer?.signal,remoteProgress:!!transfer});
    let plan=transfer?.plan??await this.readDestinationPlan(candidate,expectedConfigEtag,review);
    if(!plan&&config.kind==='github'){plan=await this.buildDestinationPlan(candidate,expectedConfigEtag);if(plan.requiresReview)throw new AppError('PUBLISH_OWNERSHIP');}
    await enforcePublishingLimits(candidate,config);
    const inventoryKey=this.destinationKey(config),journal=transfer?.journal??{};
    const preparedInventory=journal.liveInventory??await prepareDeploymentInventory(this.workspace,inventoryKey,candidate.files.keys(),{removed:githubRemovedPaths(this.workspace,plan,config.github?.directory)});
    // Hold the workspace lock through publication so another writer cannot invalidate the review.
    const run=async () => {
      // The website editor proves the candidate is its current saved revision.
      if(!this.authorizeCandidate)throw new AppError('PUBLISH_CONFIG');
      await this.authorizeCandidate(candidate);
      if ((await this.read()).etag !== expectedConfigEtag) throw new AppError('PUBLISH_STALE');
      await assertDeploymentInventory(this.workspace,inventoryKey,preparedInventory,journal.receipt);
      if(transfer&&!journal.liveInventory){journal.liveInventory=preparedInventory;await transfer.save(journal);}
      const receipts = await this.readFile(this.receiptsFile, {}), key = this.destinationKey(config);
      const record=async value=>{
        if(transfer?.fileInventory)value.fileInventory=transfer.fileInventory;
        if(config.kind==='github')await writeGithubOwnership(this.workspace,key,journal);
        await recordDeploymentInventory(this.workspace,key,value,preparedInventory);
        receipts[key]=value;await this.workspace.writeMetadata('.observanda/publishing-receipts.json',serialize(receipts));
      };
      const persist=value=>this.workspace.withPublicationMetadataBatch?this.workspace.withPublicationMetadataBatch(()=>record(value)):record(value);
      const options={journal,save:transfer?.save??(async()=>{}),guard:async()=>{},signal:transfer?.signal,uploads:transfer?.uploads};
      let receipt;
      if (config.kind === 'ssh') {
        const owner=this.workspace.deploymentOwnerId?await this.workspace.deploymentOwnerId():this.workspace.websiteId??workspaceId;
        receipt=await this.ssh.deploy(await this.serverDestination(config),candidate,owner,{...options,indexedFiles:!!transfer,staging:this.staging()});
      }
      else if (REMOTE_SITE_KINDS.includes(config.kind)) {
        const owner=this.workspace.deploymentOwnerId?await this.workspace.deploymentOwnerId():this.workspace.websiteId??workspaceId;
        receipt=await this.deployRemote(config,candidate,owner,options);
        await writeRemoteFiles(this.workspace,journal.record,journal.remote);
      }
      else {
        receipt=await deployGithub(this,candidate,config,{...options,plan,pushed:persist});
      }
      if(config.kind==='ssh'||REMOTE_SITE_KINDS.includes(config.kind))await persist(receipt);
      return receipt;
    };
    return transfer?this.workspace.withTransferLease(run):this.workspace.withLock(run);
  }
}

// What a website's SFTP or FTP destination holds from Observanda, kept with
// that website's own publishing settings (website-workspace.js): each
// published path with the hash and size confirmed in place. It decides which
// files need no transfer and which earlier files may be removed.
export async function readRemoteFiles(workspace,key){
 const raw=await workspace.readMetadata('.observanda/publishing-remote-files/'+key+'.json',64*1024*1024);if(raw===null)return {};
 let value;try{value=JSON.parse(raw);}catch{throw new AppError('JOB_DAMAGED');}if(!validRemoteFiles(value))throw new AppError('JOB_DAMAGED');return value;
}
export async function writeRemoteFiles(workspace,key,files){if(!validRemoteFiles(files))throw new AppError('JOB_DAMAGED');await workspace.writeMetadata('.observanda/publishing-remote-files/'+key+'.json',serialize(files));}

export function enforcePublishingLimits(candidate,config){
 const policy=config.limits?.[config.kind]??{maxFileBytes:0,maxTotalBytes:0};let total=0;
 const check=content=>{const size=contentSize(content);total+=size;if(policy.maxFileBytes&&size>policy.maxFileBytes)throw new AppError('PUBLISH_POLICY');if(config.kind==='github'&&size>100*1024*1024)throw new AppError('PUBLISH_SIZE');};
 const finish=()=>{if(policy.maxTotalBytes&&total>policy.maxTotalBytes)throw new AppError('PUBLISH_POLICY');if(config.kind==='github'&&total>1000000000)throw new AppError('PUBLISH_SIZE');};
 const values=candidate.files.values();if(typeof values[Symbol.iterator]==='function'){for(const content of values)check(content);return finish();}
 return (async()=>{for await(const content of values)check(content);finish();})();
}
