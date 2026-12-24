import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,readdir} from 'node:fs/promises';
import path from 'node:path';
import {workDirectory} from '../scripts/work-directory.js';
import {HostCredentials} from '../src/host-credentials.js';
import {CloudflareClient,cloudflareError,PURGE_BATCH} from '../src/cloudflare/client.js';
import {CloudflareConnection,CLOUDFLARE_IDENTITY} from '../src/cloudflare/connection.js';
import {purgeAddresses,changedPaths,purgeAfterPublication} from '../src/cloudflare/publication-purge.js';
import {readVisitors,visitorsQuery} from '../src/cloudflare/analytics.js';
import {neededRecords,dnsPlan,confirmedChange,GITHUB_PAGES_A,GITHUB_PAGES_AAAA} from '../src/cloudflare/dns-plan.js';
import {cloudflareSettings,withCloudflareSettings} from '../src/website-options.js';
import {safeError} from '../src/errors.js';

const token='cf_synthetic_token_0123456789abcdefghij';
const zoneId='0123456789abcdef0123456789abcdef',accountId='fedcba9876543210fedcba9876543210',siteTag='aaaaaaaabbbbbbbbccccccccdddddddd';
const answer=(status,body,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
const ok=result=>answer(200,{success:true,errors:[],messages:[],result});
// A fake Cloudflare: each request is recorded and answered by route.
function cloudflare(routes){
 const calls=[];
 const request=async(url,options)=>{
  const call={url:new URL(url),method:options.method,headers:options.headers,body:options.body?JSON.parse(options.body):undefined};calls.push(call);
  const key=call.method+' '+call.url.pathname.replace('/client/v4','');
  const handler=routes[key]??routes[call.method+' *'];
  if(!handler)return answer(404,{success:false,errors:[{code:7003,message:'No route'}]});
  return handler(call,calls);
 };
 return {request,calls};
}
const noWait=async()=>{};
// A device key store like the operating system protected one.
function device(){
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),spki=publicKey.export({format:'der',type:'spki'}).toString('base64');
 const identity={format:'observanda-device-v1',id:createHash('sha256').update(Buffer.from(spki,'base64')).digest('hex'),publicKey:spki};
 return {available:()=>true,identity:async()=>identity,privateKey:async()=>({identity,key:privateKey})};
}

test('every request goes to api.cloudflare.com with the token only in the Authorization header',async()=>{
 const fake=cloudflare({'GET /user/tokens/verify':()=>ok({id:'x',status:'active'})});
 const client=new CloudflareClient({token,request:fake.request});
 assert.equal(await client.verify(),'active');
 const [call]=fake.calls;
 assert.equal(call.url.origin,'https://api.cloudflare.com');assert.equal(call.url.pathname,'/client/v4/user/tokens/verify');
 assert.equal(call.headers.Authorization,'Bearer '+token);assert.equal(call.url.href.includes(token),false);
 assert.equal(JSON.stringify(client).includes(token),false,'the token is not part of the client as a value');
 await assert.rejects(client.call('GET','//evil.example/x'),{code:'INVALID'});
 await assert.rejects(client.call('GET','/zones?name=x'),{code:'INVALID'},'queries are built from checked values only');
 assert.throws(()=>new CloudflareClient({token:'short'}),{code:'CLOUDFLARE_TOKEN'});
 assert.throws(()=>new CloudflareClient({token:'has spaces in it but is long enough'}),{code:'CLOUDFLARE_TOKEN'});
});

test('Cloudflare refusals become Observanda errors that never carry the token or Cloudflare\'s messages',async()=>{
 const cases=[[401,'CLOUDFLARE_TOKEN'],[403,'CLOUDFLARE_PERMISSION'],[429,'CLOUDFLARE_RATE_LIMIT'],[500,'CLOUDFLARE_UNREACHABLE'],[400,'CLOUDFLARE_REFUSED']];
 for(const [status,code] of cases){
  const fake=cloudflare({'GET /zones':()=>answer(status,{success:false,errors:[{code:9999,message:'echo '+token}]})});
  const error=await new CloudflareClient({token,request:fake.request}).call('GET','/zones').catch(value=>value);
  assert.equal(error.code,code,String(status));
  const shown=JSON.stringify(safeError(error));assert.equal(shown.includes(token),false);assert.equal(shown.includes('echo'),false);
  assert.deepEqual(error.details,[{cloudflare:[9999]}]);
 }
 assert.equal(cloudflareError(404,null,{zone:true}).code,'CLOUDFLARE_ZONE');
 assert.equal(cloudflareError(400,{errors:[{code:6003}]}).code,'CLOUDFLARE_TOKEN');
 assert.equal(cloudflareError(403,{errors:[{code:10000}]}).code,'CLOUDFLARE_PERMISSION');
 const offline=new CloudflareClient({token,request:async()=>{throw new TypeError('fetch failed for '+token);}});
 const error=await offline.call('GET','/zones').catch(value=>value);
 assert.equal(error.code,'CLOUDFLARE_UNREACHABLE');assert.equal(JSON.stringify(safeError(error)).includes(token),false);
 const slow=new CloudflareClient({token,timeoutMs:20,request:(url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))});
 await assert.rejects(slow.call('GET','/zones'),{code:'CLOUDFLARE_UNREACHABLE'});
 // GraphQL refusals come in a 200 answer.
 const graph=cloudflare({'POST /graphql':()=>answer(200,{data:null,errors:[{message:'not authorized for that account'}]})});
 await assert.rejects(new CloudflareClient({token,request:graph.request}).graphql('{viewer{zones{zoneTag}}}'),{code:'CLOUDFLARE_PERMISSION'});
});

