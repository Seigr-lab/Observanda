import path from 'node:path';
import {parse} from 'parse5';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit,websiteLocalURL} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {canonicalGalleryText} from './website-gallery-support.js';

// Every picture a published page shows can be opened at full size: a lab book record's pictures and
// figures, a list's or pop-up's pictures and the site's own. The gallery viewer does it (public-gallery.js
// opens a single picture as well as a gallery). Publishing links its script and stylesheet to every page
// that shows a picture outside a gallery and sends both in their current version, so no saved page has
// to carry them and a site saved with an earlier viewer still gets this one.
export const VIEWER_SCRIPT='public-gallery.js',VIEWER_STYLESHEET='public-gallery.css';
const outside=new Set(['a','button','label','header','nav','footer','template']),ownClasses=['site-logos','website-entry-cover'];
const excluded=node=>outside.has(node.tagName)||attr(node,'data-image-gallery')!==undefined||attr(node,'aria-hidden')==='true'||(attr(node,'class')??'').split(/\s+/).some(name=>ownClasses.includes(name));
const named=(node,attribute,page,file)=>{const value=attr(node,attribute);const name=value===undefined?null:websiteLocalURL(value,page);return name&&path.posix.basename(name)===file?name:null;};
const stylesheet=node=>node.tagName==='link'&&(attr(node,'rel')??'').toLowerCase().split(/\s+/).includes('stylesheet');

// A picture the viewer can open: in the page body, not part of a link, button, header, navigation,
// footer, gallery (a gallery opens its own pictures), logos or a record card's cover, as public-gallery.js decides.
function showsPicture(body){
 for(const node of descendants(body)){
  if(node.tagName!=='img')continue;
  let free=!excluded(node);
  for(let parent=node.parentNode;free&&parent&&parent!==body;parent=parent.parentNode)if(excluded(parent))free=false;
  if(free)return true;
 }
 return false;
}

// The page with the viewer linked when it shows a picture, and the site files of the viewer it links.
export function linkPictureViewer(html,page){
 if(!/<img\b/i.test(html)&&!html.includes(VIEWER_SCRIPT))return {html,files:[]};
 const document=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(document)];
 const files=new Set();let script=false,style=false;
 for(const node of nodes){
  const linked=node.tagName==='script'?named(node,'src',page,VIEWER_SCRIPT):stylesheet(node)?named(node,'href',page,VIEWER_STYLESHEET):null;
  if(!linked)continue;files.add(linked);if(node.tagName==='script')script=true;else style=true;
 }
 const head=nodes.find(node=>node.tagName==='head')?.sourceCodeLocation?.endTag,body=nodes.find(node=>node.tagName==='body');
 if(script&&style||!head||!body||!showsPicture(body))return {html,files:[...files]};
 const base=path.posix.dirname(page),tags=[];
 if(!style){tags.push('<link rel="stylesheet" href="'+esc(path.posix.relative(base,VIEWER_STYLESHEET))+'">');files.add(VIEWER_STYLESHEET);}
 if(!script){tags.push('<script defer src="'+esc(path.posix.relative(base,VIEWER_SCRIPT))+'"></script>');files.add(VIEWER_SCRIPT);}
 return {html:html.slice(0,head.startOffset)+tags.join('')+html.slice(head.startOffset),files:[...files]};
}

// The viewer's current text for a file of it a published page links.
export const pictureViewerText=name=>canonicalGalleryText(path.posix.basename(name));

export async function applyPictureViewer(files,{signal}={}){
 const used=new Set();
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=linkPictureViewer(html,name);
  if(output.html!==html)files.set(name,Buffer.from(output.html));
  for(const file of output.files)used.add(file);
 }
 for(const name of used)files.set(name,Buffer.from(await pictureViewerText(name)));
 return [...used];
}
