import {confirmAction} from './confirm-action.js';
import {downloadSize} from './website-download-link.js';
// The media organizer, docked beside the page: every picture, recording and file the website holds,
// found by name, type and use, with the pages and settings that use each. What nothing uses can be
// selected and deleted; something in use names where it is used, and its pages open from here.
export function websiteFilesMedia({site,request,signal,tr,esc,previewURL,openPage,adopt,notify,render}){
 let openSite,result,kind,usage,query,offset,selected,loading,message;
 function reset(){openSite=result=message=null;kind=usage='all';query='';offset=0;selected=new Set();loading=false;}
 reset();
 const button=(key,action,{disabled=false,extra='',args}={})=>'<button type="button" class="button" data-action="website-files-media-files-'+action+'"'+(disabled?' disabled':'')+extra+'>'+esc(tr(key,args))+'</button>';
 const select=(name,options,value)=>'<select id="website-media-files-'+name+'" data-media-files="'+name+'">'+options.map(option=>'<option value="'+option+'"'+(option===value?' selected':'')+'>'+esc(tr('mediaFiles'+(name==='kind'?'Kind_':'Usage_')+option))+'</option>').join('')+'</select>';
 async function load(at=offset){
  const current=site(),siteId=current.site.id,expectedRevision=current.site.revision;
  loading=true;render();
  try{
   const value=await request('media-files/list',{siteId,expectedRevision,kind,usage,query,offset:at},{signal:signal()});
   if(site()?.site.id!==siteId||site()?.site.revision!==expectedRevision)return;
   result=value;offset=at;openSite=siteId;
   // A file that is no longer listed, or is now in use, leaves the selection.
   const listed=new Set(value.items.filter(item=>!item.uses.length).map(item=>item.name));
   for(const name of selected)if(!listed.has(name))selected.delete(name);
  }finally{loading=false;render();}
 }
 async function open(){reset();await load(0);}
 const base=name=>name.replace(/^.*\//,'');
 const folder=name=>name.includes('/')?name.slice(0,name.lastIndexOf('/')+1):'';
 function useText(use){
  if(use.kind==='site')return esc(tr('mediaFilesUseSite'));
  if(use.kind==='style')return esc(tr('mediaFilesUseStyle',{name:use.name}));
  if(use.kind==='file')return esc(tr('mediaFilesUseFile',{name:use.name}));
  const title=use.title||use.path,label=use.archived?tr('mediaFilesPageArchived',{title}):use.draft?tr('mediaFilesPageDraft',{title}):title;
  // An archived page is not open in the editor; it is named, and restored from the website's pages.
  if(use.archived)return esc(label);
  return '<button type="button" class="button website-media-file-page" data-action="website-files-media-files-page" data-media-file-page="'+esc(use.path)+'" aria-label="'+esc(tr('mediaFilesOpenPage',{title:label}))+'">'+esc(label)+'</button>';
 }
 function picture(item){
  if(item.kind==='picture')return '<img src="'+esc(previewURL(item.name))+'" alt="" loading="lazy">';
  return '<span class="website-media-file-type" aria-hidden="true">'+esc(item.name.replace(/^.*\./,'').toUpperCase().slice(0,5))+'</span>';
 }
 function row(item){
  const unused=!item.uses.length,checked=selected.has(item.name);
  const meta=[tr('mediaFilesType_'+item.kind),downloadSize(item.size),item.sizes?tr('mediaFilesSizes',{count:item.sizes.length}):'',item.draft?tr('mediaFilesUnpublished'):''].filter(Boolean).join(' · ');
  const shown=item.uses.slice(0,6),more=item.uses.length-shown.length;
  const where=unused?'<p class="website-media-file-unused">'+esc(tr('mediaFilesNotUsed'))+'</p>':
   '<p class="website-media-file-uses"><span>'+esc(tr('mediaFilesUsedOn'))+'</span> '+shown.map(useText).join(' ')+(more>0?' <span>'+esc(tr('mediaFilesMore',{count:more}))+'</span>':'')+'</p>';
  const choose=unused?'<input type="checkbox" data-media-files="pick" value="'+esc(item.name)+'"'+(checked?' checked':'')+' aria-label="'+esc(tr('mediaFilesSelect',{name:base(item.name)}))+'">':'';
  return '<li class="website-media-file"'+(checked?' data-selected':'')+'>'+choose+'<div class="website-media-file-picture">'+picture(item)+'</div>'+
   '<div class="website-media-file-text"><strong title="'+esc(item.name)+'">'+esc(item.label||base(item.name))+'</strong><small>'+esc(folder(item.name))+'</small><small>'+esc(meta)+'</small>'+where+'</div></li>';
 }
 function view(){
  if(!result||openSite!==site()?.site.id||result.revision!==site()?.site.revision)
   return '<section class="panel website-media-files"><h2>'+esc(tr('mediaFiles'))+'</h2><p role="status">'+esc(tr('mediaFilesLoading'))+'</p>'+(loading?'':button('reopen','refresh'))+'</section>';
  const {counts,items,total,next}=result,unusedShown=items.filter(item=>!item.uses.length).map(item=>item.name);
  const summary=!counts.all?'':counts.unused?tr('mediaFilesSummary',{all:counts.all,unused:counts.unused,size:downloadSize(counts.unusedBytes)}):tr('mediaFilesSummaryAllUsed',{all:counts.all});
  const range=total?tr('mediaFilesRange',{start:offset+1,end:offset+items.length,total}):'';
  const empty=counts.all?tr('mediaFilesNone'):tr('mediaFilesEmpty');
  return '<section class="panel website-media-files"><header><h2>'+esc(tr('mediaFiles'))+'</h2></header>'+
   '<p>'+esc(tr('mediaFilesIntro'))+'</p>'+(summary?'<p>'+esc(summary)+'</p>':'')+
   '<div class="website-media-file-controls"><label for="website-media-files-query">'+esc(tr('mediaFilesSearch'))+'</label><div class="website-media-file-search"><input id="website-media-files-query" type="search" data-media-files="query" maxlength="160" value="'+esc(query)+'">'+button('mediaFilesFind','find')+'</div>'+
   '<div class="website-media-file-filters"><label for="website-media-files-kind">'+esc(tr('mediaFilesKind'))+'</label>'+select('kind',['all','picture','audio','video','document'],kind)+
   '<label for="website-media-files-usage">'+esc(tr('mediaFilesUsage'))+'</label>'+select('usage',['all','used','unused'],usage)+'</div></div>'+
   '<div class="inline-actions website-media-file-actions">'+button('mediaFilesSelectUnused','select',{disabled:!unusedShown.length||unusedShown.every(name=>selected.has(name))})+
   button('mediaFilesClearSelection','clear',{disabled:!selected.size})+
   '<button type="button" class="button danger" data-action="website-files-media-files-delete"'+(selected.size?'':' disabled')+'>'+esc(tr('mediaFilesDelete',{count:selected.size}))+'</button></div>'+
   '<p role="status">'+esc(loading?tr('mediaFilesLoading'):[message,total?range:empty].filter(Boolean).join(' '))+'</p>'+
   (items.length?'<ul class="website-media-file-list">'+items.map(row).join('')+'</ul>':'')+
   (offset||next!==null?'<div class="inline-actions">'+button('pageBack','back',{disabled:!offset})+button('pageForward','next',{disabled:next===null})+'</div>':'')+'</section>';
 }
 function input(element){
  const name=element.dataset.mediaFiles;if(!name)return false;
  if(name==='query'){query=element.value;return true;}
  if(name==='pick'){if(element.checked)selected.add(element.value);else selected.delete(element.value);render();return true;}
  if(name==='kind')kind=element.value;else if(name==='usage')usage=element.value;
  void load(0).catch(error=>notify(error.message,true));return true;
 }
 async function action(operation,element){
  message=null;
  if(operation==='refresh'||operation==='find'){await load(0);return;}
  if(operation==='back'||operation==='next'){await load(operation==='next'?result.next:Math.max(0,offset-60));return;}
  if(operation==='select'){for(const item of result.items)if(!item.uses.length)selected.add(item.name);render();return;}
  if(operation==='clear'){selected.clear();render();return;}
  if(operation==='page'){await openPage(element.dataset.mediaFilePage);return;}
  if(operation==='delete'&&selected.size){
   const names=[...selected];
   if(!await confirmAction(tr('mediaFilesDeleteConfirm',{count:names.length}),{action:'delete'}))return;
   const current=site(),value=await request('media-files/remove',{siteId:current.site.id,expectedRevision:current.site.revision,names},{signal:signal()});
   selected.clear();adopt(value.revision);
   const remaining=result.items.length-names.length;await load(remaining>0||!offset?offset:Math.max(0,offset-60));
   // Said in the panel, beside the list it changed, after the list is read again.
   message=tr('mediaFilesDeleted',{count:value.removed});render();
  }
 }
 return {open,view,input,action,reset,active:()=>Boolean(openSite)};
}
