import {applyChange} from './website-text-splice.js';
import {nameMenuFoldOuts,restoreMenuFoldOuts} from './website-menu-foldouts.js';

// Keep a lexical source alongside the parsed tree. A splice is admitted only
// if parsing the result yields the exact edited structure.
export function websiteHTML(html){
 if(typeof html!=='string')throw new TypeError('Expected an HTML document');
 return new DOMParser().parseFromString(html,'text/html');
}
const canonical=document=>'<!doctype html>\n'+document.documentElement.outerHTML;
export function serializeWebsiteHTML(document,original,normalized){
 const result=canonical(document);if(typeof original!=='string'||original===result)return result;
 const source=websiteHTML(original),before=canonical(source);if(before===result)return original;
 const spliced=applyChange(before,result,original,{verifyLexical:true});
 if(spliced!==null&&canonical(websiteHTML(spliced))===result)return spliced;
 normalized?.();
 const serializer=new XMLSerializer();
 return Array.from(source.childNodes,node=>node===source.documentElement?document.documentElement.outerHTML:serializer.serializeToString(node)).join('');
}
export function applyCanvasCSS(style,css,stylesheet,resource){
 style.textContent=css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi,(match,a,b,c)=>{const url=(a??b??c).trim();if(!url||url.startsWith('#'))return match;const absolute=new URL(url,stylesheet).href;return 'url('+JSON.stringify(resource?.(absolute)??absolute)+')';});
}
// prepare(source) may change the parsed page before it enters the live document, where its
// pictures would start loading at once.
export function loadWebsiteCanvas(document,html,css,stylesheet,resource,prepare=null){
 // This frame has the saved page's URL, revision-specific resource policy and
 // no script execution. Relative links and images therefore resolve exactly as
 // they do in the saved website, including pages in nested directories.
 const source=websiteHTML(html),base=document.location.href;
 if(resource)for(const media of source.querySelectorAll('audio[src],video[src],source[src],track[src]')){
  const src=media.getAttribute('src'),privateURL=resource(new URL(src,base).href);
  if(privateURL){media.dataset.observandaEditorMedia=src;media.setAttribute('src',privateURL);}
 }
 // The host has already installed its stricter revision-scoped HTTP policy.
 // Keep the published policy inert only in the editable copy so the host can
 // paint unsaved CSS. Restore the original attribute when serializing.
 for(const meta of source.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]')){
  meta.dataset.observandaEditorHttpEquiv=meta.getAttribute('http-equiv');meta.removeAttribute('http-equiv');
 }
 for(const link of source.querySelectorAll('link[rel="stylesheet"][href]'))if(new URL(link.getAttribute('href'),base).href===stylesheet){link.dataset.observandaEditorStylesheet=link.getAttribute('href');link.removeAttribute('href');}
 const style=source.createElement('style');style.dataset.observandaEditor='css';applyCanvasCSS(style,css,stylesheet,resource);
 const current=[...source.querySelectorAll('link[data-observanda-editor-stylesheet]')].at(-1);
 if(current)current.after(style);else if(source.head.querySelector('link[data-website-appearance]'))source.head.querySelector('link[data-website-appearance]').before(style);else source.head.append(style);
 // Menu fold-outs close each other here as on the published page; websiteCanvasValue puts back what the page stored.
 nameMenuFoldOuts(source);
 prepare?.(source);
 document.replaceChild(document.importNode(source.documentElement,true),document.documentElement);
}
export function restoreCanvasImages(copy){
 for(const image of copy.querySelectorAll('img[data-observanda-editor-image]')){
  image.setAttribute('src',image.dataset.observandaEditorImage);image.removeAttribute('data-observanda-editor-image');
  if(image.hasAttribute('data-observanda-editor-srcset')){image.setAttribute('srcset',image.dataset.observandaEditorSrcset);image.removeAttribute('data-observanda-editor-srcset');}
 }
}
export function websiteCanvasValue(document,original,normalized){
 const copy=document.cloneNode(true);
 for(const media of copy.querySelectorAll('[data-observanda-editor-media]')){
  media.setAttribute('src',media.dataset.observandaEditorMedia);media.removeAttribute('data-observanda-editor-media');
 }
 restoreCanvasImages(copy);restoreMenuFoldOuts(copy);
 for(const meta of copy.querySelectorAll('meta[data-observanda-editor-http-equiv]')){
  meta.setAttribute('http-equiv',meta.dataset.observandaEditorHttpEquiv);meta.removeAttribute('data-observanda-editor-http-equiv');
 }
 for(const node of copy.querySelectorAll('[data-observanda-editor]'))node.remove();
 // A theme tried on the page while choosing it is never saved.
 for(const node of copy.querySelectorAll('[data-observanda-editor-theme]'))node.removeAttribute('data-observanda-editor-theme');
 for(const node of copy.querySelectorAll('[data-observanda-editor-stylesheet]')){node.setAttribute('href',node.dataset.observandaEditorStylesheet);node.removeAttribute('data-observanda-editor-stylesheet');}
 for(const node of copy.querySelectorAll('[data-observanda-editor-editable]')){
  const value=node.dataset.observandaEditorEditable;if(value==='absent')node.removeAttribute('contenteditable');else node.setAttribute('contenteditable',value);node.removeAttribute('data-observanda-editor-editable');
 }
 // An inline style emptied while editing (the browser keeps style="" once a property is removed) says nothing.
 for(const node of copy.querySelectorAll('[style]'))if(!node.getAttribute('style').trim())node.removeAttribute('style');
 return serializeWebsiteHTML(copy,original,normalized);
}
export function editWebsiteCanvas(document){
 const body=document.body;body.dataset.observandaEditorEditable=body.getAttribute('contenteditable')??'absent';body.contentEditable='true';
 // Provenance wrappers must remain intact. Authored surrounding layout stays
 // editable; source visibility changes replace these owned fragments on disk.
 for(const node of body.querySelectorAll('[data-observanda-source],[data-website-feed]')){
  node.dataset.observandaEditorEditable=node.getAttribute('contenteditable')??'absent';node.contentEditable='false';
  if(node.hasAttribute('data-observanda-display-id')||node.closest('[data-website-feed]'))continue;
  for(const part of node.querySelectorAll('[data-observanda-part]')){
   if(part.querySelector('[data-observanda-part]')||!part.textContent.trim())continue;
   part.dataset.observandaEditorEditable=part.getAttribute('contenteditable')??'absent';part.contentEditable='true';
  }
 }
}

