import {confirmAction} from './confirm-action.js';
import {t,language} from './i18n/index.js';
import {CLOUDFLARE_CAPABILITY_IDS} from './cloudflare-connection-ui.js';

const zonePattern=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/,sitePattern=/^[a-f0-9]{32}$/;
const DAYS=[7,30];
// The public paths a page is reached at: its file, and its folder for an index.html.
export function pagePublicPaths(address,path){
 let base='/';try{base=new URL(address).pathname;}catch{}
 if(!base.endsWith('/'))base+='/';
 const paths=[base+path];
 if(path==='index.html'||path.endsWith('/index.html'))paths.push(base+path.slice(0,-'index.html'.length));
 if(path.endsWith('.html'))paths.push(base+path.slice(0,-'.html'.length));
 return paths;
}
// A page's row of the visitors table, by any of its public paths.
export function pageVisitors(visitors,address,path){
 if(!visitors)return null;
 const paths=new Set(pagePublicPaths(address,path)),rows=visitors.pages.filter(row=>paths.has(row.path));
 if(!rows.length)return {views:0,visits:0,vitals:null};
 return {views:rows.reduce((sum,row)=>sum+row.views,0),visits:rows.reduce((sum,row)=>sum+row.visits,0),vitals:rows.find(row=>row.vitals)?.vitals??null};
}
// The outcome line of clearing Cloudflare's cache after a publication (publication-purge.js).
export function cloudflarePurgeLine(result,tr){
 if(!result)return '';
 if(result.state==='cleared')return tr('cloudflarePurgeCleared',{count:result.count});
 if(result.state==='nothing')return tr('cloudflarePurgeNothing');
 const reason=result.code?t('errors',result.code):result.message??'';
 return result.cleared?tr('cloudflarePurgePartly',{cleared:result.cleared,count:result.count,reason}):tr('cloudflarePurgeFailed',{reason});
}

