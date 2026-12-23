import {uiTheme} from './ui-theme-values.js';
import {movableWebsiteLayer} from './website-layer-model.js';
// The elements an author can add to a page, shown as cards with a picture and a
// plain description, grouped by purpose and searchable. A card is clicked to add
// the element after the selected part of the page, or dragged to the exact spot.
const dragType='application/x-observanda-element';

const icon=paths=>'<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>';
const icons={
 heroSection:icon('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M7 9h10M9 12h6"/><rect x="9" y="15" width="6" height="2.5" rx="1"/>'),
 featuresSection:icon('<rect x="3" y="7" width="5" height="10" rx="1"/><rect x="9.5" y="7" width="5" height="10" rx="1"/><rect x="16" y="7" width="5" height="10" rx="1"/>'),
 ctaSection:icon('<rect x="3" y="6" width="18" height="12" rx="2" fill="currentColor" opacity=".18"/><path d="M7 10h10"/><rect x="9" y="13" width="6" height="2.5" rx="1"/>'),
 quoteSection:icon('<path d="M4 5v14"/><path d="M8 9h11M8 13h9M8 17h5"/>'),
 stepsSection:icon('<circle cx="5.5" cy="6" r="1.8"/><circle cx="5.5" cy="12" r="1.8"/><circle cx="5.5" cy="18" r="1.8"/><path d="M10 6h10M10 12h10M10 18h8"/>'),
 contactSection:icon('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 7l9 6 9-6"/>'),
 heading:icon('<path d="M5 5v14M14 5v14M5 12h9"/><path d="M18 9l2-1v11"/>'),
 paragraph:icon('<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>'),
 quote:icon('<path d="M7 8c-2 1-3 3-3 6h4v-4H6M17 8c-2 1-3 3-3 6h4v-4h-2"/>'),
 details:icon('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M16 6l1.5 1.5L19 6"/><path d="M5 13h14M5 17h10"/>'),
 table:icon('<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 15h18M9 5v14M15 5v14"/>'),
 equationEdit:icon('<path d="M4 7h7M7.5 4v6M4 16h7M13 13l6 6M19 13l-6 6"/>'),
 section:icon('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M6 8h12M6 12h8"/>'),
 columns:icon('<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>'),
 divider:icon('<path d="M3 12h18"/><path d="M6 7h12M6 17h12" opacity=".4"/>'),
 image:icon('<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/>'),
 gallery:icon('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>'),
 video:icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>'),
 actionLink:icon('<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8"/>'),
 download:icon('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/>'),
 copyText:icon('<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H15"/>'),
 popupButton:icon('<rect x="6" y="4" width="15" height="11" rx="1.5"/><path d="M3 9v10h13"/><path d="M10 8h7M10 11h5"/>'),
 embed:icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/><path d="M15 3l3 2-3 2"/>'),
 form:icon('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h4"/>'),
 logos:icon('<rect x="3" y="6" width="7" height="7" rx="1.5"/><circle cx="17" cy="9.5" r="3.5"/><path d="M3 18h18"/>'),
 labBookFigures:icon('<rect x="3" y="4" width="11" height="9" rx="1"/><path d="M4 12l3-3 3 3 2-2 2 2"/><path d="M16 8h5M16 12h5M5 17h16M5 20h11"/>'),
 feed:icon('<path d="M5 4h11l3 3v13H5z"/><path d="M8 10h8M8 14h8M8 18h5"/>'),
 recordCount:icon('<path d="M10 4L8 20M16 4l-2 16M4 9h16M3 15h16"/>')
};
export const elementGroups=[
 // The single elements first, as most site builders show them; ready-made sections of several elements after.
 ['text',['heading','paragraph','quote','details','table','equationEdit']],
 ['media',['image','gallery','video','embed','logos']],
 ['layout',['section','columns','divider']],
 ['actions',['actionLink','popupButton','copyText','form','download']],
 ['sections',['heroSection','featuresSection','ctaSection','quoteSection','stepsSection','contactSection']],
 ['labBook',['feed','labBookFigures','recordCount']]
];

