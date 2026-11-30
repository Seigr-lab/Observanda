import {labBookImportUI} from './lab-book-import-ui.js';
import {labBookMoveRecoveryUI} from './lab-book-move-recovery-ui.js';
import {labBookCreationRecoveryUI} from './lab-book-creation-recovery-ui.js';
import {labBookDeletionUI} from './lab-book-deletion-ui.js';
import {labBookDirectoryState} from './lab-book-directory-state.js';
import {placeAt,updateText,updateProperty} from './progress-dom.js';
import {t,language} from './i18n/index.js';
import './i18n/catalogues/projectEditors.js';
const text=key=>t('labBookDirectory',key);
const countText=count=>count===null?'':t('projectEditors','records',{count});
// A project lists book identities and names without opening sibling databases.
export function labBookDirectory({state,api,esc,changed,directoryChanged=changed,access=operation=>operation()}){
 const cache=labBookDirectoryState({state,api,changed:projectId=>{paint(projectId);directoryChanged();},counted:projectId=>{paint(projectId);directoryChanged();}});
 const refreshDirectory=projectId=>cache.refresh(projectId);
 const imports=labBookImportUI({state,api,esc,access,changed,refreshDirectory});
 const moves=labBookMoveRecoveryUI({state,api,esc,access,changed,refreshDirectory});
 const creations=labBookCreationRecoveryUI({state,api,esc,refreshDirectory});
 const deletions=labBookDeletionUI({state,api,esc,changed,refreshDirectory});
 const hidden=projectId=>new Set([...deletions.hidden(projectId),...moves.hidden(projectId),...imports.hidden(projectId)]);
 // Lab books are listed by name; a lab book's folder carries its name.
 const items=projectId=>{const excluded=hidden(projectId);return cache.page(projectId).items.filter(entry=>!excluded.has(entry.labBookId)).sort((a,b)=>a.directory.localeCompare(b.directory,language(),{sensitivity:'base',numeric:true})||a.labBookId.localeCompare(b.labBookId));};
 function card(entry){const count=cache.recordCount(entry);return '<article class="panel project-notebook" data-directory-book="'+entry.labBookId+'"><p class="scope-kicker">'+esc(text('kind'))+'</p><h2><button class="text-button" data-action="filter-notebook" data-id="'+entry.labBookId+'">'+esc(entry.directory)+'</button></h2><p class="muted" data-directory-count '+(count===null?'hidden':'')+'>'+esc(countText(count))+'</p><div class="inline-actions"><button class="button" data-action="filter-notebook" data-id="'+entry.labBookId+'">'+esc(text('open'))+'</button><button class="button" data-action="edit-notebook" data-id="'+entry.labBookId+'">'+esc(text('settings'))+'</button></div></article>';}
 function paint(projectId){
  const host=document.querySelector('[data-lab-book-directory="'+projectId+'"]');if(!host)return;
  const value=cache.page(projectId),rows=items(projectId),ids=new Set(rows.map(entry=>entry.labBookId)),grid=host.querySelector('.notebook-grid'),focused=host.contains(document.activeElement)?document.activeElement:null;
  for(const node of [...grid.children])if(!ids.has(node.dataset.directoryBook))node.remove();
  rows.forEach((entry,index)=>{let node=grid.querySelector('[data-directory-book="'+entry.labBookId+'"]');if(!node){const template=document.createElement('template');template.innerHTML=card(entry);node=template.content.firstElementChild;}else{updateText(node.querySelector('h2 button'),entry.directory);const count=cache.recordCount(entry),shown=node.querySelector('[data-directory-count]');updateText(shown,countText(count));updateProperty(shown,'hidden',count===null);}placeAt(grid,node,index);});
  // Counts are read after the cards are on screen, one lab book at a time.
  queueMicrotask(()=>cache.loadCounts(projectId));
  const error=host.querySelector('[data-directory-error]');updateText(error,value.error);updateProperty(error,'hidden',!value.error);
  updateProperty(host.querySelector('[data-action="lab-book-directory-retry"]'),'hidden',!value.error);
  updateProperty(host.querySelector('[data-directory-loading]'),'hidden',!value.loading);
  updateProperty(host.querySelector('[data-directory-empty]'),'hidden',!value.loaded||!!value.total||!!value.error||value.loading);
  const more=host.querySelector('[data-action="lab-book-directory-more"]');updateProperty(more,'hidden',!value.next);updateProperty(more,'disabled',value.loading);
  if(focused?.isConnected&&document.activeElement!==focused&&!focused.disabled)focused.focus({preventScroll:true});
 }
 function entries(){return cache.entries().filter(entry=>!hidden(entry.projectId).has(entry.labBookId));}
 return {
  check:()=>cache.check(),
  deleteBook:(projectId,item)=>deletions.start(projectId,item),
  entries,owner(id){const entry=entries().find(entry=>entry.labBookId===id);return entry?{projectId:entry.projectId,labBookId:id}:null;},
  // The navigation shows each lab book's record count, read from its own catalogue once its project's list is loaded.
  navigation(book){const shown=book.projects.map(p=>p.id);queueMicrotask(()=>{cache.ensure(shown);for(const id of shown)cache.loadCounts(id);});const combined=new Map(book.notebooks.map(n=>[n.id,n]));for(const entry of entries())if(!combined.has(entry.labBookId))combined.set(entry.labBookId,{id:entry.labBookId,projectId:entry.projectId,title:entry.directory,dedicated:true,count:cache.recordCount(entry)});return {...book,notebooks:[...combined.values()].sort((a,b)=>String(a.title).localeCompare(String(b.title),language(),{sensitivity:'base',numeric:true})||a.id.localeCompare(b.id))};},
  view(projectId){const value=cache.page(projectId);queueMicrotask(()=>cache.loadCounts(projectId));return imports.view(projectId)+creations.view(projectId)+deletions.view(projectId)+moves.view(projectId)+'<div data-lab-book-directory="'+projectId+'"><div class="notebook-grid">'+items(projectId).map(card).join('')+'</div>'+
   '<p role="alert" data-directory-error '+(value.error?'':'hidden')+'>'+esc(value.error)+'</p><button class="button" data-action="lab-book-directory-retry" data-project="'+projectId+'" '+(value.error?'':'hidden')+'>'+esc(text('retry'))+'</button><p role="status" data-directory-loading '+(value.loading?'':'hidden')+'>'+esc(text('loading'))+'</p><p class="muted" data-directory-empty '+(value.loaded&&!value.total&&!value.error&&!value.loading?'':'hidden')+'>'+esc(text('empty'))+'</p>'+
   '<button class="button" data-action="lab-book-directory-more" data-project="'+projectId+'" '+(value.loading?'disabled ':'')+(value.next?'':'hidden')+'>'+esc(text('more'))+'</button></div>';},
  submit:async form=>await imports.submit(form)||creations.submit(form),
  bind(){imports.bind();creations.bind();deletions.bind();moves.bind();void cache.bind();},
  refresh:refreshDirectory,activity:snapshot=>cache.activity(snapshot),
  async action(node){if(await imports.action(node)||await moves.action(node)||await creations.action(node)||await deletions.action(node))return true;if(!node.dataset.action?.startsWith('lab-book-directory-'))return false;await (node.dataset.action==='lab-book-directory-more'?cache.more(node.dataset.project):refreshDirectory(node.dataset.project));return true;}
 };
}
