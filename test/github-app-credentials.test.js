import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {HostCredentials} from '../src/host-credentials.js';
import {GithubAppCredentials,GITHUB_APP} from '../src/github/app-credentials.js';
import {GithubSignInHelpers} from '../src/github/sign-in-helpers.js';
import {GithubConnections} from '../src/github/connections.js';
import {AppError} from '../src/errors.js';

const access=n=>'ghu_synthetic_access_'+String(n).padStart(8,'0'),refresh=n=>'ghr_synthetic_refresh_'+String(n).padStart(8,'0');
// A stand-in for github.com and api.github.com: device codes, token grants, renewals and installations.
function github({polls=['authorization_pending','slow_down'],installations=[]}={}){
 const calls=[],state={polls:[...polls],issued:0,valid:new Set(),refresh:new Set(),users:new Map()};
 const issue=()=>{const n=++state.issued;state.valid.add(access(n));state.refresh.add(refresh(n));state.users.set(access(n),{id:7,login:'Alice'});return {access_token:access(n),token_type:'bearer',expires_in:28800,refresh_token:refresh(n),refresh_token_expires_in:15897600,scope:''};};
 const request=async(url,{method='GET',headers,body}={})=>{
  const fields=Object.fromEntries(new URLSearchParams(body??''));calls.push({url,method,fields,authorization:headers?.Authorization??null});
  const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
  if(url==='https://github.com/login/device/code'){assert.equal(fields.client_id,GITHUB_APP.clientId);return reply({device_code:'device-1',user_code:'ABCD-1234',verification_uri:'https://github.com/login/device',expires_in:900,interval:5});}
  if(url==='https://github.com/login/oauth/access_token'){
   assert.equal(fields.client_id,GITHUB_APP.clientId);assert.equal(fields.client_secret,undefined);
   if(fields.grant_type==='urn:ietf:params:oauth:grant-type:device_code'){const next=state.polls.shift();return reply(next?{error:next,...(next==='slow_down'?{interval:10}:{})}:issue());}
   if(fields.grant_type==='refresh_token'){if(!state.refresh.delete(fields.refresh_token))return reply({error:'bad_refresh_token'});return reply(issue());}
  }
  const token=headers?.Authorization?.replace('Bearer ','');
  if(!state.valid.has(token))return reply({message:'Bad credentials'},401);
  if(url==='https://api.github.com/user')return reply(state.users.get(token));
  if(url.startsWith('https://api.github.com/user/installations?'))return reply({total_count:installations.length,installations});
  if(url.startsWith('https://api.github.com/user/installations/11/repositories?'))return reply({total_count:1,repositories:[{id:99,full_name:'Alice/site'}]});
  const grant=/^https:\/\/api\.github\.com\/user\/installations\/(\d+)\/repositories\/(\d+)$/.exec(url);
  if(grant&&method==='PUT')return grant[1]==='13'?reply({message:'Resource not accessible by integration'},403):new Response(null,{status:204});
  return reply({message:'Not Found'},404);
 };
 return {request,calls,state};
}
async function fixture(t,options){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-github-app-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 let now=Date.parse('2026-12-24T10:00:00Z');const remote=github(options),waits=[];
 const credentials=new HostCredentials({file:path.join(directory,'host-credentials.json')});
 const app=new GithubAppCredentials({credentials,request:remote.request,now:()=>now,sleep:async ms=>{waits.push(ms);now+=ms;}});
 return {directory,credentials,app,remote,waits,advance:ms=>{now+=ms;},file:path.join(directory,'host-credentials.json')};
}

test('device sign-in follows GitHub’s pace, keeps the tokens on this computer and reads them back',async t=>{
 const f=await fixture(t);let shown=null;
 const signedIn=await f.app.credential(undefined,{interactive:true,onVerification:value=>{shown=value;}});
 assert.deepEqual(shown,{url:'https://github.com/login/device',code:'ABCD-1234'});
 // Five seconds at first; after slow_down, the interval GitHub gave.
 assert.deepEqual(f.waits,[5000,5000,10000]);
 assert.equal(signedIn.login,'Alice');assert.equal(signedIn.token,access(1));assert.equal(signedIn.source,'app');
 assert.deepEqual(await f.app.accounts(),[]);await f.app.store(signedIn);assert.deepEqual(await f.app.accounts(),['Alice']);
 const read=await f.app.credential('alice');assert.equal(read.token,access(1));assert.equal(read.login,'Alice');
 assert.ok(!JSON.stringify(read).includes(refresh(1)),'the refresh token never leaves the store');
 // Without a device key store the tokens stay in this session: nothing reaches the file.
 const disk=await readFile(f.file,'utf8').catch(()=>'');assert.ok(!disk.includes(access(1))&&!disk.includes(refresh(1)));
 await f.app.forget('Alice');assert.deepEqual(await f.app.accounts(),[]);await assert.rejects(f.app.credential('Alice'),{code:'GITHUB_RECONNECT'});
});

test('a token near its end is renewed once, and a refused renewal asks to sign in again',async t=>{
 const f=await fixture(t,{polls:[]});await f.app.store(await f.app.credential(undefined,{interactive:true}));
 f.advance(28800*1000-60*1000);
 const [a,b]=await Promise.all([f.app.credential('Alice'),f.app.credential('Alice')]);
 assert.equal(a.token,access(2));assert.equal(b.token,access(2));
 assert.equal(f.remote.calls.filter(c=>c.fields.grant_type==='refresh_token').length,1,'renewals of one account never overlap');
 assert.equal((await f.app.credential('Alice')).token,access(2),'the renewed pair is kept');
 f.remote.state.refresh.clear();f.advance(28800*1000);
 await assert.rejects(f.app.credential('Alice'),{code:'GITHUB_RECONNECT'});assert.deepEqual(await f.app.accounts(),[]);
});

