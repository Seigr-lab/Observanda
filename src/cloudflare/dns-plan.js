// The DNS records a website's public address needs in its Cloudflare zone, compared with the
// records the zone has. Observanda proposes to create a missing record or to point an existing one
// to the right place, and does so only after the person confirms that exact change; it never
// removes a record. A record that stands in the way (an address record where an alias is needed,
// or the other way round) is named, for the person to remove in Cloudflare.
import {AppError} from '../errors.js';
import {validHostName} from './client.js';
import {isIP} from 'node:net';

// GitHub Pages' addresses for a domain's own name (apex), from GitHub's documentation
// "Managing a custom domain for your GitHub Pages site". Other names point to <owner>.github.io.
export const GITHUB_PAGES_A=Object.freeze(['185.199.108.153','185.199.109.153','185.199.110.153','185.199.111.153']);
export const GITHUB_PAGES_AAAA=Object.freeze(['2606:50c0:8000::153','2606:50c0:8001::153','2606:50c0:8002::153','2606:50c0:8003::153']);
export const DNS_TYPES=Object.freeze(['A','AAAA','CNAME']);

export function validTarget(type,content){
 if(type==='A')return isIP(content)===4;
 if(type==='AAAA')return isIP(content)===6;
 if(type==='CNAME')return validHostName(content);
 return false;
}
const sameContent=(type,a,b)=>type==='AAAA'?expandIPv6(a)===expandIPv6(b):String(a).toLowerCase().replace(/\.$/,'')===String(b).toLowerCase().replace(/\.$/,'');
function expandIPv6(value){
 if(isIP(value)!==6)return String(value);
 const [head,tail=''] =value.toLowerCase().split('::'),left=head?head.split(':'):[],right=tail?tail.split(':'):[];
 const parts=value.includes('::')?[...left,...Array(8-left.length-right.length).fill('0'),...right]:left;
 return parts.map(part=>part.padStart(4,'0')).join(':');
}
// What the destination needs: GitHub Pages with its own address, or an own server's record the
// person names (target: {type, content}).
export function neededRecords({config,host,zone,target}){
 if(!validHostName(host))throw new AppError('CLOUDFLARE_NO_ADDRESS');
 if(config?.kind==='github'){
  if(host.endsWith('.github.io'))return {source:'githubAddress',records:[]};
  if(host===zone)return {source:'githubApex',records:[...GITHUB_PAGES_A.map(content=>({type:'A',name:host,content})),...GITHUB_PAGES_AAAA.map(content=>({type:'AAAA',name:host,content}))]};
  const owner=String(config.github?.owner??'').toLowerCase();
  if(!/^[a-z0-9](?:[a-z0-9-]{0,38})$/.test(owner))throw new AppError('CLOUDFLARE_NO_ADDRESS');
  return {source:'githubName',records:[{type:'CNAME',name:host,content:owner+'.github.io'}]};
 }
 if(!target)return {source:'serverTarget',records:[]};
 if(!DNS_TYPES.includes(target.type)||!validTarget(target.type,target.content))throw new AppError('INVALID',[{field:'target'}]);
 if(target.type==='CNAME'&&host===zone)return {source:'serverTarget',records:[{type:'CNAME',name:host,content:target.content.toLowerCase()}]};
 return {source:'serverTarget',records:[{type:target.type,name:host,content:target.type==='CNAME'?target.content.toLowerCase():target.content}]};
}
// Each needed record's state, the changes Observanda can make, and records in the way.
// present: the zone's records of that name.
export function dnsPlan(needed,present){
 const rows=[],changes=[],blocking=[];
 const ofType=type=>present.filter(row=>row.type===type);
 const wantsAlias=needed.some(row=>row.type==='CNAME'),wantsAddress=needed.some(row=>row.type!=='CNAME');
 if(wantsAlias)for(const row of present.filter(row=>row.type==='A'||row.type==='AAAA'))blocking.push(row);
 if(wantsAddress)for(const row of ofType('CNAME'))blocking.push(row);
 for(const record of needed){
  const same=ofType(record.type).find(row=>sameContent(record.type,row.content,record.content));
  if(same){rows.push({...record,state:'present',id:same.id,proxied:same.proxied});continue;}
  // An alias has one target, so the existing one is pointed to the right place; an address record
  // may be one of several, so a missing one is added beside the others.
  const other=record.type==='CNAME'?ofType('CNAME')[0]:null;
  if(other){rows.push({...record,state:'different',current:other.content,id:other.id});changes.push({action:'update',id:other.id,type:record.type,name:record.name,content:record.content,current:other.content});continue;}
  const blocked=blocking.length>0;
  rows.push({...record,state:blocked?'blocked':'missing'});
  if(!blocked)changes.push({action:'create',type:record.type,name:record.name,content:record.content});
 }
 // Address records of other values beside GitHub's own are named, never removed.
 const extra=wantsAddress?present.filter(row=>(row.type==='A'||row.type==='AAAA')&&!needed.some(record=>record.type===row.type&&sameContent(row.type,row.content,record.content))):[];
 return {rows,changes,blocking:blocking.map(({id,type,name,content})=>({id,type,name,content})),extra:extra.map(({id,type,name,content})=>({id,type,name,content}))};
}
// The one change the person confirmed, if the current plan still proposes exactly it.
export function confirmedChange(plan,change){
 const same=plan.changes.find(row=>row.action===change?.action&&row.type===change?.type&&row.name===change?.name&&row.content===change?.content&&(row.action==='create'||row.id===change?.id));
 if(!same)throw new AppError('CLOUDFLARE_DNS_CHANGED');
 return same;
}
