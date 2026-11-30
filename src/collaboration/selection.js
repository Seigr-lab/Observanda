import {hasSharedConfigurations} from './configuration-transfer.js';
import {createNotebook,validateNotebook,validateCatalogueMetadata} from '../model.js';
import {exact,uuid,instant,unique} from '../modules/validation.js';
import {exchangeContact} from './exchange-identity.js';
import {AppError} from '../errors.js';
import {isConfigurationReference} from '../web/configuration-reference.js';
import {refuseNewerFormat} from '../stored-format.js';

// A shared copy carries research structure, never the owner's website,
// integration settings, organization authority, stock or workspace keys.
export function selectedMetadata(source,notebookIds){
 const book=createNotebook(source.title),selected=new Set(notebookIds);
 book.id=source.id;book.createdAt=source.createdAt;book.updatedAt=source.updatedAt;
 book.notebooks=structuredClone(source.notebooks.filter(n=>selected.has(n.id)));
 const projectIds=new Set(book.notebooks.map(n=>n.projectId));
 book.projects=source.projects.filter(p=>projectIds.has(p.id)).map(p=>({id:p.id,title:p.title,description:'',share:false,logoId:null,...(p.parentId!==undefined?{parentId:null}:{}),...(p.kind!==undefined?{kind:p.kind}:{})}));
 return hasSharedConfigurations(book)?validateCatalogueMetadata(book):validateNotebook(book);
}
// Owners of configuration references follow the metadata that holds them: a lab book's own store, or the owner's
// workspace that a shared selection names.
export function boundConfigurations(metadata){
 const value=structuredClone(metadata);
 for(const book of value.notebooks??[])if(isConfigurationReference(book.configuration))book.configuration.owner={workspaceId:value.id,projectId:book.projectId,notebookId:book.id,slot:'configuration'};
 for(const project of value.projects??[])if(isConfigurationReference(project.labBookTemplate?.configuration))project.labBookTemplate.configuration.owner={workspaceId:value.id,projectId:project.id,notebookId:null,slot:'labBookTemplate'};
 return value;
}
// A shared selection names the owner's workspace and holds the lab books read from their own stores, in order.
export function sharedMetadata(workspace,books){
 const source={...structuredClone(workspace),projects:[],notebooks:[]};
 for(const metadata of books){for(const project of metadata.projects)if(!source.projects.some(p=>p.id===project.id))source.projects.push(project);source.notebooks.push(...metadata.notebooks);}
 return selectedMetadata(boundConfigurations(source),source.notebooks.map(n=>n.id));
}
// One shared lab book as a store holding it keeps it: the store's own identity, project and lab book title, with the
// owner's lab book settings.
export function sharedBookMetadata(current,selection,labBookId){
 const notebook=selection.metadata.notebooks.find(n=>n.id===labBookId),local=current.notebooks[0];if(!notebook||local?.id!==labBookId)throw new AppError('COLLABORATION_STRUCTURE');
 return boundConfigurations({...current,notebooks:[{...structuredClone(notebook),projectId:current.projects[0].id,title:local.title}]});
}
// Each lab book lists the package parts it uses as index ranges; the selection itself is part 0.
export function partRanges(indexes){
 const sorted=[...new Set(indexes)].sort((a,b)=>a-b),ranges=[];
 for(const index of sorted){const last=ranges.at(-1);if(last&&last[1]===index)last[1]++;else ranges.push([index,index+1]);}
 return ranges;
}
export function bookParts(selection,labBookId){
 const book=selection.books.find(b=>b.labBookId===labBookId);if(!book)throw new AppError('COLLABORATION_PACKAGE');
 return index=>book.parts.some(([start,end])=>index>=start&&index<end);
}
// The exact research other lab books of the selection link to, carried by this lab book.
const validRefs=refs=>Array.isArray(refs)&&refs.length<=100000&&refs.every(r=>exact(r,['kind','id','revision'])&&typeof r.kind==='string'&&/^[a-z][a-z-]{0,39}$/.test(r.kind)&&uuid(r.id)&&typeof r.revision==='string'&&/^[a-f0-9]{64}$/.test(r.revision));
const validRanges=ranges=>Array.isArray(ranges)&&ranges.length<=100000&&ranges.every((r,i)=>Array.isArray(r)&&r.length===2&&Number.isSafeInteger(r[0])&&Number.isSafeInteger(r[1])&&r[0]>=1&&r[0]<r[1]&&r[1]<=100000&&(!i||ranges[i-1][1]<r[0]));
export function validateSelection(value){
 const fail=()=>{throw new AppError('COLLABORATION_PACKAGE');};
 refuseNewerFormat(value?.version,3);
 if(!exact(value,['version','kind','id','baseId','edition','createdAt','grant','owner','recipient','metadata','books'])||value.version!==3||!['offer','changes'].includes(value.kind)||!uuid(value.id)||!(value.baseId===null||uuid(value.baseId))||!Number.isSafeInteger(value.edition)||value.edition<1||!instant(value.createdAt))fail();
 const g=value.grant;
 if(!exact(g,['id','generation','organizationId','principalId','role'])||!uuid(g.id)||!uuid(g.organizationId)||!uuid(g.principalId)||!Number.isSafeInteger(g.generation)||g.generation<1||!['reader','editor'].includes(g.role))fail();
 exchangeContact(value.owner);exchangeContact(value.recipient);
 if(value.kind==='offer'&&value.baseId!==null||value.kind==='changes'&&value.baseId===null)fail();
 if(hasSharedConfigurations(value.metadata))validateCatalogueMetadata(value.metadata);else validateNotebook(value.metadata);
 const books=value.books;
 if(!Array.isArray(books)||books.length!==value.metadata.notebooks.length||!books.every((b,i)=>exact(b,['labBookId','namespaceId','parts','refs'])&&b.labBookId===value.metadata.notebooks[i].id&&uuid(b.namespaceId)&&b.namespaceId!==value.metadata.id&&validRanges(b.parts)&&validRefs(b.refs))||!unique(books.map(b=>b.namespaceId)))fail();
 if(value.metadata.entries.length||!value.metadata.notebooks.length||JSON.stringify(selectedMetadata(value.metadata,value.metadata.notebooks.map(n=>n.id)))!==JSON.stringify({...value.metadata,revision:0})){
  // Compare only the intentional projection. Generated default timestamps are
  // replaced by source timestamps in selectedMetadata.
  fail();
 }
 return value;
}