test('a zone is found for the host itself or its nearest parent domain',async()=>{
 const fake=cloudflare({'GET /zones':call=>ok(call.url.searchParams.get('name')==='example.org'?[{id:zoneId,name:'example.org',status:'active',account:{id:accountId}}]:[])});
 const client=new CloudflareClient({token,request:fake.request});
 assert.deepEqual(await client.zoneFor('www.lab.example.org'),{id:zoneId,name:'example.org',status:'active',accountId});
 assert.deepEqual(fake.calls.map(call=>call.url.searchParams.get('name')),['www.lab.example.org','lab.example.org','example.org']);
 await assert.rejects(client.zoneFor('other.test'),{code:'CLOUDFLARE_ZONE'});
 await assert.rejects(client.zoneFor('not a host'),{code:'CLOUDFLARE_ZONE'});
});

test('the cache is cleared 100 addresses a request, at Cloudflare\'s pace, waiting when asked to slow down',async()=>{
 const urls=Array.from({length:250},(_,i)=>'https://example.org/page-'+i+'.html'),waits=[];let refusals=1;
 const fake=cloudflare({['POST /zones/'+zoneId+'/purge_cache']:()=>refusals-->0?answer(429,{success:false,errors:[{code:971}]},{'Retry-After':'3'}):ok({id:zoneId})});
 const client=new CloudflareClient({token,request:fake.request,sleep:async ms=>{waits.push(ms);}});
 assert.equal(await client.purge(zoneId,urls),250);
 const sent=fake.calls.map(call=>call.body.files);
 assert.ok(sent.every(files=>files.length<=PURGE_BATCH));
 assert.deepEqual(sent.slice(1).map(files=>files.length),[100,100,50],'the refused request is sent again');
 assert.deepEqual(sent.slice(1).flat(),urls);
 assert.equal(waits[0],3000,'the wait Cloudflare asked for');assert.ok(waits.slice(1).every(ms=>ms>=125));
 // A request still refused after three tries stops, saying how many were cleared before it.
 const busy=cloudflare({['POST /zones/'+zoneId+'/purge_cache']:(_call,calls)=>calls.length===1?ok({}):answer(429,{success:false,errors:[]})});
 const error=await new CloudflareClient({token,request:busy.request,sleep:noWait}).purge(zoneId,urls).catch(value=>value);
 assert.equal(error.code,'CLOUDFLARE_RATE_LIMIT');assert.equal(error.cleared,100);assert.equal(busy.calls.length,1+4);
 await assert.rejects(client.purge(zoneId,['http://example.org/']),{code:'INVALID'});
});

