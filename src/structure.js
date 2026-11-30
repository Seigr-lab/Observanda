import {privatePublicationFlags} from './web/record-publication-privacy.js';
import { upgradeNotebook, validateNotebook } from './model.js';
import {deleteLabBook} from './lab-books.js';
import {selectToolProjects} from './web/project-tools.js';
import { AppError } from './errors.js';

const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));

const validateResult=result=>({...result,book:validateNotebook(result.book)});

// Structural edits are isolated from record editing and guarded by the workspace etag.
// These transformations operate on a private draft. The indexed command adapter
// validates and persists the result atomically.
export function saveStructure(source,change){return validateResult(applyStructure(upgradeNotebook(source),change));}
function applyStructure(book,change){
 if(!exact(change,['kind','value'])||!['project','notebook','project-tools','delete-notebook'].includes(change.kind)||!change.value||typeof change.value!=='object'||Array.isArray(change.value))throw new AppError('INVALID');
 if(change.kind==='delete-notebook')return {book:deleteLabBook(book,change.value)};
 if(change.kind==='project-tools'){
  if(!exact(change.value,['moduleId','projectIds']))throw new AppError('INVALID');
  try{selectToolProjects(book,change.value.moduleId,change.value.projectIds);}catch{throw new AppError('INVALID');}
  return {book};
 }
 const collection=change.kind==='project'?book.projects:book.notebooks;
 const value=structuredClone(change.value),index=collection.findIndex(e=>e.id===value.id);
 const previous=collection[index];
 if(change.kind==='project'&&previous?.parentId!==value.parentId)value.share=false;
 if(change.kind==='notebook'&&previous&&previous.projectId!==value.projectId){
  Object.assign(value,privatePublicationFlags(value));
  for(const record of book.entries.filter(e=>e.notebookId===value.id))Object.assign(record,privatePublicationFlags(record));
 }
 if(index<0)collection.push(value);else collection[index]=value;
 return {book};
}

// Partial drafts contain every affected record and complete workspace metadata;
// unrelated bodies stay in the catalogue. Callers must validate before commit.
export function transformStructure(source,kind,change){
 const book=structuredClone(source);
 if(kind!=='structure')throw new AppError('INVALID');
 return applyStructure(book,change);
}
