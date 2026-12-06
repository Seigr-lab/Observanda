// A list of records as a reader sees it: a numbered list of the listed records, each linked to its
// record with its type and length, then the count and total length. Titles come from the listed
// records themselves, read in bounded pages once per page shown and kept until the page changes.
import {researchReference} from './research-reference.js';
import {templateText} from './custom-field-presentation.js';
import {durationSeconds,durationText} from './custom-field-formats.js';
import {t} from './i18n/index.js';
const text=(key,args)=>t('recordValues',key,args);
const PAGE=50;
const key=item=>item.workspaceId+'/'+item.id;

// The count of a list and, when its records have lengths, their total.
export function recordListSummary(entries){
 const seconds=entries.map(entry=>entry?.duration?durationSeconds(entry.duration):null),total=seconds.every(value=>value!==null)&&seconds.length?seconds.reduce((sum,value)=>sum+value,0):null;
 return {count:entries.length,total:total===null?null:durationText(total)};
}
export function recordListSummaryText(entries){
 const {count,total}=recordListSummary(entries);
 return [count===1?text('listCountOne'):text('listCount',{count}),...(total?[text('listTotal',{total})]:[])].join(' · ');
}
export function recordListEntryLabel(entry){
 if(!entry)return text('listLoading');
 if(entry.state==='missing')return text('listMissing');
 if(entry.state==='elsewhere')return text('listElsewhere');
 return entry.title;
}

export function recordListEntries({api,workspaceId,onLoaded}){
 const entries=new Map(),waiting=new Map();let scheduled=false,epoch=0;
 async function load(current){
  scheduled=false;const items=[...waiting.values()];waiting.clear();
  for(let start=0;start<items.length;start+=PAGE){
   const chunk=items.slice(start,start+PAGE);
   try{const page=await api('/api/research/records/lists/entries',{workspaceId:workspaceId(),items:chunk},{adopt:false});if(current!==epoch)return;for(const entry of page.entries)entries.set(key(chunk.find(item=>item.id===entry.id)),entry);}
   catch{if(current!==epoch)return;for(const item of chunk)entries.set(key(item),null);}
  }
  if(current===epoch)onLoaded();
 }
 return {
  // An entry once read; undefined while it is being read, null when it could not be read.
  get(item){
   const id=key(item);if(entries.has(id))return entries.get(id);
   if(!waiting.has(id)){waiting.set(id,item);if(!scheduled){scheduled=true;const current=epoch;queueMicrotask(()=>void load(current));}}
   return undefined;
  },
  clear(){epoch++;entries.clear();waiting.clear();scheduled=false;}
 };
}

export function recordListReadingView(items,esc,entry){
 const list=Array.isArray(items)?items:[];if(!list.length)return '';
 const known=list.map(item=>entry(item));
 return '<ol class="record-list-reading">'+list.map((item,index)=>{
  const value=known[index],title=value===undefined?'…':value===null?researchReference(item):recordListEntryLabel(value),details=value?.state==='present'?[value.typeLabel?templateText(value.typeLabel):'',value.duration??''].filter(Boolean).join(' · '):'';
  return '<li><a href="'+esc(researchReference(item))+'">'+esc(title)+'</a>'+(details?'<small class="muted"> — '+esc(details)+'</small>':'')+'</li>';
 }).join('')+'</ol><p class="muted record-list-total">'+esc(recordListSummaryText(known))+'</p>';
}
