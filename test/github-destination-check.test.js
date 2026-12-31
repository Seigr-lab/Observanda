import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {Publisher,defaultPublishing,validatePublishing} from '../src/publishing.js';
import {githubOwners,githubRepositories,checkGithubDestination,githubActionsEnabled} from '../src/github/destination-check.js';
import {agentAppCommand} from '../src/agent-app-commands.js';
import {projectPublicationRequest} from '../src/project-publication-requests.js';
import {tidyDestination,filledFromRepository} from '../src/web/website-destination.js';
import {AppError} from '../src/errors.js';
import {githubAnswerOf} from '../src/github-answer.js';

// A synthetic GitHub: answer(pathname, searchParams) gives {status, body, headers}
// or nothing for 404. No request leaves this process.
function github(answer){
 const calls=[];
 const request=async(url,options={})=>{
  const target=new URL(url);calls.push(target.pathname+target.search);
  assert.equal(options.headers.Authorization,'Bearer synthetic_github_token_1234567890');
  const reply=answer(target.pathname,target.searchParams);
  if(!reply)return new Response('',{status:404});
  return new Response(reply.body===undefined?'':JSON.stringify(reply.body),{status:reply.status??200,headers:reply.headers});
 };
 // The publisher never touches its workspace for these reads.
 const publisher=new Publisher(path.resolve('test','unused-workspace'),{request});publisher.token='synthetic_github_token_1234567890';
 return {publisher,calls};
}
const page=(items,params,size=100)=>items.slice((Number(params.get('page'))-1)*size,Number(params.get('page'))*size);
const repo=(owner,name,{push=true,ownerType='User',pages=false,archived=false,defaultBranch='main'}={})=>({id:name.length+1,name,full_name:owner+'/'+name,private:false,archived,default_branch:defaultBranch,has_pages:pages,owner:{login:owner,type:ownerType},permissions:{push,pull:true}});
const githubConfig=values=>{const config=defaultPublishing();Object.assign(config.github,values);return config;};
const issues=config=>{try{validatePublishing(config);return [];}catch(error){assert.equal(error.code,'PUBLISH_CONFIG');return error.details;}};

test('a refused destination names each field and what is wrong with it, for every kind of destination',()=>{
 // An organization's repository, published from main at the top with a custom domain.
 assert.deepEqual(issues({...githubConfig({owner:'Example-lab',repository:'SiteNet',branch:'main',directory:''}),publicUrl:'https://example.org/'}),[]);
 assert.deepEqual(issues({...githubConfig({owner:'https://github.com/Example-lab/SiteNet',repository:'',branch:'main'}),publicUrl:'example.org'}),
  [{field:'github.owner',problem:'name'},{field:'github.repository',problem:'required'},{field:'publicUrl',problem:'address'}]);
 assert.deepEqual(issues(githubConfig({owner:'Example-lab/SiteNet',repository:'SiteNet',branch:'gh pages',directory:'/docs'})),
  [{field:'github.owner',problem:'name'},{field:'github.branch',problem:'branch'},{field:'github.directory',problem:'directory'}]);
 assert.deepEqual(issues({...githubConfig({owner:'example',repository:'notebook'}),publicUrl:'http://example.org/'}),[{field:'publicUrl',problem:'https'}]);
 assert.deepEqual(issues({...githubConfig({owner:'example',repository:'notebook'}),publicUrl:'https://user:secret@example.org/'}),[{field:'publicUrl',problem:'address'}]);
 const login='0e6f1a52-6d1c-4d8e-9a43-0c9f3c1f2b7a';
 assert.deepEqual(issues({...defaultPublishing(),kind:'ssh',ssh:{login:'',directory:'www'}}),[{field:'ssh.login',problem:'required'},{field:'ssh.directory',problem:'serverPath'}]);
 // Shared hosting often opens an FTP or SFTP account straight in the website's folder, so the account's top folder / is a destination.
 for(const kind of ['sftp','ftp'])assert.deepEqual(issues({...defaultPublishing(),kind,[kind]:{login,directory:'/',allowExisting:false}}),[]);
 assert.deepEqual(issues({...defaultPublishing(),kind:'sftp',sftp:{login,directory:'/public_html/../etc',allowExisting:false}}),[{field:'sftp.directory',problem:'folder'}]);
 assert.deepEqual(issues({...defaultPublishing(),kind:'ftp',ftp:{login,directory:'public_html',allowExisting:false}}),[{field:'ftp.directory',problem:'folder'}]);
 assert.deepEqual(issues({...defaultPublishing(),kind:'ftp',ftp:{login,directory:'',allowExisting:false}}),[{field:'ftp.directory',problem:'required'}]);
 assert.deepEqual(issues({...defaultPublishing(),kind:'ftp',ftp:{login,directory:'/public_html/atlas',allowExisting:true}}),[]);
 // A malformed shape is refused as a whole: no field could explain it.
 for(const bad of [{...defaultPublishing(),token:'x'},{...defaultPublishing(),kind:'ssh',ssh:{login:'not-a-login',directory:'/www'}},{...githubConfig({owner:7})}])assert.throws(()=>validatePublishing(bad),error=>error.code==='PUBLISH_CONFIG'&&error.details.length===0);
 // A destination that is not chosen must still be well formed, without naming hidden fields.
 assert.throws(()=>validatePublishing({...githubConfig({owner:'x'.repeat(101)}),kind:'ftp',ftp:{login,directory:'/site',allowExisting:false}}),error=>error.details.length===0);
});

