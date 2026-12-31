import './i18n/catalogues/githubConnection.js';
import {t,language} from './i18n/index.js';

// Where a GitHub account reviews the apps it authorized and requests an organization's approval.
const MANAGE='https://github.com/settings/applications';
// Where an account installs Observanda's GitHub App, or changes which repositories it reaches.
const INSTALL='https://github.com/apps/observanda/installations/new';
const installLink=label=>'<a href="'+INSTALL+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';

// Refresh only this panel: authorizing must never discard destination edits.
export function githubConnectionUI({state,api,esc,field,notify,onConnectionChange=()=>{},temporaryCredentials=true,endpoint='/api/github-connection/',check=null}){
 let snapshot=null,context=null,timer=null,request=0,checked=null,checking=false;
 const mounted=new WeakMap();
 const text=(key,values)=>t('githubConnection',key,values),call=(op,data={})=>api(endpoint+op,data,{adopt:false});
 const active=()=>['waiting','saving'].includes(snapshot?.signIn?.state);
 function reset(){if(context!==state.storage?.contextId){context=state.storage?.contextId;snapshot=null;checked=null;checking=false;request++;clearTimeout(timer);}}
 function mount(){const panel=document.getElementById('github-connection');if(!panel)return;const markup=view();if(mounted.get(panel)===markup)return;panel.outerHTML=markup;const current=document.getElementById('github-connection');if(current)mounted.set(current,markup);}
 function schedule(){clearTimeout(timer);const selected=context;timer=setTimeout(()=>{if(selected===state.storage?.contextId&&document.getElementById('github-connection'))refresh().catch(error=>notify(error.message,true));},750);}
 async function refresh(){reset();const selected=context,id=++request,result=await call('status');if(selected!==state.storage?.contextId||id!==request)return;
  const previous=snapshot;snapshot=result;if(state.publishing){state.publishing.account=result.selected;state.publishing.connected=!!state.publishing.temporaryToken||result.connected;}
  if(previous?.selected?.id!==result.selected?.id||previous?.connected!==result.connected)onConnectionChange();
  mount();if(active())schedule();
 }
 // Asks GitHub itself, then shows the dated answer in this panel's status.
 async function live(selected){
  checking=true;mount();
  let result;
  try{result=await (check??(()=>call('check')))();}
  catch(error){if(error?.name==='AbortError')throw error;result={failure:error?.message||t('errors','PUBLISH_REMOTE'),checkedAt:new Date().toISOString()};}
  if(selected!==state.storage?.contextId)return;
  checked=result;
  try{await refresh();}finally{checking=false;mount();}
 }
 function show(result){checked=result;checking=false;mount();}
 function checkView(){
  if(checking)return '<p role="status" data-github-check>'+esc(text('checking'))+'</p>';
  if(!checked)return '';
  const at=new Date(checked.checkedAt),time=Number.isNaN(at.getTime())?'':new Intl.DateTimeFormat(language(),{dateStyle:'medium',timeStyle:'short'}).format(at),hint=organizationHint(checked);
  return '<div role="status" data-github-check><p><strong>'+esc(text('checkedAt',{time}))+'</strong></p>'+checkLines(checked).map(line=>'<p>'+esc(line)+'</p>').join('')+(appLine(checked)?'<p>'+esc(appLine(checked))+' '+installLink(esc(text('appInstall')))+'</p>':'')+(hint?'<p>'+esc(hint)+' <a href="'+MANAGE+'" target="_blank" rel="noopener noreferrer">'+esc(text('manage'))+'</a></p>':'')+'</div>';
 }
 function checkLines(r){
  if(r.failure)return [text('checkFailed',{reason:r.failure})];
  if(!r.account)return [text('checkFailed',{reason:t('errors',r.problem)})];
  const lines=[text('checkAccount',{login:r.account})];
  if(r.installations)lines.push(...(r.installations.length?r.installations.map(item=>text(item.selection==='all'?'checkAppInstalledAll':'checkAppInstalledSelected',{owner:item.owner})):[text('checkAppNoInstallations')]));
  if(!r.target)return lines;
  const repository=r.repository?.fullName??r.target.owner+'/'+r.target.repository,login=r.account;
  if(r.problem==='repositoryNotFound')lines.push(text('checkRepositoryNotFound',{repository,login}));
  else if(r.problem==='ownerNotFound')lines.push(text('checkOwnerNotFound',{owner:r.target.owner}));
  else if(r.problem==='repositoryArchived')lines.push(text('checkArchived',{repository}));
  else if(r.problem==='noPush')lines.push(text('checkNoPush',{repository,login}));
  else if(['appNotInstalled','appNotChosen'].includes(r.problem))lines.push(text('checkAppCannotPublish',{repository}));
  else if(r.problem)lines.push(text('checkFailed',{reason:t('errors',r.problem)}));
  else lines.push(text('checkCanPublish',{repository,login}),...pagesLines(r.repository.pages),...(r.repository.actions===false?[text('checkActionsOff')]:[]));
  return lines;
 }
 function pagesLines(pages){
  if(!pages?.enabled)return [text('checkPagesOff')];
  const lines=[pages.source==='workflow'?text('checkPagesWorkflow'):pages.branch?text('checkPagesBranch',{branch:pages.branch,path:pages.path??'/'}):text('checkPagesOn')];
  if(pages.cname)lines.push(text('checkDomain',{domain:pages.cname}));
  return lines;
 }
 // Observanda's GitHub App sees only where it is installed: say so when that hides the repository.
 function appLine(r){
  if(!r.app||!r.target)return '';
  if(!r.app.installed)return text('checkAppNotInstalled',{owner:r.target.owner});
  return r.app.selection==='selected'&&['repositoryNotFound','appNotChosen'].includes(r.problem)?text('checkAppSelected',{owner:r.target.owner,repository:r.target.owner+'/'+r.target.repository}):'';
 }
 // Only a hint: GitHub's answer does not say whether an organization restricts the app.
 function organizationHint(r){
  return r.account&&r.target&&!r.app&&r.target.owner.toLowerCase()!==r.account.toLowerCase()&&['repositoryNotFound','noPush','GITHUB_PERMISSION','GITHUB_ORGANIZATION_AUTH'].includes(r.problem)?text('checkOrganization',{owner:r.target.owner,login:r.account}):'';
 }
 function view(){reset();const value=snapshot,busy=active(),signIn=value?.signIn,selected=value?.selected,temporary=state.publishing?.temporaryToken;
  return `<section id="github-connection" class="panel"><h2>${esc(text('title'))}</h2><p class="muted">${esc(text('description'))}</p><p class="muted">${esc(text('privacy'))}</p><p class="muted">${esc(text('permissions'))}</p><p role="status">${esc(!value?text('loading'):temporary?text('temporary'):value.connected?text(value.source==='app'?'connectedApp':'connected',{login:selected.login}):text('disconnected'))}</p>${value?.connected&&value.source==='app'&&!temporary?`<p>${esc(text('appReach'))} ${installLink(esc(text('appInstall')))}</p>`:''}${checkView()}${value?.error?`<p role="alert">${esc(t('errors',value.error))}</p>`:''}${signIn?.error&&signIn.state==='failed'?`<p role="alert">${esc(t('errors',signIn.error))}</p>`:''}${busy?`<p role="status">${esc(text(signIn.state==='waiting'&&!signIn.verification?'requestingCode':signIn.state))}</p><button class="button" data-action="github-cancel" ${signIn.state==='saving'?'disabled':''}>${esc(text('cancel'))}</button>`:`${value?.available===false?`<p>${esc(text('unavailable'))}</p>`:''}<button class="button primary" data-action="github-start" ${!value?.methods?.app&&!value?.available?'disabled':''}>${esc(text(value?.connected?(value.source!=='app'&&value.methods?.app?'signInApp':'another'):selected?'reconnect':'signIn'))}</button>${value?.accounts.length?`<div class="inline-actions">${field(text('savedAccount'),`<select id="github-saved-account">${value.accounts.map(login=>`<option value="${esc(login)}" ${login.toLowerCase()===selected?.login.toLowerCase()?'selected':''}>${esc(login)}</option>`).join('')}</select>`)}<button class="button" data-action="github-choose">${esc(text('choose'))}</button></div>`:''}${selected?`<div class="inline-actions"><button class="button" data-action="github-disconnect">${esc(text('disconnect'))}</button></div><details><summary>${esc(text('forget'))}</summary><p>${esc(text('forgetHint'))}</p><button class="button" data-action="github-forget">${esc(text('forget'))}</button></details>`:''}`}
  ${busy&&signIn?.verification?`<div class="github-device-verification"><p>${esc(text('deviceInstructions'))}</p><p><strong>${esc(text('deviceCode'))}</strong> <code>${esc(signIn.verification.code)}</code></p><a class="button primary" href="https://github.com/login/device" target="_blank" rel="noopener noreferrer">${esc(text('openGitHub'))}</a><p class="muted">${esc(text('deviceReturn'))}</p></div>`:''}
  <p><a href="${MANAGE}" target="_blank" rel="noopener noreferrer">${esc(text('manage'))}</a></p><button class="button subtle" data-action="github-refresh">${esc(text('refresh'))}</button>
  ${temporaryCredentials||value?.methods?.manager?`<details><summary>${esc(text('advanced'))}</summary>${value?.methods?.manager?`<p>${esc(text('managerHint'))}</p><button class="button" data-action="github-start-manager" ${busy?'disabled':''}>${esc(text('signInManager'))}</button>`:''}${temporaryCredentials?`<p>${esc(text('tokenHint'))}</p><form id="publish-token-form">${field(text('token'),'<input id="github-temporary-token" type="password" name="token" autocomplete="off" required>')}<button class="button" type="submit" ${busy?'disabled':''}>${esc(text('connectToken'))}</button>${temporary?` <button class="button subtle" type="button" data-action="publish-disconnect">${esc(text('disconnectToken'))}</button>`:''}</form>`:''}</details>`:''}</section>`;
 }
 async function action(button){const name=button.dataset.action;if(!name.startsWith('github-'))return false;reset();const selected=context;button.disabled=true;
  try{
   if(name==='github-start'||name==='github-start-manager')await call('start',{method:name==='github-start'?'app':'manager'});
   else if(name==='github-cancel')await call('cancel');
   else if(name==='github-choose')await call('choose',{login:document.getElementById('github-saved-account').value});
   else if(name==='github-disconnect'||name==='github-forget')await call('disconnect',{forget:name==='github-forget'});
   else if(name==='github-refresh'){await live(selected);return true;}
   else return false;
   if(selected!==state.storage?.contextId)return true;
   if(name!=='github-refresh'&&name!=='github-cancel')state.publishing.temporaryToken=false;
   await refresh();return true;
  }finally{button.disabled=false;}
 }
 return {view,refresh,action,show};
}