test('declined, expired, disabled and cancelled sign-ins say what happened',async t=>{
 for(const [poll,code] of [['access_denied','GITHUB_SIGNIN_DENIED'],['expired_token','GITHUB_SIGNIN_TIMEOUT'],['device_flow_disabled','GITHUB_APP_DEVICE_FLOW'],['incorrect_client_credentials','GITHUB_CREDENTIALS']]){
  const f=await fixture(t,{polls:[poll]});await assert.rejects(f.app.credential(undefined,{interactive:true}),{code});
 }
 const f=await fixture(t),controller=new AbortController();
 // The person cancels while Observanda waits for GitHub: the wait ends at once.
 f.app.sleep=(ms,signal)=>new Promise((resolve,reject)=>{const stop=()=>reject(new AppError('GITHUB_SIGNIN_CANCELLED'));if(signal.aborted)return stop();signal.addEventListener('abort',stop,{once:true});});
 await assert.rejects(f.app.credential(undefined,{interactive:true,signal:controller.signal,onVerification:()=>controller.abort()}),{code:'GITHUB_SIGNIN_CANCELLED'});
 assert.equal(f.remote.calls.filter(c=>c.url.endsWith('/access_token')).length,0,'nothing is asked of GitHub after cancelling');
});

test('installations say where the app reaches, and only a chosen-repositories installation is added to',async t=>{
 const installations=[{id:11,account:{login:'Alice',type:'User'},repository_selection:'selected'},{id:12,account:{login:'Lab',type:'Organization'},repository_selection:'all'}];
 const f=await fixture(t,{polls:[],installations}),signedIn=await f.app.credential(undefined,{interactive:true});
 const found=await f.app.installations(signedIn.token);
 assert.deepEqual(found,[{id:11,owner:'Alice',kind:'user',selection:'selected'},{id:12,owner:'Lab',kind:'organization',selection:'all'}]);
 await f.app.grant(signedIn.token,found[1],99);assert.equal(f.remote.calls.some(c=>c.method==='PUT'),false);
 await f.app.grant(signedIn.token,found[0],99);assert.ok(f.remote.calls.some(c=>c.method==='PUT'&&c.url==='https://api.github.com/user/installations/11/repositories/99'));
 // GitHub refuses the addition to the app's own sign-in: the person is told to add the repository on GitHub.
 await assert.rejects(f.app.grant(signedIn.token,{id:13,owner:'Alice',kind:'user',selection:'selected'},99),{code:'GITHUB_APP_REACH'});
 // Reaching a repository: every one where the app reaches all, otherwise only the chosen ones.
 assert.equal(await f.app.reaches(signedIn.token,found[1],5),true);
 assert.equal(await f.app.reaches(signedIn.token,found[0],99),true);
 assert.equal(await f.app.reaches(signedIn.token,found[0],5),false);
});

test('the app comes first; Git Credential Manager remains another way to sign in',async t=>{
 const f=await fixture(t,{polls:[]}),saved=new Map(),manager={available:async()=>true,accounts:async()=>[...saved.keys()],credential:async(login,{interactive}={})=>({login:login??'bob',token:'synthetic_bob_1234567890'}),store:async({login,token,...rest})=>{assert.deepEqual(rest,{});saved.set(login,token);},forget:async login=>saved.delete(login)};
 const helpers=new GithubSignInHelpers({app:f.app,manager});
 const app=await helpers.credential(undefined,{interactive:true});assert.equal(app.source,'app');await helpers.store(app);
 const other=await helpers.credential(undefined,{interactive:true,method:'manager'});assert.equal(other.source,'manager');await helpers.store(other);
 assert.deepEqual(await helpers.accounts(),['Alice','bob']);assert.equal(await helpers.source('alice'),'app');assert.equal(await helpers.source('bob'),'manager');
 assert.equal((await helpers.credential('bob')).token,'synthetic_bob_1234567890');
 manager.available=async()=>false;await assert.rejects(helpers.credential(undefined,{interactive:true,method:'manager'}),{code:'GITHUB_HELPER_MISSING'});
 assert.deepEqual(await helpers.methods(),{app:true,manager:false});
});

test('a workspace signed in with the app checks the owner’s installation before creating a repository',async t=>{
 const installations=[{id:11,account:{login:'Alice',type:'User'},repository_selection:'selected'}];
 const f=await fixture(t,{polls:[],installations}),connections=new GithubConnections({file:path.join(f.directory,'connections.json'),request:f.remote.request,helper:new GithubSignInHelpers({app:f.app})}),root=path.join(f.directory,'workspace');
 await connections.start(root);await connections.pending.promise;const status=await connections.status(root);
 assert.equal(status.connected,true);assert.equal(status.source,'app');assert.deepEqual(status.methods,{app:true,manager:false});
 const workspace=connections.forWorkspace(root);
 assert.deepEqual(await workspace.installation('alice'),{id:11,owner:'Alice',kind:'user',selection:'selected'});
 await assert.rejects(workspace.installation('someone-else'),{code:'GITHUB_APP_NOT_INSTALLED'});
 await workspace.grant(await workspace.installation('Alice'),42);assert.ok(f.remote.calls.some(c=>c.method==='PUT'&&c.url.endsWith('/user/installations/11/repositories/42')));
});