test('the owners are the account and every organization it belongs to, through every page',async()=>{
 const organizations=Array.from({length:101},(_,index)=>({login:'org-'+index}));
 const {publisher,calls}=github((route,params)=>route==='/user'?{body:{login:'researcher'}}:route==='/user/orgs'?{body:page(organizations,params)}:null);
 const result=await githubOwners(publisher);
 assert.equal(result.account,'researcher');assert.equal(result.complete,true);
 assert.deepEqual(result.owners.slice(0,2),[{login:'researcher',kind:'user'},{login:'org-0',kind:'organization'}]);assert.equal(result.owners.length,102);
 assert.deepEqual(calls.filter(call=>call.startsWith('/user/orgs')),['/user/orgs?per_page=100&page=1','/user/orgs?per_page=100&page=2']);
});

test('an owner lists only the repositories this account can push to, filtered by name, for a person and for an organization',async()=>{
 const own=[repo('researcher','notes'),repo('researcher','Archive',{archived:true}),repo('researcher','field-site',{pages:true})];
 const organization=[...Array.from({length:100},(_,index)=>repo('Example-lab','read-only-'+index,{push:false,ownerType:'Organization'})),repo('Example-lab','SiteNet',{ownerType:'Organization',pages:true}),repo('Example-lab','tools-site',{ownerType:'Organization'})];
 const shared=[repo('colleague','joint-site'),repo('someone-else','other')];
 const {publisher,calls}=github((route,params)=>{
  if(route==='/user')return {body:{login:'researcher'}};
  if(route==='/user/repos'&&params.get('affiliation')==='owner')return {body:page(own,params)};
  if(route==='/orgs/Example-lab/repos')return {body:page(organization,params)};
  if(route==='/user/repos'&&params.get('affiliation')==='collaborator')return {body:page(shared,params)};
  return null;
 });
 const mine=await githubRepositories(publisher,{owner:'researcher'});
 assert.equal(mine.kind,'user');assert.deepEqual(mine.repositories.map(item=>[item.name,item.pages]),[['field-site',true],['notes',false]]);
 const lab=await githubRepositories(publisher,{owner:'Example-lab',query:'site'});
 assert.equal(lab.kind,'organization');assert.equal(lab.complete,true);
 assert.deepEqual(lab.repositories.map(item=>item.name),['SiteNet','tools-site']);assert.equal(lab.repositories[0].defaultBranch,'main');
 assert.ok(calls.includes('/orgs/Example-lab/repos?type=all&sort=full_name&per_page=100&page=2'));
 // Another person's repositories come from this account's collaborations.
 assert.deepEqual((await githubRepositories(publisher,{owner:'colleague'})).repositories.map(item=>item.name),['joint-site']);
 await assert.rejects(githubRepositories(publisher,{owner:'https://github.com/Example-lab'}),error=>error.code==='PUBLISH_CONFIG'&&error.details[0].field==='github.owner');
});

