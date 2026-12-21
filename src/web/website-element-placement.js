import {movableWebsiteLayer} from './website-layer-model.js';

// The layout rule of a row of columns, added to the site's stylesheet once.
export const columnsCSS='\n.website-columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}\n';

const boxes='body,main,article,section,aside,div,dd,details,.website-columns';
// The nearest place around a chosen part that can hold another element beside it: a chosen picture in a
// button or a word in a list item stands for the button or the list it belongs to.
function placeBeside(at,main){
 while(at.parentElement!==main&&(!at.parentElement.matches(boxes)||at.parentElement.closest('a,button,label,summary,p')))at=at.parentElement;
 return at;
}
// Puts a new element where the author asked: before or after a part of the page,
// as a column beside a section's content, or at the end of the page when no part
// is given or the part cannot hold a placement. Returns whether columns were made,
// so the caller can bring the columns rule into the site's stylesheet.
export function placeWebsiteElement(doc,at,node,where='after'){
 const main=doc.querySelector('main:not([hidden])')??doc.body;
 if(!at||at===main||!main.contains(at)||!movableWebsiteLayer(at)||where==='end'){main.append(node);return {columns:false};}
 // With a pop-up window chosen, the element goes into the window, before its Close button.
 if(at.matches('[popover]')&&where==='after'){
  const last=[...at.children].filter(child=>!child.matches('[data-observanda-editor]')).at(-1);
  if(last?.matches('button[popovertargetaction="hide"]'))last.before(node);else if(last)last.after(node);else at.append(node);
  return {columns:false};
 }
 if(where!=='beside')at=placeBeside(at,main);
 if(where==='before'){at.before(node);return {columns:false};}
 if(where==='beside'){
  const column=doc.createElement('div');column.append(node);
  if(at.matches('.website-columns'))at.append(column);
  else{
   // The section keeps its own place, styles and identity; its content becomes the first column.
   const row=doc.createElement('div'),first=doc.createElement('div');row.className='website-columns';
   first.append(...at.childNodes);row.append(first,column);at.append(row);
  }
  return {columns:true};
 }
 at.after(node);return {columns:false};
}