test('a publication clears exactly the public addresses of the files it sent, changed or removed',()=>{
 const before=new Map([['index.html','a'],['notes/index.html','b'],['style.css','c'],['old.html','d']]);
 const after=new Map([['index.html','a'],['notes/index.html','b2'],['style.css','c'],['new page.html','e']]);
 assert.deepEqual(changedPaths(before,after),{changed:['new page.html','notes/index.html'],removed:['old.html']});
 assert.deepEqual(changedPaths(new Map(),after).changed.length,4,'a first publication changes every file');
 assert.deepEqual(purgeAddresses('https://example.org/lab',['notes/index.html','new page.html','old.html','index.html']),
  ['https://example.org/lab/notes/index.html','https://example.org/lab/notes/','https://example.org/lab/new%20page.html','https://example.org/lab/old.html','https://example.org/lab/index.html','https://example.org/lab/']);
 assert.deepEqual(purgeAddresses('https://example.org/',['../escape.html','/root.html','a//b.html']),[]);
 assert.deepEqual(purgeAddresses('http://example.org/',['index.html']),[],'only https addresses');
 assert.deepEqual(purgeAddresses('',['index.html']),[]);
 // Pages ask for stylesheets and scripts by an address naming their content; that address is cleared too.
 const sheet='cd3e98f09743'+'0'.repeat(52),code='0154524ba97e'+'1'.repeat(52);
 assert.deepEqual(purgeAddresses('https://example.org/',['styles/site.css','public-consent.js','index.html'],new Map([['styles/site.css',sheet],['public-consent.js',code],['index.html','2'.repeat(64)]])),
  ['https://example.org/styles/site.css','https://example.org/styles/site.css?v=cd3e98f09743','https://example.org/public-consent.js','https://example.org/public-consent.js?v=0154524ba97e','https://example.org/index.html','https://example.org/']);
});

test('a failed cache clearing is a line of its own and never fails the publication',async()=>{
 const credentials={has:async()=>true,read:async()=>token,persistent:()=>false,session:new Map()};
 const zones=()=>ok([{id:zoneId,name:'example.org',status:'active',account:{id:accountId}}]);
 const failing=new CloudflareConnection({credentials,sleep:noWait,request:cloudflare({'GET /zones':zones,['POST /zones/'+zoneId+'/purge_cache']:()=>answer(500,{success:false,errors:[]})}).request});
 const settings={zone:null,purgeAfterPublish:true,analyticsSite:null},siteId='11111111-2222-4333-8444-555555555555';
 const failed=await purgeAfterPublication({connection:failing,settings,base:'https://www.example.org/',paths:['index.html'],siteId});
 assert.deepEqual(failed,{state:'failed',code:'CLOUDFLARE_UNREACHABLE',message:failed.message,cleared:0,count:2});
 assert.ok(failed.message);
 assert.deepEqual(failing.recent.get(siteId).urls,['https://www.example.org/index.html','https://www.example.org/']);
 const fake=cloudflare({'GET /zones':zones,['POST /zones/'+zoneId+'/purge_cache']:()=>ok({id:zoneId})});
 const working=new CloudflareConnection({credentials,sleep:noWait,request:fake.request});
 assert.deepEqual(await purgeAfterPublication({connection:working,settings,base:'https://www.example.org/',paths:['a.html','b.css'],siteId}),{state:'cleared',count:2,zone:'example.org'});
 assert.equal((await working.status()).capabilities.find(item=>item.id==='purge').state,'ok');
 assert.equal(await purgeAfterPublication({connection:working,settings:{...settings,purgeAfterPublish:false},base:'https://www.example.org/',paths:['a.html'],siteId}),null,'clearing off: nothing is sent');
 assert.equal(fake.calls.filter(call=>call.method==='POST').length,1);
 assert.deepEqual(await purgeAfterPublication({connection:working,settings,base:'https://www.example.org/',paths:[],siteId}),{state:'nothing',count:0});
 const unconnected=new CloudflareConnection({credentials:{...credentials,has:async()=>false}});
 assert.equal((await purgeAfterPublication({connection:unconnected,settings,base:'https://www.example.org/',paths:['a.html'],siteId})).code,'CLOUDFLARE_NOT_CONNECTED');
});

test('the website\'s Cloudflare settings are read tolerantly and written strictly',()=>{
 const site={id:'s',options:{feeds:{},cloudflare:{zone:'example.org',purgeAfterPublish:true,analyticsSite:siteTag,laterValue:{kept:true}},laterSection:{x:1}}};
 assert.deepEqual(cloudflareSettings(site),{zone:'example.org',purgeAfterPublish:true,analyticsSite:siteTag});
 // An unknown value survives a save.
 const saved=withCloudflareSettings(site,{zone:null,purgeAfterPublish:false,analyticsSite:siteTag});
 assert.deepEqual(saved.options.cloudflare,{laterValue:{kept:true},analyticsSite:siteTag});assert.deepEqual(saved.options.laterSection,{x:1});
 // A website of the older shape reads as off.
 assert.deepEqual(cloudflareSettings({id:'s'}),{zone:null,purgeAfterPublish:false,analyticsSite:null});
 // A newer or damaged value is left unused instead of refused.
 assert.deepEqual(cloudflareSettings({options:{cloudflare:{zone:'Not A Zone',purgeAfterPublish:'yes',analyticsSite:42}}}),{zone:null,purgeAfterPublish:false,analyticsSite:null});
 assert.deepEqual(cloudflareSettings({options:{cloudflare:'later'}}),{zone:null,purgeAfterPublish:false,analyticsSite:null});
 // Off and empty leave nothing behind.
 assert.equal(withCloudflareSettings({id:'s'},{zone:null,purgeAfterPublish:false,analyticsSite:null}).options,undefined);
 for(const bad of [{zone:'x',purgeAfterPublish:false,analyticsSite:null},{zone:null,purgeAfterPublish:1,analyticsSite:null},{zone:null,purgeAfterPublish:false,analyticsSite:'ABC'}])
  assert.throws(()=>withCloudflareSettings({},bad),{code:'INVALID'});
});

