// An outline is marked read-only metadata; it never becomes a record draft.
import {researchId} from './research-reference.js';
import {revisionId} from './revision-model.js';
import {t} from './i18n/index.js';
const invalid=()=>{throw {code:'WORKSPACE_READ_INVALID',message:t('workspaceRead','invalid')};};
export function validateWorkspaceOutline(result,{workspaceId=result?.book?.id}={}){
 const {book,etag,notebookCounts:counts,total,recordRevisions}=result??{};
 if(result?.outline!==true||result.recordScope||result.recordPatch||!researchId(book?.id)||book.id!==workspaceId||!revisionId(etag)||!Array.isArray(book.entries)||book.entries.length||
  !Number.isSafeInteger(total)||total<0||!recordRevisions||typeof recordRevisions!=='object'||Array.isArray(recordRevisions)||Object.keys(recordRevisions).length||
  !counts||typeof counts!=='object'||Array.isArray(counts)||!Array.isArray(book.notebooks)||book.notebooks.some(n=>!researchId(n?.id)))invalid();
 const names=book.notebooks.map(n=>n.id);
 if(new Set(names).size!==names.length||Object.keys(counts).length!==names.length||names.some(id=>!Object.hasOwn(counts,id)||!Number.isSafeInteger(counts[id])||counts[id]<0)||
  Object.values(counts).reduce((sum,n)=>sum+n,0)!==total)invalid();
 return result;
}
// A workspace opens as its outline: metadata, version and lab book counts, never its records.
export function workspaceReader(request){
 return {
  async read({signal,requireOutline=false}={}){
   signal?.throwIfAborted();
   const first=await request('/api/workspace/read/start',{}, {signal});
   signal?.throwIfAborted();
   if(!first||typeof first!=='object'||Array.isArray(first))invalid();
   if(Object.hasOwn(first,'book')){if(requireOutline)invalid();return first;}
   if(!researchId(first.metadata?.id)||!Array.isArray(first.metadata.entries)||first.metadata.entries.length||!revisionId(first.etag))invalid();
   return validateWorkspaceOutline({outline:true,book:first.metadata,etag:first.etag,recordRevisions:{},notebookCounts:first.notebookCounts,total:first.total});
  }
 };
}
