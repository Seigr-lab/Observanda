import {parse} from 'parse5';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {attr,descendants} from './website-migration-views.js';
import {menuFoldOutBase,visitMenuFoldOuts} from './web/website-menu-foldouts.js';

// A site menu's fold-outs close each other (web/website-menu-foldouts.js gives
// the names) and start closed. The menu writes them so when it is saved, and
// every page that leaves the editor (the published edition, the preview and
// pictures of pages) gets them from the current engine, so pages stored before
// this rule behave the same without being saved again. Only the start tags of
// the fold-outs change; the rest of the page keeps its bytes.
const parsedTree={children:node=>(node.childNodes??[]).filter(child=>child.tagName),tag:node=>node.tagName};

export function nameMenuFoldOuts(html){
 if(!html.includes('data-website-menu')||!html.includes('<details'))return html;
 const edits=[];let unnamed=0;
 for(const nav of descendants(parse(html,{sourceCodeLocationInfo:true}))){
  if(nav.tagName!=='nav'||attr(nav,'data-website-menu')===undefined)continue;
  const id=attr(nav,'data-website-menu-id'),base=menuFoldOutBase(id,id?0:unnamed);if(!id)unnamed++;
  visitMenuFoldOuts(nav,base,parsedTree,(details,name)=>{
   const tag=details.sourceCodeLocation?.startTag;if(!tag)return;
   const written='name="'+esc(name)+'"',at=tag.attrs??{};
   if(at.open){let start=at.open.startOffset;while(start>tag.startOffset&&/\s/.test(html[start-1]))start--;edits.push({start,end:at.open.endOffset,value:''});}
   if(at.name){if(attr(details,'name')!==name)edits.push({start:at.name.startOffset,end:at.name.endOffset,value:written});}
   else{const end=tag.endOffset-(html[tag.endOffset-2]==='/'?2:1);edits.push({start:end,end,value:' '+written});}
  });
 }
 for(const edit of edits.sort((a,b)=>b.start-a.start))html=html.slice(0,edit.start)+edit.value+html.slice(edit.end);
 return html;
}

// The fold-outs of every page in a published file set.
export async function applyMenuFoldOuts(files,{signal}={}){
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=nameMenuFoldOuts(html);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
