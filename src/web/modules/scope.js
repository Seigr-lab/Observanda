import {locationName} from '../workspace-structure.js';
import {modelMessages} from '../model-messages.js';
import messages from '../locales/en/moduleEditors.json' with {type:'json'};
// Shared by server projections, dashboard providers and every scoped editor.
export function ownerOf(entity,entities){
 const get=id=>entities instanceof Map?entities.get(id):entities.find(e=>e.id===id);
 if(Object.hasOwn(entity.data,'projectId'))return entity.data.projectId;
 if(entity.data.calendarId)return ownerOf(get(entity.data.calendarId)??{data:{}},entities);
 if(entity.data.resourceId)return ownerOf(get(entity.data.resourceId)??{data:{}},entities);
 return null;
}
export const inScope=(owner,scope=null)=>!scope||scope===owner;
export function scopedItems(entities,scope=null){
 if(!scope)return entities;
 const index=new Map(entities.map(e=>[e.id,e]));
 return entities.filter(e=>ownerOf(e,index)===scope);
}
export function ownerDescriptor(book,id){
 const name=id?locationName(book,id):book.title;
 return {kind:id?(name?'location':'removed'):'workspace',name:name??''};
}
export function ownerLabel(book,id){
 const owner=ownerDescriptor(book,id),text=modelMessages('moduleEditors',messages);
 return owner.kind==='workspace'?text('workspaceName',{name:owner.name}):owner.kind==='removed'?text('removedLocation'):owner.name;
}
export function scopePath(projectId,path=''){return 'scope/'+(projectId||'workspace')+'/'+path;}
export function parseScope(path=''){
 const parts=path.split('/');
 return parts[0]==='scope'?{projectId:parts[1]==='workspace'?null:parts[1],path:parts.slice(2).join('/')}:{projectId:null,path};
}
export function normalizeScopePath(path='',fallback=''){const parsed=parseScope(path);return scopePath(parsed.projectId,parsed.path||fallback);}