test('checking a repository reports the account, whether it can publish there and how Pages serves it',async()=>{
 const now=()=>new Date('2026-12-02T13:45:00Z');
 const pages={build_type:'legacy',source:{branch:'main',path:'/'},cname:'example.org',html_url:'https://example.org/'};
 const {publisher}=github(route=>{
  if(route==='/user')return {body:{login:'researcher'}};
  if(route==='/repos/Example-lab/SiteNet')return {body:repo('Example-lab','SiteNet',{ownerType:'Organization',pages:true})};
  if(route==='/repos/Example-lab/SiteNet/pages')return {body:pages};
  if(route==='/repos/Example-lab/read-only')return {body:repo('Example-lab','read-only',{ownerType:'Organization',push:false})};
  if(route==='/repos/Example-lab/handbook')return {body:repo('Example-lab','handbook',{ownerType:'Organization',pages:true})};
  if(route==='/repos/Example-lab/handbook/pages')return {body:pages};
  if(route==='/repos/Example-lab/handbook/actions/permissions')return {body:{enabled:false}};
  if(route==='/repos/Example-lab/restricted')return {status:403,headers:{'X-GitHub-SSO':'required; url=https://github.com/orgs/Example-lab/sso'}};
  if(route==='/users/Example-lab')return {body:{login:'Example-lab',type:'Organization'}};
  return null;
 });
 const ready=await checkGithubDestination(publisher,{owner:'Example-lab',repository:'SiteNet'},{now});
 assert.deepEqual(ready,{checkedAt:'2026-12-02T13:45:00.000Z',account:'researcher',target:{owner:'Example-lab',repository:'SiteNet'},owner:{login:'Example-lab',kind:'organization'},
  repository:{fullName:'Example-lab/SiteNet',name:'SiteNet',private:false,defaultBranch:'main',push:true,archived:false,pages:{enabled:true,source:'branch',branch:'main',path:'/',cname:'example.org',url:'https://example.org/'},actions:null},problem:null});
 // GitHub Pages builds a branch with GitHub Actions: with Actions off the check says so, without refusing the repository.
 const closed=await checkGithubDestination(publisher,{owner:'Example-lab',repository:'handbook'});
 assert.equal(closed.problem,null);assert.equal(closed.repository.actions,false);
 assert.equal((await checkGithubDestination(publisher,{owner:'Example-lab',repository:'read-only'})).problem,'noPush');
 assert.equal((await checkGithubDestination(publisher,{owner:'Example-lab',repository:'read-only'})).repository.actions,null);
 const missing=await checkGithubDestination(publisher,{owner:'Example-lab',repository:'private-site'});
 assert.equal(missing.problem,'repositoryNotFound');assert.deepEqual(missing.owner,{login:'Example-lab',kind:'organization'});assert.equal(missing.repository,null);
 assert.equal((await checkGithubDestination(publisher,{owner:'nobody-here',repository:'site'})).problem,'ownerNotFound');
 // An organization that requires its approval answers 403; the check says so instead of failing.
 const restricted=await checkGithubDestination(publisher,{owner:'Example-lab',repository:'restricted'});
 assert.equal(restricted.account,'researcher');assert.equal(restricted.problem,'GITHUB_ORGANIZATION_AUTH');assert.equal(restricted.owner,null);
 await assert.rejects(checkGithubDestination(publisher,{owner:'Example-lab/SiteNet',repository:''}),error=>error.code==='PUBLISH_CONFIG'&&error.details.map(item=>item.field).join()==='github.owner');
});