test('the token is kept encrypted beside the host passwords, never in a workspace, and can be forgotten',async t=>{
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'cloudflare-token-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const workspace=path.join(directory,'workspace'),file=path.join(directory,'preferences.json.host-credentials.json');
 const fake=cloudflare({'GET /user/tokens/verify':()=>ok({status:'active'}),'GET /zones':()=>ok([{id:zoneId,name:'example.org',account:{id:accountId}}]),'GET *':()=>answer(403,{success:false,errors:[{code:10000}]}),'POST /graphql':()=>answer(200,{data:{viewer:{accounts:[{}]}}})});
 const credentials=new HostCredentials({file,deviceStore:device()}),connection=new CloudflareConnection({credentials,request:fake.request});
 assert.equal((await connection.status()).connected,false);
 await assert.rejects(connection.client(),{code:'CLOUDFLARE_NOT_CONNECTED'});
 const status=await connection.connect(token);
 assert.equal(status.connected,true);assert.equal(status.remembered,true);assert.equal(status.state,'active');
 assert.equal(JSON.stringify(status).includes(token),false);
 const states=Object.fromEntries(status.capabilities.map(item=>[item.id,item.state]));
 assert.equal(states.zone,'ok');assert.equal(states.dnsRead,'missing');assert.equal(states.analytics,'ok');assert.equal(states.purge,'unchecked');
 const stored=await readFile(file,'utf8');assert.equal(stored.includes(token),false);assert.equal(stored.includes('cloudflare'),false);
 await assert.rejects(readdir(workspace),{code:'ENOENT'},'nothing is written to a workspace');
 assert.equal(await credentials.read(CLOUDFLARE_IDENTITY),token);
 assert.equal((await connection.forget()).connected,false);assert.equal(await credentials.has(CLOUDFLARE_IDENTITY),false);
 // An expired token is not kept.
 const expired=new CloudflareConnection({credentials,request:cloudflare({'GET /user/tokens/verify':()=>ok({status:'expired'})}).request});
 await assert.rejects(expired.connect(token),{code:'CLOUDFLARE_TOKEN_EXPIRED'});assert.equal(await credentials.has(CLOUDFLARE_IDENTITY),false);
 // Without a device key store it is kept for this session only.
 const session=new CloudflareConnection({credentials:new HostCredentials({file,deviceStore:{available:()=>false}}),request:fake.request});
 const kept=await session.connect(token);assert.equal(kept.remembered,false);assert.equal(kept.persistent,false);
 assert.equal((await readFile(file,'utf8')).includes(token),false);
 await assert.rejects(connection.connect('not a token'),{code:'CLOUDFLARE_TOKEN'});
});

