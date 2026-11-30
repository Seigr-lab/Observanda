import {AppError} from './errors.js';
import {validateWorkspaceEditCommand} from './workspace-edit-command.js';

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Workspace details edits retain an exact base. Records, projects and lab books keep their own commands;
// website choices belong to each website.
export class WorkspaceEdits{
 constructor(workspace){this.workspace=workspace;}
 async save(command){
  const response=command?.response;
  if(response!==undefined){if(response!=='outline')throw new AppError('INVALID');const {response:_,...rest}=command;command=rest;}
  validateWorkspaceEditCommand(command);
  // Outline validates the workspace descriptor/access before entering storage.
  const outline=await this.workspace.outline();
  if(outline.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
  if(outline.etag!==command.baseEtag)throw new AppError('CONFLICT');
  return this.workspace.withLock(()=>this.workspace.catalogue(store=>this.apply(store,command,{response})));
 }
 async apply(store,command,{response}={}){
  const head=await store.head(),current=await store.snapshot(head);
  if(current.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
  if(head!==command.baseEtag)throw new AppError('CONFLICT');
  const metadata={...structuredClone(current.metadata),...structuredClone(command.metadata)};
  await store.validateMetadata(current,metadata);
  if(!equal(metadata,current.metadata))await store.commitChanges(head,current,metadata,[],{now:new Date().toISOString()});
  return response==='outline'?store.recordOutline():store.changeResponse(head,[]);
 }
}