// History snapshots contain saved HTML. Address selection endpoints in that
// same tree, excluding transient handles inserted by the editor.
const authoredChildren=node=>Array.from(node.childNodes).filter(n=>!n.hasAttribute?.('data-observanda-editor'));
export function canvasSelection(document){
 const selection=document?.getSelection();if(!selection?.rangeCount)return null;
 function point(node,offset){
  if(!document.body.contains(node))return null;
  if(node.nodeType!==3)offset=Array.from(node.childNodes).slice(0,offset).filter(n=>!n.hasAttribute?.('data-observanda-editor')).length;
  const path=[];
  while(node!==document.body){
   const at=authoredChildren(node.parentNode).indexOf(node);if(at<0)return null;
   path.push(at);node=node.parentNode;
  }
  return {path:path.reverse(),offset};
 }
 const anchor=point(selection.anchorNode,selection.anchorOffset),focus=point(selection.focusNode,selection.focusOffset);
 return anchor&&focus?{anchor,focus}:null;
}
export function restoreCanvasSelection(document,bookmark){
 document.body.focus({preventScroll:true});if(!bookmark)return;
 function resolve(point){
  let node=document.body;
  for(const at of point.path){node=authoredChildren(node)[at];if(!node)return null;}
  const host=node.nodeType===1?node:node.parentElement;if(!host?.isContentEditable)return null;
  if(node.nodeType===3)return [node,Math.min(point.offset,node.length)];
  const child=authoredChildren(node)[point.offset];return [node,child?Array.prototype.indexOf.call(node.childNodes,child):node.childNodes.length];
 }
 const anchor=resolve(bookmark.anchor),focus=resolve(bookmark.focus);
 if(anchor&&focus)document.getSelection().setBaseAndExtent(...anchor,...focus);
}
// Update a dirty authored page only when the saved changes are confined to its
// existing converted placements. Independent edits by another author require
// explicit conflict handling. Never save or undo a withdrawn source revision.
export function rebaseWebsitePlacements(base,draft,next){
 if(base===next)return draft;
 const snapshot=text=>{
  const document=websiteHTML(text),markers=[...document.querySelectorAll('[data-observanda-source]')];
  const parts=markers.map(node=>({id:node.getAttribute('data-observanda-source'),html:node.outerHTML,node}));
  const shell=document.cloneNode(true);for(const node of shell.querySelectorAll('[data-observanda-source]'))node.replaceWith(shell.createComment('source:'+node.getAttribute('data-observanda-source')));
  return {document,parts,shell:serializeWebsiteHTML(shell)};
 };
 const previous=snapshot(base),saved=snapshot(next);if(!previous.parts.length||previous.shell!==saved.shell)return null;
 const edited=snapshot(draft);if(edited.parts.length!==previous.parts.length)return null;
 for(let i=0;i<previous.parts.length;i++){
  const before=previous.parts[i],incoming=saved.parts[i],local=edited.parts[i];if(!incoming||incoming.id!==before.id||local.id!==before.id)return null;
  if(before.html===incoming.html)continue;
  const replacement=edited.document.importNode(incoming.node,true);
  if(local.html!==before.html){
   const leaves=node=>[...node.querySelectorAll('[data-observanda-part]')].filter(part=>!part.querySelector('[data-observanda-part]'));
   const key=part=>part.getAttribute('data-observanda-part');
   const savedParts=new Map(leaves(replacement).map(part=>[key(part),part]));
   const restored=local.node.cloneNode(true),original=leaves(before.node),modified=leaves(restored);
   if(original.length!==modified.length)return null;
   for(let j=0;j<original.length;j++){
    const from=original[j],edit=modified[j];if(key(from)!==key(edit))return null;
    if(from.outerHTML===edit.outerHTML)continue;
    const keep=savedParts.get(key(from));if(keep&&keep.outerHTML===from.outerHTML)keep.replaceWith(edited.document.importNode(edit,true));
    edit.replaceWith(restored.ownerDocument.importNode(from,true));
   }
   if(restored.outerHTML!==before.html)return null;
  }
  local.node.replaceWith(replacement);
 }
 return serializeWebsiteHTML(edited.document);
}
