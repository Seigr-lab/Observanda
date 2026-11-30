import {AppError} from './errors.js';
import {WORKSPACE_EDIT_FIELDS} from './web/workspace-edits.js';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const revision=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

// Wire contract for saving workspace details. Validation does not authorize a save.
export function validateWorkspaceEditCommand(command){
 if(!exact(command,['workspaceId','baseEtag','metadata'])||!uuid(command.workspaceId)||!revision(command.baseEtag)||
  !object(command.metadata)||Object.keys(command.metadata).some(k=>!WORKSPACE_EDIT_FIELDS.includes(k)))throw new AppError('INVALID');
}
