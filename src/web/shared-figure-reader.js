import {retainedFigureReader} from './retained-figure-reader.js';
import {isSurfaceFigure} from './retained-figure-model.js';
import {surfaceFigureSlots} from './surface-figure-reading.js';
import {t} from './i18n/index.js';
const tr=key=>t('retainedFigureReader',key);

// The surrounding reader captures its exact record/packet selector. Only a
// figure ID from that displayed snapshot enters subsequent read operations.
export function sharedFigureControls(esc){return figure=>isSurfaceFigure(figure)?'<div data-shared-surface="'+esc(figure.id)+'" data-figure-title="'+esc(figure.title)+'"></div>':'<button type="button" class="button" data-shared-figure="'+esc(figure.id)+'">'+esc(tr('open'))+'</button><section data-shared-figure-view="'+esc(figure.id)+'" hidden></section>';}
export function mountSharedFigures(root,{selector,request,downloadURL}){
 const readers=new Map();let disposed=false;
 const click=event=>{
  const button=event.target.closest('[data-shared-figure]');if(disposed||!button||!root.contains(button))return;
  event.preventDefault();event.stopPropagation();const figureId=button.dataset.sharedFigure,host=button.nextElementSibling;
  if(!host?.hasAttribute('data-shared-figure-view'))return;
  if(!host.hidden){readers.get(host)?.dispose();readers.delete(host);host.hidden=true;button.textContent=tr('open');return;}
  host.hidden=false;button.textContent=tr('close');
  const captured={...structuredClone(selector),figureId},reader=retainedFigureReader({root:host,request:(fields,options)=>request({...captured,...fields},options),downloadURL:(format,revision)=>downloadURL({...captured,expectedRevision:revision,format})});readers.set(host,reader);void reader.ready.catch(()=>{});
 };
 root.addEventListener('click',click);
 // A 3D figure shows its picture at once; its picture is kept as it is shown.
 const surfaces=surfaceFigureSlots({root,slots:'[data-shared-surface]',source:node=>{const captured={...structuredClone(selector),figureId:node.dataset.sharedSurface};return {request:(fields,options)=>request({...captured,...fields},options),downloadURL:(format,revision)=>format==='svg'?null:downloadURL({...captured,expectedRevision:revision,format})};}});
 return {dispose(){disposed=true;surfaces.dispose();root.removeEventListener('click',click);for(const reader of readers.values())reader.dispose();readers.clear();}};
}
