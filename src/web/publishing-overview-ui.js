import './i18n/catalogues/publishingOverview.js';
import './i18n/catalogues/websiteFiles.js';
import {t,language} from './i18n/index.js';
import {remoteAddress} from './website-remote-address.js';

// The Publishing page: every website and PDF document of the workspace, where each one is
// published, when, and whether it has changed since, with the step that publishes it. It only
// reads: publishing itself stays in the website editor's reviewed publish steps and in the PDF
// editor's exports, which the page's buttons open.
export function publishingOverview({api,esc,render,active,workspaceId}){
 const tr=(key,values)=>t('publishingOverview',key,values);
 let data=null,error=null,loading=null,epoch=0;

 // Every page of a list, in order; the server caps each page.
 async function all(read,limit){
  const items=[];let after=null;
  do{const page=await read({after,limit});items.push(...page.items);after=page.next;}while(after);
  return items;
 }
 const websiteRequest=(operation,body)=>api('/api/website-files/'+operation,body,{owner:null,adopt:false});
 const pdfRequest=(operation,body)=>api('/api/pdf/'+operation,{workspaceId:workspaceId(),...body},{adopt:false});

 async function websites(){
  const sites=await all(page=>websiteRequest('list',page),100);
  return Promise.all(sites.map(async site=>({site,target:await websiteRequest('publish-target',{siteId:site.id}).catch(()=>null)})));
 }
 async function documents(){
  const [items,exports]=await Promise.all([all(page=>pdfRequest('list',page),100),all(page=>pdfRequest('exports',page),20)]);
  // Exports are listed newest first, so a document's first export is its latest.
  const latest=new Map();for(const job of exports)if(!latest.has(job.documentId))latest.set(job.documentId,job);
  return items.map(item=>({item,job:latest.get(item.id)??null}));
 }
 async function load(){
  const token=++epoch;
  // Visitors from Cloudflare Web Analytics are an extra: the page shows without them.
  try{const [sites,pdfs,visitors]=await Promise.all([websites(),documents(),websiteRequest('cloudflare/overview',{days:7}).catch(()=>null)]);if(token!==epoch)return;data={sites,pdfs,visitors};error=null;}
  catch(reason){if(token!==epoch)return;error=reason;}
  finally{if(token===epoch){loading=null;if(active())render();}}
 }

 const when=value=>value?esc(new Date(value).toLocaleString(language())):esc(tr('never'));
 function destination(target){
  if(!target)return tr('stateUnknown');
  if(target.kind==='folder')return tr('destinationFolder',{path:target.directory});
  if(target.kind==='remote'){const config=target.destination;return config.kind==='github'?tr('destinationGithub',{address:remoteAddress(config)}):tr('destinationServer',{address:config[config.kind]?.directory??''});}
  return tr('destinationNone');
 }
 function websiteState(publication){
  if(!publication)return tr('stateUnknown');
  if(publication.withdrawn)return tr('stateWithdrawn');
  if(!publication.published)return tr('stateNotPublished');
  return tr(publication.pending?'statePending':'stateUpToDate');
 }
 function documentState(item,job){
  if(!job)return tr('pdfNotExported');
  if(['queued','rendering'].includes(job.state))return tr('pdfExporting');
  if(job.state!=='completed')return tr('pdfFailed');
  return tr(job.revision===item.revision?'pdfUpToDate':'pdfChanged');
 }
 const button=(label,attributes,primary=false)=>'<button type="button" class="button'+(primary?' primary':'')+'" '+attributes+'>'+esc(label)+'</button>';
 const table=(heads,rows)=>'<div class="table-scroll"><table class="records-table"><thead><tr>'+heads.map(head=>'<th scope="col">'+esc(tr(head))+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';

 function websitesView(){
  const rows=data.sites.map(({site,target})=>'<tr data-publishing-site="'+esc(site.id)+'"><td>'+esc(site.name)+'</td><td>'+esc(destination(target))+'</td><td>'+(site.publication?.withdrawn?esc(tr('never')):when(site.publication?.publishedAt))+'</td><td>'+esc(websiteState(site.publication))+'</td><td><div class="inline-actions">'
   +button(tr('publish'),'data-action="site-open" data-page="publishing" data-id="'+esc(site.id)+'" aria-label="'+esc(tr('publishNamed',{name:site.name}))+'"',site.publication?.pending||!site.publication?.published)
   +button(tr('openEditor'),'data-action="site-open" data-id="'+esc(site.id)+'" aria-label="'+esc(tr('openEditorNamed',{name:site.name}))+'"')+'</div></td></tr>');
  return '<section class="panel" aria-labelledby="publishing-websites"><h2 id="publishing-websites">'+esc(tr('websites'))+'</h2>'
   +(rows.length?table(['colWebsite','colDestination','colPublished','colState','colActions'],rows):'<p>'+esc(tr('noWebsites'))+'</p>')
   +'<div class="inline-actions">'+button(tr('newWebsite'),'data-action="website"')+button(tr('connections'),'data-action="integrations"')+'</div></section>';
 }
 // Each website counted by Cloudflare Web Analytics, with its visitors of the last 7 days.
 function visitorsView(){
  const overview=data.visitors;if(!overview?.connected||!overview.sites.length)return '';
  const cf=(key,values)=>t('websiteFiles',key,values),number=value=>new Intl.NumberFormat(language()).format(value);
  const rows=overview.sites.map(row=>{const v=row.visitors,top=v?.pages[0];return '<tr data-publishing-visitors="'+esc(row.siteId)+'"><td>'+esc(row.name)+'</td>'+(v?'<td>'+number(v.views)+'</td><td>'+number(v.visits)+'</td><td>'+(top?'<code>'+esc(top.path||'/')+'</code> '+number(top.views):'–')+'</td>':'<td colspan="3">'+esc(cf('cloudflareOverviewFailed',{reason:t('errors',row.error??'CLOUDFLARE_UNREACHABLE')}))+'</td>')+'</tr>';});
  return '<section class="panel" aria-labelledby="publishing-visitors"><h2 id="publishing-visitors">'+esc(cf('cloudflareVisitors'))+'</h2><p class="muted">'+esc(cf('cloudflareOverviewIntro',{count:overview.days}))+'</p><div class="table-scroll"><table class="records-table"><thead><tr><th scope="col">'+esc(cf('cloudflareColWebsite'))+'</th><th scope="col">'+esc(cf('cloudflareColViews'))+'</th><th scope="col">'+esc(cf('cloudflareColVisits'))+'</th><th scope="col">'+esc(cf('cloudflareColTopPage'))+'</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div></section>';
 }
 function documentsView(){
  const rows=data.pdfs.map(({item,job})=>'<tr data-publishing-document="'+esc(item.id)+'"><td>'+esc(item.name)+'</td><td>'+(job?when(job.completedAt??job.createdAt):esc(tr('never')))+'</td><td>'+esc(documentState(item,job))+'</td><td>'
   +button(tr('openPdf'),'data-action="module-open" data-module-id="pdf-editor" data-module-path="'+esc(item.id)+'" aria-label="'+esc(tr('openPdfNamed',{name:item.name}))+'"')+'</td></tr>');
  return '<section class="panel" aria-labelledby="publishing-documents"><h2 id="publishing-documents">'+esc(tr('documents'))+'</h2>'
   +(rows.length?table(['colDocument','colExported','colState','colActions'],rows):'<p>'+esc(tr('noDocuments'))+'</p>')
   +(rows.length?'':'<div class="inline-actions">'+button(tr('openPdfEditor'),'data-action="module-open" data-module-id="pdf-editor" data-module-path=""')+'</div>')+'</section>';
 }
 function view(){
  if(!data&&!error&&!loading)loading=load();
  const heading='<div class="page-heading"><h1 tabindex="-1">'+esc(tr('title'))+'</h1><p class="subtitle">'+esc(tr('intro'))+'</p></div>';
  if(error)return heading+'<section class="panel" role="alert"><p>'+esc(tr('failed'))+'</p>'+button(tr('retry'),'data-action="publishing-retry"')+'</section>';
  if(!data)return heading+'<p role="status">'+esc(tr('loading'))+'</p>';
  return heading+websitesView()+visitorsView()+documentsView();
 }
 // Each visit reads the current state again.
 function reset(){epoch++;data=null;error=null;loading=null;}
 return {view,reset};
}
