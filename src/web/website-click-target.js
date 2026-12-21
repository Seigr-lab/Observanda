// What a click on the page chooses. One rule holds everywhere, in the page, in a card and in a
// pop-up window: the picture, the button or link, or the text that was clicked is chosen itself; a
// click beside them chooses the box it fell in. The boxes around the chosen part are one step up in
// the breadcrumb. Lab book content, menus and galleries are chosen whole, because they are edited whole.
const chrome='[data-observanda-editor]';
const record='[data-observanda-source]';
const whole=record+',[data-observanda-part],[data-observanda-link],[data-website-feed],nav';
const galleries='.site-gallery,[data-image-gallery]';
const control='button,input,select,textarea,a[href]';
const inline=new Set(['b','strong','i','em','u','s','sub','sup','code','mark','small','abbr','br','wbr','span','cite','q','time','kbd','label']);
// Texts that belong to a larger part with its own tools (a table, an opening text) are edited in it.
const partText='td,th,caption,summary,figcaption';
const textBlock='h1,h2,h3,h4,h5,h6,p,li,blockquote,dt,dd,pre,address';

const ownText=node=>[...node.childNodes].some(child=>child.nodeType===3&&child.data.trim());
// A short text standing on its own in a box, such as a small label above a heading.
export function looseText(node){
 return inline.has(node.localName)&&ownText(node)&&!node.parentElement.closest(textBlock+','+partText+',button,a,label,svg')&&!inline.has(node.parentElement.localName)&&!ownText(node.parentElement);
}
export function clickedPicture(target){
 const drawing=target.closest('svg')?.closest('svg:not(svg svg)')??null,picture=target.closest('img')??drawing;
 if(!picture||picture.closest(whole+','+galleries+',[data-website-instance],[data-website-region],[data-website-source-gallery],'+chrome))return null;
 return picture.localName==='img'||picture.getAttribute('role')==='img'||picture.hasAttribute('aria-label')||picture.getBoundingClientRect().width>=48?picture:null;
}
// blocks: the parts of a page; parts: those and the boxes inside them.
export function clickTarget(target,{blocks,parts}){
 if(!target||target.closest(chrome))return null;
 // A placed record is one layer: a click on its title or any of its parts chooses the record.
 const placed=target.closest(record);if(placed)return placed;
 if(target.closest(whole))return target.closest(blocks);
 if(target.closest('[data-website-instance],[data-website-region]'))return target.closest(control)??target.closest(parts);
 if(target.closest(galleries))return target.closest(parts);
 const picture=clickedPicture(target);if(picture)return picture;
 let text=target;while(inline.has(text.localName)&&!looseText(text)&&text.parentElement)text=text.parentElement;
 // A title or paragraph inside a linked card is a text of its own; the words of a plain button or link are the button or link.
 const used=target.closest(control);if(used&&!(text.matches(textBlock)&&used.contains(text)))return used;
 if((text.matches(textBlock)||inline.has(text.localName))&&ownText(text)&&!text.closest('table'))return text;
 return target.closest(parts);
}
// Moving a picture or text that is all its box shows moves the box, so no empty one is left behind: a
// picture inside a button moves the button, and the only content of a card, a section or a header moves it.
export function movedPart(node){
 if(!node)return node;
 let moved=node.parentElement?.closest('button,a[href]')??node;
 while(moved.parentElement?.matches('li,figure,section,article,aside,header,footer')&&moved.parentElement.children.length===1&&!ownText(moved.parentElement))moved=moved.parentElement;
 return moved;
}