test('the connection check asks GitHub who the account is, and reports a missing or revoked connection',async()=>{
 const {publisher,calls}=github(route=>route==='/user'?{body:{login:'researcher'}}:null);
 const result=await checkGithubDestination(publisher);
 assert.equal(result.account,'researcher');assert.equal(result.target,null);assert.equal(result.problem,null);assert.deepEqual(calls,['/user']);
 const revoked=github(()=>({status:401}));revoked.publisher.token=null;revoked.publisher.connection={token:async()=>'synthetic_github_token_1234567890',reject:async()=>{}};
 assert.equal((await checkGithubDestination(revoked.publisher)).problem,'GITHUB_RECONNECT');
 const none=new Publisher(path.resolve('test','unused-workspace'),{request:async()=>assert.fail('No request without an account')});
 assert.deepEqual(await checkGithubDestination(none,{},{now:()=>new Date(0)}),{checkedAt:'1970-01-01T00:00:00.000Z',account:null,target:null,owner:null,repository:null,problem:'PUBLISH_AUTH'});
});

test('the destination reads are read-only app commands for agents and the Integrations panel',()=>{
 for(const name of ['owners','repositories','check'])assert.deepEqual(agentAppCommand('POST','/api/v1/agent/app/website-files/destination/'+name),{route:'/api/website-files/destination/'+name,family:'website',write:false,workspace:true});
 const check=projectPublicationRequest('/api/github-connection/check','POST');assert.equal(check.write,false);assert.equal(check.snapshot,false);
});

test('pasted GitHub addresses, .git endings and bare public addresses are tidied before saving',()=>{
 const tidy=(github,publicUrl='')=>tidyDestination({...githubConfig(github),publicUrl});
 for(const pasted of ['https://github.com/Example-lab/SiteNet','https://github.com/Example-lab/SiteNet.git','https://github.com/Example-lab/SiteNet/','github.com/Example-lab/SiteNet','git@github.com:Example-lab/SiteNet.git','Example-lab/SiteNet',' Example-lab/SiteNet '])
  for(const field of ['owner','repository']){
   const {config,adjusted}=tidy({[field]:pasted});
   assert.deepEqual([config.github.owner,config.github.repository],['Example-lab','SiteNet'],pasted+' in '+field);
   assert.ok(adjusted.some(item=>item.kind==='split'&&item.owner==='Example-lab'&&item.repository==='SiteNet'));
  }
 // An owner's own address keeps the repository already typed.
 assert.deepEqual(tidy({owner:'https://github.com/Example-lab',repository:'SiteNet'}).config.github.repository,'SiteNet');
 assert.deepEqual(tidy({owner:'Example-lab',repository:'SiteNet.git'}).adjusted,[{kind:'gitEnding',repository:'SiteNet'}]);
 const address=tidy({owner:'Example-lab',repository:'SiteNet'},'example.org');
 assert.equal(address.config.publicUrl,'https://example.org');assert.deepEqual(address.adjusted,[{kind:'https',address:'https://example.org'}]);
 assert.deepEqual(tidy({owner:'Example-lab',repository:'SiteNet'},'https://example.org/').adjusted,[]);
 assert.deepEqual(tidy({owner:' Example-lab',repository:'SiteNet'}).adjusted,[{kind:'trimmed'}]);
 // Whatever cannot be read as GitHub names is left for the server to explain.
 assert.equal(tidy({owner:'https://gitlab.com/Example-lab/SiteNet'}).config.github.owner,'https://gitlab.com/Example-lab/SiteNet');
 const server=tidyDestination({...defaultPublishing(),kind:'sftp',sftp:{login:'',directory:' /site ',allowExisting:false}});assert.equal(server.config.sftp.directory,'/site');
});

