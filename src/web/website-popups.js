// Pop-up windows on a page: a window that opens over the page when a visitor clicks a button,
// built on the browser's own pop-up support (the popover attribute), so it works without scripts.
// A pop-up is any element with popover and an id; buttons open it (popovertarget) or close it
// (popovertargetaction="hide").
export const popupCSS='.site-popup{inline-size:min(100% - 2rem,44rem);max-block-size:calc(100% - 2rem);margin:auto;padding:1.5rem;border:1px solid var(--page-border,#c8c8c8);border-radius:var(--corner-radius,.5rem);background:var(--page-surface,#fff);color:var(--page-text,#1f1f1f);overflow:auto}.site-popup::backdrop{background:rgb(0 0 0 / .5)}.site-popup>:first-child{margin-block-start:0}.site-popup-close{font:inherit;padding:.5rem 1rem;border:1px solid currentColor;border-radius:var(--corner-radius,.5rem);background:none;color:inherit;cursor:pointer}';
const protectedArea='[data-observanda-source],[data-observanda-part],[data-observanda-link],[data-website-feed],[data-website-source-gallery],[data-website-instance],[data-website-region],template';
export const pagePopups=doc=>[...doc.querySelectorAll('[popover][id]')].filter(node=>!node.closest(protectedArea));
// A pop-up is named by its first heading, or else by its first words.
export function popupName(popup){
 const heading=popup.querySelector('h1,h2,h3,h4,h5,h6')?.textContent.trim();
 return (heading||popup.textContent.trim().replace(/\s+/g,' ').slice(0,60)||popup.id).slice(0,80);
}
function freeId(doc,base){let id=base,n=2;while(doc.getElementById(id))id=base+'-'+n++;return id;}
// A new pop-up window with a heading, a text and its Close button, placed at the end of the page's main part.
export function createPopup(doc,t){
 const popup=doc.createElement('div'),heading=doc.createElement('h2'),text=doc.createElement('p'),close=doc.createElement('button');
 popup.className='site-popup';popup.id=freeId(doc,'popup');popup.setAttribute('popover','');
 // Screen readers announce it as a dialog named by its heading.
 heading.id=freeId(doc,popup.id+'-title');popup.setAttribute('role','dialog');popup.setAttribute('aria-labelledby',heading.id);
 heading.textContent=t('popupNewHeading');text.textContent=t('popupNewText');
 close.type='button';close.className='site-popup-close';close.textContent=t('popupClose');close.setAttribute('popovertarget',popup.id);close.setAttribute('popovertargetaction','hide');
 popup.append(heading,text,close);
 (doc.querySelector('main:not([hidden])')??doc.body).append(popup);
 return popup;
}
// A button that opens a new pop-up window, for the Add panel.
export function createPopupButton(doc,t){
 const holder=doc.createElement('p'),button=doc.createElement('button'),popup=createPopup(doc,t);
 button.type='button';button.className='website-button';button.textContent=t('popupOpenButton');button.setAttribute('popovertarget',popup.id);
 holder.append(button);holder.dataset.sectionId='ow-section-'+crypto.randomUUID();
 return {holder,popup};
}
// What a click on a button or link does: go to an address, open or close a pop-up, or nothing.
export function clickAction(node){
 if(node.localName==='a')return {kind:'link',href:node.getAttribute('href')??''};
 const target=node.getAttribute('popovertarget');
 if(target)return {kind:node.getAttribute('popovertargetaction')==='hide'?'close':'open',target};
 return {kind:'none'};
}
// Buttons and links change into each other when what they do needs it; their look and content stay.
function retag(node,tag){
 if(node.localName===tag)return node;
 const next=node.ownerDocument.createElement(tag);
 for(const {name,value} of node.attributes)if(!['href','type','popovertarget','popovertargetaction','target','rel','download'].includes(name))next.setAttribute(name,value);
 next.append(...node.childNodes);node.replaceWith(next);return next;
}
export function setClickAction(node,action){
 if(action.kind==='link'){const link=retag(node,'a');link.setAttribute('href',action.href||'#');return link;}
 const button=retag(node,'button');button.type='button';
 button.removeAttribute('popovertargetaction');
 if(action.kind==='open')button.setAttribute('popovertarget',action.target);
 else if(action.kind==='close'){button.setAttribute('popovertarget',action.target);button.setAttribute('popovertargetaction','hide');}
 else button.removeAttribute('popovertarget');
 return button;
}
// Deleting a pop-up leaves the buttons that opened it doing nothing.
export function removePopup(popup){
 const doc=popup.ownerDocument;
 for(const button of doc.querySelectorAll('[popovertarget]'))if(button.getAttribute('popovertarget')===popup.id&&!popup.contains(button)){button.removeAttribute('popovertarget');button.removeAttribute('popovertargetaction');}
 if(popup.matches(':popover-open'))popup.hidePopover();
 popup.remove();
}
export function openPopup(popup){if(!popup.matches(':popover-open'))popup.showPopover();}
export function closePopup(popup){if(popup.matches(':popover-open'))popup.hidePopover();}
// A text visitors copy with one click (an address, a code): the text itself, its Copy button and a
// line that says it was copied. Observanda's own script does the copying on the published page;
// without it the text can still be selected and copied by hand.
export const copyCSS='.public-copy{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;min-width:0}.public-copy .copy-value{font-family:ui-monospace,monospace;overflow-wrap:anywhere;word-break:break-all;padding:.4em .6em;border:1px solid var(--page-border,#c8c8c8);border-radius:var(--corner-radius,.5rem)}.public-copy .copy-button{font:inherit;padding:.4em .9em;border:1px solid currentColor;border-radius:var(--corner-radius,.5rem);background:none;color:inherit;cursor:pointer}.public-copy .copy-status{flex-basis:100%;margin:0;font-size:.9em}.public-copy .copy-status:empty{display:none}';
export function createCopyBlock(doc,t){
 const block=doc.createElement('div'),value=doc.createElement('code'),button=doc.createElement('button'),status=doc.createElement('p');
 block.className='public-copy';block.dataset.sectionId='ow-section-'+crypto.randomUUID();
 value.className='copy-value';value.textContent=t('copyTextValue');
 button.type='button';button.className='copy-button';button.textContent=t('copyTextButton');
 status.className='copy-status';status.setAttribute('role','status');
 block.append(value,button,status);
 return block;
}
