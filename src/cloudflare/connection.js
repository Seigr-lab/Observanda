// The Cloudflare connection of this installation: one API token the person creates in their own
// Cloudflare account and pastes in Preferences → Integrations. It belongs to this computer, never
// to a workspace: it is kept with the FTP passwords (host-credentials.js) under a key of its own,
// encrypted for this computer's device key, or for this session only where there is no device
// key store. Seigr Lab receives nothing; only api.cloudflare.com is ever contacted.
import {AppError} from '../errors.js';
import {hostCredentialKey} from '../host-credentials.js';
import {CloudflareClient,validCloudflareToken} from './client.js';
import {analyticsReadable} from './analytics.js';

// The key the token is kept under, apart from every server password.
export const CLOUDFLARE_IDENTITY=Object.freeze({protocol:'cloudflare',host:'api.cloudflare.com',port:443,user:'api-token'});
// What each part of the integration needs, as Cloudflare names the token's permissions.
export const CLOUDFLARE_CAPABILITIES=Object.freeze([
 {id:'zone',permission:'Zone Read'},
 {id:'purge',permission:'Cache Purge'},
 {id:'analytics',permission:'Account Analytics Read'},
 {id:'sites',permission:'Account Settings Read'},
 {id:'dnsRead',permission:'DNS Read'},
 {id:'dnsEdit',permission:'DNS Write'},
 {id:'settings',permission:'Zone Settings Read'},
 {id:'bots',permission:'Bot Management Read'}
]);
const CACHE_MS=5*60*1000,CACHE_ENTRIES=64;

export class CloudflareConnection{
 constructor({credentials,request=fetch,timeoutMs=30000,sleep}={}){
  this.credentials=credentials;this.request=request;this.timeoutMs=timeoutMs;this.sleep=sleep;
  this.state=null;this.observed=new Map();this.cache=new Map();this.recent=new Map();
 }
 persistent(){return !!this.credentials?.persistent?.();}
 async connected(){return !!this.credentials&&await this.credentials.has(CLOUDFLARE_IDENTITY).catch(()=>false);}
 // A client for the stored token; CLOUDFLARE_NOT_CONNECTED when there is none.
 async client(){
  if(!await this.connected())throw new AppError('CLOUDFLARE_NOT_CONNECTED');
  let token;try{token=await this.credentials.read(CLOUDFLARE_IDENTITY);}catch{throw new AppError('CLOUDFLARE_NOT_CONNECTED');}
  return new CloudflareClient({token,request:this.request,timeoutMs:this.timeoutMs,...(this.sleep?{sleep:this.sleep}:{})});
 }
 async status(){
  const connected=await this.connected(),remembered=connected&&!this.credentials.session?.has?.(hostCredentialKey(CLOUDFLARE_IDENTITY));
  return {connected,persistent:this.persistent(),remembered,state:connected?this.state?.token??'unchecked':null,checkedAt:connected?this.state?.at??null:null,
   capabilities:CLOUDFLARE_CAPABILITIES.map(({id,permission})=>({id,permission,state:connected?this.observed.get(id)??'unchecked':'unchecked'}))};
 }
 // Checks a pasted token with Cloudflare first, and keeps it only when Cloudflare accepts it.
 async connect(token,{remember=true,signal}={}){
  if(!this.credentials)throw new AppError('PUBLISH_CONFIG');
  if(!validCloudflareToken(token))throw new AppError('CLOUDFLARE_TOKEN');
  const client=new CloudflareClient({token,request:this.request,timeoutMs:this.timeoutMs});
  const state=await client.verify({signal});
  if(state!=='active')throw new AppError('CLOUDFLARE_TOKEN_EXPIRED');
  await this.credentials.save(CLOUDFLARE_IDENTITY,token,{remember:remember!==false});
  this.observed.clear();this.cache.clear();this.state={token:'active',at:new Date().toISOString()};
  await this.capabilities({client,signal}).catch(()=>{});
  return this.status();
 }
 // Checks the stored token and what it may do, each by a harmless read.
 async check({signal}={}){
  const client=await this.client();
  let state;
  try{state=await client.verify({signal});}
  catch(error){if(error.code==='CLOUDFLARE_TOKEN'){this.state={token:'invalid',at:new Date().toISOString()};return this.status();}throw error;}
  this.state={token:state,at:new Date().toISOString()};
  if(state==='active')await this.capabilities({client,signal});
  return this.status();
 }
 async forget(){
  if(this.credentials)await this.credentials.forget(CLOUDFLARE_IDENTITY);
  this.state=null;this.observed.clear();this.cache.clear();this.recent.clear();
  return this.status();
 }
 // What one capability turned out to be when it was used: ok, or missing when Cloudflare refused
 // for the token's permissions.
 note(id,error){
  if(!CLOUDFLARE_CAPABILITIES.some(item=>item.id===id))return;
  if(!error)this.observed.set(id,'ok');
  else if(error.code==='CLOUDFLARE_PERMISSION')this.observed.set(id,'missing');
 }
 async attempt(id,task){
  try{const value=await task();this.note(id);return value;}
  catch(error){this.note(id,error);throw error;}
 }
 // Each capability tried by a read that changes nothing, on the given zone or the account's first.
 // Clearing the cache and editing DNS have no such read: they show what their last use found.
 async capabilities({client,zone=null,signal}={}){
  client??=await this.client();
  const result={};
  const tryOne=async(id,task)=>{
   try{await task();this.note(id);result[id]='ok';}
   catch(error){signal?.throwIfAborted();this.note(id,error);result[id]=error.code==='CLOUDFLARE_PERMISSION'?'missing':'unknown';}
  };
  let target=zone;
  await tryOne('zone',async()=>{target??=await client.firstZone({signal});});
  if(!target){for(const id of ['analytics','sites','dnsRead','settings','bots'])result[id]='unknown';return result;}
  await tryOne('dnsRead',()=>client.dnsReadable(target.id,{signal}));
  await tryOne('settings',()=>client.setting(target.id,'rocket_loader',{signal}));
  await tryOne('bots',()=>client.botManagement(target.id,{signal}));
  if(target.accountId){
   await tryOne('analytics',()=>analyticsReadable(client,target.accountId,{signal}));
   await tryOne('sites',()=>client.analyticsSites(target.accountId,{signal,perPage:1}));
  }
  for(const id of ['purge','dnsEdit'])result[id]=this.observed.get(id)??'unchecked';
  return result;
 }
 // A short memory of answers (zones, visitors), so moving around the editor does not ask again.
 async cached(key,task){
  const hit=this.cache.get(key);if(hit&&hit.until>Date.now())return hit.value;
  const value=await task();
  this.cache.delete(key);this.cache.set(key,{value,until:Date.now()+CACHE_MS});
  while(this.cache.size>CACHE_ENTRIES)this.cache.delete(this.cache.keys().next().value);
  return value;
 }
 // The public addresses the last publication of each website changed in this session, for agents.
 remember(siteId,value){this.recent.set(siteId,value);while(this.recent.size>200)this.recent.delete(this.recent.keys().next().value);}
}
