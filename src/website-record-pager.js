import path from 'node:path';
import {parse} from 'parse5';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {indexedWebsiteRow} from './website-file-library.js';
import {recordMessages} from './website-record-language.js';
import {readWebsiteMenu} from './website-file-menu.js';

// A record page leads to the record before and after it in the same lab book,
// so a reader can go through a lab book in the order its work happened. A
// record page is a published page that places exactly one record; when a
// record stands alone on several pages, the first is its page, and listings
// that place several records are not record pages. When the website's menu
// leads to every record page of a lab book, those pages follow the menu's
// order, the reading order its author chose (a handbook, a course). Otherwise
// records are ordered by date; records without a date follow, and records of
// one day keep the order of their titles ("Run 2" before "Run 10"). The links
// are added when the website is published or previewed, from the website's own files.

const titles=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const compareRows=(a,b)=>!a.dateFrom!==!b.dateFrom?(a.dateFrom?-1:1):
 (a.dateFrom??'').localeCompare(b.dateFrom??'')||(a.dateTo??'').localeCompare(b.dateTo??'')||titles.compare(a.title,b.title)||a.id.localeCompare(b.id);

// The pages the website's menu leads to, in reading order: each item, then the items under it.
export function menuReadingOrder(html){
 const order=[];
 const visit=items=>{for(const item of items){
  const name=typeof item.href==='string'?item.href.split('#')[0]:'';
  if(name&&!/^[a-z][a-z0-9+.-]*:/i.test(name)){const page=path.posix.normalize(name);if(!order.includes(page))order.push(page);}
  visit(item.children??[]);
 }};
 visit(readWebsiteMenu(html,'index.html').items);return order;
}
// One lab book's record pages in reading order: the menu's, when it leads to all of them.
export function orderRecordPages(rows,menu=[]){
 const at=new Map(menu.map((page,index)=>[page,index]));
 return rows.length&&rows.every(row=>at.has(row.page))?[...rows].sort((a,b)=>at.get(a.page)-at.get(b.page)):[...rows].sort(compareRows);
}
// For each record page of the website: the pages of the records before and after it.
export async function websiteRecordSequence(store,manifest,{signal,source:lookup=id=>store.source(id)}={}){
 const owners=new Map(),books=new Map(),shards=new Map();
 for(const page of manifest.pages){
  if(page.draft||page.archived)continue;
  const rows=page.placements.filter(row=>!row.link&&!row.gallery);
  if(rows.length!==1)continue;
  signal?.throwIfAborted();
  const source=await lookup(rows[0].id),owner=source?.provenance;
  if(!source?.visible||source.target!=='website'||!owner?.workspaceId||!owner?.recordId||!owner.notebookId)continue;
  const key=owner.workspaceId+'_'+owner.recordId;
  if(!owners.has(key))owners.set(key,{page:page.path,source,book:owner.workspaceId+'_'+owner.notebookId});
 }
 for(const entry of owners.values()){
  const row=await indexedWebsiteRow(store,entry.source,{signal,shards});if(!row)continue;
  if(!books.has(entry.book))books.set(entry.book,[]);
  books.get(entry.book).push({id:row.id,title:row.title??entry.source.title,dateFrom:row.dateFrom??null,dateTo:row.dateTo??null,page:entry.page});
 }
 const index=manifest.files?.find(file=>file.name==='index.html');
 const menu=index&&books.size?menuReadingOrder(await store.readText(index,{signal})):[];
 const sequence=new Map();
 for(const unordered of books.values()){
  const rows=orderRecordPages(unordered,menu);
  rows.forEach((row,index)=>sequence.set(row.page,{previous:rows[index-1]??null,next:rows[index+1]??null}));
 }
 return sequence;
}

const outermostRecord=document=>{
 for(const node of descendants(document)){
  if(node.tagName!=='section'||attr(node,'data-observanda-source')===undefined||attr(node,'data-observanda-view')!==undefined)continue;
  let nested=false;for(let parent=node.parentNode;parent;parent=parent.parentNode)if(parent.tagName==='section'&&attr(parent,'data-observanda-source')!==undefined){nested=true;break;}
  if(!nested)return node;
 }
 return null;
};

// Adds the links at the end of the page's record, in the page's own language.
// Inside the record they take the record copy's own styles, which lay them
// out with the site's colours; the site's stylesheet can restyle them.
export function applyRecordPager(html,file,sequence){
 const neighbours=sequence.get(file);if(!neighbours||!neighbours.previous&&!neighbours.next)return html;
 const document=parse(html,{sourceCodeLocationInfo:true}),record=outermostRecord(document),end=record?.sourceCodeLocation?.endTag?.startOffset;
 if(end===undefined)return html;
 const root=[...descendants(document)].find(node=>node.tagName==='html'),message=recordMessages(attr(root,'lang')??'en');
 const link=(rel,target)=>{
  const href=path.posix.relative(path.posix.dirname(file),target.page);
  return '<a rel="'+rel+'" href="'+esc(href)+'"><span data-observanda-label="websiteRecordText:'+rel+'Record">'+esc(message('websiteRecordText',rel+'Record'))+'</span> <strong>'+esc(target.title)+'</strong></a>';
 };
 const nav='<nav class="record-pager" aria-label="'+esc(message('websiteRecordText','recordPager'))+'">'+(neighbours.previous?link('prev',neighbours.previous):'')+(neighbours.next?link('next',neighbours.next):'')+'</nav>';
 return html.slice(0,end)+nav+html.slice(end);
}

// Adds the links to every record page of a published file set.
export async function applyWebsiteRecordPagers(store,manifest,files,{signal,source}={}){
 const sequence=await websiteRecordSequence(store,manifest,{signal,source});
 for(const name of sequence.keys()){
  signal?.throwIfAborted();const content=files.get(name);if(content===undefined)continue;
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=applyRecordPager(html,name,sequence);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
