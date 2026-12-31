// Signing in with Observanda's own GitHub App, published by Seigr Lab. GitHub's device flow shows
// the person a short code to enter on github.com; Observanda holds no client secret and needs none.
// The tokens GitHub gives belong to this computer, never to a workspace: they are kept with the
// server passwords (host-credentials.js), encrypted for this computer's device key, or for this
// session only where there is no device key store. Only github.com and api.github.com are contacted.
import {AppError} from '../errors.js';
import {hostCredentialKey} from '../host-credentials.js';
import {githubLogin} from './credential-helper.js';

export const GITHUB_APP=Object.freeze({
 clientId:'Iv23liXHiJu0CBHQMLnA',
 page:'https://github.com/apps/observanda',
 // GitHub opens the account chooser here; an account that already has the app goes to its settings.
 install:'https://github.com/apps/observanda/installations/new'
});
const DEVICE_CODE='https://github.com/login/device/code',ACCESS_TOKEN='https://github.com/login/oauth/access_token',VERIFICATION='https://github.com/login/device';
const DEVICE_GRANT='urn:ietf:params:oauth:grant-type:device_code';
// A token is renewed when it has less than this left, so a publication never starts on one about to end.
const RENEW_MS=10*60*1000,MAX_ACCOUNTS=16;
const token=value=>typeof value==='string'&&/^[A-Za-z0-9_]{20,255}$/.test(value);
const seconds=value=>Number.isSafeInteger(value)&&value>0&&value<=10*365*24*3600;
const identity=login=>({protocol:'github-app',host:'github.com',port:443,user:login.toLowerCase()});
// The list of signed-in accounts, kept apart from their tokens; '#' never appears in a GitHub login.
const INDEX=Object.freeze({protocol:'github-app',host:'github.com',port:443,user:'#accounts'});

function pause(ms,signal){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(new AppError('GITHUB_SIGNIN_CANCELLED'));
  const stop=()=>{clearTimeout(timer);reject(new AppError('GITHUB_SIGNIN_CANCELLED'));};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
  signal?.addEventListener('abort',stop,{once:true});
 });
}