export function websiteElementLibrary({t,esc}){
 let query='';
 const text=key=>t('element_'+key),describe=key=>t('element_'+key+'Text');
 const card=key=>'<button type="button" class="element-card" data-action="website-files-add-block" data-block="'+key+'" draggable="true" data-element-search="'+esc((text(key)+' '+describe(key)).toLocaleLowerCase())+'"><span class="element-card-icon">'+icons[key]+'</span><span class="element-card-text"><strong>'+esc(text(key))+'</strong><small>'+esc(describe(key))+'</small></span></button>';
 function view(){
  return '<section class="panel element-library" aria-label="'+esc(t('elementLibrary'))+'"><h2>'+esc(t('elementLibrary'))+'</h2><p class="hint">'+esc(t('elementLibraryHelp'))+'</p>'+
   '<label class="element-search">'+esc(t('elementSearch'))+'<input type="search" data-element-search-input value="'+esc(query)+'" autocomplete="off"></label>'+
   elementGroups.map(([group,keys])=>'<section class="element-group" data-element-group><h3>'+esc(t('elementGroup_'+group))+'</h3><div class="element-grid">'+keys.map(card).join('')+'</div></section>').join('')+
   '<p class="hint" data-element-none hidden>'+esc(t('elementNone'))+'</p></section>';
 }
 // Lab book content: the elements built from lab book records, beside the records themselves.
 function labBookView(){
  const keys=elementGroups.find(([group])=>group==='labBook')[1];
  return '<section class="panel element-library" aria-label="'+esc(t('elementGroup_labBook'))+'"><h2>'+esc(t('elementGroup_labBook'))+'</h2><div class="element-grid">'+keys.map(card).join('')+'</div></section>';
 }
 function filter(root){
  const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);let shown=0;
  for(const group of root.querySelectorAll('[data-element-group]')){
   let visible=0;for(const node of group.querySelectorAll('[data-element-search]')){const match=words.every(word=>node.dataset.elementSearch.includes(word));node.hidden=!match;if(match)visible++;}
   group.hidden=!visible;shown+=visible;
  }
  const none=root.querySelector('[data-element-none]');if(none)none.hidden=shown>0;
 }
 function bind(root){
  const host=root.querySelector('.element-library');if(!host)return;
  const input=host.querySelector('[data-element-search-input]');
  if(input){input.oninput=()=>{query=input.value;filter(host);};filter(host);}
  host.ondragstart=e=>{const key=e.target.closest?.('[data-block]')?.dataset.block;if(!key)return;e.dataTransfer.setData(dragType,key);e.dataTransfer.setData('text/plain',text(key));e.dataTransfer.effectAllowed='copy';};
 }
 // Dropping on the page places the element before or after the part under the
 // pointer, also inside a section, with a line showing where it will go. In a
 // section's empty space beside its content, the element becomes a column beside it.
 function bindCanvas(doc,{main,place}){
  const sheet=doc.createElement('style');sheet.dataset.observandaEditor='';doc.head.append(sheet);
  // A Logos block is filled when the page is previewed or published; here it shows where.
  const marks=doc.createElement('style');marks.dataset.observandaEditor='';marks.textContent='[data-observanda-logos]:empty{display:block;min-height:3rem;border:1px dashed '+uiTheme('accent')+'}[data-observanda-logos]:empty::before{content:'+JSON.stringify(t('logosPlaceholder'))+';display:block;padding:.75rem}';doc.head.append(marks);
  const block=node=>!doc.defaultView.getComputedStyle(node).display.startsWith('inline');
  const placeable=node=>movableWebsiteLayer(node)&&block(node);
  const content=node=>[...node.children].filter(child=>placeable(child)&&child.getClientRects().length);
  const above=(node,e)=>e.clientY<node.getBoundingClientRect().top+node.getBoundingClientRect().height/2?'before':'after';
  // Where a drop goes: next to the nearest part that can hold a placement, or beside a
  // section's content when the pointer is in the empty space to the right of it.
  function destination(e){
   const root=main(doc);let node=e.target?.nodeType===1?e.target:e.target?.parentElement;
   while(node&&node!==root&&!(root.contains(node)&&placeable(node)))node=node.parentElement;
   if(!node||node===root){
    const parts=content(root);if(!parts.length)return null;
    const next=parts.find(part=>e.clientY<part.getBoundingClientRect().bottom)??parts.at(-1);return {node:next,where:above(next,e)};
   }
   const parts=content(node);
   if(parts.length&&(e.target===node||!node.contains(e.target))){
    // A block's box may span the whole width; what it shows (its text, pictures) may not.
    const right=Math.max(...parts.map(part=>{const range=doc.createRange();range.selectNodeContents(part);const shown=range.getBoundingClientRect();return shown.width?shown.right:part.getBoundingClientRect().right;}));
    if(e.clientX>right+24&&node.getBoundingClientRect().right-right>=160)return {node,where:'beside'};
    const next=parts.find(part=>e.clientY<part.getBoundingClientRect().bottom)??parts.at(-1);return {node:next,where:above(next,e)};
   }
   return {node,where:above(node,e)};
  }
  // The line is drawn by a stylesheet only: the page document itself is never marked.
  const clear=()=>{sheet.textContent='';};
  const selector=node=>{const steps=[];for(let at=node;at&&at!==doc.body;at=at.parentElement)steps.unshift(':nth-child('+([...at.parentElement.children].indexOf(at)+1)+')');return 'body>'+steps.join('>');};
  const mark={before:'inset 0 3px 0',after:'inset 0 -3px 0',beside:'inset -3px 0 0'};
  doc.addEventListener('dragover',e=>{
   if(!e.dataTransfer.types.includes(dragType))return;e.preventDefault();e.dataTransfer.dropEffect='copy';clear();
   const dest=destination(e);if(!dest)return;
   sheet.textContent=selector(dest.node)+'{box-shadow:'+mark[dest.where]+' '+uiTheme('accent')+'!important}';
  });
  doc.addEventListener('dragleave',e=>{if(!e.relatedTarget)clear();});
  doc.addEventListener('drop',e=>{
   if(!e.dataTransfer.types.includes(dragType))return;e.preventDefault();
   const key=e.dataTransfer.getData(dragType),dest=destination(e);clear();
   if(icons[key])place(key,dest?.node??null,dest?.where??'end');
  });
 }
 return {view,labBookView,bind,bindCanvas,dragType};
}
