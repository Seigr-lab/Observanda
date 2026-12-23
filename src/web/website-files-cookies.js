import {confirmAction} from './confirm-action.js';
import {cookieCategories} from './website-cookie-providers.js';
// Cookies and privacy notice, docked beside the page: what the website stores on its visitors'
// devices, found in its pages, its players and maps from other websites and, when asked, the
// published website itself; then the notice that tells visitors, written as the website's own
// text on its cookie page, and where it shows.
const places=['bottom','top','corner','popup','none'];
export function websiteFilesCookies({site,request,signal,tr,esc,adopt,openPage,prepare,render,notify}){
 let openSite,result,loading,message,form,focusTarget=null;
 function reset(){openSite=result=message=form=null;loading=false;}
 reset();
 const button=(key,action,{primary=false,disabled=false,extra=''}={})=>'<button type="button" class="button'+(primary?' primary':'')+'" data-action="website-files-cookies-'+action+'"'+(disabled?' disabled':'')+extra+'>'+esc(tr(key))+'</button>';
 // The choices shown: the notice's own, or the advice for what was found.
 const defaults=value=>value.notice?{notice:value.notice.notice,footer:value.notice.footer,ownPage:value.notice.ownPage}:value.kinds.length?{notice:'bottom',footer:true,ownPage:true}:{notice:'none',footer:true,ownPage:true};
 async function load(){
  const current=site(),siteId=current.site.id,expectedRevision=current.site.revision;
  loading=true;render();
  try{
   const value=await request('cookies/check',{siteId,expectedRevision,...(form&&!result?.notice?{notice:form.notice}:{})},{signal:signal()});
   if(site()?.site.id!==siteId||site()?.site.revision!==expectedRevision)return;
   result=value;openSite=siteId;form??=defaults(value);
  }finally{loading=false;render();}
 }
 async function open(){reset();await load();}
 // An answer of a change: the page the editor shows and the check's new result.
 function take(value){adopt(value);result={...value.cookies};openSite=value.cookies?site()?.site.id:openSite;}
 const pageButton=page=>'<button type="button" class="button website-cookie-page" data-action="website-files-cookies-page" data-cookie-page="'+esc(page.path)+'" aria-label="'+esc(tr('cookiesOpenPage',{title:page.title||page.path}))+'">'+esc(page.title||page.path)+'</button>';
 function entry(item){
  const who=item.provider==='site'?tr('cookiesProviderSite'):item.provider==='host'?tr('cookiesProviderHost'):item.name;
  const names=item.items.map(row=>row.name);
  const what=names.length?tr('cookiesItems',{names:names.join(', ')}):tr('cookiesNothingStored');
  const pages=item.pages.length?'<p class="website-cookie-pages"><span>'+esc(tr('cookiesUsedOn'))+'</span> '+item.pages.slice(0,6).map(pageButton).join(' ')+(item.pages.length>6?' <span>'+esc(tr('cookiesMore',{count:item.pages.length-6}))+'</span>':'')+'</p>':'';
  const measured=item.measuredOn?'<small>'+esc(tr('cookiesMeasured',{date:item.measuredOn}))+'</small>':'';
  return '<li><strong>'+esc(who)+'</strong> <span>'+esc(what)+'</span>'+measured+pages+'</li>';
 }
 function found(){
  const parts=cookieCategories.map(kind=>{
   const rows=result.categories[kind];if(!rows.length)return '';
   return '<h4>'+esc(tr('cookiesCategory_'+kind))+'</h4><ul class="website-cookie-list">'+rows.map(entry).join('')+'</ul>';
  }).join('');
  const unknown=result.unknown.length?'<h4>'+esc(tr('cookiesCategory_unknown'))+'</h4><p>'+esc(tr('cookiesUnknown',{names:result.unknown.map(item=>item.name).join(', ')}))+'</p>':'';
  const forms=result.forms.length?'<h4>'+esc(tr('cookiesForms'))+'</h4><ul class="website-cookie-list">'+result.forms.map(form=>'<li>'+esc(form.target?tr('cookiesFormTarget',{target:form.target}):tr('cookiesFormNoTarget'))+' '+pageButton(form)+'</li>').join('')+'</ul>':'';
  const warnings=result.warnings.map(warning=>'<p class="website-cookie-warning" role="note">'+esc(warning.kind==='host'?tr('cookiesHostWarning',{category:tr('cookiesCategory_'+warning.category),names:warning.names.join(', ')}):tr('cookiesUnknownWarning',{names:warning.names.join(', ')}))+'</p>').join('');
  const summary=result.kinds.length?tr('cookiesSummaryConsent',{kinds:result.kinds.map(kind=>tr('cookiesCategory_'+kind)).join(', ')}):result.warnings.length?tr('cookiesSummaryHost'):tr('cookiesSummaryNecessary');
  return '<p>'+esc(summary)+'</p>'+warnings+(parts||'<p>'+esc(tr('cookiesNone'))+'</p>')+unknown+forms;
 }
 function published(){
  const live=result.live,address=result.address;
  const state=live?tr('cookiesLiveChecked',{date:live.checkedOn,count:live.pages.length,address:live.address}):tr('cookiesLiveNever');
  const help=address?(result.browser?tr('cookiesLiveHelp'):tr('cookiesLiveHelpReplies')):tr('cookiesLiveNoAddress');
  return '<h3>'+esc(tr('cookiesLiveTitle'))+'</h3><p>'+esc(state)+'</p><p class="hint">'+esc(help)+'</p><div class="inline-actions">'+button('cookiesLiveCheck','live',{disabled:!address||loading})+'</div>';
 }
 function notice(){
  const {notice:place,footer,ownPage}=form,written=result.notice;
  const radios=places.map(value=>'<label><input type="radio" name="website-cookie-place" data-cookies="notice" value="'+value+'"'+(value===place?' checked':'')+'> '+esc(tr('cookiesPlace_'+value))+'</label>').join('');
  const box=(name,checked,key)=>'<label><input type="checkbox" data-cookies="'+name+'"'+(checked?' checked':'')+'> '+esc(tr(key))+'</label>';
  const none=place==='none'&&result.kinds.length?'<p class="hint">'+esc(tr('cookiesPlaceNoneConsent'))+'</p>':'';
  const missing=place==='none'&&!footer&&!ownPage?'<p class="website-cookie-warning" role="note">'+esc(tr('cookiesNoWay'))+'</p>':'';
  const outdated=written?.outdated?'<p class="website-cookie-warning" role="note">'+esc(tr('cookiesOutdated'))+'</p>':'';
  const state=written?tr('cookiesWritten',{date:written.writtenOn??'',title:written.title||written.path}):tr('cookiesNotWritten');
  const actions=written
   ?button('cookiesSave','save',{primary:true,disabled:loading||Boolean(missing)})+button('cookiesEditText','edit')+button('cookiesRewrite','write',{disabled:loading||Boolean(missing)})
   :button('cookiesWrite','write',{primary:true,disabled:loading||Boolean(missing)});
  return '<h3>'+esc(tr('cookiesNoticeTitle'))+'</h3><p>'+esc(state)+'</p>'+outdated+
   '<fieldset class="website-cookie-places"><legend>'+esc(tr('cookiesPlaceLegend'))+'</legend>'+radios+'</fieldset>'+none+
   '<fieldset class="website-cookie-links"><legend>'+esc(tr('cookiesLinksLegend'))+'</legend>'+box('footer',footer,'cookiesFooter')+box('ownPage',ownPage,'cookiesOwnPage')+'</fieldset>'+missing+
   '<p class="hint">'+esc(tr(result.kinds.length?'cookiesConsentHelp':'cookiesNecessaryHelp'))+'</p><div class="inline-actions">'+actions+'</div>';
 }
 function view(){
  if(!result||openSite!==site()?.site.id)
   return '<section class="panel website-cookies"><h2>'+esc(tr('cookies'))+'</h2><p role="status">'+esc(tr('cookiesLoading'))+'</p>'+(loading?'':button('reopen','refresh'))+'</section>';
  return '<section class="panel website-cookies" aria-busy="'+(loading?'true':'false')+'"><header><h2>'+esc(tr('cookies'))+'</h2></header><p>'+esc(tr('cookiesIntro'))+'</p>'+
   '<p role="status">'+esc(loading?tr('cookiesLoading'):message??tr('cookiesCheckedOn',{date:result.checkedOn}))+'</p>'+
   '<h3>'+esc(tr('cookiesFoundTitle'))+'</h3>'+found()+'<div class="inline-actions">'+button('cookiesCheckAgain','refresh',{disabled:loading})+'</div>'+
   published()+notice()+'</section>';
 }
 function input(element){
  const name=element.dataset.cookies;if(!name||!form)return false;
  if(name==='notice'){if(element.checked)form={...form,notice:element.value};}
  else form={...form,[name]:element.checked};
  render();return true;
 }
 async function change(operation){
  const current=site(),body={siteId:current.site.id,expectedRevision:current.site.revision,path:current.path,...form};
  loading=true;render();
  try{
   const value=await request(operation,body,{signal:signal()});take(value);return value;
  }finally{loading=false;}
 }
 async function action(operation,element){
  message=null;
  if(operation==='refresh'){await load();return;}
  if(operation==='page'){await openPage(element.dataset.cookiePage);return;}
  if(operation==='edit'&&result.notice){await openPage(result.notice.path);return;}
  // Writing replaces the page's text and the check rewrites the website: the open page is saved first.
  if(prepare&&['write','save','live'].includes(operation)&&!await prepare())return;
  if(operation==='write'){
   if(result.notice&&!await confirmAction(tr('cookiesRewriteConfirm',{title:result.notice.title||result.notice.path}),{action:'replace'}))return;
   await change('cookies/write');message=tr('cookiesWrote');focusTarget='.website-cookies [role=status]';return;
  }
  if(operation==='save'){await change('cookies/save');message=tr('cookiesSaved');focusTarget='.website-cookies [role=status]';return;}
  if(operation==='live'){
   try{await change('cookies/live');message=tr('cookiesLiveDone');}
   catch(error){if(error.name==='AbortError')throw error;message=tr('cookiesLiveFailed');notify?.(error.message,true);}
   focusTarget='.website-cookies [role=status]';render();
  }
 }
 // Called by the editor after it draws the panel again.
 function focusPanel(){
  const selector=focusTarget;focusTarget=null;if(!selector)return;
  requestAnimationFrame(()=>{const target=document.querySelector(selector);if(!target)return;if(!target.matches('input,button,select'))target.tabIndex=-1;target.focus({preventScroll:false});});
 }
 return {open,view,input,action,reset,focus:focusPanel,active:()=>Boolean(openSite)};
}
