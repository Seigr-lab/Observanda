import {confirmAction} from './confirm-action.js';
import {downloadSize} from './website-download-link.js';
import {displayCopy} from './website-files-gallery.js';
import {pictureTypes} from './website-picture-names.js';
// The media organizer, docked beside the page: every picture, recording and file the website holds,
// found by name, type and use, with the pages and settings that use each. What nothing uses can be
// selected and deleted; something in use names where it is used, and its pages open from here.
// Any file can be renamed or replaced; the pages that use it follow, in one new version of the site.
export function websiteFilesMedia({site,request,signal,tr,esc,previewURL,openPage,adopt,notify,render,prepare,reload}){
 let openSite,result,kind,usage,query,offset,selected,loading,message,edit,focusTarget=null;
 function reset(){openSite=result=message=edit=null;kind=usage='all';query='';offset=0;selected=new Set();loading=false;}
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
 const extension=name=>name.replace(/^.*\./,'').toLowerCase();
 // What a replacement may be: any picture for a picture, a recording of the same kind, otherwise the same file type.
 const accepts=item=>item.kind==='picture'?pictureTypes:item.managed&&item.kind!=='document'?item.kind+'/*':'.'+extension(item.name);
 function editor(item){
  const id='website-media-file-edit',rename=edit.mode==='rename';
  if(rename){
   const value=edit.value??(item.managed?item.label??'':item.name);
   return '<div class="website-media-file-edit"><label for="'+id+'">'+esc(tr(item.managed?'mediaFilesNameLabel':'mediaFilesFileName'))+'</label>'+
    '<input id="'+id+'" type="text" data-media-files="name" maxlength="'+(item.managed?200:255)+'" value="'+esc(value)+'" aria-describedby="'+id+'-help">'+
    '<small id="'+id+'-help">'+esc(tr(item.managed?'mediaFilesNameHelp':'mediaFilesFileNameHelp'))+'</small>'+
    '<div class="inline-actions">'+button('mediaFilesSaveName','rename-save')+button('mediaFilesCancel','cancel')+'</div></div>';
  }
  const chosen='<p data-media-file-chosen'+(edit.file?'':' hidden')+'>'+(edit.file?esc(tr('mediaFilesReplaceChosen',{name:edit.file.name,size:downloadSize(edit.file.size)})):'')+'</p>';
  return '<div class="website-media-file-edit"><label for="'+id+'">'+esc(tr('mediaFilesReplaceChoose'))+'</label>'+
   '<input id="'+id+'" type="file" data-media-files="file" accept="'+esc(accepts(item))+'" aria-describedby="'+id+'-help">'+
   '<small id="'+id+'-help">'+esc(tr(item.kind==='picture'?'mediaFilesReplacePictureHelp':'mediaFilesReplaceHelp'))+'</small>'+chosen+
   '<div class="inline-actions">'+button('mediaFilesReplaceApply','replace-apply',{disabled:!edit.file})+button('mediaFilesCancel','cancel')+'</div></div>';
 }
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
  const shownName=item.label||base(item.name);
  const choose=unused?'<input type="checkbox" data-media-files="pick" value="'+esc(item.name)+'"'+(checked?' checked':'')+' aria-label="'+esc(tr('mediaFilesSelect',{name:shownName}))+'">':'';
  const editing=edit?.name===item.name;
  const tools=editing?editor(item):'<div class="inline-actions website-media-file-tools">'+
   button('mediaFilesRename','rename',{extra:' data-media-file="'+esc(item.name)+'" aria-label="'+esc(tr('mediaFilesRenameItem',{name:shownName}))+'"'})+
   button('mediaFilesReplace','replace',{extra:' data-media-file="'+esc(item.name)+'" aria-label="'+esc(tr('mediaFilesReplaceItem',{name:shownName}))+'"'})+'</div>';
  return '<li class="website-media-file"'+(checked?' data-selected':'')+'>'+choose+'<div class="website-media-file-picture">'+picture(item)+'</div>'+
   '<div class="website-media-file-text"><strong title="'+esc(item.name)+'">'+esc(shownName)+'</strong><small>'+esc(item.label?item.name:folder(item.name))+'</small><small>'+esc(meta)+'</small>'+where+tools+'</div></li>';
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
  if(name==='name'){if(edit)edit.value=element.value;return true;}
  // The field keeps the chosen file: only the line naming it and the Replace button change.
  if(name==='file'){
   if(!edit)return true;edit.file=element.files?.[0]??null;
   const box=element.closest('.website-media-file-edit'),chosen=box?.querySelector('[data-media-file-chosen]'),apply=box?.querySelector('[data-action="website-files-media-files-replace-apply"]');
   if(chosen){chosen.hidden=!edit.file;chosen.textContent=edit.file?tr('mediaFilesReplaceChosen',{name:edit.file.name,size:downloadSize(edit.file.size)}):'';}
   if(apply)apply.disabled=!edit.file;
   return true;
  }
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
  if(operation==='rename'||operation==='replace'){edit={name:element.dataset.mediaFile,mode:operation,value:null,file:null};focusTarget='#website-media-file-edit';return;}
  // Closing the field returns to the button that opened it.
  if(operation==='cancel'){focusTarget=edit?'[data-action="website-files-media-files-'+edit.mode+'"][data-media-file="'+CSS.escape(edit.name)+'"]':null;edit=null;return;}
  if((operation==='rename-save'||operation==='replace-apply')&&edit){
   const item=result.items.find(row=>row.name===edit.name);if(!item){edit=null;render();return;}
   if(operation==='replace-apply'&&!edit.file)return;
   // The open page is saved first: the change rewrites the pages that use the file.
   if(prepare&&!await prepare())return;
   const current=site(),siteId=current.site.id,expectedRevision=current.site.revision;
   let value;
   if(operation==='rename-save'){
    const to=(edit.value??(item.managed?item.label??'':item.name)).trim();
    value=await request('media-files/rename',{siteId,expectedRevision,name:item.name,to},{signal:signal()});
    message=tr(item.managed?(to?'mediaFilesNamed':'mediaFilesNameCleared'):'mediaFilesRenamed',{name:item.managed?to:value.name});
   }else{
    const file=edit.file,body=item.kind==='picture'?await pictureBody(file,{siteId,expectedRevision,name:item.name}):fileBody(file,{siteId,expectedRevision,name:item.name,fileName:file.name,size:file.size});
    value=await request('media-files/replace-'+(item.kind==='picture'?'picture':'file'),body,{signal:signal()});
    message=tr('mediaFilesReplaced',{name:file.name});
   }
   edit=null;adopt(value.revision);await reload?.();await load(offset);focusTarget='.website-media-files [role=status]';return;
  }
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
  // The new picture is prepared as any added picture is: its sizes, or one drawing.
 async function pictureBody(file,data){
  const copies=await displayCopy(file,(key,args)=>tr(key,args));
  return frame({...data,pictures:copies.map(({name,width,height,blob})=>({name,size:blob.size,width,height}))},copies.map(copy=>copy.blob));
 }
 const fileBody=(file,data)=>frame(data,[file]);
 function frame(data,parts){
  const header=new TextEncoder().encode(JSON.stringify(data)),size=new DataView(new ArrayBuffer(4));size.setUint32(0,header.length);
  return new Blob([size,header,...parts],{type:'application/octet-stream'});
 }
 // Called by the editor after it draws the panel again.
 function focus(){
  const selector=focusTarget;focusTarget=null;if(!selector)return;
  requestAnimationFrame(()=>{const target=document.querySelector(selector);if(!target)return;if(!target.matches('input,button,select'))target.tabIndex=-1;target.focus({preventScroll:false});});
 }
 return {open,view,input,action,reset,focus,active:()=>Boolean(openSite)};
}
