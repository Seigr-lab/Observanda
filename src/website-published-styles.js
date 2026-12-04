import path from 'node:path';
import {parse} from 'parse5';
import {contentBuffer,contentHash} from './file-content.js';
import {websiteHTMLByteLimit,websiteLocalURL} from './website-file-policy.js';
import {websiteCSSByteLimit} from './web/website-css-urls.js';
import {movedWebsiteText} from './website-page-paths.js';

// The published edition keeps its stylesheets in one folder, and only the ones that style something.
// The editor keeps its own layout (a sheet for every page, beside the pages), and so do its preview
// and its website check, which report findings in the author's own files. The layout is applied only
// to the files that leave the computer, after every other published page change.
export const PUBLISHED_STYLES='styles';
// Comments, white space and a character set declaration style nothing.
const styles=css=>css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g,'').replace(/@charset\s+"[^"]*"\s*;/gi,'').trim()!=='';
const text=async(content,signal,maxBytes)=>(await contentBuffer(content,{signal,maxBytes})).toString('utf8');
const sheetLink=node=>node.tagName==='link'&&(node.attrs.find(a=>a.name==='rel')?.value??'').toLowerCase().split(/\s+/).includes('stylesheet');

function withoutLinks(html,page,dropped){
 const edits=[],pending=[parse(html,{sourceCodeLocationInfo:true})];
 while(pending.length){
  const node=pending.pop();
  if(sheetLink(node)){
   const href=node.attrs.find(a=>a.name==='href')?.value,loc=node.sourceCodeLocation;
   if(href!==undefined&&loc&&dropped.has(websiteLocalURL(href,page)?.toLowerCase()))edits.push(loc);
  }
  if(node.content)pending.push(node.content);
  for(const child of node.childNodes??[])if(child.tagName)pending.push(child);
 }
 edits.sort((a,b)=>b.startOffset-a.startOffset);
 for(const {startOffset,endOffset} of edits)html=html.slice(0,startOffset)+html.slice(endOffset);
 return html;
}

// Where each saved stylesheet is published, given every published file name and each sheet's text.
export class PublishedStyleLayout{
 constructor(names,sheets){
  this.dropped=new Set();const kept=new Map();
  for(const [name,css] of sheets)if(styles(css))kept.set(name,css);else this.dropped.add(name.toLowerCase());
  // Sheets already in the folder keep their place; the rest move into it unless the name is taken.
  const taken=new Set(names.filter(name=>!sheets.has(name)).map(name=>name.toLowerCase()));
  const inside=name=>name.toLowerCase().startsWith(PUBLISHED_STYLES+'/');
  this.target=new Map();
  for(const name of [...kept.keys()].sort((a,b)=>inside(b)-inside(a)||a.localeCompare(b))){
   const wanted=inside(name)?name:PUBLISHED_STYLES+'/'+name,free=!taken.has(wanted.toLowerCase());
   this.target.set(name,free?wanted:name);taken.add((free?wanted:name).toLowerCase());
  }
  // Sheets with the same text in the same folder are published once, under a name taken from that text.
  const groups=new Map();
  for(const [name,css] of kept){const key=path.posix.dirname(this.target.get(name))+'\0'+contentHash(Buffer.from(css));groups.set(key,[...(groups.get(key)??[]),name]);}
  for(const [key,members] of groups){
   if(members.length<2)continue;
   const [directory,hash]=key.split('\0'),shared=path.posix.join(directory,'shared-'+hash.slice(0,16)+'.css');
   if(taken.has(shared.toLowerCase()))continue;
   taken.add(shared.toLowerCase());for(const name of members)this.target.set(name,shared);
  }
  this.moved=new Map([...this.target].filter(([name,to])=>name!==to).map(([name,to])=>[name.toLowerCase(),to]));
 }
 get changes(){return this.moved.size>0||this.dropped.size>0;}
 // A saved page's or stylesheet's text as published.
 text(name,value){
  if(!this.changes)return value;
  if(name.endsWith('.css')){const to=this.target.get(name)??name;return to===name?value:movedWebsiteText(value,name,to,this.moved);}
  if(!name.endsWith('.html')||!/\.css/i.test(value))return value;
  const html=this.dropped.size?withoutLinks(value,name,this.dropped):value;
  return this.moved.size?movedWebsiteText(html,name,name,this.moved):html;
 }
}

export async function applyPublishedStyles(files,{signal}={}){
 const sheets=new Map();
 for(const [name,content] of files)if(name.endsWith('.css')){signal?.throwIfAborted();sheets.set(name,await text(content,signal,websiteCSSByteLimit));}
 const layout=new PublishedStyleLayout([...files.keys()],sheets);
 if(!layout.changes)return layout;
 for(const name of sheets.keys())files.delete(name);
 for(const [name,css] of sheets){const to=layout.target.get(name);if(to&&!files.has(to))files.set(to,Buffer.from(layout.text(name,css)));}
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=await text(content,signal,websiteHTMLByteLimit),output=layout.text(name,html);
  if(output!==html)files.set(name,Buffer.from(output));
 }
 return layout;
}

