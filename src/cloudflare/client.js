// Cloudflare's own API, reached with an API token the person created in their Cloudflare account.
// Every request goes to one fixed address, https://api.cloudflare.com/client/v4, as JSON, with a
// time limit, and the token travels only in the Authorization header: it is never part of an
// address, an error, a log line or an answer. Cloudflare's refusals become Observanda's own error
// codes (errors.json), so nothing Cloudflare sends back is shown as it is.
import {AppError} from '../errors.js';

export const CLOUDFLARE_API='https://api.cloudflare.com/client/v4';
// The most addresses one cache-clearing request may name on every plan, and the pace Cloudflare
// allows for clearing by address (800 addresses a second for an account): at most eight requests
// of 100 a second.
export const PURGE_BATCH=100,PURGE_INTERVAL_MS=125;
const RATE_RETRIES=3,MAX_RETRY_WAIT_S=30;
// API tokens are letters, digits, '-' and '_'; nothing else is ever sent as one.
export const validCloudflareToken=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{20,200}$/.test(value);
const hex32=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
export const validZoneId=hex32,validAccountId=hex32,validSiteTag=hex32;
// A zone or record name: a DNS host name in lower case.
export const validHostName=value=>typeof value==='string'&&value.length<=253&&/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(value);
const validRecordId=value=>typeof value==='string'&&/^[a-zA-Z0-9]{1,64}$/.test(value);
const sleepFor=(ms,signal)=>new Promise((resolve,reject)=>{
 if(signal?.aborted){reject(signal.reason);return;}
 const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
 const stop=()=>{clearTimeout(timer);reject(signal.reason);};
 signal?.addEventListener('abort',stop,{once:true});
});
// The numeric codes Cloudflare gives with a refusal, without its messages.
const answerCodes=answer=>Array.isArray(answer?.errors)?answer.errors.map(error=>error?.code).filter(Number.isSafeInteger).slice(0,5):[];
// Cloudflare's codes for a token it does not accept (invalid, or for another kind of key).
const TOKEN_CODES=new Set([1000,1001,6003,6111,9103,9106,9109]);

// The Observanda error for one Cloudflare answer.
export function cloudflareError(status,answer,{zone=false}={}){
 const codes=answerCodes(answer),details=codes.length?[{cloudflare:codes}]:[];
 if(status===401||codes.some(code=>TOKEN_CODES.has(code))&&status!==403)return new AppError('CLOUDFLARE_TOKEN',details);
 if(status===403||codes.includes(10000))return new AppError('CLOUDFLARE_PERMISSION',details);
 if(status===429)return new AppError('CLOUDFLARE_RATE_LIMIT',details);
 if(status===404&&zone)return new AppError('CLOUDFLARE_ZONE',details);
 if(status>=500)return new AppError('CLOUDFLARE_UNREACHABLE',details);
 return new AppError('CLOUDFLARE_REFUSED',details);
}

