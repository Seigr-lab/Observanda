import {parse,parseFragment} from 'parse5';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';

// A record copy fits the outline of the page it is placed on. The record's
// own website copy is converted once, with its title as an h2. Where a copy
// is placed, its top heading (the title, or the first heading the placement
// still shows) becomes one level below the nearest heading before it, or h1
// when nothing comes before it. Every other heading of the copy moves by the
// same amount, capped at h6, and a heading never skips a level inside the copy.
//
// The nearest heading before a copy is the last visible heading before it in
// document order, leaving out headings that belong to something else: the
// page's header, navigation, footer and side content (unless the copy is
// itself inside that landmark), other record copies, lists of records and
// gallery groups. Two copies in a row are therefore siblings under the same
// page heading. The stored record copy never changes; the page carries the
// fitted levels, and every page the website file store writes or shows is
// fitted again, so moving a copy or changing the page's headings refits it.
const tagLevel=node=>/^h[1-6]$/.test(node?.tagName??'')?Number(node.tagName[1]):0;
const attr=(node,name)=>node.attrs?.find(item=>item.name===name)?.value;
const landmarkRoles=new Set(['banner','navigation','contentinfo','complementary']),sectioning=new Set(['main','article','section','aside','nav']);
const concealed=node=>['template','script','style','noscript'].includes(node.tagName)||node.attrs?.some(a=>a.name==='hidden'||a.name==='aria-hidden'&&a.value==='true');
const recordCopy=node=>attr(node,'data-observanda-source')!==undefined;
const listOfRecords=node=>attr(node,'data-website-feed')!==undefined;
// A header or footer is the page's own banner or footer only outside main
// content and sectioning elements; inside them it introduces that content.
const separate=(node,scoped)=>['nav','aside'].includes(node.tagName)||!scoped&&['header','footer'].includes(node.tagName)||landmarkRoles.has(attr(node,'role'))||attr(node,'data-website-source-gallery')!==undefined;

// Each outermost record copy of a parsed page with the level of its top heading.
export function recordCopyLevels(tree){
 const levels=new Map();let last=0;
 function walk(node,scoped){
  for(const child of node.childNodes??[]){
   if(!child.tagName||listOfRecords(child))continue;
   const level=tagLevel(child);
   // A placed copy is a section. Another element showing record text in the
   // page's own markup (a title shown as the page heading) is page structure.
   if(recordCopy(child)){
    if(child.tagName==='section'&&attr(child,'data-observanda-view')===undefined)levels.set(child,Math.min(6,last+1));
    else if(level&&!concealed(child))last=level;
    continue;
   }
   if(level){if(!concealed(child))last=level;continue;}
   const inner=scoped||sectioning.has(child.tagName);
   // Headings inside another landmark or a hidden part count only for the
   // copies placed inside it.
   if(separate(child,scoped)||concealed(child)){const saved=last;walk(child,inner);last=saved;}
   else walk(child,inner);
  }
 }
 walk(tree,false);return levels;
}
// The level of one copy's top heading in the page that holds it.
export function recordCopyLevel(node){
 let root=node;while(root.parentNode)root=root.parentNode;
 return recordCopyLevels(root).get(node)??1;
}
function firstHeading(node){
 for(const child of node.childNodes??[]){
  if(!child.tagName||concealed(child))continue;
  if(tagLevel(child))return child;
  const found=firstHeading(child);if(found)return found;
 }
 return null;
}
// Text changes that give the headings inside `node` new levels: each moves by
// `shift`, stays within h1–h6 and, when `close` is set, is never more than one
// level deeper than the visible heading it belongs under (the first may be `top`).
// Headings at one level of the copy stay at one level: each is fitted under the
// nearest shown heading before it that is higher in the copy, not under its sibling.
export function headingChanges(node,{shift,top,close=true}){
 // The shown headings still open above the current point: their level in the copy (after `shift`) and as fitted.
 const changes=[],open=[{moved:0,fitted:top-1}];
 function visit(parent,hidden){
  for(const child of parent.childNodes??[]){
   if(!child.tagName)continue;
   const quiet=hidden||concealed(child),level=tagLevel(child);
   if(!level){visit(child,quiet);continue;}
   let next=Math.min(6,Math.max(1,level+shift));
   if(!quiet){
    while(open.length>1&&open.at(-1).moved>=next)open.pop();
    const moved=next;if(close)next=Math.min(next,open.at(-1).fitted+1);open.push({moved,fitted:next});
   }
   if(next===level)continue;
   const loc=child.sourceCodeLocation;if(!loc?.startTag)continue;
   changes.push({start:loc.startTag.startOffset+1,end:loc.startTag.startOffset+3,text:'h'+next});
   if(loc.endTag)changes.push({start:loc.endTag.startOffset+2,end:loc.endTag.startOffset+4,text:'h'+next});
  }
 }
 visit(node,false);return changes;
}
export const applyTextChanges=(html,changes)=>changes.sort((a,b)=>b.start-a.start).reduce((text,change)=>text.slice(0,change.start)+change.text+text.slice(change.end),html);
// One copy's markup with its first shown heading at `top`. `shown` is the
// markup the placement shows when it leaves parts out, so the reference is the
// heading a reader actually sees first. Merging a page's copy with the record's
// current copy moves both the same way and leaves gap closing to the page.
export function fitCopyOutline(html,top,{shown=html,close=true}={}){
 if(typeof html!=='string'||!/<h[1-6]/i.test(html))return html;
 const reference=firstHeading(parseFragment(shown));if(!reference)return html;
 return applyTextChanges(html,headingChanges(parseFragment(html,{sourceCodeLocationInfo:true}),{shift:top-tagLevel(reference),top,close}));
}
// Every record copy of a saved page fitted to the page. Applying it again
// changes nothing.
export function fitRecordOutlines(html){
 if(typeof html!=='string'||!html.includes('data-observanda-source'))return html;
 const tree=parse(html,{sourceCodeLocationInfo:true}),changes=[];
 for(const [node,top] of recordCopyLevels(tree)){
  const reference=firstHeading(node);
  if(reference)changes.push(...headingChanges(node,{shift:top-tagLevel(reference),top}));
 }
 return changes.length?applyTextChanges(html,changes):html;
}
// Published pages saved before copies were fitted show the fitted outline too.
export async function applyRecordOutlines(manifest,files,{signal}={}){
 const placed=new Set(manifest.pages.filter(page=>page.placements.some(row=>!row.link)).map(page=>page.path));
 for(const [name,content] of files){
  if(!placed.has(name))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=fitRecordOutlines(html);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