test('visitors are read per page with Core Web Vitals, and a site without vitals still has its page views',async()=>{
 const pageGroups={total:[{count:120,sum:{visits:80}}],paths:[{count:90,sum:{visits:60},dimensions:{requestPath:'/'}},{count:30,sum:{visits:20},dimensions:{requestPath:'/notes/'}}],
  referrers:[{count:10,sum:{visits:9},dimensions:{refererHost:'search.example'}}],countries:[{count:100,sum:{visits:70},dimensions:{countryName:'NO'}}]};
 let vitals=true;const queries=[];
 const fake=cloudflare({'POST /graphql':call=>{queries.push(call.body.query);return call.body.query.includes('rumWebVitals')
  ?(vitals?answer(200,{data:{viewer:{accounts:[{vitals:[{count:40,dimensions:{requestPath:'/'},quantiles:{largestContentfulPaintP75:1800000,interactionToNextPaintP75:120000,cumulativeLayoutShiftP75:0.05}}]}]}}}):answer(200,{errors:[{message:'unknown field'}]}))
  :answer(200,{data:{viewer:{accounts:[pageGroups]}}});}});
 const client=new CloudflareClient({token,request:fake.request}),now=Date.parse('2026-12-24T12:00:00Z');
 const value=await readVisitors(client,{accountTag:accountId,siteTag,days:7,now});
 assert.equal(value.views,120);assert.equal(value.visits,80);assert.equal(value.since,'2026-12-17T12:00:00Z');
 assert.deepEqual(value.pages[0],{path:'/',views:90,visits:60,vitals:{path:'/',samples:40,lcpMs:1800,inpMs:120,cls:0.05}});
 assert.equal(value.pages[1].vitals,null);assert.deepEqual(value.referrers,[{host:'search.example',views:10,visits:9}]);
 assert.ok(queries[0].includes(JSON.stringify(siteTag))&&queries[0].includes(JSON.stringify(accountId)));assert.equal(queries.join('').includes(token),false);
 vitals=false;
 const without=await readVisitors(client,{accountTag:accountId,siteTag,days:30,now});
 assert.equal(without.views,120);assert.equal(without.vitalsError,'CLOUDFLARE_REFUSED');assert.equal(without.pages[0].vitals,null);
 await assert.rejects(readVisitors(client,{accountTag:accountId,siteTag,days:90,now}),{code:'INVALID'});
 await assert.rejects(readVisitors(client,{accountTag:accountId,siteTag:'"}){x}',days:7,now}),{code:'INVALID'},'only checked values reach a query');
 assert.match(visitorsQuery(accountId,siteTag,7,now).query,/rumPageloadEventsAdaptiveGroups/);
});

test('DNS records are proposed for the destination, changed only as confirmed and never removed',()=>{
 const github={kind:'github',github:{owner:'Example',repository:'site'}};
 const apex=neededRecords({config:github,host:'example.org',zone:'example.org'});
 assert.deepEqual(apex.records.map(row=>row.content),[...GITHUB_PAGES_A,...GITHUB_PAGES_AAAA]);
 const present=[{id:'r1',type:'A',name:'example.org',content:'185.199.108.153'},{id:'r2',type:'A',name:'example.org',content:'203.0.113.9'},{id:'r3',type:'AAAA',name:'example.org',content:'2606:50c0:8000:0:0:0:0:153'}];
 const plan=dnsPlan(apex.records,present);
 assert.equal(plan.rows.filter(row=>row.state==='present').length,2,'an IPv6 address written another way is the same');
 assert.deepEqual(plan.changes.map(change=>change.action),Array(6).fill('create'));
 assert.deepEqual(plan.extra.map(row=>row.content),['203.0.113.9'],'another address is named, not removed');
 const name=neededRecords({config:github,host:'www.example.org',zone:'example.org'});
 assert.deepEqual(name.records,[{type:'CNAME',name:'www.example.org',content:'example.github.io'}]);
 const aliased=dnsPlan(name.records,[{id:'c1',type:'CNAME',name:'www.example.org',content:'old.example.net'}]);
 assert.deepEqual(aliased.changes,[{action:'update',id:'c1',type:'CNAME',name:'www.example.org',content:'example.github.io',current:'old.example.net'}]);
 const blocked=dnsPlan(name.records,[{id:'a1',type:'A',name:'www.example.org',content:'203.0.113.9'}]);
 assert.deepEqual(blocked.changes,[]);assert.equal(blocked.rows[0].state,'blocked');assert.equal(blocked.blocking[0].id,'a1');
 assert.equal(neededRecords({config:github,host:'example.github.io',zone:'github.io'}).records.length,0);
 const server=neededRecords({config:{kind:'sftp'},host:'lab.example.org',zone:'example.org',target:{type:'A',content:'203.0.113.10'}});
 assert.deepEqual(server.records,[{type:'A',name:'lab.example.org',content:'203.0.113.10'}]);
 assert.throws(()=>neededRecords({config:{kind:'sftp'},host:'lab.example.org',zone:'example.org',target:{type:'A',content:'not an address'}}),{code:'INVALID'});
 assert.throws(()=>neededRecords({config:{kind:'sftp'},host:'lab.example.org',zone:'example.org',target:{type:'MX',content:'mail.example.org'}}),{code:'INVALID'});
 assert.deepEqual(confirmedChange(aliased,{action:'update',id:'c1',type:'CNAME',name:'www.example.org',content:'example.github.io'}).id,'c1');
 assert.throws(()=>confirmedChange(aliased,{action:'update',id:'c1',type:'CNAME',name:'www.example.org',content:'elsewhere.example'}),{code:'CLOUDFLARE_DNS_CHANGED'});
 assert.throws(()=>confirmedChange(aliased,{action:'delete',id:'c1',type:'CNAME',name:'www.example.org',content:'example.github.io'}),{code:'CLOUDFLARE_DNS_CHANGED'});
});
