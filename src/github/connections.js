import {createHash,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {atomicWrite,assertRegular} from '../storage.js';
import {AppError} from '../errors.js';
import {GithubCredentialHelper,githubLogin} from './credential-helper.js';
import {GithubAppCredentials} from './app-credentials.js';
import {GithubSignInHelpers} from './sign-in-helpers.js';

// Account identities and bindings are local preferences. Credentials belong to
// this computer (the GitHub App's tokens with the server passwords, Git Credential
// Manager's in the OS credential store) and never travel in workspace copies.
// A cached token is used only while it has this long left; then it is read again and renewed.
const CACHE_MARGIN_MS=5*60*1000;
export class GithubConnections{
 constructor({file,helper,request=fetch,hostCredentials=null}={}){
  this.file=file;this.request=request;this.helper=helper??new GithubSignInHelpers({app:hostCredentials?new GithubAppCredentials({credentials:hostCredentials,request}):null,manager:new GithubCredentialHelper({directory:file+'.helper',namespace:'observanda-'+createHash('sha256').update(path.resolve(file)).digest('hex').slice(0,24)})});this.pending=null;this.writes=Promise.resolve();this.cache=new Map();this.epoch=0;
 }
 key(root){return createHash('sha256').update(path.resolve(root)).digest('hex');}
 async read(){const stat=await assertRegular(this.file,{missing:true});if(!stat)return {version:1,bindings:{}};if(stat.size>262144)throw new AppError('GITHUB_CONNECTION_DAMAGED');try{const v=JSON.parse(await readFile(this.file,'utf8'));if(v.version!==1||Object.keys(v).sort().join()!=='bindings,version'||!v.bindings||Array.isArray(v.bindings)||typeof v.bindings!=='object'||Object.keys(v.bindings).length>512||Object.entries(v.bindings).some(([key,a])=>!/^[a-f0-9]{64}$/.test(key)||!a||Object.keys(a).sort().join()!=='id,login'||!Number.isSafeInteger(a.id)||a.id<=0||!githubLogin(a.login)))throw Error();return v;}catch{throw new AppError('GITHUB_CONNECTION_DAMAGED');}}
 async update(fn){const next=this.writes.then(async()=>{const data=await this.read();await fn(data);await atomicWrite(this.file,JSON.stringify(data));});this.writes=next.catch(()=>{});return next;}
 async identify(token,{signal}={}){
  let response;try{response=await this.request('https://api.github.com/user',{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'User-Agent':'Observanda','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(30000)])});}catch{throw new AppError(signal?.aborted?'GITHUB_SIGNIN_CANCELLED':'PUBLISH_REMOTE');}
  if(response.status===401)throw new AppError('GITHUB_RECONNECT');if(!response.ok)throw new AppError('PUBLISH_REMOTE');const user=await response.json();if(!Number.isSafeInteger(user.id)||user.id<=0||!githubLogin(user.login))throw new AppError('GITHUB_CREDENTIALS');return {id:user.id,login:user.login};
 }
 async source(login){return login&&this.helper.source?await this.helper.source(login).catch(()=>null):login?'manager':null;}
 async methods(){return this.helper.methods?await this.helper.methods():{app:false,manager:await this.helper.available()};}
 async summary(root){const selected=(await this.read()).bindings[this.key(root)]??null;return {selected,connected:!!selected&&!this.cache.get(selected.login)?.rejected,source:await this.source(selected?.login)};}
 async status(root){const selected=(await this.read()).bindings[this.key(root)]??null,available=await this.helper.available();let accounts=[],error=null;if(available)try{accounts=await this.helper.accounts();}catch(e){error=e instanceof AppError?e.code:'GITHUB_CREDENTIALS';}
  const pending=this.pending?.root===root?this.pending:null;return {available,methods:await this.methods(),source:await this.source(selected?.login),accounts,selected,connected:!!selected&&accounts.some(login=>login.toLowerCase()===selected.login.toLowerCase())&&!this.cache.get(selected.login)?.rejected,error,signIn:pending?{id:pending.id,state:pending.state,error:pending.error??null,...(pending.state==='waiting'&&pending.verification?{verification:pending.verification}:{})}:null};
 }
// method: 'app' (Observanda's GitHub App, the default) or 'manager' (Git Credential Manager).
 async start(root,{method='app'}={}){
  if(!['app','manager'].includes(method))throw new AppError('INVALID');
  if(this.changing||this.selecting||['waiting','saving'].includes(this.pending?.state))throw new AppError('GITHUB_SIGNIN_BUSY');
  const pending=this.pending={id:randomUUID(),root,state:'waiting',controller:new AbortController()},epoch=this.epoch;
  pending.promise=(async()=>{
   if(!await this.helper.available())throw new AppError('GITHUB_HELPER_MISSING');
   const credentials=await this.helper.credential(undefined,{interactive:true,method,signal:pending.controller.signal,onVerification:verification=>{
    if(!pending.controller.signal.aborted&&epoch===this.epoch&&verification?.url==='https://github.com/login/device'&&/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(verification.code))pending.verification=verification;
   }}),account=await this.identify(credentials.token,{signal:pending.controller.signal});
   if(pending.controller.signal.aborted||epoch!==this.epoch)throw new AppError('GITHUB_SIGNIN_CANCELLED');
   if(account.login.toLowerCase()!==credentials.login.toLowerCase())throw new AppError('GITHUB_CREDENTIALS');
   pending.state='saving';await this.helper.store(credentials);await this.update(data=>{data.bindings[this.key(root)]=account;});this.cache.set(account.login,{token:credentials.token,id:account.id,expiresAt:credentials.expiresAt??null});pending.state='completed';
  })().catch(error=>{pending.error=pending.controller.signal.aborted?'GITHUB_SIGNIN_CANCELLED':error instanceof AppError?error.code:'GITHUB_CREDENTIALS';pending.state=pending.error==='GITHUB_SIGNIN_CANCELLED'?'cancelled':'failed';}).finally(()=>{delete pending.verification;});
  return {id:pending.id,state:pending.state};
 }
 async cancel(root){if(this.pending?.root===root){if(this.pending.state==='waiting'){this.epoch++;this.pending.controller.abort();}await this.pending.promise;}return this.status(root);}
 async choose(root,login){
  if(this.changing||this.selecting||['waiting','saving'].includes(this.pending?.state))throw new AppError('GITHUB_SIGNIN_BUSY');if(!githubLogin(login))throw new AppError('INVALID');
  const epoch=++this.epoch;this.selecting=true;
  this.selection=(async()=>{const credentials=await this.helper.credential(login),account=await this.identify(credentials.token);if(account.login.toLowerCase()!==login.toLowerCase())throw new AppError('GITHUB_CREDENTIALS');await this.update(data=>{if(epoch!==this.epoch)throw new AppError('GITHUB_SIGNIN_CANCELLED');data.bindings[this.key(root)]=account;});if(epoch===this.epoch)this.cache.set(account.login,{token:credentials.token,id:account.id,expiresAt:credentials.expiresAt??null});})();
  try{await this.selection;return await this.status(root);}finally{this.selecting=false;}
 }
 async token(root){const epoch=this.epoch;if(this.changing||this.selecting||this.pending?.root===root&&['waiting','saving'].includes(this.pending.state))throw new AppError('GITHUB_SIGNIN_BUSY');const account=(await this.read()).bindings[this.key(root)];if(epoch!==this.epoch||!account)throw new AppError('GITHUB_RECONNECT');const known=this.cache.get(account.login);if(known?.rejected)throw new AppError('GITHUB_RECONNECT');if(known?.id===account.id&&(!known.expiresAt||known.expiresAt-Date.now()>CACHE_MARGIN_MS))return known.token;
  const credentials=await this.helper.credential(account.login),verified=await this.identify(credentials.token);if(epoch!==this.epoch||verified.id!==account.id)throw new AppError('GITHUB_RECONNECT');this.cache.set(account.login,{token:credentials.token,id:verified.id,expiresAt:credentials.expiresAt??null});return credentials.token;
 }
 // Where Observanda's GitHub App reaches for owner: null when the account did not sign in with the
 // app (nothing to check), otherwise its installation there, or GITHUB_APP_NOT_INSTALLED.
 async installation(root,owner,{signal}={}){
  const account=(await this.read()).bindings[this.key(root)];if(!account||await this.source(account.login)!=='app')return null;
  const token=await this.token(root),found=(await this.helper.app.installations(token,{signal})).find(item=>item.owner.toLowerCase()===String(owner).toLowerCase());
  if(!found)throw new AppError('GITHUB_APP_NOT_INSTALLED');return found;
 }
 // Every installation of the app this account reaches; null when it did not sign in with the app.
 async installations(root,{signal}={}){const account=(await this.read()).bindings[this.key(root)];if(!account||await this.source(account.login)!=='app')return null;return this.helper.app.installations(await this.token(root),{signal});}
 // Whether the app's installation reaches the repository (see GithubAppCredentials.reaches).
 async reaches(root,installation,repositoryId,{signal}={}){if(!installation)return null;return this.helper.app.reaches(await this.token(root),installation,repositoryId,{signal});}
 async grant(root,installation,repositoryId,{signal}={}){if(!installation)return;await this.helper.app.grant(await this.token(root),installation,repositoryId,{signal});}
 async reject(root){const account=(await this.read()).bindings[this.key(root)];if(account)this.cache.set(account.login,{rejected:true});}
 async disconnect(root,{forget=false}={}){if(this.changing)throw new AppError('GITHUB_SIGNIN_BUSY');this.changing=true;try{await this.clear();const account=(await this.read()).bindings[this.key(root)];await this.update(data=>{delete data.bindings[this.key(root)];if(forget&&account)for(const [key,a] of Object.entries(data.bindings))if(a.id===account.id)delete data.bindings[key];});if(account&&forget)await this.helper.forget(account.login);return await this.status(root);}finally{this.changing=false;}}
 async clear(){this.epoch++;if(this.pending?.state==='waiting')this.pending.controller.abort();await Promise.allSettled([this.pending?.promise,this.selection]);this.cache.clear();}
 async forgetWorkspace(root){await this.clear();if(!await assertRegular(this.file,{missing:true}))return;await this.update(data=>{delete data.bindings[this.key(root)];});}
 async relocate(previous,root){
  if(this.changing||this.selecting||['waiting','saving'].includes(this.pending?.state))throw new AppError('GITHUB_SIGNIN_BUSY');
  const from=this.key(previous),to=this.key(root);if(from===to)return;
  await this.update(data=>{
   // Retry-safe if preferences could not be saved after this update. Preserve
   // an account explicitly chosen at the destination; never copy a credential.
   if(data.bindings[from]&&!data.bindings[to])data.bindings[to]=data.bindings[from];
   delete data.bindings[from];
  });
 }
 forWorkspace(root){return {summary:()=>this.summary(root),status:()=>this.status(root),start:options=>this.start(root,options),installation:(owner,options)=>this.installation(root,owner,options),installations:options=>this.installations(root,options),reaches:(installation,repositoryId,options)=>this.reaches(root,installation,repositoryId,options),grant:(installation,repositoryId,options)=>this.grant(root,installation,repositoryId,options),cancel:()=>this.cancel(root),choose:login=>this.choose(root,login),token:()=>this.token(root),reject:()=>this.reject(root),disconnect:options=>this.disconnect(root,options),clear:()=>this.clear()};}
}
