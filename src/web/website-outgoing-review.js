import {t} from './i18n/index.js';

// Before publishing, the website's forms and the videos, music players and maps it loads from other
// websites are listed, those of each page counted per provider, so the author sees where visitors' answers go and what visitors may load. When there
// are any, publishing waits until the author says they have checked them.
export function websiteOutgoingReview({api,esc,site,render,onChange=()=>{}}){
 const text=(key,args)=>esc(t('websiteFiles',key,args));
 let state=null;
 const pin=()=>{const opened=site();return opened?{siteId:opened.site.id,revision:opened.site.revision}:null;};
 const current=()=>{const scope=pin();return Boolean(state&&scope&&state.scope.siteId===scope.siteId&&state.scope.revision===scope.revision);};
 async function check({paint=true}={}){
  const scope=pin();if(!scope)return;
  const mine={scope,status:'checking'};state=mine;if(paint)render();
  try{
   const result=await api('/api/website-files/outgoing',{siteId:scope.siteId,expectedRevision:scope.revision},{owner:null,adopt:false});
   if(!result||!Array.isArray(result.items))throw Error('');
   if(state===mine){state={scope,status:'done',items:result.items,acknowledged:false};render();}
  }catch(error){if(state===mine){state={scope,status:'failed',message:error?.message??''};render();}}
 }
 function ensure(){if(!current())void check({paint:false});}
 // A list that could not be read holds publishing back: what pages send cannot be shown unchecked.
 function ready(){return current()&&state.status==='done'&&(!state.items.length||state.acknowledged);}
 function item(row){
  const where=esc(row.title||row.path)+' · <code>'+esc(row.path)+'</code>';
  if(row.kind==='embed')return '<li>'+(row.name?'<strong>'+esc(row.name)+'</strong>: ':'')+(row.count>1?text('outgoingEmbeds',{provider:row.provider,count:row.count}):text('outgoingEmbed',{provider:row.provider}))+'<br>'+where+'</li>';
  return '<li>'+(row.target?text('outgoingForm',{target:row.target,count:row.fields}):'<strong>'+text('outgoingFormNowhere',{count:row.fields})+'</strong>')+'<br>'+where+'</li>';
 }
 function view(){
  ensure();
  const again='<button type="button" class="button" data-action="website-files-outgoing-check">'+text('analysisCheckAgain')+'</button>';
  let body;
  if(!state||state.status==='checking')body='<p role="status">'+text('outgoingChecking')+'</p>';
  else if(state.status==='failed')body='<p role="alert">'+text('outgoingUnavailable')+'</p>'+again;
  else if(!state.items.length)body='<p role="status">'+text('outgoingNone')+'</p>';
  else body='<p>'+text('outgoingIntro')+'</p><ul class="website-analysis-items">'+state.items.map(item).join('')+'</ul>'+
   '<label><input type="checkbox" data-website-outgoing-acknowledge '+(state.acknowledged?'checked':'')+'>'+text('outgoingAcknowledge')+'</label>';
  return '<section class="website-analysis-review" data-website-outgoing-review><h4>'+text('outgoingTitle')+'</h4>'+body+'</section>';
 }
 function input(element){
  if(!element.matches('[data-website-outgoing-acknowledge]'))return false;
  if(current()&&state.status==='done')state.acknowledged=element.checked;
  onChange();return true;
 }
 return {view,ready,input,check,reset:()=>{state=null;}};
}
