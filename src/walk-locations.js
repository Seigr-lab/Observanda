// A walk over a workspace (linked records, dashboard cards, record lists)
// checks access many times, and each check locates a project in the workspace
// directory. During the walk a project's location is read once and reused;
// access files are still read at every check. The walk ends by
// locating every project again and comparing the directory's revision, so a
// move or rename during the walk still refuses the result.
//
// The same checks look at the same few marker and access files over and over
// (the lab book, its project, the workspace and the folder above it), and on a
// network drive each look is a round trip. While a walk collects, such a file's
// state is reused for a quarter of a second. The closing stage is a scope of its
// own and starts with nothing remembered, so every owner is checked against the
// files as they are then, before any result leaves the service.
import path from 'node:path';
import {AsyncLocalStorage} from 'node:async_hooks';
import {DELETE_MARKER,MOVE_SOURCE,RENAME_MARKER} from './storage-lifecycle-markers.js';
export const WALK_FILE_STATE_MS=250;
// Only these are reused; a file a walk writes itself is always looked at anew.
const fenceFiles=new Set([DELETE_MARKER,MOVE_SOURCE,RENAME_MARKER,'.observanda/access.json','.observanda/research.observanda'].map(name=>path.basename(name)));
const reusable=file=>path.basename(file)==='.observanda'||fenceFiles.has(path.basename(file))&&path.basename(path.dirname(file))==='.observanda';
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
export async function withWalkLocations(view,operation){
 const walk={view,states:new Map(),open:true};
 // Work that outlives the walk (an idle timer, a database still starting) reads for itself.
 try{return await scope.run(walk,operation);}finally{walk.open=false;walk.states.clear();}
}
// The state of one file: inside a walk a fence's recent answer, otherwise a new read.
export function walkFileState(file,read,now=performance.now){
 const walk=scope.getStore();if(!walk?.open||!reusable(file))return read(file);
 const known=walk.states.get(file),at=now.call(performance);if(known&&at-known.at<WALK_FILE_STATE_MS)return known.state;
 const state=read(file),entry={at,state};walk.states.set(file,entry);
 // A missing marker is an answer; any other failure is not remembered.
 state.catch(error=>{if(error.code!=='ENOENT'&&walk.states.get(file)===entry)walk.states.delete(file);});
 return state;
}
// The registry an access check uses: the walk's own view of the same workspace, otherwise the registry itself.
export function checkedRegistry(registry){const view=scope.getStore()?.view;return view&&same(view,registry)?view:registry;}
