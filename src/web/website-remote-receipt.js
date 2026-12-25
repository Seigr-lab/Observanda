import './i18n/catalogues/websiteAuthoring.js';
import {operationProgress} from './operation-progress-ui.js';
import {progressUnit} from './progress-units.js';
import {liveIssueText} from './publication-error-view.js';
export {remoteAddress,serverAccount} from './website-remote-address.js';

// What GitHub answered to the request a publication stopped at.
export const githubAnswerText=(answer,tr)=>{
 const step=tr('githubStep_'+answer.step);
 return answer.status===null?tr('githubAnswerMismatch',{step}):tr(answer.message?'githubAnswer':'githubAnswerStatus',{step,status:answer.status,message:answer.message});
};
// The last live check's result; a failed check names the first file that did not match and why.
export const liveCheckText=(live,{tr,t})=>live.failed?live.issue?.path?tr('remoteLiveFailedAt',{path:live.issue.path,reason:liveIssueText(live.issue)}):tr('remoteLiveFailed'):t('publication',live.hostAdded?'liveVerifiedHostAdded':'liveVerified',{count:live.files,removed:live.removed??0,pages:live.hostAdded});

// shown receives the progress section while it is on screen and null once it closes, so that a
// panel redrawn during the operation can put the section back.
export async function remoteProgressRequest(request,operation,data,{signal,t,tr,shown=()=>{}}){
 const title=()=>tr(operation==='plan'?'remoteReview':operation==='publish/verify'?'remoteLiveCheck':operation==='publish/settle'?'remoteSettleProgress':'remotePublish');
 const host=document.querySelector('.website-files-publish'),number=n=>Number(n??0).toLocaleString(document.documentElement.lang||undefined);
 const progress=operationProgress({host,stageText:tr,title,compact:true,disableControls:false,presentation:value=>{
  const transfer=value.transfer,placing=transfer?.phase==='remoteActivate'&&Number.isFinite(transfer.placed),total=transfer?.totalFiles??value.total,completed=placing?transfer.placed:transfer?.files??value.completed??0;
  const label=transfer?tr(transfer.phase):value.stage==='preparing'?title():tr(value.stage);
  const count=transfer?tr(placing?'remotePlacedFiles':'remoteConfirmedFiles',{done:number(completed),total:number(total)}):value.unit==='files'?t('operationProgress',total===undefined?'count':'countTotal',{count:number(completed),total:number(total??0),unit:progressUnit('files')}):'';
  const bytes=transfer?.bytes??(['remoteCheckFiles','remoteLiveCheck'].includes(value.stage)?value.activity?.bytes:undefined);
  return {count,work:transfer?label:'',detail:bytes===undefined?'':tr(transfer?'remoteAttemptBytes':'remoteCheckedBytes',{bytes:number(bytes)}),path:'',barLabel:label,total,completed};
 }});
 shown(progress.element);
 try{return await request(operation,data,{signal,onProgress:progress.update});}finally{shown(null);progress.close();}
}

// A login's account on its server, written user@host; a user name that is itself an
// address (account@example.org, as many hosting companies name FTP accounts) is set apart.
export function remoteReceiptView(destination,revision,{esc,t,tr,button}){
 if(!destination)return '';
 const {transfer,receipt,config}=destination;
 if(!transfer&&!receipt)return '';
 const unfinished=transfer&&['running','failed'].includes(transfer.state);
 // A page published on its own is never resumed as a publication of the whole website: it is settled.
 const same=transfer?.scope!=='page'&&transfer?.revision===revision&&transfer?.configEtag===destination.etag&&!transfer?.destinationChanged;
 const line=(label,value)=>'<dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>';
 const statusKeys={'uploaded-remote-verified':'pubSshUploaded','uploaded-repository-only':'pubRepositoryUploaded','uploaded-pages-setup-required':'pubPagesFailed','uploaded-awaiting-pages':'pubPagesPending'};
 const status=receipt&&(statusKeys[receipt.status]?t('websiteAuthoring',statusKeys[receipt.status]):t('publication','livePending'));
 const date=at=>Number.isFinite(Date.parse(at))?new Date(at).toLocaleString(document.documentElement.lang||undefined):'–';
 const live=receipt?.verification;
 // A finished release of an earlier version: the website's later changes are not online yet.
 const behind=transfer?.state==='completed'&&receipt&&transfer.revision!==revision;
 return '<section data-website-files-transfer><h3>'+esc(t('websiteAuthoring','pubLastOperation'))+'</h3>'+
  (behind?'<p role="alert" data-website-files-unpublished>'+esc(tr('remoteBehind'))+'</p>':'')+
  (transfer?.scope==='page'&&transfer.page?'<p data-website-files-page-transfer>'+esc(tr('remotePageTransfer',{page:transfer.page}))+'</p>':'')+
  (unfinished?'<p role="status">'+esc(tr(transfer.uncertain?'remoteUnknown':'remoteIncomplete'))+'</p>'+(transfer.total===null?'':'<p>'+esc(tr('remoteProgress',{done:transfer.uploaded,total:transfer.total}))+'</p>')+
   (transfer.errorCode?'<p>'+esc(t('errors',transfer.errorCode)+(transfer.errorReply?' '+transfer.errorReply:''))+'</p>':'')+(transfer.errorFile?'<p data-website-files-stopped-at>'+esc(tr('remoteStoppedFile',{file:transfer.errorFile}))+'</p>':'')+(transfer.githubAnswer?'<p data-website-files-github-answer>'+esc(githubAnswerText(transfer.githubAnswer,tr))+'</p>':'')+
   (same?button('remoteResume','publish-retry'):'<p>'+esc(tr('remoteChanged'))+'</p>')+
   button('remoteSettle','publish-settle'):'')+
  (transfer?.state==='settled'?'<p role="status">'+esc(tr('remoteSettled'))+'</p>':'')+
  // Beside an unfinished attempt, the receipt is the earlier publication that is still online.
  (receipt?(unfinished?'<h4 data-website-files-online-now>'+esc(tr('remoteOnlineNow'))+'</h4>':'')+'<p>'+esc(status)+'</p><dl>'+line(tr('remoteRelease'),receipt.releaseId)+(config.kind==='sftp'||config.kind==='ftp'?'':line(tr('remoteCommit'),receipt.commit))+line(tr('remoteRecorded'),date(receipt.at))+'</dl>'+
   (same&&transfer?.state==='completed'&&receipt.status==='uploaded-pages-setup-required'?button('remoteRetryPages','publish-pages'):'')+
   (live?'<p'+(live.failed?' role="alert"':'')+'>'+esc(liveCheckText(live,{tr,t}))+'</p>':'')+
   (config.publicUrl||config.kind==='github'&&config.github.pages!==false?button('remoteVerify','publish-verify'):''):'')+'</section>';
}
