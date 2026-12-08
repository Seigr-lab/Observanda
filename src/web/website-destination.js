// The publishing destination form of the website editor: which field the
// server refused and why, tidying pasted values before saving, and choosing a
// GitHub owner and repository from what the connected account can publish to.
// The server's validatePublishing (src/publishing.js) stays the authority.

import {language} from './i18n/index.js';

const NAME=/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const validName=value=>typeof value==='string'&&value.length<=100&&NAME.test(value)&&!['.','..'].includes(value);
// A repository's web or clone address on GitHub: https://github.com/OWNER/REPO,
// github.com/OWNER, git@github.com:OWNER/REPO.git and the like.
const GITHUB_ADDRESS=/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s?#]+)(?:\/([^/\s?#]+?))?(?:\.git)?\/?(?:[?#]\S*)?$/i;
const PAIR=/^([^/\s:]+)\/([^/\s]+?)(?:\.git)?\/?$/;
function githubParts(value){
 const address=GITHUB_ADDRESS.exec(value)??PAIR.exec(value);
 if(!address||!validName(address[1])||address[2]!==undefined&&!validName(address[2]))return null;
 return {owner:address[1],repository:address[2]??null};
}

// Tidies what was typed or pasted: surrounding spaces, a GitHub address in the
// owner or repository field, a .git ending, a public address without https://.
// Returns the tidied configuration and what was adjusted, for the author.
export function tidyDestination(config){
 const next=structuredClone(config),adjusted=[];
 const trim=(holder,key)=>{if(typeof holder?.[key]==='string'&&holder[key]!==holder[key].trim()){holder[key]=holder[key].trim();if(!adjusted.some(item=>item.kind==='trimmed'))adjusted.push({kind:'trimmed'});}};
 if(next.kind==='github'){
  const github=next.github;for(const key of ['owner','repository','branch','directory'])trim(github,key);
  const fromRepository=githubParts(github.repository),pasted=fromRepository?.repository?fromRepository:githubParts(github.owner);
  if(pasted){
   const owner=pasted.owner,repository=pasted.repository??github.repository;
   if(owner!==github.owner||repository!==github.repository){github.owner=owner;github.repository=repository;adjusted.push({kind:'split',owner,repository});}
  }else if(/\.git$/i.test(github.repository)&&validName(github.repository.slice(0,-4))){
   github.repository=github.repository.slice(0,-4);adjusted.push({kind:'gitEnding',repository:github.repository});
  }
 }else trim(next[next.kind],'directory');
 trim(next,'publicUrl');
 if(next.publicUrl&&!/^[a-z][a-z0-9+.-]*:/i.test(next.publicUrl)){next.publicUrl='https://'+next.publicUrl.replace(/^\/+/,'');adjusted.push({kind:'https',address:next.publicUrl});}
 return {config:next,adjusted};
}

// The destination a chosen repository is already set up for: its GitHub Pages
// branch and folder (or its default branch), whether Pages is on, and the
// address Pages serves it at. Form values only; the author still saves them.
export function filledFromRepository(config,check){
 const next=structuredClone(config),repository=check.repository,pages=repository.pages??{};
 if(check.owner?.login)next.github.owner=check.owner.login;
 next.github.repository=repository.name;
 const fromPages=pages.enabled&&pages.source==='branch'&&typeof pages.branch==='string';
 const branch=fromPages?pages.branch:repository.defaultBranch;if(branch)next.github.branch=branch;
 if(fromPages&&typeof pages.path==='string')next.github.directory=pages.path.replace(/^\/+|\/+$/g,'');
 next.github.pages=pages.enabled===true;
 const address=pages.cname?'https://'+pages.cname+'/':pages.url??null;if(address)next.publicUrl=address;
 return next;
}

// The label of each field the server can name, as the form shows it.
const LABELS={'github.owner':'owner','github.repository':'repository','github.branch':'branch','github.directory':'directory',publicUrl:'publicUrl'};
for(const kind of ['ssh','sftp','ftp']){LABELS[kind+'.login']='serverLogin';LABELS[kind+'.directory']='serverFolder';}
const PROBLEMS={required:'destinationIssueRequired',name:'destinationIssueName',branch:'destinationIssueBranch',directory:'destinationIssueDirectory',folder:'destinationIssueFolder',serverPath:'destinationIssueServerPath',address:'destinationIssueAddress',https:'destinationIssueHttps'};
const issueId=field=>'website-destination-issue-'+field.replace('.','-');

