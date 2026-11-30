import {moduleReferenceClient} from './modules/reference-client.js';
import {language as appLanguage} from './i18n/index.js';

// A project that cannot be opened now is left out of the choices.
const unopened=new Set(['ACCESS_LOCKED','ACCESS_DENIED','DEVICE_UNKNOWN','AUTH','NOT_FOUND','PROJECT_DELETED','PROJECT_MOVED']);
const ordered=items=>items.sort((a,b)=>a.label.localeCompare(b.label,appLanguage())||a.namespaceId.localeCompare(b.namespaceId));
// The workspace holds no records: its pages choose among the projects and lab books the person can open, read from the
// project directories without opening any record. A lab book is labelled "Lab book / Project" and named by its own
// store (`namespaceId`), which keeps its identity when it moves.
export function labBookChoices({state,api,identity='collaboration'}){
 // The directories are read whichever page asks (a module page or the Organizations page).
 const references=moduleReferenceClient({state,api,identity:()=>identity,active:()=>true});
 const all=async(projectId,kind)=>{const items=[];let offset=0,revision=null,total=1;while(offset<total&&items.length<500){const page=await references.owners({projectId,offset,limit:50,revision});revision=page.revision;total=page.total;offset+=page.items.length;items.push(...page.items.filter(item=>item.kind===kind));if(!page.items.length)break;}return items;};
 const label=item=>[item.label,...item.ancestors].join(' / ');
 return {
  async projects(){return ordered((await all(null,'project')).map(p=>({projectId:p.projectId,namespaceId:p.workspaceId,label:label(p)})));},
  async labBooks(){
   const books=[];for(const project of await all(null,'project')){try{books.push(...await all(project.projectId,'lab-book'));}catch(e){if(!unopened.has(e.code))throw e;}}
   return ordered(books.map(b=>({labBookId:b.labBookId,namespaceId:b.workspaceId,projectId:b.projectId??null,label:label(b)})));
  }
 };
}
