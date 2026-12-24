// A website's Cloudflare section (Site tools → Cloudflare) and the matching agent commands: the
// website's settings (manifest.options.cloudflare, src/website-options.js), what the token may do
// in the website's zone, its visitors from Web Analytics, the DNS records its public address
// needs, and the Cloudflare settings that change its pages on the way to visitors. Everything but
// the settings is read from Cloudflare when asked and kept nowhere but a short memory.
import {AppError} from '../errors.js';
import {researchId} from '../web/research-reference.js';
import {cloudflareSettings,withCloudflareSettings} from '../website-options.js';
import {readVisitors,VISITOR_DAYS} from './analytics.js';
import {websiteZone} from './publication-purge.js';
import {neededRecords,dnsPlan,confirmedChange,DNS_TYPES} from './dns-plan.js';

const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function checked(siteId,expectedRevision){if(!researchId(siteId)||expectedRevision!==undefined&&!hex(expectedRevision))throw new AppError('INVALID');}
const hostOf=base=>{try{return new URL(base).hostname.toLowerCase();}catch{return null;}};

// The website's public address as its remote destination gives it, with that destination.
async function destinationOf(publisher){
 const target=await publisher(),saved=await target.read();
 const base=saved.configured?target.liveBase(saved.config)||null:null;
 return {config:saved.configured?saved.config:null,base,host:base?hostOf(base):null,hostAdded:Number.isSafeInteger(saved.receipt?.verification?.hostAdded)?saved.receipt.verification.hostAdded:0};
}
const settingsOf=(store,siteId,expectedRevision,signal)=>store.scope(async()=>{const manifest=await store.current(siteId,expectedRevision,{updating:true});return {revision:manifest.revision,settings:cloudflareSettings(manifest)};},{signal});

