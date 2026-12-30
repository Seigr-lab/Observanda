import '../i18n/catalogues/inventoryData.js';
import {researchId} from '../research-reference.js';
import {t} from '../i18n/index.js';
const tr=key=>t('inventoryData',key);
const validPlace=place=>place&&typeof place==='object'&&researchId(place.id)&&typeof place.title==='string'&&(place.parentId===null||researchId(place.parentId));
// The workspace inventory keeps the stock of every project in the workspace. Its
// locations are the workspace's projects, which the server reads from the
// project registry; a project or lab book inventory uses its own book's projects.
export function inventoryPlacesClient(c){
 const {api,state}=c.services;let key=null,places=null,error=null,controller=null;
 const workspace=()=>!state.projectOwner;
 const active=()=>state.page==='module'&&state.moduleId==='resources'&&workspace()&&!state.access?.locked&&!state.storageUnavailable;
 const identity=()=>JSON.stringify([state.storage?.contextId,state.book?.id]);
 async function load(){
  controller?.abort();const request=new AbortController(),workspaceId=state.book.id;controller=request;error=null;
  try{
   const reply=await api('/api/modules/inventory/places',{workspaceId},{adopt:false,signal:request.signal});
   if(controller!==request)return;
   if(reply?.workspaceId!==workspaceId||reply.workspace!==true||!Array.isArray(reply.places)||!reply.places.every(validPlace)||new Set(reply.places.map(place=>place.id)).size!==reply.places.length)throw Error(tr('invalid'));
   places=reply.places;
  }catch(e){if(controller===request&&e.name!=='AbortError')error=e;}
  finally{if(controller===request){controller=null;if(active())c.draw();}}
 }
 // Every project of the workspace is a location of its inventory.
 function book(){
  if(!workspace()||!places)return state.book;
  const own=new Set(state.book.projects.map(project=>project.id));
  return {...state.book,projects:[...state.book.projects,...places.filter(place=>!own.has(place.id)).map(({id,title,parentId})=>({id,title,description:'',share:false,logoId:null,parentId,tools:['resources']}))]};
 }
 function status(){
  if(!workspace())return '';
  if(error)return `<p role="alert">${c.esc(tr('placesFailed'))}</p>${c.button(tr('retryPlaces'),'inventory-places-retry')}`;
  return places?'':`<p role="status">${c.esc(tr('loadingPlaces'))}</p>`;
 }
 function bind(){if(!active())return;const next=identity();if(next!==key){key=next;places=null;error=null;void load();}}
 function stop(){controller?.abort();controller=null;key=null;places=null;error=null;}
 return {book,status,bind,stop,retry(){key=null;bind();}};
}
