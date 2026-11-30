import {researchOwner} from '../project-context.js';
import {calendarCollectionQuery} from './calendar-collection.js';
import {moduleCollectionQuery,validModuleCollectionItem} from './dashboard-collection.js';
import {m,statusLabel} from './editor-presentation.js';
import {scopePath} from './scope.js';
import {moduleErrorMessage} from './module-validation-presentation.js';
import {calendarSourceName} from './calendar-presentation.js';
import {language} from '../i18n/index.js';
// "Include projects" on the workspace planning page: the workspace keeps its own items, and
// the items of every project the person can open are read page by page through the combined
// collections that dashboards use. Each item opens in its own project; locked ones are named.
// The choice is a view option of this planning page, kept while the page stays open.
const scope={scopeMode:'all',includeWorkspace:false,notebookMode:'all'},types=new Set(['task','booking','calendar','event']);
const token=value=>value===null||typeof value==='string'&&value.length>0&&value.length<=4096;
export function planningProjects({state,api,esc,render}){
 let include=false,request=0,controller=null,loadedKey=null,loadingKey=null,value=null,error='',cursor=null,shownScope=null;
 const shown=()=>include&&!researchOwner(state);
 const context=()=>({book:state.book,outline:true,projectOwner:null,panelConfig:null,recordLimit:25,recordKey:null,recordCursor:cursor});
 async function read(kind,params,signal){
  if(kind==='schedule')return calendarCollectionQuery(api,context(),scope,params,{partial:true},signal);
  const result=await moduleCollectionQuery(api,context(),'planning',kind,{...scope,search:params.search,status:params.status},{partial:true},signal);
  if(result?.workspaceId!==state.book.id||!Array.isArray(result.items)||result.items.length>25||!result.items.every(item=>validModuleCollectionItem(item)&&typeof item.title==='string'&&item.data&&item.action?.name==='module-open-owned')||!Number.isSafeInteger(result.offset)||result.offset<0||!Number.isSafeInteger(result.total)||result.total<result.offset+result.items.length||![result.cursor,result.nextCursor,result.previousCursor].every(token))throw Error(m('projectItemsInvalid'));
  return result;
 }
 async function load(kind,params,key){
  controller?.abort();controller=new AbortController();const mine=++request;loadingKey=key;
  try{const result=await read(kind,params,controller.signal);if(mine!==request)return;value={kind,rows:kind==='schedule'?result.events:result.items,...result};error='';}
  catch(e){if(mine!==request||e.name==='AbortError')return;value=null;error=moduleErrorMessage(e)??String(e.message??e);}
  finally{if(mine===request){loadedKey=key;loadingKey=null;controller=null;render();}}
 }
 const button=(label,attrs)=>`<button type="button" class="button" ${attrs}>${esc(label)}</button>`;
 const open=(owner,path,title)=>button(m('openInProject'),`data-action="module-open-owned" data-workspace-id="${esc(owner.workspaceId)}" data-project-id="${esc(owner.projectId??'')}" data-lab-book-id="${esc(owner.labBookId??'')}" data-module-id="planning" data-module-path="${esc(path)}" aria-label="${esc(m('openInProject')+': '+title)}"`);
 const when=(value,allDay=false)=>allDay?value:new Date(value).toLocaleString(language());
 function row(item){
  if(value.kind==='schedule'){
   const owner=[item.owner.projectTitle,item.owner.notebookTitle].filter(Boolean).join(' / ');
   return `<article class="module-item"><p class="operation-owner">${esc(owner)}</p><h3>${esc(item.title)}</h3><p>${esc(when(item.startsAt,item.allDay))} · ${esc(calendarSourceName(item.source))}</p><div class="module-item-actions">${open(item.owner,scopePath(item.projectId??null,item.readOnly?'agenda':item.type+'/'+item.id),item.title)}</div></article>`;
  }
  const d=item.data,facts=[d.status?statusLabel(d.status):'',d.dueOn??'',d.startsAt?when(d.startsAt):''].filter(Boolean).join(' · ');
  return `<article class="module-item"><p class="operation-owner">${esc(d.owner??'')}</p><h3>${esc(item.title)}</h3>${facts?`<p>${esc(facts)}</p>`:''}<div class="module-item-actions">${open(item.owner,item.action.data.modulePath,item.title)}</div></article>`;
 }
 function locked(){
  const names=[...new Set((value.unavailable??[]).map(owner=>owner.projectTitle).filter(Boolean))],more=(value.unavailableTotal??0)-(value.unavailable??[]).length;
  return names.length||more>0?`<p class="muted" role="status">${esc(m('projectsUnavailable',{names:[...names,...(more>0?[m('moreUnavailable',{count:more})]:[])].join(', ')}))}</p>`:'';
 }
 return {
  // The choice shows on the workspace page only; a project's own page already shows its items.
  control:()=>researchOwner(state)?'':`<div class="operations-scope"><label class="checkbox"><input type="checkbox" data-planning-projects ${include?'checked':''}>${esc(m('includeProjects'))}</label></div>`,
  // `kind` is a list type or 'schedule'; `params` its filters (search and status) or date range.
  section(kind,params){
   if(!shown()||kind!=='schedule'&&!types.has(kind))return '';
   const current=JSON.stringify([state.storage?.contextId,state.book.id,kind,params]);if(current!==shownScope){shownScope=current;cursor=null;}
   const key=JSON.stringify([current,cursor]);
   if(loadedKey!==key&&loadingKey!==key)queueMicrotask(()=>{if(shown()&&loadedKey!==key&&loadingKey!==key&&shownScope===current)void load(kind,params,key);});
   const ready=loadedKey===key&&!loadingKey,rows=ready&&value?value.rows:[];
   const body=!ready?`<p role="status">${esc(m('projectItemsLoading'))}</p>`:error?`<p class="module-error" role="alert">${esc(error)}</p>`:`${locked()}${rows.length?`<div class="module-collection">${rows.map(row).join('')}</div><nav class="module-actions" aria-label="${esc(m('projectItemsHeading'))}"><span role="status">${esc(m('projectItemsRange',{first:value.offset+1,last:value.offset+rows.length,total:value.total}))}</span>${button(m('previousProjectItems'),`data-action="module-command" data-command="planning-projects-previous" ${value.previousCursor?'':'disabled'}`)}${button(m('nextProjectItems'),`data-action="module-command" data-command="planning-projects-next" ${value.nextCursor?'':'disabled'}`)}</nav>`:`<p>${esc(m('projectItemsEmpty'))}</p>`}`;
   return `<section class="module-block planning-projects" aria-label="${esc(m('projectItemsHeading'))}" aria-busy="${!ready}"><h2>${esc(m('projectItemsHeading'))}</h2>${body}</section>`;
  },
  input(el){if(!el.hasAttribute('data-planning-projects'))return false;include=el.checked;cursor=null;loadedKey=null;render();return true;},
  action(name){
   if(!['planning-projects-next','planning-projects-previous'].includes(name))return false;
   const next=value?.[name.endsWith('next')?'nextCursor':'previousCursor'];if(next&&!loadingKey){cursor=next;render();}return true;
  },
  stop(){controller?.abort();request++;loadingKey=null;}
 };
}