test('choosing a repository fills the destination it is already set up for',()=>{
 const check=(pages,defaultBranch='main')=>({owner:{login:'Example-lab',kind:'organization'},repository:{fullName:'Example-lab/SiteNet',name:'SiteNet',defaultBranch,pages}});
 const served=filledFromRepository(githubConfig({owner:'example-lab',repository:'sitenet',branch:'observanda-site'}),check({enabled:true,source:'branch',branch:'main',path:'/',cname:'example.org',url:'https://example.org/'}));
 assert.deepEqual([served.github,served.publicUrl],[{owner:'Example-lab',repository:'SiteNet',branch:'main',pages:true,directory:''},'https://example.org/']);
 const docs=filledFromRepository(githubConfig({}),check({enabled:true,source:'branch',branch:'gh-pages',path:'/docs',cname:null,url:'https://example-lab.github.io/SiteNet/'}));
 assert.deepEqual([docs.github.branch,docs.github.directory,docs.publicUrl],['gh-pages','docs','https://example-lab.github.io/SiteNet/']);
 const off=filledFromRepository({...githubConfig({directory:'site'}),publicUrl:'https://kept.example/'},check({enabled:false},'trunk'));
 assert.deepEqual([off.github.branch,off.github.directory,off.github.pages,off.publicUrl],['trunk','site',false,'https://kept.example/']);
});

test('whether GitHub Actions may run is read when GitHub allows it, and unknown otherwise',async()=>{
 const answers={'/actions/permissions':{enabled:true}};
 assert.equal(await githubActionsEnabled(async route=>answers[route]),true);
 assert.equal(await githubActionsEnabled(async()=>({enabled:false})),false);
 assert.equal(await githubActionsEnabled(async()=>null),null);
 // Reading the setting needs administration rights: a refusal leaves it unknown.
 const {publisher}=github(()=>({status:403}));
 assert.equal(await githubActionsEnabled(route=>publisher.github('/repos/Example-lab/SiteNet'+route,'GET',undefined,true)),null);
});

