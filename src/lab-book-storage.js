import {Workspace} from './storage.js';
import {ResearchCatalogue} from './research-catalogue.js';
import {assertLabBookCatalogueOwner} from './lab-book-catalogue-owner.js';
import {requireStorageName} from './storage-names.js';
import {AppError} from './errors.js';
import {serialize} from './storage-format.js';

function assertMetadata(metadata,labBookId,code='INVALID'){
 const project=metadata?.projects?.[0],book=metadata?.notebooks?.[0];
 if(!project||!book||!Array.isArray(metadata?.projects)||metadata.projects.length!==1||project.parentId!=null||!Array.isArray(metadata.notebooks)||metadata.notebooks.length!==1||book.id!==labBookId||book.projectId!==project.id)throw new AppError(code);
}
class LabBookResearchCatalogue extends ResearchCatalogue{
 assertMetadata(metadata,code){assertMetadata(metadata,this.workspace.labBookId,code);}
 assertCurrentMetadata(metadata){this.assertMetadata(metadata);requireStorageName(this.workspace.root,metadata.title);requireStorageName(this.workspace.root,metadata.notebooks[0].title);}
 async snapshot(id){
  const value=await super.snapshot(id);this.assertMetadata(value.metadata,'CATALOGUE_DAMAGED');
  // Opened through its project, a lab book reports that project's current entry, not its stored copy.
  const current=this.workspace.project;if(!current||serialize(value.metadata.projects[0])===serialize(current))return value;
  if(current.id!==value.metadata.projects[0].id)throw new AppError('CATALOGUE_DAMAGED');
  return {...value,metadata:{...value.metadata,projects:[structuredClone(current)]}};
 }
 put(book,options){this.assertCurrentMetadata(book);return super.put(book,options);}
 validateMetadata(current,metadata,options){this.assertMetadata(metadata);return super.validateMetadata(current,metadata,options);}
 commitChanges(currentId,current,metadata,modified,options){this.assertCurrentMetadata(metadata);return super.commitChanges(currentId,current,metadata,modified,options);}
 finishRecordChanges(currentId,current,metadata,before,after,options){this.assertCurrentMetadata(metadata);return super.finishRecordChanges(currentId,current,metadata,before,after,options);}
}
export class LabBookStorage extends Workspace{
 constructor(root,labBookId,vault,{project=null}={}){super(root,vault);assertLabBookCatalogueOwner(null,labBookId);this.labBookId=labBookId;this.project=project;}
 catalogueStore(db,options){return new LabBookResearchCatalogue(this,db,options);}
 openCatalogue(options={}){
  if(options.projectId!==undefined||options.labBookId!==undefined&&options.labBookId!==this.labBookId)throw new AppError('DATABASE_LOCATION');
  return super.openCatalogue({...options,labBookId:this.labBookId});
 }
 initializeResearch(book,metadata,populate){assertMetadata(book,this.labBookId);requireStorageName(this.root,book.notebooks[0].title);return super.initializeResearch(book,metadata,populate);}
}
