import {uiTheme} from './ui-theme-values.js';

// A lab book record that changed has its website copy made again in the background. The website
// keeps working with the copy it holds; each place on the page that shows such a record says so
// until the new copy arrives, and the website is published only once every copy it shows is ready.
// The note is editor chrome ([data-observanda-editor]): it is never saved and never published.
const mark='updating';
const note=node=>node.querySelector(':scope > [data-observanda-editor="'+mark+'"]');
const places=doc=>[...doc.body.querySelectorAll('section[data-observanda-source],[data-website-feed-source]')]
 .filter(node=>!node.closest('[data-observanda-editor]')&&(node.hasAttribute('data-website-feed-source')||!node.parentElement?.closest('[data-website-feed]')));
const sourceOf=node=>node.getAttribute('data-observanda-source')??node.getAttribute('data-website-feed-source');

function show(node,t){
 const doc=node.ownerDocument,box=doc.createElement('div');
 box.dataset.observandaEditor=mark;box.contentEditable='false';box.setAttribute('role','status');
 const accent=uiTheme('accent'),surface=uiTheme('surface'),ink=uiTheme('text'),font=uiTheme('font'),radius=uiTheme('control-radius')||'4px';
 // The note is the app's, not the website's: it takes the author's app theme and none of the site's styles.
 box.style.cssText='all:initial;display:block;box-sizing:border-box;margin:8px 0;padding:10px 14px;border-inline-start:4px solid '+accent+';border-radius:'+radius+';background:'+surface+';color:'+ink+';font:400 14px/1.4 '+font;
 const title=doc.createElement('strong');title.style.cssText='all:initial;display:block;color:inherit;font:inherit;font-weight:600';title.textContent=t('updatingPlace');
 const help=doc.createElement('span');help.style.cssText='all:initial;display:block;color:inherit;font:inherit';help.textContent=t('updatingPlaceHelp');
 box.append(title,help);node.prepend(box);
}

/** Notes every place of the canvas page whose record copy is in `ids`, and removes the notes of
 * places whose new copy has arrived. */
export function markUpdatingPlaces(doc,ids,t){
 if(!doc?.body)return;
 for(const node of places(doc)){
  const updating=ids.has(sourceOf(node)),shown=note(node);
  if(updating&&!shown)show(node,t);
  else if(!updating&&shown)shown.remove();
 }
}
