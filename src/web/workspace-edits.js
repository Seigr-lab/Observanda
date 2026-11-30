// The workspace details dialog submits only changed presentation metadata. Records, projects,
// lab books and their configuration keep their dedicated commands.
export const WORKSPACE_EDIT_FIELDS=['title','description','identity','appearance','themes','activeThemeId'];
import {sameValue as equal} from './workspace-snapshot.js';
export function workspaceSaveRequest(before,after){
 if(!before||before.id!==after.id)return null;
 const metadata={};
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  if(equal(before[key],after[key]))continue;
  if(!WORKSPACE_EDIT_FIELDS.includes(key)||after[key]===undefined)return null;
  metadata[key]=after[key];
 }
 return {workspaceId:after.id,metadata};
}
