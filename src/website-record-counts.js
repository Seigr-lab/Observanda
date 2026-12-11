import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {resolveLanguage} from './web/i18n/runtime.js';
import {enumerateFeedMembers} from './website-feed-query.js';
import {savedSearchFile} from './website-saved-searches.js';

// The number of records a list or a saved search of the website holds, written into an element of a
// page: <span data-website-count="list:<list id>">12</span> or data-website-count="search:<id>".
// The page keeps the number it was last given; the preview and the published files get the current
// one, in the page's language, like the list itself.
export const countAttribute='data-website-count';
const countKey=/^(list|search):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

async function savedSearches(store,siteId,signal){
 const entries=(await store.control(savedSearchFile(siteId),{missing:true,signal}))??[];
 if(!Array.isArray(entries))throw new AppError('FORMAT');
 return entries;
}
// The count for one key, or null when the website has no such list or saved search: the element
// then keeps the number it holds.
export async function recordCount(store,manifest,key,{signal,cache=new Map()}={}){
 const match=countKey.exec(typeof key==='string'?key:'');if(!match)return null;
 if(cache.has(key))return cache.get(key);
 const [,kind,id]=match;let count=null;
 if(kind==='list')count=manifest.feeds?.find(feed=>feed.id===id)?.members.length??null;
 else{
  const entry=(await savedSearches(store,manifest.id,signal)).find(row=>row.id===id);
  if(entry)count=(await enumerateFeedMembers(store,entry.criteria,{signal,reading:true})).length;
 }
 cache.set(key,count);return count;
}
// What an author can count: every list of the website and every saved search, by name.
export async function recordCountChoices(store,siteId,{signal}={}){
 return store.scope(async()=>{
  const manifest=await store.current(siteId);
  const lists=(manifest.feeds??[]).map(feed=>({key:'list:'+feed.id,label:feed.heading,path:feed.path,count:feed.members.length}));
  const searches=(await savedSearches(store,siteId,signal)).map(entry=>({key:'search:'+entry.id,label:entry.name}));
  return {revision:manifest.revision,lists,searches};
 },{signal});
}
export async function recordCountOf(store,siteId,{key,signal}={}){
 if(!countKey.test(typeof key==='string'?key:''))throw new AppError('INVALID',[{field:'key'}]);
 return store.scope(async()=>{
  const manifest=await store.current(siteId),count=await recordCount(store,manifest,key,{signal});
  if(count===null)throw new AppError('NOT_FOUND');
  return {key,count};
 },{signal});
}
// Writes the current counts into one page.
export async function applyRecordCounts(store,manifest,html,{signal,cache=new Map()}={}){
 if(typeof html!=='string'||!html.includes(countAttribute))return html;
 const tree=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(tree)];
 const root=nodes.find(node=>node.tagName==='html'),format=new Intl.NumberFormat(resolveLanguage(attr(root??{},'lang')??'en')),changes=[];
 for(const node of nodes){
  const key=attr(node,countAttribute),loc=node.sourceCodeLocation;
  if(key===undefined||!loc?.startTag||!loc.endTag)continue;
  // Only an element that holds the number alone is rewritten, so authored markup is never lost.
  if(node.childNodes.some(child=>child.nodeName!=='#text'))continue;
  const count=await recordCount(store,manifest,key,{signal,cache});
  if(count!==null)changes.push({start:loc.startTag.endOffset,end:loc.endTag.startOffset,text:esc(format.format(count))});
 }
 let output=html;
 for(const change of changes.sort((a,b)=>b.start-a.start))output=output.slice(0,change.start)+change.text+output.slice(change.end);
 return output;
}
// The published files get the counts of the published revision.
export async function applyWebsiteRecordCounts(store,manifest,files,{signal}={}){
 const cache=new Map();
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=await applyRecordCounts(store,manifest,html,{signal,cache});
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
