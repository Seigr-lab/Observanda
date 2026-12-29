import {cloudflarePurgeLine} from './website-files-cloudflare.js';
// "Publish page": the open page goes to the website's destination on its own, right after it is
// saved, while the website's other changes wait for the next full publication
// (src/website-page-publication.js). The click is the person's consent when nothing needs a choice;
// published pages it links to that are not live yet go with it, and shared files are sent only when
// the person chooses so, in a small dialog that names them; links to draft, private or missing pages
// stop the publication with their names. The upload runs on its own: the editor stays usable,
// and its progress and result show in the editor's status line.
// The button is the first choice under Publish in the publish panel; the status line sits in the
// editor bar's status slot, so a page that is still going shows while the person goes on editing.
// The stages a page publication reports, named by the website editor's catalogue.
const STAGES=new Set(['pagePublishPlan','pagePublishSend','remoteCheckFiles','remoteUpload','remoteActivate','remoteConfirm','remoteLiveCheck','folderVerify','folderCompare','folderStage','folderWrite']);
const SHARED_LABELS={stylesheet:'Stylesheet',script:'Script',picture:'Picture',media:'Media',file:'File'};

// request(operation,data,options) calls /api/website-files/<operation>; site() is the open page
// ({site,path}); save() saves what is unsaved and returns the open page; reason() names why the page
// cannot be published now (a catalogue key) or ''; publishWhole() opens the full publication;
// finished() runs after a publication changed what is live.
export function websitePagePublish({request,tr,esc,notify,site,save,reason,publishWhole,finished=()=>{}}){
 let running=null,line=null;
 function paint(){
  const host=document.querySelector('[data-website-page-publish-status]');
  if(host){
   host.hidden=!line;host.textContent=line?.text??'';host.title=line?.text??'';
   host.setAttribute('role',line?.error?'alert':'status');host.classList.toggle('website-files-error',!!line?.error);
  }
  const control=document.querySelector('[data-action="website-files-publish-page"]'),hint=document.querySelector('[data-website-page-publish-hint]');
  // The reason it cannot go now is the text under it, and is said again when it is pressed (start).
  const why=blockedBy();
  if(control){
   if(why){control.setAttribute('aria-disabled','true');control.dataset.pagePublishReason=why;}
   else{control.removeAttribute('aria-disabled');delete control.dataset.pagePublishReason;}
  }
  if(hint)hint.textContent=tr(why||'pagePublishText');
 }
 const show=(text,error=false)=>{line=text?{text,error}:null;paint();};
 const blockedBy=()=>running?'pagePublishBusy':reason();
 function button(){
  return '<button type="button" class="button" data-action="website-files-publish-page" aria-describedby="website-page-publish-hint">'+esc(tr('pagePublish'))+'</button>';
 }
 // Under the button in the publish panel: what it does, or why it cannot go now (paint).
 const hintView=()=>'<p class="hint" id="website-page-publish-hint" data-website-page-publish-hint>'+esc(tr('pagePublishText'))+'</p>';
 const statusView=()=>'<p class="website-files-message" data-website-page-publish-status hidden></p>';
 function progress(title){
  return value=>{
   const stage=value?.transfer?.phase??value?.stage,label=STAGES.has(stage)?tr(stage):'';
   const total=value?.transfer?.totalFiles??value?.total,done=value?.transfer?.files??value?.completed;
   const count=Number.isFinite(total)&&total>0&&Number.isFinite(done)?' ('+done+'/'+total+')':'';
   show(tr('pagePublishRunning',{page:title})+(label?' '+label+count:''));
  };
 }
 // A dialog in the editor's confirmation style: the heading names it, Cancel has the first focus.
 function dialog({title,text,items,actions}){
  return new Promise(resolve=>{
   const previous=document.activeElement,node=document.createElement('dialog'),heading=document.createElement('h2'),id='page-publish-'+crypto.randomUUID();
   node.className='confirm-action website-page-publish-dialog';node.setAttribute('aria-labelledby',id);heading.id=id;heading.textContent=title;
   const paragraph=document.createElement('p');paragraph.textContent=text;
   const list=document.createElement('ul');list.className='website-page-publish-list';
   for(const item of items){const row=document.createElement('li'),name=document.createElement('strong'),detail=document.createElement('span');name.textContent=item.name;detail.textContent=item.detail;row.append(name,' ',detail);list.append(row);}
   const buttons=document.createElement('div');buttons.className='dialog-actions';
   const made=actions.map(([label,value,className])=>{const element=document.createElement('button');element.type='button';element.className=className;element.textContent=label;element.addEventListener('click',()=>node.close(value));return element;});
   buttons.append(...made);node.append(heading,paragraph,list,buttons);
   node.addEventListener('close',()=>{const value=node.returnValue||'cancel';node.remove();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();resolve(value);},{once:true});
   document.body.append(node);node.showModal();made[0]?.focus();
  });
 }
 function sharedDetail(file){
  const kind=SHARED_LABELS[file.kind]??'File';
  if(file.everyPage)return tr('pagePublishShared'+kind+'All');
  if(!file.otherPages&&(kind==='Stylesheet'||kind==='Script'))return tr('pagePublishShared'+kind+'Live');
  return tr('pagePublishShared'+kind,{count:file.otherPages});
 }
 // Published pages it links to that are not live yet go with it; they are named first, then the
 // shared files, which are sent only when chosen.
 function sendChoice(plan){
  const linked=plan.linked??[],pages=linked.length>0,shared=plan.shared.length>0;
  const items=[...linked.map(page=>({name:page.title||page.path,detail:tr('pagePublishLinkedPage')})),...plan.shared.map(file=>({name:file.path,detail:sharedDetail(file)}))];
  const text=[pages?tr('pagePublishLinkedText'):'',shared?tr('pagePublishSharedText'):''].filter(Boolean).join(' ');
  const actions=shared
   ?[[tr('cancel'),'cancel','button'],[tr(pages?'pagePublishPagesOnly':'pagePublishPageOnly'),'page','button'],[tr(pages?'pagePublishPagesWithFiles':'pagePublishWithFiles'),'all','button primary']]
   :[[tr('cancel'),'cancel','button'],[tr('pagePublishWithPages',{count:linked.length}),'page','button primary']];
  return dialog({title:tr(pages?'pagePublishLinkedTitle':'pagePublishSharedTitle'),text,items,actions});
 }
 const blockedChoice=plan=>dialog({title:tr('pagePublishBlockedTitle'),text:tr('pagePublishBlockedText'),
  items:plan.blockers.map(page=>({name:tr(page.reason==='missing'?'pagePublishBlockedMissing':'pagePublishBlockedPrivate',{page:page.title||page.path}),
   detail:[page.title&&page.title!==page.path?page.path:'',page.from?tr('pagePublishBlockedFrom',{page:page.from.title||page.from.path}):''].filter(Boolean).join(' · ')})),
  actions:[[tr('pagePublishClose'),'cancel','button'],[tr('pagePublishWhole'),'whole','button primary']]});
 function result(value){
  const page=value.plan.title,parts=[tr('pagePublishDone',{page,count:value.files.length})];
  if(value.plan.linked?.length)parts.push(tr('pagePublishLinkedSent',{count:value.plan.linked.length}));
  if(value.waiting?.length)parts.push(tr('pagePublishWaiting',{count:value.waiting.length}));
  // Clearing Cloudflare's cache of the sent files, before the live check (website-files-cloudflare.js).
  if(value.cloudflare)parts.push(cloudflarePurgeLine(value.cloudflare,tr));
  const live=value.live;
  if(live?.state==='verified')parts.push(tr('pagePublishLive'));
  else if(live?.state==='notLive')parts.push(live.building?tr('pagePublishBuilding'):tr('pagePublishNotLive',{file:live.issue?.path??'publication.json'}));
  return parts.join(' ');
 }
 async function flow(data,title){
  show(tr('pagePublishRunning',{page:title}));
  let value=await request('page/publish',data,{onProgress:progress(title)});
  if(!value.sent){
   const plan=value.plan;
   if(plan.state==='private'){show(tr('pagePublishPrivate',{page:plan.title}));return;}
   if(plan.state==='current'){show(tr('pagePublishCurrent',{page:plan.title}));return;}
   show(null);
   if(plan.state==='blocked'){if(await blockedChoice(plan)==='whole')await publishWhole();return;}
   const choice=await sendChoice(plan);if(choice==='cancel')return;
   show(tr('pagePublishRunning',{page:plan.title}));
   value=await request('page/publish',{...data,planId:plan.id,includeShared:choice==='all'},{onProgress:progress(plan.title)});
  }
  finished();show(result(value));
 }
 return {
  button,hintView,statusView,paint,running:()=>!!running,
  // Saves first when the page has unsaved changes; the publication itself runs on its own.
  async start(){
   const why=blockedBy();if(why){notify(tr(why),!running);return;}
   const opened=await save();
   if(!opened)return;
   const page=opened.site.pages.find(row=>row.path===opened.path);
   if(page?.draft){notify(tr('pagePublishDraft'),true);return;}
   const data={siteId:opened.site.id,expectedRevision:opened.site.revision,path:opened.path},title=page?.title||opened.path;
   const task=flow(data,title);running=task;paint();
   task.catch(error=>{if(error?.name!=='AbortError')show(error?.message||tr('failed'),true);}).finally(()=>{if(running===task)running=null;paint();});
  }
 };
}
