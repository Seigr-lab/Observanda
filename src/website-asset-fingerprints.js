import {parse} from 'parse5';
import {contentBuffer,contentHash} from './file-content.js';
import {websiteHTMLByteLimit,websiteLocalURL} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';

// Published pages ask for their stylesheets and scripts with a fingerprint of
// the file's content (style.css?v=…). A browser or a content delivery network
// that kept an earlier copy under the old address then fetches the new file as
// soon as it changes, while unchanged files keep their address and their
// cached copies. Applied last, to the files as they leave the computer.
const sheet=node=>node.tagName==='link'&&(node.attrs.find(a=>a.name==='rel')?.value??'').toLowerCase().split(/\s+/).includes('stylesheet');
const assetAttribute=node=>sheet(node)?'href':node.tagName==='script'?'src':null;

function* nodes(root){
 const pending=[root];
 while(pending.length){const node=pending.pop();yield node;if(node.content)pending.push(node.content);for(const child of node.childNodes??[])if(child.tagName)pending.push(child);}
}

export function fingerprintAssetLinks(html,page,fingerprint){
 const edits=[];
 for(const node of nodes(parse(html,{sourceCodeLocationInfo:true}))){
  const key=assetAttribute(node);if(!key)continue;
  const value=node.attrs.find(a=>a.name===key)?.value,location=node.sourceCodeLocation?.attrs?.[key];
  if(value===undefined||!location||/[?#]/.test(value))continue;
  const name=websiteLocalURL(value,page),print=name&&fingerprint(name);
  if(print)edits.push({start:location.startOffset,end:location.endOffset,text:key+'="'+esc(value+'?v='+print)+'"'});
 }
 for(const {start,end,text} of edits.sort((a,b)=>b.start-a.start))html=html.slice(0,start)+text+html.slice(end);
 return html;
}

// The reverse, for a website that arrives from elsewhere: a stylesheet or
// script link that asks for a file of the website with a query (style.css?v=3,
// as published websites often do) asks for the plain file. Publishing adds its
// own fingerprints again.
export function plainAssetLinks(html,page,exists){
 const edits=[];
 for(const node of nodes(parse(html,{sourceCodeLocationInfo:true}))){
  const key=assetAttribute(node);if(!key)continue;
  const value=node.attrs.find(a=>a.name===key)?.value,location=node.sourceCodeLocation?.attrs?.[key];
  const query=value?.indexOf('?')??-1;if(query<0||!location)continue;
  const plain=value.slice(0,query),name=websiteLocalURL(plain,page);
  if(name&&/\.(?:css|m?js)$/i.test(name)&&exists(name))edits.push({start:location.startOffset,end:location.endOffset,text:key+'="'+esc(plain)+'"'});
 }
 for(const {start,end,text} of edits.sort((a,b)=>b.start-a.start))html=html.slice(0,start)+text+html.slice(end);
 return html;
}

export async function applyAssetFingerprints(files,{signal}={}){
 const names=new Map([...files.keys()].map(name=>[name.toLowerCase(),name]));
 const fingerprint=name=>{
  const own=names.get(name.toLowerCase());if(!own||!/\.(?:css|m?js)$/i.test(own))return null;
  return contentHash(files.get(own)).slice(0,12);
 };
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=fingerprintAssetLinks(html,name,fingerprint);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
