import {t,language} from './i18n/index.js';

// The day a report was last sent, as a date in the person's language.
export function problemReportDay(day){
 if(typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))return '';
 try{return new Intl.DateTimeFormat(language(),{dateStyle:'long',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));}catch{return day;}
}
// One plain line on whether anonymous problem reports are on, and when they were last sent.
export function problemReportsLine(status){
 if(!status?.enabled)return t('preferences','problemReportsOff');
 return status.lastSent?t('preferences','problemReportsOnLastSent',{day:problemReportDay(status.lastSent)}):t('preferences','problemReportsOnNeverSent');
}

// The Preferences switch for anonymous problem reports, with what is and isn't sent.
export function problemReportsUI({api,esc,render,root=()=>document}){
 let status=null,loading=null,loadFailedAt=0,busy=false,failed=null,saved=false,content=null,reading=false;
 const message=(key,values)=>esc(t('preferences',key,values));
 const json=value=>esc(value?JSON.stringify(value,null,2):'');
 function view(){
  // The setting is read when the page first shows it, and again a little after a failed read.
  if(!status&&!loading&&Date.now()-loadFailedAt>5000)loading=load().finally(()=>{loading=null;render();});
  const enabled=status?.enabled===true,unavailable=enabled&&status?.available===false;
  const report=content?'<h3>'+message('problemReportsWaiting')+'</h3>'+(content.waiting?'<pre style="white-space:pre-wrap;overflow-wrap:anywhere" data-problem-reports-waiting>'+json(content.waiting)+'</pre>':'<p class="muted">'+message('problemReportsNothingWaiting')+'</p>')+
   '<h3>'+message('problemReportsLastReport')+'</h3>'+(content.lastSent?'<p class="muted">'+esc(problemReportDay(content.lastSent.day))+'</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere" data-problem-reports-sent>'+json(content.lastSent.payload)+'</pre>':'<p class="muted">'+message('problemReportsNothingSent')+'</p>'):
   '<p class="muted" aria-busy="'+(reading?'true':'false')+'">'+message(failed==='contentFailed'?'problemReportsContentFailed':'problemReportsReading')+'</p>';
  return '<section class="panel problem-reports" id="problem-reports" lang="'+language()+'"><h2>'+message('problemReports')+'</h2>'+
   '<label class="desk-module"><span><strong id="problem-reports-label">'+message('problemReportsSwitch')+'</strong><small id="problem-reports-explanation">'+message('problemReportsExplanation')+'</small></span>'+
   '<input type="checkbox" role="switch" data-problem-reports aria-labelledby="problem-reports-label" aria-describedby="problem-reports-explanation problem-reports-status" '+(enabled?'checked ':'')+(busy||!status?'disabled':'')+'></label>'+
   '<p class="muted">'+message('problemReportsContents')+'</p>'+
   '<p id="problem-reports-status" role="'+(failed&&failed!=='contentFailed'?'alert':'status')+'">'+(busy?message('problemReportsSaving'):failed&&failed!=='contentFailed'?message(failed):status?esc(problemReportsLine(status))+(unavailable?' '+message('problemReportsUnavailable'):'')+(saved?' '+message('problemReportsSaved'):''):'')+'</p>'+
   '<details data-problem-reports-details'+(content||reading?' open':'')+'><summary>'+message('problemReportsShow')+'</summary>'+report+'</details></section>';
 }
 async function load(){
  try{status=await api('/api/problem-reports',undefined,{adopt:false});if(failed==='problemReportsLoadFailed')failed=null;}
  catch{status=null;failed='problemReportsLoadFailed';loadFailedAt=Date.now();}
 }
 async function readContent(){
  if(reading)return;reading=true;if(failed==='contentFailed')failed=null;render();
  try{content=await api('/api/problem-reports/content',undefined,{adopt:false});}
  catch{content=null;failed='contentFailed';}
  finally{reading=false;render();}
 }
 async function choose(enabled){
  if(busy)return;busy=true;failed=null;saved=false;render();
  try{status=await api('/api/problem-reports',{enabled},{adopt:false});saved=true;if(content)content=await api('/api/problem-reports/content',undefined,{adopt:false});}
  catch{failed='problemReportsFailed';}
  finally{busy=false;render();root()?.querySelector('[data-problem-reports]')?.focus({preventScroll:true});}
 }
 // A details element's toggle does not bubble, so its opening is followed from the document.
 root()?.addEventListener('toggle',event=>{
  const details=event.target;
  if(!details?.matches?.('[data-problem-reports-details]'))return;
  if(details.open&&!content&&!reading)void readContent();
  else if(!details.open&&content){content=null;}
 },true);
 return {view,load,input(el){if(!el.matches('[data-problem-reports]'))return false;const enabled=el.checked;el.checked=status?.enabled===true;void choose(enabled);return true;}};
}