export async function readWebsiteCloudflare({store,siteId,expectedRevision,connection,publisher,signal}){
 checked(siteId,expectedRevision);
 const [{revision,settings},destination,status]=await Promise.all([settingsOf(store,siteId,expectedRevision,signal),destinationOf(publisher),connection?connection.status():null]);
 return {revision,settings,connection:status?{connected:status.connected,state:status.state}:{connected:false,state:null},
  address:destination.base,host:destination.host,destination:destination.config?.kind??null,zone:settings.zone??destination.host,hostAdded:destination.hostAdded,
  recent:connection?.recent.get(siteId)??null};
}
// Saves the website's Cloudflare settings and answers the page as the editor shows it.
export async function saveWebsiteCloudflare({store,siteId,expectedRevision,path='index.html',zone,purgeAfterPublish,analyticsSite,connection,publisher,signal}){
 checked(siteId,expectedRevision);
 withCloudflareSettings({},{zone:zone??null,purgeAfterPublish,analyticsSite:analyticsSite??null});
 const committed=await store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);
  return store.commit(withCloudflareSettings(manifest,{zone:zone??null,purgeAfterPublish,analyticsSite:analyticsSite??null}),{signal});
 },{write:true,signal});
 return {...await store.scope(()=>store.present(committed,path,{signal}),{signal}),cloudflare:await readWebsiteCloudflare({store,siteId,expectedRevision:committed.revision,connection,publisher,signal})};
}
async function siteContext({store,siteId,expectedRevision,connection,publisher,signal}){
 checked(siteId,expectedRevision);
 if(!connection)throw new AppError('CLOUDFLARE_NOT_CONNECTED');
 const [{settings},destination]=await Promise.all([settingsOf(store,siteId,expectedRevision,signal),destinationOf(publisher)]);
 const client=await connection.client();
 const zone=await connection.attempt('zone',()=>websiteZone(connection,client,{settings,base:destination.base??'',signal}));
 return {settings,destination,client,zone};
}
// What the token may do in this website's zone, and the account's Web Analytics sites for it.
export async function checkWebsiteCloudflare(ctx){
 const {client,zone,destination}=await siteContext(ctx);
 const capabilities=await ctx.connection.capabilities({client,zone,signal:ctx.signal});
 let sites=null;
 if(capabilities.sites==='ok'&&zone.accountId){
  const all=await ctx.connection.attempt('sites',()=>client.analyticsSites(zone.accountId,{signal:ctx.signal})).catch(()=>[]);
  sites=all.filter(site=>!destination.host||site.hosts.some(host=>host===destination.host||destination.host.endsWith('.'+host)||host===zone.name)).slice(0,50);
 }
 return {zone:{name:zone.name,status:zone.status},capabilities,sites};
}
export async function websiteCloudflareVisitors(ctx,{days=7}={}){
 if(!VISITOR_DAYS.includes(days))throw new AppError('INVALID',[{field:'days'}]);
 const {settings,client,zone}=await siteContext(ctx);
 if(!settings.analyticsSite)return {days,site:null,visitors:null};
 if(!zone.accountId)throw new AppError('CLOUDFLARE_ZONE');
 const visitors=await ctx.connection.cached('visitors:'+zone.accountId+':'+settings.analyticsSite+':'+days,()=>ctx.connection.attempt('analytics',()=>readVisitors(client,{accountTag:zone.accountId,siteTag:settings.analyticsSite,days,signal:ctx.signal})));
 return {days,site:settings.analyticsSite,visitors};
}
function checkedTarget(target){
 if(target===undefined||target===null)return null;
 if(!target||typeof target!=='object'||!DNS_TYPES.includes(target.type)||typeof target.content!=='string'||target.content.length>253)throw new AppError('INVALID',[{field:'target'}]);
 return {type:target.type,content:target.content.trim()};
}
async function planOf(ctx,target){
 const {client,zone,destination}=await siteContext(ctx);
 if(!destination.host)throw new AppError('CLOUDFLARE_NO_ADDRESS');
 if(destination.host!==zone.name&&!destination.host.endsWith('.'+zone.name))throw new AppError('CLOUDFLARE_ZONE');
 const needed=neededRecords({config:destination.config,host:destination.host,zone:zone.name,target:checkedTarget(target)});
 const present=await ctx.connection.attempt('dnsRead',()=>client.dnsRecords(zone.id,destination.host,{signal:ctx.signal}));
 return {client,zone,host:destination.host,destination:destination.config?.kind??null,source:needed.source,...dnsPlan(needed.records,present)};
}
const planAnswer=({client,...plan})=>{void client;const {zone,...rest}=plan;return {...rest,zone:{name:zone.name}};};
// The records the website's public address needs, beside the zone's records of that name.
export async function websiteCloudflareDns(ctx,{target}={}){return planAnswer(await planOf(ctx,target));}
// Makes one change the person confirmed in the dialog, if the plan still proposes exactly it.
// Records are created or pointed elsewhere, never removed.
export async function applyWebsiteCloudflareDns(ctx,{target,change,confirmed}={}){
 if(confirmed!==true)throw new AppError('INVALID',[{field:'confirmed'}]);
 const plan=await planOf(ctx,target),chosen=confirmedChange(plan,change);
 await ctx.connection.attempt('dnsEdit',()=>chosen.action==='create'
  ?plan.client.createDns(plan.zone.id,chosen,{signal:ctx.signal})
  :plan.client.updateDns(plan.zone.id,chosen.id,chosen,{signal:ctx.signal}));
 return {applied:{action:chosen.action,type:chosen.type,name:chosen.name,content:chosen.content},plan:planAnswer(await planOf(ctx,target))};
}
// The Cloudflare settings that add scripts to or rewrite a website's pages on the way to visitors,
// as they are in the zone. Read only: Observanda never changes them.
export async function websiteCloudflareRewrites(ctx){
 const {client,zone,destination}=await siteContext(ctx),signal=ctx.signal,items=[];
 const read=async(id,task)=>{try{return {id,...await task()};}catch(error){signal?.throwIfAborted();if(!(error instanceof AppError))throw error;return {id,state:'unknown',reason:error.code};}};
 const setting=(id,name)=>read(id,async()=>{const value=await ctx.connection.attempt('settings',()=>client.setting(zone.id,name,{signal}));return {state:value.value==='on'?'on':value.value==='off'?'off':'unknown',canTurnOff:value.editable};});
 items.push(await setting('rocketLoader','rocket_loader'));
 items.push(await setting('emailObfuscation','email_obfuscation'));
 const bots=await read('bots',async()=>({...await ctx.connection.attempt('bots',()=>client.botManagement(zone.id,{signal})),state:'read'}));
 items.push(bots.state==='unknown'?{id:'javascriptDetections',state:'unknown',reason:bots.reason}:{id:'javascriptDetections',state:bots.javascriptDetections===true?'on':bots.javascriptDetections===false?'off':'unknown',canTurnOff:true});
 items.push(bots.state==='unknown'?{id:'botFightMode',state:'unknown',reason:bots.reason}:{id:'botFightMode',state:bots.fightMode===true?'on':bots.fightMode===false?'off':'unknown',canTurnOff:true});
 items.push(await read('webAnalytics',async()=>{
  if(!zone.accountId)return {state:'unknown'};
  const sites=await ctx.connection.attempt('sites',()=>client.analyticsSites(zone.accountId,{signal}));
  const host=destination.host,match=sites.find(site=>site.zoneId===zone.id||site.hosts.some(name=>name===host||name===zone.name));
  return {state:match?.autoInstall?'on':'off',canTurnOff:true};
 }));
 return {zone:{name:zone.name},hostAdded:destination.hostAdded,items};
}
// What the last publication of this website changed, as public addresses (this session only).
export function websiteCloudflareChanged({siteId,connection}){
 checked(siteId);
 return {recent:connection?.recent.get(siteId)??null};
}
// The Publishing page: each website with a Web Analytics site, with its visitors.
export async function cloudflareVisitorsOverview({store,connection,publisherOf,days=7,signal}){
 if(!VISITOR_DAYS.includes(days))throw new AppError('INVALID',[{field:'days'}]);
 if(!connection||!await connection.connected())return {connected:false,sites:[]};
 const sites=[];let after=null;
 do{
  const batch=await store.scope(()=>store.list({limit:100,after,signal}),{signal});after=batch.next;
  for(const site of batch.items){
   const {settings}=await settingsOf(store,site.id,undefined,signal);if(!settings.analyticsSite)continue;
   try{const value=await websiteCloudflareVisitors({store,siteId:site.id,connection,publisher:()=>publisherOf(site.id),signal},{days});sites.push({siteId:site.id,name:site.name,visitors:value.visitors});}
   catch(error){signal?.throwIfAborted();if(!(error instanceof AppError))throw error;sites.push({siteId:site.id,name:site.name,visitors:null,error:error.code});}
  }
 }while(after);
 return {connected:true,days,sites};
}
