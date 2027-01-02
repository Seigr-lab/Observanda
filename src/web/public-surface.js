// A published 3D figure shows its picture. Its button puts the 3D view in the picture's
// place, and the same button brings the picture back. The values are on the page itself,
// so nothing is requested. Without this script, or without 3D drawing, the picture stays.
import {mountSurfaceViewer} from './surface-viewer.js';
import {publicSurfaceWords} from './public-surface-messages.js';

const complete=figure=>!!figure&&typeof figure.title==='string'&&!!figure.view&&Array.isArray(figure.surfaces)&&figure.surfaces.length>0;
export function enhancePublicSurfaces(doc){
 for(const host of doc.querySelectorAll('[data-public-surface="1"]')){
  const button=host.querySelector('button'),still=host.previousElementSibling;
  if(!button||!still||host.dataset.publicSurfaceReady!==undefined)continue;
  host.dataset.publicSurfaceReady='';host.hidden=false;
  const {language,translate}=publicSurfaceWords(host.closest('[lang]')?.lang);let viewer=null,stage=null;
  button.textContent=translate('publicOpen');
  const close=()=>{
   viewer?.dispose();stage?.remove();viewer=stage=null;still.hidden=false;
   button.textContent=translate('publicOpen');button.setAttribute('aria-expanded','false');
  };
  const unavailable=()=>{
   close();button.remove();const note=doc.createElement('p');
   note.className='public-surface-note';note.setAttribute('role','status');note.textContent=translate('unavailable');host.append(note);
  };
  button.addEventListener('click',()=>{
   if(stage){close();return;}
   let failed=false;
   try{
    const figure=JSON.parse(host.dataset.publicSurfaceFigure);if(!complete(figure))throw new TypeError('Unreadable 3D figure');
    stage=doc.createElement('div');host.append(stage);still.hidden=true;
    viewer=mountSurfaceViewer(stage,{figure,translate,language,onUnavailable:()=>{failed=true;if(viewer)unavailable();}});
   }catch{failed=true;}
   if(failed){if(button.isConnected)unavailable();return;}
   button.textContent=translate('publicClose');button.setAttribute('aria-expanded','true');
  });
 }
}