export class CloudflareClient{
 // request: a fetch-like function (tests give their own); sleep waits between cache-clearing requests.
 constructor({token,request=fetch,timeoutMs=30000,sleep=sleepFor}={}){
  if(!validCloudflareToken(token))throw new AppError('CLOUDFLARE_TOKEN');
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1)throw new AppError('INVALID');
  // Kept out of enumerable fields so the client never carries its token into a serialized value.
  Object.defineProperty(this,'token',{value:token,enumerable:false});
  this.request=request;this.timeoutMs=timeoutMs;this.sleep=sleep;
 }
 // One API request: route is a path below /client/v4 with its query, built only from checked values.
 // Answers {result,info,status}; a refusal throws the matching Observanda error.
 async call(method,route,{query,body,signal,zone=false,allowMissing=false}={}){
  if(!['GET','POST','PATCH','PUT'].includes(method)||typeof route!=='string'||!route.startsWith('/')||route.includes('//')||/[?#]/.test(route))throw new AppError('INVALID');
  const url=new URL(CLOUDFLARE_API+route);
  for(const [key,value] of Object.entries(query??{}))if(value!==undefined&&value!==null)url.searchParams.set(key,String(value));
  if(url.origin!=='https://api.cloudflare.com'||!url.pathname.startsWith('/client/v4/'))throw new AppError('INVALID');
  const response=await this.send(method,url,body,signal);
  const answer=await response.json().catch(()=>null);
  if(response.status===404&&allowMissing)return null;
  if(!response.ok||answer?.success===false)throw Object.assign(cloudflareError(response.status,answer,{zone}),{retryAfter:retryAfter(response)});
  return {result:answer?.result??null,info:answer?.result_info??null,status:response.status};
 }
 async send(method,url,body,signal){
  const timeout=AbortSignal.timeout(this.timeoutMs),combined=signal?AbortSignal.any([signal,timeout]):timeout;
  try{
   return await this.request(url.href,{method,redirect:'error',signal:combined,
    headers:{Authorization:'Bearer '+this.token,Accept:'application/json','User-Agent':'Observanda',...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})});
  }catch{
   signal?.throwIfAborted();
   throw new AppError('CLOUDFLARE_UNREACHABLE');
  }
 }
 // Cloudflare's analytics answer GraphQL: data, or the refusal as an Observanda error.
 async graphql(query,{signal}={}){
  if(typeof query!=='string'||query.length>16384)throw new AppError('INVALID');
  const response=await this.send('POST',new URL(CLOUDFLARE_API+'/graphql'),{query,variables:{}},signal);
  const answer=await response.json().catch(()=>null);
  if(!response.ok)throw cloudflareError(response.status,answer);
  if(Array.isArray(answer?.errors)&&answer.errors.length){
   const text=answer.errors.map(error=>String(error?.message??'')).join(' ');
   throw new AppError(/authori[sz]|permission|access/i.test(text)?'CLOUDFLARE_PERMISSION':/limit|too many/i.test(text)?'CLOUDFLARE_RATE_LIMIT':'CLOUDFLARE_REFUSED');
  }
  if(!answer?.data)throw new AppError('CLOUDFLARE_REFUSED');
  return answer.data;
 }
 // Whether the token is usable: active, expired or disabled (a token owned by an account, which
 // this address does not know, is tried on the zone list instead).
 async verify({signal}={}){
  try{const {result}=await this.call('GET','/user/tokens/verify',{signal});return ['active','disabled','expired'].includes(result?.status)?result.status:'active';}
  catch(error){
   if(error.code!=='CLOUDFLARE_TOKEN'&&error.code!=='CLOUDFLARE_PERMISSION')throw error;
   await this.call('GET','/zones',{query:{per_page:1},signal});return 'active';
  }
 }
 // The zone a host name belongs to: the host itself or the nearest parent domain the account has.
 async zoneFor(host,{signal}={}){
  if(!validHostName(host))throw new AppError('CLOUDFLARE_ZONE');
  const labels=host.split('.');
  for(let at=0;at<=labels.length-2;at++){
   const name=labels.slice(at).join('.');
   const {result}=await this.call('GET','/zones',{query:{name,per_page:5},signal});
   const zone=Array.isArray(result)?result.find(row=>row?.name===name&&validZoneId(row.id)):null;
   if(zone)return {id:zone.id,name:zone.name,status:typeof zone.status==='string'?zone.status:null,accountId:validAccountId(zone.account?.id)?zone.account.id:null};
  }
  throw new AppError('CLOUDFLARE_ZONE');
 }
 async firstZone({signal}={}){
  const {result}=await this.call('GET','/zones',{query:{per_page:1},signal});
  const zone=Array.isArray(result)?result.find(row=>validZoneId(row?.id)):null;
  return zone?{id:zone.id,name:String(zone.name??''),status:typeof zone.status==='string'?zone.status:null,accountId:validAccountId(zone.account?.id)?zone.account.id:null}:null;
 }
 // Clears the cache of exactly these addresses, 100 a request, at Cloudflare's pace. A refusal for
 // too many requests waits as long as Cloudflare asks (up to 30 s) and tries again three times.
 // Answers how many were cleared; a failure carries the number cleared before it (error.cleared).
 async purge(zoneId,urls,{signal}={}){
  if(!validZoneId(zoneId)||!Array.isArray(urls)||urls.some(url=>typeof url!=='string'||!url.startsWith('https://')||url.length>4096))throw new AppError('INVALID');
  let cleared=0;
  for(let at=0;at<urls.length;at+=PURGE_BATCH){
   const files=urls.slice(at,at+PURGE_BATCH);
   if(at)await this.sleep(PURGE_INTERVAL_MS,signal);
   for(let attempt=0;;attempt++){
    try{await this.call('POST','/zones/'+zoneId+'/purge_cache',{body:{files},signal,zone:true});break;}
    catch(error){
     if(error.code==='CLOUDFLARE_RATE_LIMIT'&&attempt<RATE_RETRIES){await this.sleep(Math.min(MAX_RETRY_WAIT_S,Math.max(1,error.retryAfter??(attempt+1)*2))*1000,signal);continue;}
     error.cleared=cleared;throw error;
    }
   }
   cleared+=files.length;
  }
  return cleared;
 }
 // The DNS records of one name in a zone (every type).
 async dnsRecords(zoneId,name,{signal}={}){
  if(!validZoneId(zoneId)||!validHostName(name))throw new AppError('INVALID');
  const {result}=await this.call('GET','/zones/'+zoneId+'/dns_records',{query:{name,per_page:100},signal,zone:true});
  return (Array.isArray(result)?result:[]).filter(row=>validRecordId(row?.id)&&typeof row.type==='string'&&typeof row.content==='string')
   .map(row=>({id:row.id,type:row.type,name:String(row.name??'').toLowerCase(),content:row.content,proxied:row.proxied===true,ttl:Number.isSafeInteger(row.ttl)?row.ttl:1}));
 }
 // A harmless read that needs DNS Read.
 async dnsReadable(zoneId,{signal}={}){await this.call('GET','/zones/'+zoneId+'/dns_records',{query:{per_page:1},signal,zone:true});return true;}
 async createDns(zoneId,{type,name,content},{signal}={}){
  if(!validZoneId(zoneId))throw new AppError('INVALID');
  const {result}=await this.call('POST','/zones/'+zoneId+'/dns_records',{body:{type,name,content,ttl:1,proxied:false},signal,zone:true});
  return result;
 }
 async updateDns(zoneId,id,{type,name,content},{signal}={}){
  if(!validZoneId(zoneId)||!validRecordId(id))throw new AppError('INVALID');
  const {result}=await this.call('PATCH','/zones/'+zoneId+'/dns_records/'+id,{body:{type,name,content},signal,zone:true});
  return result;
 }
 // One zone setting (Zone Settings Read): its value, and whether it can be changed.
 async setting(zoneId,id,{signal}={}){
  if(!validZoneId(zoneId)||!/^[a-z0-9_]{1,64}$/.test(id))throw new AppError('INVALID');
  const {result}=await this.call('GET','/zones/'+zoneId+'/settings/'+id,{signal,zone:true});
  return {value:result?.value??null,editable:result?.editable!==false};
 }
 // Bot settings (Bot Management Read): JavaScript detections and Bot Fight Mode.
 async botManagement(zoneId,{signal}={}){
  if(!validZoneId(zoneId))throw new AppError('INVALID');
  const {result}=await this.call('GET','/zones/'+zoneId+'/bot_management',{signal,zone:true});
  return {javascriptDetections:typeof result?.enable_js==='boolean'?result.enable_js:null,fightMode:typeof result?.fight_mode==='boolean'?result.fight_mode:null};
 }
 // The account's Web Analytics sites (Account Settings Read).
 async analyticsSites(accountId,{signal,perPage=50}={}){
  if(!validAccountId(accountId))throw new AppError('INVALID');
  const {result}=await this.call('GET','/accounts/'+accountId+'/rum/site_info/list',{query:{per_page:perPage,order_by:'host'},signal});
  return (Array.isArray(result)?result:[]).filter(row=>validSiteTag(row?.site_tag)).map(row=>({
   siteTag:row.site_tag,
   hosts:[...new Set([...(Array.isArray(row.rules)?row.rules.map(rule=>rule?.host):[]),row.ruleset?.zone_name].filter(host=>typeof host==='string'&&host.length<=253).map(host=>host.toLowerCase()))],
   autoInstall:row.auto_install===true,zoneId:validZoneId(row.ruleset?.zone_tag)?row.ruleset.zone_tag:null
  }));
 }
}
function retryAfter(response){
 const value=Number(response.headers?.get?.('Retry-After'));
 return Number.isFinite(value)&&value>=0?value:undefined;
}
