import path from 'node:path';
import {parse} from 'parse5';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';

// A website's shared parts (a contents list in a side region, a footer) show the same links
// on every page. On each published or previewed page, the link that leads to that page is
// marked as the current page (aria-current="page"), so readers and screen readers know where
// they are and the site's stylesheet can show it. The site's menu marks its own links when it
// is saved; lab book records placed on a page are left as they are. Nothing is stored: the
// mark is added to the page as it is published or previewed, from the website's own files.

const shared=node=>{
 for(let n=node.parentNode;n;n=n.parentNode){
  if(attr(n,'data-observanda-source')!==undefined||attr(n,'data-website-menu')!==undefined)return false;
  if(attr(n,'data-website-instance')!==undefined||attr(n,'data-website-region')!==undefined)return true;
 }
 return false;
};
const target=(file,href)=>{
 if(typeof href!=='string'||!href||href.startsWith('#')||href.startsWith('/')||/^[a-z][a-z0-9+.-]*:/i.test(href))return null;
 const name=href.split(/[?#]/)[0];
 return name?path.posix.normalize(path.posix.join(path.posix.dirname(file),name)):null;
};

export function markCurrentLinks(html,file){
 if(!html.includes('data-website-instance')&&!html.includes('data-website-region'))return html;
 const edits=[];
 for(const node of descendants(parse(html,{sourceCodeLocationInfo:true}))){
  if(node.tagName!=='a'||attr(node,'aria-current')!==undefined||target(file,attr(node,'href'))!==file||!shared(node))continue;
  const end=node.sourceCodeLocation?.startTag?.endOffset;if(end===undefined)continue;
  edits.push(end-1);
 }
 for(const at of edits.sort((a,b)=>b-a))html=html.slice(0,at)+' aria-current="page"'+html.slice(at);
 return html;
}

// Marks the current page's links in every page of a published file set.
export async function applyCurrentLinks(files,{signal}={}){
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=markCurrentLinks(html,name);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