export function websiteDestination({request,serverApi,siteId,destination,esc,tr,notify,changed,render,showCheck,connected=()=>true}){
 let issues=new Map(),owners=null,ownersState='idle',ownersError='',generation=0,serverCheck=null;
 const repositories=new Map();
 const config=()=>destination()?.config;
 const label=field=>tr(LABELS[field]);
 const issueText=(field,problem)=>tr(PROBLEMS[problem],{field:label(field)});
 function reset(){generation++;issues=new Map();owners=null;ownersState='idle';ownersError='';repositories.clear();serverCheck=null;}

 // Field markup: a refused field is marked and explained right below it.
 function marks(field){return issues.has(field)?' aria-invalid="true" aria-describedby="'+issueId(field)+'"':'';}
 function message(field){return issues.has(field)?'<p class="website-files-error" id="'+issueId(field)+'" data-destination-issue="'+esc(field)+'">'+esc(issueText(field,issues.get(field)))+'</p>':'';}
 function input(key,group,value,extra=''){
  const field=group?group+'.'+key:key;
  return '<label>'+esc(tr(key))+'<input data-website-file-field="'+key+'"'+(group?' data-destination-group="'+group+'"':'')+' value="'+esc(value??'')+'"'+marks(field)+extra+'></label>'+message(field);
 }
 function githubFields(){
  const github=config().github;
  if(ownersState==='idle')void loadOwners();
  const ownerKey=github.owner.toLowerCase(),listed=repositories.get(ownerKey);
  if(validName(github.owner)&&!listed&&owners)void loadRepositories(github.owner);
  return input('owner','github',github.owner,' list="website-destination-owners" autocomplete="off"')+'<datalist id="website-destination-owners">'+ownerOptions()+'</datalist><p class="muted" data-destination-owners-status>'+esc(ownersStatus())+'</p>'+
   input('repository','github',github.repository,' list="website-destination-repositories" autocomplete="off"')+'<datalist id="website-destination-repositories">'+repositoryOptions()+'</datalist><p class="muted" role="status" data-destination-repositories-status>'+esc(repositoriesStatus())+'</p>'+
   input('branch','github',github.branch)+input('directory','github',github.directory??'');
 }
 function ownerOptions(){return (owners??[]).map(owner=>'<option value="'+esc(owner.login)+'" label="'+esc(tr(owner.kind==='organization'?'destinationOwnerOrganization':'destinationOwnerAccount'))+'"></option>').join('');}
 function repositoryOptions(){
  const listed=repositories.get(config()?.github.owner.toLowerCase());
  return (listed?.items??[]).map(item=>'<option value="'+esc(item.name)+'" label="'+esc(tr(item.private?'repositoryPrivate':'repositoryPublic')+(item.pages?' · '+tr('destinationPagesOn'):''))+'"></option>').join('');
 }
 function ownersStatus(){return ownersState==='loading'?tr('destinationOwnersLoading'):ownersState==='failed'?tr('destinationOwnersFailed',{reason:ownersError}):owners?tr('destinationOwnersHint'):'';}
 function repositoriesStatus(){
  const owner=config()?.github.owner??'',listed=repositories.get(owner.toLowerCase());
  if(!listed)return '';
  if(listed.state==='loading')return tr('destinationRepositoriesLoading',{owner});
  if(listed.state==='failed')return tr('destinationRepositoriesFailed',{owner,reason:listed.error});
  if(!listed.items.length)return tr('destinationRepositoriesNone',{owner});
  return tr('destinationRepositoriesFound',{count:listed.items.length,owner})+(listed.complete?'':' '+tr('destinationRepositoriesPartial',{count:listed.items.length}));
 }
 // Lists refresh in place, so typing in the form is never interrupted.
 function paint(){
  const set=(selector,html,text)=>{const node=document.querySelector(selector);if(node){if(html!==undefined)node.innerHTML=html;else node.textContent=text;}};
  set('#website-destination-owners',ownerOptions());set('#website-destination-repositories',repositoryOptions());
  set('[data-destination-owners-status]',undefined,ownersStatus());set('[data-destination-repositories-status]',undefined,repositoriesStatus());
 }
 // Without a connected account there is nothing to list; the connection panel says so.
 const quiet=error=>['GITHUB_RECONNECT','PUBLISH_AUTH','GITHUB_SIGNIN_BUSY','GITHUB_HELPER_MISSING'].includes(error?.code);
 async function loadOwners(){
  const epoch=generation,id=siteId();if(!id||ownersState==='loading')return;
  // GitHub is asked only once an account is known to be connected; the connection panel reloads the list when that changes.
  const known=connected();if(known!==true){if(known===false)ownersState='unavailable';return;}
  ownersState='loading';paint();
  try{const result=await request('destination/owners',{siteId:id});if(epoch!==generation)return;owners=result.owners;ownersState='ready';}
  catch(error){if(epoch!==generation)return;owners=null;ownersState=quiet(error)?'unavailable':'failed';ownersError=error.message;}
  paint();const owner=config()?.github.owner;if(owners&&validName(owner))void loadRepositories(owner);
 }
 async function loadRepositories(owner){
  const key=owner.toLowerCase(),epoch=generation,id=siteId();if(!id||repositories.get(key)?.state==='loading')return;
  repositories.set(key,{state:'loading',items:[]});paint();
  try{const result=await request('destination/repositories',{siteId:id,owner});if(epoch!==generation)return;repositories.set(key,{state:'ready',items:result.repositories,complete:result.complete});}
  catch(error){if(epoch!==generation)return;if(quiet(error))repositories.delete(key);else repositories.set(key,{state:'failed',items:[],error:error.message});}
  paint();
 }

 // What was adjusted, said once in plain words.
 function tidy(){
  const current=destination();if(!current)return [];
  const {config:next,adjusted}=tidyDestination(current.config);if(!adjusted.length)return [];
  current.config=next;
  for(const [key,group] of [['owner','github'],['repository','github'],['branch','github'],['directory','github'],['directory',next.kind],['publicUrl',null]]){
   const node=document.querySelector('[data-website-file-field="'+key+'"]'+(group?'[data-destination-group="'+group+'"]':':not([data-destination-group])'));
   const value=group?next[group]?.[key]:next[key];if(node&&typeof value==='string'&&node.value!==value){node.value=value;edited(group?group+'.'+key:key);}
  }
  changed();
  notify(adjusted.map(item=>item.kind==='split'?tr('destinationSplit',{owner:item.owner,repository:item.repository}):item.kind==='gitEnding'?tr('destinationGitEnding',{repository:item.repository}):item.kind==='https'?tr('destinationHttps',{address:item.address}):tr('destinationTrimmed')).join(' '));
  return adjusted;
 }
 // A refusal that names fields marks each of them and says what is wrong.
 function refused(error){
  const details=error?.code==='PUBLISH_CONFIG'&&Array.isArray(error.details)?error.details.filter(item=>Object.hasOwn(LABELS,item?.field)&&Object.hasOwn(PROBLEMS,item?.problem)):[];
  if(!details.length)return error;
  issues=new Map(details.map(item=>[item.field,item.problem]));render();
  // The editor's controls stay disabled until the refused save has settled, and a disabled
  // field cannot take focus: move to the first marked field once it has.
  setTimeout(()=>document.querySelector('[aria-invalid="true"][data-website-file-field]')?.focus());
  return Object.assign(Error(tr('destinationNotSaved')+' '+details.map(item=>issueText(item.field,item.problem)).join(' ')),{code:error.code,details});
 }
 function edited(field){
  if(!issues.delete(field))return;
  const [group,key]=field.includes('.')?field.split('.'):[null,field];
  const node=document.querySelector('[data-website-file-field="'+key+'"]'+(group?'[data-destination-group="'+group+'"]':':not([data-destination-group])'));
  node?.removeAttribute('aria-invalid');node?.removeAttribute('aria-describedby');document.getElementById(issueId(field))?.remove();
 }
 async function save(){
  const current=destination();if(!current)return null;
  tidy();
  try{const saved=await request('destination/save',{siteId:siteId(),config:current.config,etag:current.etag});issues=new Map();return saved;}
  catch(error){throw refused(error);}
 }
 // The live check behind "Check connection status": the account, and the
 // repository the form names, saved or not.
 async function check(){
  const id=siteId();tidy();
  const github=config()?.kind==='github'?config().github:null,named=github&&github.owner&&github.repository;
  try{return await request('destination/check',named?{siteId:id,owner:github.owner,repository:github.repository}:{siteId:id});}
  catch(error){throw refused(error);}
 }
 // Choosing one of the listed repositories fills the destination it is set up for.
 async function choose(){
  const github=config()?.github,listed=repositories.get(github?.owner.toLowerCase());
  const item=listed?.items.find(entry=>entry.name.toLowerCase()===github.repository.toLowerCase());if(!item)return false;
  const result=await request('destination/check',{siteId:siteId(),owner:github.owner,repository:item.name});
  showCheck(result);
  if(!result.repository||result.problem)return true;
  const current=destination();current.config=filledFromRepository(current.config,result);for(const field of Object.keys(LABELS))issues.delete(field);
  changed();render();notify(tr('destinationRepositoryFilled',{repository:result.repository.fullName}));return true;
 }
 // A server destination's login is checked by signing in, as Preferences →
 // Integrations does (server-login-requests.js); nothing changes on the server.
 function serverCheckView(login){
  if(!login)return '';
  const name=login.name,state=serverCheck?.login===login.id?serverCheck:null;
  const at=state?.at?new Intl.DateTimeFormat(language(),{dateStyle:'medium',timeStyle:'short'}).format(state.at):'';
  const status=!state?'':state.state==='checking'?tr('serverLoginChecking',{name}):state.state==='ok'?tr('serverLoginChecked',{time:at,name}):tr('serverLoginCheckFailed',{time:at,name,reason:state.reason});
  return '<div class="inline-actions"><button type="button" class="button" data-action="website-files-server-check"'+(state?.state==='checking'?' disabled':'')+'>'+esc(tr('serverLoginCheck'))+'</button></div>'+(status?'<p role="status" data-server-login-check>'+esc(status)+'</p>':'');
 }
 async function checkServer(){
  const current=config(),id=current?.[current.kind]?.login,epoch=generation;if(!id||current.kind==='github')return;
  serverCheck={login:id,state:'checking'};render();
  try{await serverApi('/api/server-logins/check',{id});if(epoch===generation)serverCheck={login:id,state:'ok',at:new Date()};}
  catch(error){if(error?.name==='AbortError')throw error;if(epoch===generation)serverCheck={login:id,state:'failed',at:new Date(),reason:error?.message??''};}
  render();
 }
 // Pasted values are tidied when a field is left; a chosen owner lists its
 // repositories, and a chosen repository fills the rest.
 function bind(root,run){
  for(const node of root.querySelectorAll('[data-website-file-field="owner"][data-destination-group="github"],[data-website-file-field="repository"][data-destination-group="github"],[data-website-file-field="publicUrl"]')){
   node.onchange=()=>{
    const key=node.dataset.websiteFileField;tidy();
    const github=config()?.github;
    if(key!=='publicUrl'&&github&&validName(github.owner)&&owners&&!repositories.has(github.owner.toLowerCase()))void loadRepositories(github.owner);
    else if(key!=='publicUrl')paint();
    if(key==='repository'&&github&&validName(github.owner)&&validName(github.repository))run(choose)?.catch(reason=>notify(reason.message,true));
   };
  }
 }
 return {githubFields,input,marks,message,serverCheckView,checkServer,tidy,save,check,edited,refused,bind,reset,reloadOwners(){generation++;owners=null;ownersState='idle';ownersError='';repositories.clear();if(document.querySelector('#website-destination-owners'))void loadOwners();},issues:()=>new Map(issues)};
}
