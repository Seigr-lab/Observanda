import './i18n/catalogues/websiteFiles.js';
import {t} from './i18n/index.js';

// Where a person creates the API token in their own Cloudflare account.
export const CLOUDFLARE_TOKENS_PAGE='https://dash.cloudflare.com/profile/api-tokens';
export const CLOUDFLARE_CAPABILITY_IDS=Object.freeze(['zone','purge','analytics','sites','dnsRead','dnsEdit','settings','bots']);

// Preferences → Integrations: this installation's Cloudflare connection. The person pastes an API
// token they created; Observanda checks it with Cloudflare, keeps it on this computer and never
// shows it again. The panel refreshes only itself.
export function cloudflareConnectionUI({api,esc,field,notify}){
 let status=null,loading=null,busy=false;
 const text=(key,values)=>t('websiteFiles',key,values),call=(op,data={})=>api('/api/cloudflare/'+op,data,{adopt:false});
 function mount(){const panel=document.getElementById('cloudflare-connection');if(panel)panel.outerHTML=view();}
 async function refresh(){loading??=call('status').then(value=>{status=value;}).finally(()=>{loading=null;});await loading;mount();}
 function capabilities(){
  if(!status?.connected)return '';
  return '<h3>'+esc(text('cloudflareCapabilities'))+'</h3><ul class="cloudflare-capabilities">'+status.capabilities.map(item=>'<li data-cloudflare-capability="'+esc(item.id)+'"><span>'+esc(text('cloudflareCapability_'+item.id))+'</span> <small>'+
   esc(item.state==='missing'?text('cloudflareCapabilityState_missing',{permission:text('cloudflarePermission_'+item.id)}):text('cloudflareCapabilityState_'+(['ok','unknown'].includes(item.state)?item.state:'unchecked')))+'</small></li>').join('')+'</ul>';
 }
 function view(){
  if(!status&&!loading)refresh().catch(error=>notify(error.message,true));
  const connected=status?.connected===true,state=status?.state;
  const line=!status?'':connected?text(status.remembered?'cloudflareConnectedSaved':'cloudflareConnectedSession'):text('cloudflareNotConnected');
  const token=connected?'':field(esc(text('cloudflareTokenLabel')),'<input type="password" autocomplete="off" spellcheck="false" maxlength="200" data-cloudflare-token>')+
   (status?.persistent?'<label class="checkbox"><input type="checkbox" data-cloudflare-remember checked> '+esc(text('cloudflareRemember'))+'</label>':'');
  return '<section id="cloudflare-connection" class="panel" aria-busy="'+(busy?'true':'false')+'"><h2>'+esc(text('cloudflare'))+'</h2><p class="muted">'+esc(text('cloudflareIntro'))+'</p>'+
   '<p class="muted">'+esc(text('cloudflareTokenHelp'))+' <a href="'+CLOUDFLARE_TOKENS_PAGE+'" target="_blank" rel="noopener noreferrer">'+esc(text('cloudflareTokensPage'))+'</a></p>'+
   '<p role="status" data-cloudflare-status>'+esc(line)+(connected&&state?' '+esc(text('cloudflareState_'+(['active','expired','disabled','invalid'].includes(state)?state:'unchecked'))):'')+'</p>'+token+
   '<div class="inline-actions">'+(connected?'<button class="button" data-action="cloudflare-check"'+(busy?' disabled':'')+'>'+esc(text('cloudflareCheck'))+'</button><button class="button" data-action="cloudflare-forget"'+(busy?' disabled':'')+'>'+esc(text('cloudflareForget'))+'</button>'
    :'<button class="button primary" data-action="cloudflare-connect"'+(busy?' disabled':'')+'>'+esc(text('cloudflareConnect'))+'</button>')+'</div>'+capabilities()+'</section>';
 }
 async function action(button){
  const name=button.dataset.action;if(!name?.startsWith('cloudflare-'))return false;
  // The typed token and the remember choice are read before the panel is drawn again (busy), which
  // replaces the field; the token then leaves the page, whether Cloudflare accepts it or not.
  const entry=document.querySelector('[data-cloudflare-token]'),token=entry?.value.trim()??'',remember=document.querySelector('[data-cloudflare-remember]')?.checked!==false;
  if(name==='cloudflare-connect'&&!token){notify(text('cloudflareTokenMissing'),true);return true;}
  if(entry)entry.value='';
  busy=true;mount();
  try{
   if(name==='cloudflare-connect'){
    status=await call('connect',{token,remember});notify(text('cloudflareConnectedNotice'));
   }else if(name==='cloudflare-check')status=await call('check');
   else if(name==='cloudflare-forget'){status=await call('forget');notify(text('cloudflareForgotten'));}
   else return false;
   return true;
  }finally{busy=false;mount();}
 }
 return {view,refresh,action};
}