// Cloudflare, docked beside the page: the website's Cloudflare settings, what the connection may do
// in its zone, its visitors per page, the DNS records its address needs and the Cloudflare settings
// that change its pages (src/cloudflare/website-cloudflare.js). Needs the connection made in
// Preferences → Integrations; without it the section says so.
export function websiteFilesCloudflare({site,request,signal,tr,esc,adopt,prepare,render,notify}){
 let openSite,result,loading,message,form,problem,check,visitors,days,dns,target,rewrites,focusTarget=null;
 function reset(){openSite=result=message=form=problem=check=visitors=dns=rewrites=null;days=7;target={type:'A',content:''};loading=false;}
 reset();
 const button=(key,action,{primary=false,disabled=false,extra='',args}={})=>'<button type="button" class="button'+(primary?' primary':'')+'" data-action="website-files-cloudflare-'+action+'"'+(disabled||loading?' disabled':'')+extra+'>'+esc(tr(key,args))+'</button>';
 const formOf=value=>({zone:value.settings.zone??'',purgeAfterPublish:value.settings.purgeAfterPublish,analyticsSite:value.settings.analyticsSite??''});
 const number=value=>new Intl.NumberFormat(language()).format(value);
 const body=extra=>({siteId:site().site.id,expectedRevision:site().site.revision,...extra});
 async function call(operation,extra={}){return request('cloudflare/'+operation,body(extra),{signal:signal()});}
 async function load(){
  const current=site(),siteId=current.site.id,expectedRevision=current.site.revision;
  loading=true;render();
  try{
   const value=await request('cloudflare/read',{siteId,expectedRevision},{signal:signal()});
   if(site()?.site.id!==siteId||site()?.site.revision!==expectedRevision)return;
   result=value;openSite=siteId;form??=formOf(value);
  }finally{loading=false;render();}
 }
 async function open(){reset();await load();}
 // A refusal is shown in the section, in the app's own words.
 function refused(error){if(error?.name==='AbortError')throw error;problem=error?.code?t('errors',error.code):error?.message??'';}
 async function attempt(task){loading=true;problem=null;render();try{return await task();}catch(error){refused(error);return null;}finally{loading=false;}}

 function settingsView(){
  const sites=check?.sites??[],choice=form.analyticsSite;
  const siteField=sites.length
   ?'<select id="website-cloudflare-site" data-cloudflare="analyticsSite"><option value="">'+esc(tr('cloudflareSiteNone'))+'</option>'+sites.map(row=>'<option value="'+esc(row.siteTag)+'"'+(row.siteTag===choice?' selected':'')+'>'+esc((row.hosts[0]??row.siteTag)+' · '+row.siteTag.slice(0,8))+'</option>').join('')+(choice&&!sites.some(row=>row.siteTag===choice)?'<option value="'+esc(choice)+'" selected>'+esc(choice)+'</option>':'')+'</select>'
   :'<input id="website-cloudflare-site" data-cloudflare="analyticsSite" value="'+esc(choice)+'" spellcheck="false" maxlength="32" aria-describedby="website-cloudflare-site-help">';
  const wrongZone=form.zone&&!zonePattern.test(form.zone),wrongSite=form.analyticsSite&&!sitePattern.test(form.analyticsSite);
  return '<h3>'+esc(tr('cloudflareSettings'))+'</h3>'+
   '<div class="website-cloudflare-field"><label for="website-cloudflare-zone">'+esc(tr('cloudflareZoneLabel'))+'</label><input id="website-cloudflare-zone" data-cloudflare="zone" value="'+esc(form.zone)+'" spellcheck="false" maxlength="253" placeholder="'+esc(result.host??'')+'" aria-describedby="website-cloudflare-zone-help"></div>'+
   '<p class="hint" id="website-cloudflare-zone-help">'+esc(result.host?tr('cloudflareZoneHelp',{host:result.host}):tr('cloudflareZoneHelpNoAddress'))+'</p>'+
   (wrongZone&&form.checked?'<p class="website-cookie-warning" role="alert">'+esc(tr('cloudflareZoneInvalid'))+'</p>':'')+
   '<label class="website-cloudflare-switch"><input type="checkbox" role="switch" data-cloudflare="purgeAfterPublish"'+(form.purgeAfterPublish?' checked':'')+'> '+esc(tr('cloudflarePurge'))+'</label><p class="hint">'+esc(tr('cloudflarePurgeHelp'))+'</p>'+
   '<div class="website-cloudflare-field"><label for="website-cloudflare-site">'+esc(tr('cloudflareSiteLabel'))+'</label>'+siteField+'</div><p class="hint" id="website-cloudflare-site-help">'+esc(tr('cloudflareSiteHelp'))+'</p>'+
   (wrongSite&&form.checked?'<p class="website-cookie-warning" role="alert">'+esc(tr('cloudflareSiteTagInvalid'))+'</p>':'')+
   '<div class="inline-actions">'+button('cloudflareSave','save',{primary:true})+'</div>';
 }
 function checkView(){
  const head='<h3>'+esc(tr('cloudflareConnectionTitle'))+'</h3>';
  if(!check)return head+'<div class="inline-actions">'+button('cloudflareCheckSite','check')+'</div>';
  return head+'<p>'+esc(tr('cloudflareChecked',{zone:check.zone.name}))+'</p><ul class="cloudflare-capabilities">'+CLOUDFLARE_CAPABILITY_IDS.map(id=>{
   const state=check.capabilities[id]??'unchecked';
   return '<li data-cloudflare-capability="'+esc(id)+'"><span>'+esc(tr('cloudflareCapability_'+id))+'</span> <small>'+esc(state==='missing'?tr('cloudflareCapabilityState_missing',{permission:tr('cloudflarePermission_'+id)}):tr('cloudflareCapabilityState_'+(['ok','unknown'].includes(state)?state:'unchecked')))+'</small></li>';
  }).join('')+'</ul><div class="inline-actions">'+button('cloudflareCheckSite','check')+'</div>';
 }
 const vital=(value,unit)=>value===null||value===undefined?'–':unit==='ms'?number(value)+' ms':value.toFixed(2);
 function visitorsView(){
  const head='<h3>'+esc(tr('cloudflareVisitors'))+'</h3>';
  if(!result.settings.analyticsSite)return head+'<p class="hint">'+esc(tr('cloudflareVisitorsNone'))+'</p>';
  const choose='<div class="website-cloudflare-field"><label for="website-cloudflare-days">'+esc(tr('cloudflarePeriod'))+'</label><select id="website-cloudflare-days" data-cloudflare="days">'+DAYS.map(value=>'<option value="'+value+'"'+(value===days?' selected':'')+'>'+esc(tr('cloudflareDays',{count:value}))+'</option>').join('')+'</select></div><div class="inline-actions">'+button('cloudflareVisitorsLoad','visitors')+'</div>';
  if(!visitors)return head+choose;
  const data=visitors.visitors;if(!data)return head+choose+'<p>'+esc(tr('cloudflareVisitorsNone'))+'</p>';
  const page=pageVisitors(data,result.address??'',site().path);
  // Each page's address heads its own group, on a line above its numbers, so the table fits the panel's
  // width without scrolling sideways.
  const rows=data.pages.slice(0,50).map(row=>'<tbody><tr><th scope="rowgroup" colspan="5"><code>'+esc(row.path||'/')+'</code></th></tr><tr><td>'+number(row.views)+'</td><td>'+number(row.visits)+'</td><td>'+vital(row.vitals?.lcpMs,'ms')+'</td><td>'+vital(row.vitals?.inpMs,'ms')+'</td><td>'+vital(row.vitals?.cls,'')+'</td></tr></tbody>').join('');
  const list=(title,items,key)=>items.length?'<h4>'+esc(tr(title))+'</h4><ul class="website-cloudflare-top">'+items.map(item=>'<li>'+esc(item[key]||tr('cloudflareDirect'))+' <small>'+number(item.views)+'</small></li>').join('')+'</ul>':'';
  return head+choose+'<p role="status" data-cloudflare-total>'+esc(tr('cloudflareVisitorsTotal',{views:number(data.views),visits:number(data.visits)}))+'</p>'+
   (page?'<p data-cloudflare-page>'+esc(tr('cloudflareThisPage',{views:number(page.views),visits:number(page.visits)}))+'</p>':'')+
   (rows?'<div class="table-scroll"><table class="records-table website-cloudflare-pages" data-cloudflare-visitors><thead><tr><th scope="col">'+esc(tr('cloudflareColViews'))+'</th><th scope="col">'+esc(tr('cloudflareColVisits'))+'</th><th scope="col"><abbr title="Largest Contentful Paint">LCP</abbr></th><th scope="col"><abbr title="Interaction to Next Paint">INP</abbr></th><th scope="col"><abbr title="Cumulative Layout Shift">CLS</abbr></th></tr></thead>'+rows+'</table></div>':'<p>'+esc(tr('cloudflareNoVisits'))+'</p>')+
   '<p class="hint">'+esc(data.vitalsError?tr('cloudflareVitalsMissing'):tr('cloudflareVitalsHelp'))+'</p>'+
   list('cloudflareReferrers',data.referrers,'host')+list('cloudflareCountries',data.countries,'country');
 }
 function dnsView(){
  const head='<h3>'+esc(tr('cloudflareDns'))+'</h3><p class="hint">'+esc(tr('cloudflareDnsNeverDeletes'))+'</p>';
  const server=result.destination&&result.destination!=='github'
   ?'<div class="website-cloudflare-target"><div class="website-cloudflare-field"><label for="website-cloudflare-type">'+esc(tr('cloudflareDnsTargetType'))+'</label><select id="website-cloudflare-type" data-cloudflare="targetType">'+['A','AAAA','CNAME'].map(type=>'<option'+(type===target.type?' selected':'')+'>'+type+'</option>').join('')+'</select></div>'+
    '<div class="website-cloudflare-field"><label for="website-cloudflare-content">'+esc(tr('cloudflareDnsTarget'))+'</label><input id="website-cloudflare-content" data-cloudflare="targetContent" value="'+esc(target.content)+'" spellcheck="false" maxlength="253" aria-describedby="website-cloudflare-content-help"></div><p class="hint" id="website-cloudflare-content-help">'+esc(tr('cloudflareDnsTargetHelp'))+'</p></div>':'';
  const compare='<div class="inline-actions">'+button('cloudflareDnsLoad','dns')+'</div>';
  if(!dns)return head+server+compare;
  if(dns.source==='githubAddress')return head+server+compare+'<p>'+esc(tr('cloudflareDnsGithubAddress'))+'</p>';
  const rows=dns.rows.map(row=>'<li><code>'+esc(row.type+' '+row.name+' → '+row.content)+'</code> <small>'+esc(tr('cloudflareDnsState_'+row.state,row.state==='different'?{current:row.current}:undefined))+'</small></li>').join('');
  const changes=dns.changes.map((change,index)=>button(change.action==='create'?'cloudflareDnsCreate':'cloudflareDnsUpdate','dns-apply',{extra:' data-cloudflare-change="'+index+'" aria-label="'+esc(tr(change.action==='create'?'cloudflareDnsCreateNamed':'cloudflareDnsUpdateNamed',{record:change.type+' '+change.name+' → '+change.content}))+'"'})).join('');
  const notes=[...dns.blocking.map(row=>tr('cloudflareDnsBlocking',{record:row.type+' '+row.name+' '+row.content})),...dns.extra.map(row=>tr('cloudflareDnsExtra',{record:row.type+' '+row.name+' '+row.content}))];
  return head+server+compare+(rows?'<ul class="website-cookie-list" data-cloudflare-dns>'+rows+'</ul>':'<p>'+esc(tr('cloudflareDnsNeedsTarget'))+'</p>')+
   (notes.length?'<div class="website-cookie-warning" role="note">'+notes.map(line=>'<p>'+esc(line)+'</p>').join('')+'</div>':'')+
   (changes?'<div class="inline-actions">'+changes+'</div>':rows?'<p>'+esc(tr('cloudflareDnsNoChanges'))+'</p>':'');
 }
 // With page security on, what a setting that rewrites pages does to the published website.
 function securityNote(item){
  if(site()?.site.pageSecurity!==true||item.state!=='on')return '';
  const key={rocketLoader:'cloudflareRewriteRocketLoaderSecurity',javascriptDetections:'cloudflareRewriteDetectionsSecurity',
   webAnalytics:result.settings.analyticsSite||result.settings.zone||result.settings.purgeAfterPublish?null:'cloudflareRewriteAnalyticsSecurity'}[item.id];
  return key?'<p class="website-cookie-warning" role="note">'+esc(tr(key))+'</p>':'';
 }
 function rewritesView(){
  const head='<h3>'+esc(tr('cloudflareRewrites'))+'</h3>'+(result.hostAdded?'<p class="website-cookie-warning" role="note">'+esc(tr('cloudflareRewritesHostAdded',{count:result.hostAdded}))+'</p>':'')+'<p class="hint">'+esc(tr('cloudflareRewritesReadOnly'))+'</p>';
  const load='<div class="inline-actions">'+button('cloudflareRewritesLoad','rewrites')+'</div>';
  if(!rewrites)return head+load;
  return head+'<ul class="website-cookie-list" data-cloudflare-rewrites>'+rewrites.items.map(item=>'<li data-cloudflare-rewrite="'+esc(item.id)+'"><strong>'+esc(tr('cloudflareRewriteState_'+item.state))+'</strong> '+esc(tr('cloudflareRewrite_'+item.id))+
   (item.state==='on'?' '+esc(tr(item.canTurnOff?'cloudflareRewriteCanTurnOff':'cloudflareRewriteLocked')):'')+securityNote(item)+'</li>').join('')+'</ul>'+load;
 }
 function view(){
  if(!result||openSite!==site()?.site.id)
   return '<section class="panel website-cloudflare"><h2>'+esc(tr('cloudflare'))+'</h2><p role="status">'+esc(tr('cloudflareLoading'))+'</p>'+(loading?'':button('cloudflareRefresh','refresh'))+'</section>';
  const connected=result.connection.connected;
  return '<section class="panel website-cloudflare" aria-busy="'+(loading?'true':'false')+'"><header><h2>'+esc(tr('cloudflare'))+'</h2></header><p>'+esc(tr('cloudflareSiteIntro'))+'</p>'+
   '<p>'+esc(result.address?tr('cloudflareAddress',{address:result.address}):tr('cloudflareNoAddress'))+'</p>'+
   (connected?'':'<p class="website-cookie-warning" role="note" data-cloudflare-needs-connection>'+esc(tr('cloudflareNeedsConnection'))+'</p>')+
   '<p role="status">'+esc(loading?tr('cloudflareLoading'):message??'')+'</p>'+(problem?'<p class="website-cookie-warning" role="alert">'+esc(problem)+'</p>':'')+
   settingsView()+(connected?checkView()+visitorsView()+(result.address?dnsView()+rewritesView():''):'')+'</section>';
 }
 function input(element){
  const name=element.dataset.cloudflare;if(!name||!form)return false;
  if(name==='purgeAfterPublish'){form={...form,purgeAfterPublish:element.checked};return true;}
  if(name==='zone'){form={...form,zone:element.value.trim().toLowerCase(),checked:false};return true;}
  if(name==='analyticsSite'){form={...form,analyticsSite:element.value.trim().toLowerCase(),checked:false};return true;}
  if(name==='days'){days=Number(element.value)===30?30:7;visitors=null;render();return true;}
  if(name==='targetType'){target={...target,type:element.value};dns=null;render();return true;}
  if(name==='targetContent'){target={...target,content:element.value.trim()};dns=null;return true;}
  return false;
 }
 async function action(operation,element){
  message=null;
  if(operation==='refresh'){problem=null;await load();return;}
  if(operation==='save'){
   if(form.zone&&!zonePattern.test(form.zone)){form={...form,checked:true};focusTarget='#website-cloudflare-zone';return;}
   if(form.analyticsSite&&!sitePattern.test(form.analyticsSite)){form={...form,checked:true};focusTarget='#website-cloudflare-site';return;}
   // The settings are part of the website: the open page is saved first.
   if(prepare&&!await prepare())return;
   const current=site(),value=await attempt(()=>request('cloudflare/save',{siteId:current.site.id,expectedRevision:current.site.revision,path:current.path,zone:form.zone||null,purgeAfterPublish:form.purgeAfterPublish,analyticsSite:form.analyticsSite||null},{signal:signal()}));
   if(value){adopt(value);result=value.cloudflare;openSite=site()?.site.id??openSite;form=formOf(result);visitors=null;message=tr('cloudflareSaved');}
   focusTarget='.website-cloudflare [role=status]';return;
  }
  if(operation==='check'){const value=await attempt(()=>call('check'));if(value){check=value;message=tr('cloudflareCheckDone');}return;}
  if(operation==='visitors'){const value=await attempt(()=>call('visitors',{days}));if(value)visitors=value;focusTarget='[data-cloudflare-total]';return;}
  if(operation==='dns'){const value=await attempt(()=>call('dns',dnsTarget()));if(value)dns=value;return;}
  if(operation==='rewrites'){const value=await attempt(()=>call('rewrites'));if(value)rewrites=value;return;}
  if(operation==='dns-apply'){
   const change=dns?.changes[Number(element.dataset.cloudflareChange)];if(!change)return;
   const question=change.action==='create'?tr('cloudflareDnsConfirmCreate',{record:change.type+' '+change.name+' → '+change.content,zone:dns.zone.name}):tr('cloudflareDnsConfirmUpdate',{record:change.type+' '+change.name,content:change.content,current:change.current,zone:dns.zone.name});
   // The person confirms exactly this change; the server makes it only if it still stands.
   if(!await confirmAction(question,{action:change.action==='create'?'save':'replace'}))return;
   const value=await attempt(()=>call('dns-apply',{...dnsTarget(),change:{action:change.action,type:change.type,name:change.name,content:change.content,...(change.id?{id:change.id}:{})},confirmed:true}));
   if(value){dns=value.plan;message=tr('cloudflareDnsApplied');notify?.(tr('cloudflareDnsApplied'));}
  }
 }
 const dnsTarget=()=>result.destination&&result.destination!=='github'&&target.content?{target}:{};
 function focusPanel(){
  const selector=focusTarget;focusTarget=null;if(!selector)return;
  requestAnimationFrame(()=>{const node=document.querySelector(selector);if(!node)return;if(!node.matches('input,button,select,textarea'))node.tabIndex=-1;node.focus({preventScroll:false});});
 }
 return {open,view,input,action,reset,focus:focusPanel,active:()=>Boolean(openSite)};
}
