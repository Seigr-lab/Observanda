// The workspace inventory holds the stock of every project in the workspace.
// Its places are the workspace's projects, read from the project registry
// before any module transaction starts. A project or lab book inventory keeps
// the projects of its own book, so it reads nothing here.
import {ProjectRegistry} from './project-registry.js';
import {researchId} from './web/research-reference.js';

const place=entry=>({id:entry.projectId,title:entry.summary?.title??'',parentId:entry.parentId??null});
// Every active project, or with ids only those of them still in the workspace: a command
// looks up just the places it names. An empty list still marks the workspace inventory.
export async function workspaceInventoryPlaces(storage,{ids=null}={}){
 if(storage.projectId||storage.labBookId)return null;
 if(ids&&!ids.length)return [];
 const {metadata}=await storage.outline(),registry=new ProjectRegistry(storage,metadata.id);
 if(ids)return (await registry.inspect(view=>Promise.all(ids.map(id=>view.get(id))))).filter(row=>row?.state==='active').map(row=>place(row.entry));
 return (await registry.read()).value.projects.map(place);
}

// The places a module command names, wherever they sit in its payload.
const placeKeys=new Set(['projectId','fromProjectId','toProjectId','placementId','sourceProjectId']);
export function commandPlaceIds(payload){
 const ids=new Set(),visit=value=>{
  if(Array.isArray(value)){for(const item of value)visit(item);return;}
  if(!value||typeof value!=='object')return;
  for(const [key,item] of Object.entries(value)){if(placeKeys.has(key)&&researchId(item))ids.add(item);else visit(item);}
 };
 visit(payload);return [...ids];
}

// The book a reader names locations from: its own projects and, in the
// workspace inventory, the workspace's projects. Nothing is stored this way.
export function withInventoryPlaces(book,places){
 if(!places)return book;
 const own=new Set(book.projects.map(project=>project.id));
 return {...book,projects:[...book.projects,...places.filter(place=>!own.has(place.id)).map(({id,title,parentId})=>({id,title,description:'',share:false,logoId:null,parentId}))]};
}