test('a malformed GitHub answer or a refusal while listing owners is reported, never hidden',async()=>{
 // A page that is not a list, or an account without a valid name, gives no owners to choose from.
 for(const orgs of [{},'not a list'])await assert.rejects(githubOwners(github(route=>route==='/user'?{body:{login:'researcher'}}:{body:orgs}).publisher),{code:'PUBLISH_REMOTE'});
 await assert.rejects(githubOwners(github(route=>route==='/user'?{body:{login:'../../invalid'}}:{body:[]}).publisher),{code:'PUBLISH_REMOTE'});
 // An organization's single sign-on, the rate limit and a lost sign-in are passed on, not bypassed.
 const sso=github(route=>route==='/user'?{body:{login:'researcher'}}:{status:403,headers:{'X-GitHub-SSO':'required; url=https://github.com/orgs/Example-lab/sso'}});
 await assert.rejects(githubOwners(sso.publisher),{code:'GITHUB_ORGANIZATION_AUTH'});
 const limited=github(()=>({status:403,headers:{'X-RateLimit-Remaining':'0'}}));
 await assert.rejects(githubOwners(limited.publisher),{code:'GITHUB_RATE_LIMIT'});
 // The connection status is read as a control request, like the live check.
 assert.equal(projectPublicationRequest('/api/github-connection/status','POST').admission,'control');
});
test('signed in with Observanda’s GitHub App, a hidden repository says whether the app is installed on its owner',async()=>{
 const answer=pathname=>pathname==='/user'?{body:{login:'octo'}}:pathname==='/users/lab'?{body:{login:'lab',type:'Organization'}}:null;
 const check=async installation=>{
  const {publisher}=github(answer);publisher.token=null;
  publisher.connection={token:async()=>'synthetic_github_token_1234567890',reject:async()=>{},summary:async()=>({selected:{id:1,login:'octo'},connected:true,source:'app'}),
   installation:async owner=>{assert.equal(owner,'lab');if(!installation)throw new AppError('GITHUB_APP_NOT_INSTALLED');return installation;}};
  return checkGithubDestination(publisher,{owner:'lab',repository:'site'});
 };
 const missing=await check(null);assert.equal(missing.problem,'repositoryNotFound');assert.deepEqual(missing.app,{installed:false,selection:null});
 const chosen=await check({id:3,owner:'lab',kind:'organization',selection:'selected'});assert.deepEqual(chosen.app,{installed:true,selection:'selected'});
 // A temporary token or Git Credential Manager reaches every repository: nothing to say about the app.
 const {publisher}=github(answer);assert.equal((await checkGithubDestination(publisher,{owner:'lab',repository:'site'})).app,undefined);
});
test('signed in with Observanda’s GitHub App, a public repository the account can push to still needs the app to reach it',async()=>{
 // A public repository reads well for the app wherever it is installed or not, and the account's own push right says nothing about the app.
 const answer=pathname=>pathname==='/user'?{body:{login:'octo'}}:pathname==='/repos/lab/site'?{body:repo('lab','site',{ownerType:'Organization'})}:null;
 const connected=(installation,chosen=[])=>{
  const {publisher,calls}=github(answer);publisher.token=null;
  publisher.connection={token:async()=>'synthetic_github_token_1234567890',reject:async()=>{},
   installation:async()=>{if(!installation)throw new AppError('GITHUB_APP_NOT_INSTALLED');return installation;},
   reaches:async(found,repositoryId)=>found.selection==='all'||chosen.includes(repositoryId)};
  return {publisher,calls};
 };
 const check=async(installation,chosen)=>checkGithubDestination(connected(installation,chosen).publisher,{owner:'lab',repository:'site'});
 const missing=await check(null);
 assert.equal(missing.problem,'appNotInstalled');assert.deepEqual(missing.app,{installed:false,selection:null});assert.equal(missing.repository.push,true);
 const notChosen=await check({id:3,owner:'lab',kind:'organization',selection:'selected'},[]);
 assert.equal(notChosen.problem,'appNotChosen');assert.deepEqual(notChosen.app,{installed:true,selection:'selected',chosen:false});
 assert.equal((await check({id:3,owner:'lab',kind:'organization',selection:'selected'},[5])).problem,null);
 const all=await check({id:3,owner:'lab',kind:'organization',selection:'all'});assert.equal(all.problem,null);assert.deepEqual(all.app,{installed:true,selection:'all',chosen:true});
 // Publishing stops before anything is sent, with the reason, instead of a refusal halfway.
 const {publisher}=connected({id:3,owner:'lab',kind:'organization',selection:'selected'},[]);
 publisher.read=async()=>({configured:true,config:githubConfig({owner:'lab',repository:'site',branch:'gh-pages'})});
 await assert.rejects(publisher.check(),{code:'GITHUB_APP_REPOSITORY'});
 const reached=connected(null);reached.publisher.read=publisher.read;
 await assert.rejects(reached.publisher.check(),{code:'GITHUB_APP_NOT_INSTALLED'});
});
test('a request GitHub refuses keeps the step it belonged to and what GitHub answered',async()=>{
 const {publisher}=github(pathname=>pathname==='/repos/lab/site/git/blobs'?{status:403,body:{message:'Resource not accessible by integration'}}:null);
 const error=await publisher.github('/repos/lab/site/git/blobs','POST',{content:'x',encoding:'utf-8'}).catch(value=>value);
 assert.equal(error.code,'GITHUB_PERMISSION');
 assert.deepEqual(githubAnswerOf(error),{step:'upload',status:403,message:'Resource not accessible by integration'});
});
