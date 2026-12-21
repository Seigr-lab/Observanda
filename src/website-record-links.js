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

// The first published page that places each record's visible website copy. Its records map
// tells which record each placed copy shows, so the copy can be given an anchor.
export async function websiteRecordPages(store,manifest,{signal,source:lookup=id=>store.source(id)}={}){
 const pages=new Map(),sources=new Map(),records=new Map();pages.records=records;
 for(const page of manifest.pages){
  if(page.draft)continue;
  for(const row of page.placements){
   if(row.link||row.gallery)continue;signal?.throwIfAborted();
   if(!sources.has(row.id))sources.set(row.id,await lookup(row.id));
   const source=sources.get(row.id),owner=source?.provenance;
   if(!source?.visible||source.target!=='website'||!owner?.workspaceId||!owner?.recordId)continue;
   const id=key(owner.workspaceId,owner.recordId);records.set(row.id,id);if(!pages.has(id))pages.set(id,page.path);
  }
 }
 return pages;
}

// Each record placed on a page can be linked to: the first copy of it on the page carries an id,
// the author's own when its section has one, otherwise one made from the record. Returns the
// page and, for each record it places, the id that leads to it.
export const placedRecordAnchor=recordKey=>'record-'+recordKey.slice(37);
export function anchorPlacedRecords(html,records){
 const places=new Map();
 if(!records?.size||!html.includes('data-observanda-source'))return {html,places};
 const ids=pageIds(html),edits=[];
 for(const node of descendants(parse(html,{sourceCodeLocationInfo:true}))){
  const id=records.get(attr(node,'data-observanda-source')),tag=node.sourceCodeLocation?.startTag;
  if(!id||places.has(id)||!tag)continue;
  const own=attr(node,'id');if(own){places.set(id,own);continue;}
  const anchor=placedRecordAnchor(id);if(ids.has(anchor))continue;
  places.set(id,anchor);ids.add(anchor);edits.push([html[tag.endOffset-2]==='/'?tag.endOffset-2:tag.endOffset-1,' id="'+anchor+'"']);
 }
 let output=html;
 for(const [at,text] of edits.sort((a,b)=>b[0]-a[0]))output=output.slice(0,at)+text+output.slice(at);
 return {html:output,places};
}

// anchors, when given, holds the element ids of destination pages: a section
// or figure anchor the placed page does not have is dropped, keeping the link
// to the page. Without it (a single page served for preview) anchors are kept.
// places holds, for destination pages, the anchor of each record they place: a
// link to the record itself leads there instead of to the top of the page.
export function applyRecordLinks(html,file,pages,anchors=null,places=null){
 if(!html.includes('#observanda-record-'))return html;
 const edits=[];
 for(const node of descendants(parse(html,{sourceCodeLocationInfo:true}))){
  if(node.tagName!=='a')continue;
  const match=MARKER.exec(attr(node,'href')??''),location=node.sourceCodeLocation;if(!match||!location?.startTag)continue;
  const destination=pages.get(key(match[1],match[2]));
  if(destination){
   const fragment=match[3]?(!anchors?.has(destination)||anchors.get(destination).has(match[3])?match[3]:null):places?.has(destination)?places.get(destination).get(key(match[1],match[2]))??null:anchors===null?placedRecordAnchor(key(match[1],match[2])):null;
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
const ANCHORED=/#observanda-record-([0-9a-f-]{36})_([0-9a-f-]{36})(?:~([A-Za-z0-9_:.%-]{1,200}))?"/g;
const pageIds=html=>new Set([...html.matchAll(/\sid="([^"]{1,200})"/g)].map(match=>match[1]));
// Every page that places records gives each of them its anchor first.
export async function applyWebsiteRecordLinks(store,manifest,files,{signal,source}={}){
 const read=async content=>(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8');
 const placing=manifest.pages.filter(page=>!page.draft&&page.placements.some(row=>!row.link&&!row.gallery)&&files.has(page.path));
 let pages=placing.length?await websiteRecordPages(store,manifest,{signal,source}):null;
 const places=new Map();
 for(const page of placing){
  signal?.throwIfAborted();const before=await read(files.get(page.path)),placed=anchorPlacedRecords(before,pages.records);
  if(placed.html!==before)files.set(page.path,Buffer.from(placed.html));places.set(page.path,placed.places);
 }
 const marked=[],targets=new Set();
 for(const [name,content] of files){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=await read(content);
  if(!html.includes('#observanda-record-'))continue;
  pages??=await websiteRecordPages(store,manifest,{signal,source});marked.push(name);
  for(const match of html.matchAll(ANCHORED)){const destination=pages.get(key(match[1],match[2]));if(destination)targets.add(destination);}
 }
 const anchors=new Map();
 for(const destination of targets){signal?.throwIfAborted();const content=files.get(destination);anchors.set(destination,content===undefined?new Set():pageIds(await read(content)));}
 for(const name of marked){
  signal?.throwIfAborted();const html=await read(files.get(name));
  const output=applyRecordLinks(html,name,pages,anchors,places);if(output!==html)files.set(name,Buffer.from(output));
 }
}
