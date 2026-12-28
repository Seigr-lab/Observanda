import {confirmAction} from './confirm-action.js';
import {t} from './i18n/index.js';
import {scriptOrigin,scriptOriginLimit} from './website-outgoing.js';
import {authorScriptName,authorScriptByteLimit} from './website-scripts-model.js';
// Scripts, docked beside the page while the Website scripts module is on: the website's own
// Scripts switch, the https addresses its pages may load scripts from, and its script files with
// the pages that load each (src/website-scripts.js). Inline code is never run, whatever is chosen.
export function websiteFilesScripts({site,request,signal,tr,esc,adopt,openPage,prepare,render,notify}){
 let openSite,result,loading,message,form,problem,focusTarget=null;
 function reset(){openSite=result=message=form=problem=null;loading=false;}
 reset();
 const button=(key,action,{primary=false,disabled=false,extra='',args}={})=>'<button type="button" class="button'+(primary?' primary':'')+'" data-action="website-files-scripts-'+action+'"'+(disabled?' disabled':'')+extra+'>'+esc(tr(key,args))+'</button>';
 const formOf=value=>({enabled:value.enabled,origins:value.origins.join('\n'),file:null,name:''});
 async function load(){
  const current=site(),siteId=current.site.id,expectedRevision=current.site.revision;
  loading=true;render();
  try{
   const value=await request('scripts/read',{siteId,expectedRevision},{signal:signal()});
   if(site()?.site.id!==siteId||site()?.site.revision!==expectedRevision)return;
   result=value;openSite=siteId;form??=formOf(value);
  }finally{loading=false;render();}
 }
 async function open(){reset();await load();}
 // An answer of a change: the page the editor shows and the website's scripts as they are now.
 function take(value){adopt(value);result=value.scripts;openSite=site()?.site.id??openSite;form={...formOf(result),file:null,name:''};}
 const pageButton=page=>'<button type="button" class="button website-cookie-page" data-action="website-files-scripts-page" data-scripts-page="'+esc(page.path)+'">'+esc(page.title||page.path)+'</button>';
 const pageList=pages=>pages.slice(0,6).map(pageButton).join(' ')+(pages.length>6?' <span>'+esc(tr('cookiesMore',{count:pages.length-6}))+'</span>':'');
 const typedOrigins=()=>form.origins.split(/\s+/).map(value=>value.trim()).filter(Boolean);
 const wrongOrigins=()=>typedOrigins().filter(value=>scriptOrigin(value)===null);
 function files(){
  const rows=result.files.map(file=>'<li><code>'+esc(file.name)+'</code> <small>'+esc(tr('scriptsSize',{size:Math.max(1,Math.round(file.size/1024))}))+'</small>'+
   (file.pages.length?'<p class="website-cookie-pages"><span>'+esc(tr('scriptsUsedOn'))+'</span> '+pageList(file.pages)+'</p>':'<p class="hint">'+esc(tr('scriptsUnused'))+'</p>')+
   button('scriptsRemoveFile','remove',{disabled:loading||file.pages.length>0,extra:' data-scripts-file="'+esc(file.name)+'" aria-label="'+esc(tr('scriptsRemoveNamed',{name:file.name}))+'"'})+'</li>').join('');
  const adding=result.enabled&&result.module
   ?'<div class="website-scripts-add"><label>'+esc(tr('scriptsChooseFile'))+' <input type="file" accept=".js,text/javascript" data-scripts="file"></label>'+
    '<div class="website-scripts-field"><label for="website-scripts-name">'+esc(tr('scriptsFileName'))+'</label><input id="website-scripts-name" data-scripts="name" value="'+esc(form.name)+'" spellcheck="false" maxlength="200"></div>'+
    '<div class="inline-actions">'+button('scriptsAddFile','add',{disabled:loading})+'</div></div>'
   :'<p class="hint">'+esc(tr('scriptsAddNeedsSwitch'))+'</p>';
  return '<h3>'+esc(tr('scriptsFiles'))+'</h3>'+(rows?'<ul class="website-cookie-list">'+rows+'</ul>':'<p>'+esc(tr('scriptsNoFiles'))+'</p>')+adding;
 }
 function addresses(){
  if(!result.addresses.length)return '';
  return '<h3>'+esc(tr('scriptsAddressesUsed'))+'</h3><ul class="website-cookie-list">'+result.addresses.map(row=>'<li><code>'+esc(row.origin)+'</code>'+
   (row.listed?'':' <strong>'+esc(tr('scriptsNotListed'))+'</strong>')+(row.unchecked?'<p class="hint">'+esc(tr('scriptsNoIntegrity'))+'</p>':'')+(row.pages.length?'<p class="website-cookie-pages"><span>'+esc(tr('scriptsUsedOn'))+'</span> '+pageList(row.pages)+'</p>':'')+'</li>').join('')+'</ul>';
 }
 function settings(){
  const wrong=form.checked?wrongOrigins():[],many=form.checked&&typedOrigins().length>scriptOriginLimit;
  return '<h3>'+esc(tr('scriptsSwitchTitle'))+'</h3><label class="website-scripts-switch"><input type="checkbox" role="switch" data-scripts="enabled"'+(form.enabled?' checked':'')+'> '+esc(tr('scriptsEnable'))+'</label>'+
   '<div class="website-scripts-origins"><label for="website-scripts-origins">'+esc(tr('scriptsOrigins'))+'</label><textarea id="website-scripts-origins" data-scripts="origins" rows="4" spellcheck="false" aria-describedby="website-scripts-origins-help">'+esc(form.origins)+'</textarea></div>'+
   '<p class="hint" id="website-scripts-origins-help">'+esc(tr('scriptsOriginsHelp',{count:scriptOriginLimit}))+'</p>'+
   (wrong.length?'<p class="website-cookie-warning" role="alert">'+esc(tr('scriptsOriginsInvalid',{values:wrong.join(', ')}))+'</p>':'')+
   (many?'<p class="website-cookie-warning" role="alert">'+esc(tr('scriptsOriginsTooMany',{count:scriptOriginLimit}))+'</p>':'')+
   '<div class="inline-actions">'+button('scriptsSave','save',{primary:true,disabled:loading})+'</div>';
 }
 function refusal(){
  if(!problem)return '';
  return '<div class="website-cookie-warning" role="alert"><p>'+esc(problem.message)+'</p>'+(problem.pages.length?'<p class="website-cookie-pages"><span>'+esc(tr('scriptsInUsePages'))+'</span> '+pageList(problem.pages)+'</p>':'')+'</div>';
 }
 function view(){
  if(!result||openSite!==site()?.site.id)
   return '<section class="panel website-scripts"><h2>'+esc(tr('scripts'))+'</h2><p role="status">'+esc(tr('scriptsLoading'))+'</p>'+(loading?'':button('scriptsRefresh','refresh'))+'</section>';
  return '<section class="panel website-scripts" aria-busy="'+(loading?'true':'false')+'"><header><h2>'+esc(tr('scripts'))+'</h2></header><p>'+esc(tr('scriptsIntro'))+'</p>'+
   '<p class="website-cookie-warning" role="note">'+esc(tr('scriptsSafety'))+'</p>'+
   (result.module?'':'<p class="website-cookie-warning" role="alert">'+esc(tr('scriptsModuleOff'))+'</p>')+
   '<p role="status">'+esc(loading?tr('scriptsLoading'):message??(result.enabled?tr('scriptsStateOn'):tr('scriptsStateOff')))+'</p>'+refusal()+
   settings()+files()+addresses()+'</section>';
 }
 function input(element){
  const name=element.dataset.scripts;if(!name||!form)return false;
  if(name==='enabled'){form={...form,enabled:element.checked};render();return true;}
  // Typing does not redraw the panel; the addresses are checked when they are saved.
  if(name==='origins'){form={...form,origins:element.value,checked:false};return true;}
  if(name==='name'){form={...form,name:element.value};return true;}
  if(name==='file'){const file=element.files?.[0]??null;form={...form,file,name:file&&!form.name?file.name.normalize('NFC').replace(/[^\p{L}\p{N}_.-]+/gu,'-'):form.name};render();return true;}
  return false;
 }
 // A refused change names the pages that still load the scripts, so none is left broken.
 function refused(error){
  if(error?.name==='AbortError')throw error;
  problem={message:error?.code?t('errors',error.code):error?.message??'',pages:Array.isArray(error?.details)?error.details.filter(row=>typeof row?.path==='string'):[]};
  render();
 }
 async function change(operation,body){
  const current=site();
  loading=true;problem=null;render();
  try{const value=await request(operation,{siteId:current.site.id,expectedRevision:current.site.revision,path:current.path,...body},{signal:signal()});take(value);return value;}
  catch(error){refused(error);return null;}
  finally{loading=false;}
 }
 async function action(operation,element){
  message=null;
  if(operation==='refresh'){problem=null;await load();return;}
  if(operation==='page'){await openPage(element.dataset.scriptsPage);return;}
  // A change rewrites the website: the open page is saved first.
  if(prepare&&['save','add','remove'].includes(operation)&&!await prepare())return;
  if(operation==='save'){
   const origins=typedOrigins().map(scriptOrigin);
   if(origins.some(origin=>origin===null)||origins.length>scriptOriginLimit){form={...form,checked:true};focusTarget='[data-scripts="origins"]';return;}
   if(await change('scripts/save',{enabled:form.enabled,origins:[...new Set(origins)]}))message=tr('scriptsSaved');
   focusTarget='.website-scripts [role=status]';return;
  }
  if(operation==='add'){
   const name=form.name.trim();
   if(!form.file||!name){notify?.(tr('scriptsChooseFirst'),true);return;}
   if(!authorScriptName(name)){notify?.(tr('scriptsNameInvalid'),true);return;}
   if(form.file.size>authorScriptByteLimit){notify?.(tr('scriptsTooLarge',{size:Math.round(authorScriptByteLimit/1024/1024)}),true);return;}
   if(result.files.some(file=>file.name===name)&&!await confirmAction(tr('scriptsReplaceConfirm',{name}),{action:'replace'}))return;
   const text=await form.file.text();
   if(await change('scripts/add-file',{name,text}))message=tr('scriptsAdded',{name});
   focusTarget='.website-scripts [role=status]';return;
  }
  if(operation==='remove'){
   const name=element.dataset.scriptsFile;
   if(!await confirmAction(tr('scriptsRemoveConfirm',{name}),{action:'remove'}))return;
   if(await change('scripts/remove-file',{name}))message=tr('scriptsRemoved',{name});
   focusTarget='.website-scripts [role=status]';
  }
 }
 // Called by the editor after it draws the panel again.
 function focusPanel(){
  const selector=focusTarget;focusTarget=null;if(!selector)return;
  requestAnimationFrame(()=>{const target=document.querySelector(selector);if(!target)return;if(!target.matches('input,button,select,textarea'))target.tabIndex=-1;target.focus({preventScroll:false});});
 }
 return {open,view,input,action,reset,focus:focusPanel,active:()=>Boolean(openSite)};
}
