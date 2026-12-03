import {parse} from 'parse5';
import path from 'node:path';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';

// A record's website copy keeps a link to another shared record as a marker:
// its words stay, and its destination is the page where the website places
// that record. The website's own files decide this when it is published or
// previewed; no research storage is read. A record the website does not place
// leaves the words without a link.
const MARKER=/^#observanda-record-([0-9a-f-]{36})_([0-9a-f-]{36})(?:~([A-Za-z0-9_:.%-]{1,200}))?$/;
export const recordLinkHref=(workspaceId,recordId,fragment=null)=>'#observanda-record-'+workspaceId+'_'+recordId+(fragment?'~'+fragment:'');
const key=(workspaceId,recordId)=>workspaceId+'_'+recordId;

// The first published page that places each record's visible website copy.
export async function websiteRecordPages(store,manifest,{signal}={}){
 const pages=new Map(),sources=new Map();
 for(const page of manifest.pages){
  if(page.draft)continue;
  for(const row of page.placements){
   if(row.link||row.gallery)continue;signal?.throwIfAborted();
   if(!sources.has(row.id))sources.set(row.id,await store.source(row.id));
   const source=sources.get(row.id),owner=source?.provenance;
   if(!source?.visible||source.target!=='website'||!owner?.workspaceId||!owner?.recordId)continue;
   const id=key(owner.workspaceId,owner.recordId);if(!pages.has(id))pages.set(id,page.path);
  }
 }
 return pages;
}

// anchors, when given, holds the element ids of destination pages: a section
// or figure anchor the placed page does not have is dropped, keeping the link
// to the page. Without it (a single page served for preview) anchors are kept.
export function applyRecordLinks(html,file,pages,anchors=null){
 if(!html.includes('#observanda-record-'))return html;
 const edits=[];
 for(const node of descendants(parse(html,{sourceCodeLocationInfo:true}))){
  if(node.tagName!=='a')continue;
  const match=MARKER.exec(attr(node,'href')??''),location=node.sourceCodeLocation;if(!match||!location?.startTag)continue;
  const destination=pages.get(key(match[1],match[2]));
  if(destination){
   const fragment=match[3]&&(!anchors?.has(destination)||anchors.get(destination).has(match[3]))?match[3]:null;
   const own=path.posix.relative(path.posix.dirname(file),destination),href=(destination===file?'':own)+(fragment?'#'+fragment:destination===file?'#':'');
   const at=location.attrs.href;edits.push([at.startOffset,at.endOffset,'href="'+esc(href)+'"']);
  }else if(location.endTag){
   // Not placed on this website: the words remain, without a link.
   edits.push([location.endTag.startOffset,location.endTag.endOffset,''],[location.startTag.startOffset,location.startTag.endOffset,'']);
  }
 }
 let output=html;
 for(const [start,end,text] of edits.sort((a,b)=>b[0]-a[0]))output=output.slice(0,start)+text+output.slice(end);
 return output;
}

// Applies record links to every page of a published file set. A first pass
// finds the pages that links with an anchor point to, and reads only those
// pages' element ids, so every anchor in the output exists.
const ANCHORED=/#observanda-record-([0-9a-f-]{36})_([0-9a-f-]{36})~([A-Za-z0-9_:.%-]{1,200})"/g;
const pageIds=html=>new Set([...html.matchAll(/\sid="([^"]{1,200})"/g)].map(match=>match[1]));
export async function applyWebsiteRecordLinks(store,manifest,files,{signal}={}){
 let pages=null;const marked=[],targets=new Set(),read=async content=>(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8');
 for(const [name,content] of files){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=await read(content);
  if(!html.includes('#observanda-record-'))continue;
  pages??=await websiteRecordPages(store,manifest,{signal});marked.push(name);
  for(const match of html.matchAll(ANCHORED)){const destination=pages.get(key(match[1],match[2]));if(destination)targets.add(destination);}
 }
 const anchors=new Map();
 for(const destination of targets){signal?.throwIfAborted();const content=files.get(destination);anchors.set(destination,content===undefined?new Set():pageIds(await read(content)));}
 for(const name of marked){
  signal?.throwIfAborted();const html=await read(files.get(name));
  const output=applyRecordLinks(html,name,pages,anchors);if(output!==html)files.set(name,Buffer.from(output));
 }
}
