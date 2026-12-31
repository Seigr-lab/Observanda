import {AppError} from '../errors.js';
import {pagesSource} from '../publishing.js';

// What the signed-in GitHub account can publish to: the owners it may choose
// (itself and its organizations), each owner's repositories it can push to,
// and a live check of one repository. Every answer comes from GitHub through
// the publisher's own authenticated requests (Publisher.github).

const name=value=>typeof value==='string'&&value.length<=100&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(value)&&!['.','..'].includes(value);
// GitHub lists at most 100 items a page; ten pages keep a listing bounded.
const PAGE_SIZE=100,MAX_PAGES=10;
// Refusals GitHub (or the local connection) gives while checking. They become
// the check's problem, so the person always sees a result instead of nothing.
const REPORTED=new Set(['PUBLISH_AUTH','GITHUB_RECONNECT','GITHUB_ORGANIZATION_AUTH','GITHUB_PERMISSION','GITHUB_RATE_LIMIT','PUBLISH_REMOTE','GITHUB_SIGNIN_BUSY','GITHUB_CREDENTIALS','GITHUB_HELPER_MISSING']);
const get=(publisher,route,missing=false)=>publisher.github(route,'GET',undefined,missing);
// Observanda's GitHub App sees only the owners it is installed on, and there perhaps only the
// repositories chosen for it: null when the account did not sign in with the app.
// With a repository id, also whether the installation reaches that repository (chosen).
async function appReach(publisher,owner,repositoryId=null){
 try{
  const installation=await publisher.githubInstallation?.(owner);if(!installation)return null;
  if(repositoryId===null)return {installed:true,selection:installation.selection};
  const chosen=await publisher.githubInstallationReaches?.(installation,repositoryId);
  return {installed:true,selection:installation.selection,...(typeof chosen==='boolean'?{chosen}:{})};
 }
 catch(error){if(error instanceof AppError&&error.code==='GITHUB_APP_NOT_INSTALLED')return {installed:false,selection:null};if(error instanceof AppError&&REPORTED.has(error.code))return null;throw error;}
}

async function listed(publisher,route,missing=false){
 const items=[];
 for(let page=1;page<=MAX_PAGES;page++){
  const batch=await get(publisher,route+(route.includes('?')?'&':'?')+'per_page='+PAGE_SIZE+'&page='+page,missing);
  if(batch===null)return null;
  if(!Array.isArray(batch))throw new AppError('PUBLISH_REMOTE');
  items.push(...batch);
  if(batch.length<PAGE_SIZE)return {items,complete:true};
 }
 return {items,complete:false};
}
async function account(publisher){const user=await get(publisher,'/user');if(!name(user?.login))throw new AppError('PUBLISH_REMOTE');return user.login;}
const ownerName=(field,value)=>{if(!name(value))throw new AppError('PUBLISH_CONFIG',[{field,problem:value?'name':'required'}]);return value;};

// The account itself first, then every organization it belongs to.
export async function githubOwners(publisher){
 const login=await account(publisher),organizations=await listed(publisher,'/user/orgs');
 const owners=[{login,kind:'user'}];
 for(const item of organizations.items)if(name(item?.login)&&!owners.some(owner=>owner.login.toLowerCase()===item.login.toLowerCase()))owners.push({login:item.login,kind:'organization'});
 return {account:login,owners,complete:organizations.complete};
}

// The owner's repositories this account can push to, by name. An organization
// lists through /orgs; another person's repositories through the account's
// collaborations. query narrows the names (any part, ignoring case).
export async function githubRepositories(publisher,{owner,query=''}={}){
 ownerName('github.owner',owner);
 if(typeof query!=='string'||query.length>100)throw new AppError('INVALID');
 const login=await account(publisher),own=login.toLowerCase()===owner.toLowerCase();
 let listing=own?await listed(publisher,'/user/repos?affiliation=owner&sort=full_name'):await listed(publisher,'/orgs/'+encodeURIComponent(owner)+'/repos?type=all&sort=full_name',true),organization=!own&&listing!==null;
 if(listing===null)listing=await listed(publisher,'/user/repos?affiliation=collaborator&sort=full_name');
 const wanted=query.trim().toLowerCase(),repositories=listing.items
  .filter(repo=>repo?.permissions?.push===true&&repo.archived!==true&&name(repo.name)&&repo.owner?.login?.toLowerCase()===owner.toLowerCase()&&(!wanted||repo.name.toLowerCase().includes(wanted)))
  .map(repo=>({name:repo.name,private:repo.private===true,defaultBranch:typeof repo.default_branch==='string'?repo.default_branch:null,pages:repo.has_pages===true}))
  .sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base'}));
 return {owner,kind:own?'user':organization?'organization':'user',repositories,complete:listing.complete};
}