export class GithubAppCredentials{
 constructor({credentials,request=fetch,now=()=>Date.now(),sleep=pause,clientId=GITHUB_APP.clientId}={}){
  if(!credentials)throw new AppError('INVALID');
  this.credentials=credentials;this.request=request;this.now=now;this.sleep=sleep;this.clientId=clientId;
  this.writes=Promise.resolve();this.renewals=new Map();
 }
 async available(){return true;}
 // GitHub's OAuth endpoints answer errors as 200 with an error field, so the field decides.
 async post(url,fields,{signal}={}){
  let response;
  try{response=await this.request(url,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded','User-Agent':'Observanda'},body:new URLSearchParams(fields).toString(),redirect:'error',signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(30000)])});}
  catch{throw new AppError(signal?.aborted?'GITHUB_SIGNIN_CANCELLED':'PUBLISH_REMOTE');}
  const answer=await response.json().catch(()=>null);
  if(!answer||typeof answer!=='object'||Array.isArray(answer))throw new AppError('PUBLISH_REMOTE');
  if(!response.ok&&!answer.error)throw new AppError('PUBLISH_REMOTE');
  return answer;
 }
 async api(route,{method='GET',access,signal}={}){
  let response;
  try{response=await this.request('https://api.github.com'+route,{method,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+access,'User-Agent':'Observanda','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(30000)])});}
  catch{throw new AppError(signal?.aborted?'GITHUB_SIGNIN_CANCELLED':'PUBLISH_REMOTE');}
  if(response.status===401)throw new AppError('GITHUB_RECONNECT');
  if(response.status===403)throw new AppError(response.headers.get('X-RateLimit-Remaining')==='0'?'GITHUB_RATE_LIMIT':'GITHUB_PERMISSION');
  if(response.status===404)return null;
  if(!response.ok)throw new AppError('PUBLISH_REMOTE');
  return response.status===204?{}:response.json().catch(()=>{throw new AppError('PUBLISH_REMOTE');});
 }
 // What GitHub gave, checked before anything is kept. Without expiring tokens there is no refresh token.
 tokens(answer){
  if(!token(answer.access_token)||String(answer.token_type??'bearer').toLowerCase()!=='bearer')throw new AppError('GITHUB_CREDENTIALS');
  const at=this.now(),expiring=answer.expires_in!==undefined;
  if(expiring&&(!seconds(answer.expires_in)||!token(answer.refresh_token)||!seconds(answer.refresh_token_expires_in)))throw new AppError('GITHUB_CREDENTIALS');
  return {access:answer.access_token,expires:expiring?at+answer.expires_in*1000:null,refresh:expiring?answer.refresh_token:null,refreshExpires:expiring?at+answer.refresh_token_expires_in*1000:null};
 }
 async authorize({signal,onVerification}={}){
  const code=await this.post(DEVICE_CODE,{client_id:this.clientId},{signal});
  if(code.error)throw new AppError(code.error==='device_flow_disabled'?'GITHUB_APP_DEVICE_FLOW':'GITHUB_CREDENTIALS');
  if(typeof code.device_code!=='string'||!code.device_code||code.device_code.length>200||typeof code.user_code!=='string'||!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code.user_code)||code.verification_uri!==VERIFICATION||!seconds(code.expires_in))throw new AppError('GITHUB_CREDENTIALS');
  onVerification?.({url:VERIFICATION,code:code.user_code});
  let interval=Math.max(5,Number.isSafeInteger(code.interval)?code.interval:5)*1000;
  const deadline=this.now()+Math.min(code.expires_in,900)*1000;
  for(;;){
   await this.sleep(interval,signal);
   if(this.now()>deadline)throw new AppError('GITHUB_SIGNIN_TIMEOUT');
   const answer=await this.post(ACCESS_TOKEN,{client_id:this.clientId,device_code:code.device_code,grant_type:DEVICE_GRANT},{signal});
   if(answer.error==='authorization_pending')continue;
   // GitHub asks for a slower pace: its interval when it gives one, otherwise five seconds more.
   if(answer.error==='slow_down'){interval=Number.isSafeInteger(answer.interval)&&answer.interval>0?answer.interval*1000:interval+5000;continue;}
   if(answer.error==='expired_token')throw new AppError('GITHUB_SIGNIN_TIMEOUT');
   if(answer.error==='access_denied')throw new AppError('GITHUB_SIGNIN_DENIED');
   if(answer.error==='device_flow_disabled')throw new AppError('GITHUB_APP_DEVICE_FLOW');
   if(answer.error)throw new AppError('GITHUB_CREDENTIALS');
   return this.tokens(answer);
  }
 }
 async login(access,{signal}={}){const user=await this.api('/user',{access,signal});if(!user||!githubLogin(user.login))throw new AppError('GITHUB_CREDENTIALS');return user.login;}
 async index(){try{const list=JSON.parse(await this.credentials.read(INDEX));return Array.isArray(list)?list.filter(githubLogin):[];}catch{return [];}}
 change(fn){const next=this.writes.then(async()=>{const list=await this.index(),updated=fn(list);await (updated.length?this.credentials.save(INDEX,JSON.stringify(updated),{remember:!this.credentials.session?.has?.(hostCredentialKey(INDEX))}):this.credentials.forget(INDEX));});this.writes=next.catch(()=>{});return next;}
 async entry(login){
  let value;try{value=JSON.parse(await this.credentials.read(identity(login)));}catch{return null;}
  if(!value||!githubLogin(value.login)||value.login.toLowerCase()!==login.toLowerCase()||!token(value.access)||value.refresh!==null&&!token(value.refresh))return null;
  return value;
 }
 async has(login){return githubLogin(login)&&!!await this.entry(login);}
 async accounts(){const list=[];for(const login of await this.index())if(await this.has(login))list.push(login);return [...new Set(list)].sort((a,b)=>a.localeCompare(b,'en'));}
 async keep(value){
  const key=identity(value.login),remember=!this.credentials.session?.has?.(hostCredentialKey(key));
  await this.credentials.save(key,JSON.stringify({login:value.login,access:value.access,expires:value.expires,refresh:value.refresh,refreshExpires:value.refreshExpires}),{remember});
 }
 // GitHub gives a new pair on every renewal and the old refresh token stops working, so renewals
 // of one account never overlap and the new pair is kept before it is used.
 async renew(value){
  const key=value.login.toLowerCase();
  if(!this.renewals.has(key))this.renewals.set(key,(async()=>{
   try{
    if(!value.refresh||value.refreshExpires!==null&&value.refreshExpires<=this.now()){await this.forget(value.login);throw new AppError('GITHUB_RECONNECT');}
    const answer=await this.post(ACCESS_TOKEN,{client_id:this.clientId,grant_type:'refresh_token',refresh_token:value.refresh});
    if(answer.error==='bad_refresh_token'){await this.forget(value.login);throw new AppError('GITHUB_RECONNECT');}
    if(answer.error)throw new AppError('GITHUB_CREDENTIALS');
    const renewed={login:value.login,...this.tokens(answer)};await this.keep(renewed);return renewed;
   }finally{this.renewals.delete(key);}
  })());
  return this.renewals.get(key);
 }
 async credential(login,{signal,interactive=false,onVerification}={}){
  if(interactive){
   const tokens=await this.authorize({signal,onVerification}),signedIn=await this.login(tokens.access,{signal});
   return {login:signedIn,token:tokens.access,expiresAt:tokens.expires,source:'app',tokens};
  }
  if(!githubLogin(login))throw new AppError('INVALID');
  let value=await this.entry(login);if(!value)throw new AppError('GITHUB_RECONNECT');
  if(value.expires!==null&&value.expires-this.now()<RENEW_MS)value=await this.renew(value);
  return {login:value.login,token:value.access,expiresAt:value.expires,source:'app'};
 }
 async store(credentials){
  if(credentials?.source!=='app'||!credentials.tokens||!githubLogin(credentials.login)||credentials.tokens.access!==credentials.token)throw new AppError('GITHUB_CREDENTIALS');
  const list=await this.index();if(list.length>=MAX_ACCOUNTS&&!list.some(login=>login.toLowerCase()===credentials.login.toLowerCase()))throw new AppError('GITHUB_ACCOUNTS_FULL');
  await this.keep({login:credentials.login,...credentials.tokens});
  await this.change(list=>[...list.filter(login=>login.toLowerCase()!==credentials.login.toLowerCase()),credentials.login]);
 }
 async forget(login){if(!githubLogin(login))throw new AppError('INVALID');await this.credentials.forget(identity(login));await this.change(list=>list.filter(item=>item.toLowerCase()!==login.toLowerCase()));}
 // Where the app is installed for this account: each account or organization it reaches, and
 // whether it reaches all of that owner's repositories or only those chosen for it.
 async installations(access,{signal}={}){
  const found=[];
  for(let page=1;page<=10;page++){
   const answer=await this.api('/user/installations?per_page=100&page='+page,{access,signal});
   if(!answer||!Array.isArray(answer.installations))throw new AppError('PUBLISH_REMOTE');
   for(const item of answer.installations)if(Number.isSafeInteger(item?.id)&&githubLogin(item.account?.login)&&['all','selected'].includes(item.repository_selection))found.push({id:item.id,owner:item.account.login,kind:item.account.type==='Organization'?'organization':'user',selection:item.repository_selection});
   if(answer.installations.length<100)break;
  }
  return found;
 }
 // Whether an installation reaches the repository: always for one that reaches all of its owner's
 // repositories, otherwise only when the repository is among those chosen for it. A public
 // repository stays readable to the app without being chosen, so reading it proves nothing.
 // null when the list is longer than can be read here.
 async reaches(access,installation,repositoryId,{signal}={}){
  if(installation?.selection==='all')return true;
  if(!Number.isSafeInteger(installation?.id)||!Number.isSafeInteger(repositoryId))throw new AppError('INVALID');
  for(let page=1;page<=10;page++){
   const answer=await this.api('/user/installations/'+installation.id+'/repositories?per_page=100&page='+page,{access,signal});
   if(!answer||!Array.isArray(answer.repositories))throw new AppError('PUBLISH_REMOTE');
   if(answer.repositories.some(item=>item?.id===repositoryId))return true;
   if(answer.repositories.length<100)return false;
  }
  return null;
 }
 // Adds a repository to an installation that reaches only chosen repositories. GitHub allows this
 // to a person who administers the repository, as its creator does.
 async grant(access,installation,repositoryId,{signal}={}){
  if(installation.selection!=='selected')return;
  if(!Number.isSafeInteger(installation.id)||!Number.isSafeInteger(repositoryId))throw new AppError('INVALID');
  // GitHub may refuse this to the app's own sign-in; the person then adds the repository on GitHub.
  let answer;try{answer=await this.api('/user/installations/'+installation.id+'/repositories/'+repositoryId,{method:'PUT',access,signal});}
  catch(error){if(error instanceof AppError&&error.code==='GITHUB_PERMISSION')throw new AppError('GITHUB_APP_REACH');throw error;}
  if(!answer)throw new AppError('GITHUB_APP_REACH');
 }
}
