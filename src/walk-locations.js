// A walk over a workspace (linked records, dashboard cards, record lists)
// checks access many times, and each check locates a project in the workspace
// directory. During the walk a project's location is read once and reused;
// access files are still read at every check. The walk ends by
// locating every project again and comparing the directory's revision, so a
// move or rename during the walk still refuses the result.
import {AsyncLocalStorage} from 'node:async_hooks';
const scope=new AsyncLocalStorage();
const same=(a,b)=>a.workspace.root===b.workspace.root&&a.workspaceId===b.workspaceId&&a.workspace.vault===b.workspace.vault;
// A registry that locates each project once.
export function locatedOnce(registry){
 const view=Object.create(registry),located=new Map();
 view.locate=projectId=>{
  if(!located.has(projectId)){const pending=registry.locate(projectId);located.set(projectId,pending);pending.catch(()=>located.delete(projectId));}
  return located.get(projectId).then(value=>structuredClone(value));
 };
 return view;
}
export const withWalkLocations=(view,operation)=>scope.run(view,operation);
// The registry an access check uses: the walk's own view of the same workspace, otherwise the registry itself.
export function checkedRegistry(registry){const view=scope.getStore();return view&&same(view,registry)?view:registry;}
