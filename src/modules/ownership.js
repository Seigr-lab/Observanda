import {exact,uuid,requireValue} from './validation.js';
export function ownedShape(data,keys){
 return exact(data,Object.hasOwn(data,'projectId')?[...keys,'projectId']:keys)&&(data.projectId==null||uuid(data.projectId));
}
export function checkOwner(tx,data){
 requireValue(data.projectId==null||tx.book.projects.some(p=>p.id===data.projectId),'Choose an existing owner location','MODULE_REFERENCE');
}
// Whether a command may place stock or items at this project: a project of the
// store's own book or, in the workspace inventory, any project of the workspace.
export const inventoryPlace=(tx,id)=>tx.book.projects.some(project=>project.id===id)||Boolean(tx.inventoryPlaces?.some(place=>place.id===id));