// GitHub Pages builds a published branch with GitHub Actions: while Actions is off
// for the repository, nothing is built and the site never appears. Reading the
// setting needs administration rights; without them the answer is unknown (null).
export async function githubActionsEnabled(read){
 try{const value=await read('/actions/permissions');return typeof value?.enabled==='boolean'?value.enabled:null;}
 catch(error){if(error instanceof AppError&&REPORTED.has(error.code))return null;throw error;}
}
async function pages(publisher,base,enabled){
 if(!enabled)return {enabled:false,source:null,branch:null,path:null,cname:null,url:null};
 try{
  const value=await get(publisher,base+'/pages',true),source=pagesSource(value);
  if(!source)return {enabled:false,source:null,branch:null,path:null,cname:null,url:null};
  let url=null;try{const parsed=new URL(value.html_url);if(parsed.protocol==='https:')url=parsed.href;}catch{}
  return {enabled:true,source:source.build_type==='workflow'?'workflow':'branch',branch:typeof source.branch==='string'?source.branch:null,path:typeof source.path==='string'?source.path:null,cname:typeof source.cname==='string'&&source.cname?source.cname:null,url};
 }catch(error){
  // Pages is on, but this account may not read its settings.
  if(error instanceof AppError&&REPORTED.has(error.code))return {enabled:true,source:null,branch:null,path:null,cname:null,url:null};
  throw error;
 }
}

// Who the connection signs in as, and, when owner and repository are given,
// whether that repository exists for the account, whether it can push, and how
// GitHub Pages serves it. Only what GitHub answered is reported.
export async function checkGithubDestination(publisher,{owner='',repository=''}={},{now=()=>new Date()}={}){
 const named=owner!==''||repository!=='';
 const checkedAt=now().toISOString(),result={checkedAt,account:null,target:named?{owner,repository}:null,owner:null,repository:null,problem:null};
 if(named){ownerName('github.owner',owner);ownerName('github.repository',repository);}
 const refused=error=>{if(error instanceof AppError&&REPORTED.has(error.code))return {...result,problem:error.code};throw error;};
 try{result.account=await account(publisher);}catch(error){return refused(error);}
 if(!named){
  // Signed in with Observanda's GitHub App: where it is installed, so the person sees where it may publish.
  try{const installations=await publisher.githubInstallations?.();if(installations)result.installations=installations.map(({owner,kind,selection})=>({owner,kind,selection}));}catch(error){return refused(error);}
  return result;
 }
 const base='/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repository);
 try{
  const repo=await get(publisher,base,true);
  if(!repo){
   const holder=await get(publisher,'/users/'+encodeURIComponent(owner),true),app=holder?await appReach(publisher,owner):null;
   return {...result,...(app?{app}:{}),owner:holder&&name(holder.login)?{login:holder.login,kind:holder.type==='Organization'?'organization':'user'}:null,problem:holder?'repositoryNotFound':'ownerNotFound'};
  }
  if(!Number.isSafeInteger(repo.id)||typeof repo.full_name!=='string'||!name(repo.owner?.login??owner))throw new AppError('PUBLISH_REMOTE');
  const push=repo.permissions?.push===true,archived=repo.archived===true;
  // The account's own rights say nothing about the app: a public repository reads well even where
  // the app is not installed or the repository is not chosen for it, and then it cannot publish.
  const app=push&&!archived?await appReach(publisher,owner,repo.id):null;
  const reach=app&&!app.installed?'appNotInstalled':app?.chosen===false?'appNotChosen':null;
  return {...result,...(app?{app}:{}),owner:{login:repo.owner?.login??owner,kind:repo.owner?.type==='Organization'?'organization':'user'},
   repository:{fullName:repo.full_name,name:repo.name??repository,private:repo.private===true,defaultBranch:typeof repo.default_branch==='string'?repo.default_branch:null,push,archived,pages:await pages(publisher,base,repo.has_pages===true),
    actions:push&&!archived?await githubActionsEnabled(route=>get(publisher,base+route,true)):null},
   problem:archived?'repositoryArchived':!push?'noPush':reach};
 }catch(error){return refused(error);}
}
