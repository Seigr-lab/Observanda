// Page security: with the website's switch on (src/website-options.js pageSecuritySettings), every
// published page that has no policy tag of its own gets one, so a visitor's browser lets it load
// only what it uses: the website's own files, the addresses its forms send to, the players and
// maps it embeds, the script addresses its author listed and, on a website served by Cloudflare,
// Cloudflare's visitor counting. The tag is added only to the published copy; pages as saved and
// edited never carry it, and an import of the published website takes it out again.
import {parse} from 'parse5';
import {contentBuffer} from './file-content.js';
import {pageOrigins,websiteHTMLByteLimit} from './website-file-policy.js';
import {publishedPagePolicy} from './web/website-outgoing.js';
import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {cloudflareLinked,pageSecuritySettings,withPageSecurity} from './website-options.js';

export const PUBLISHED_POLICY_MARK='data-observanda-page-security';
const isPolicy=node=>node.tagName==='meta'&&node.attrs.some(a=>a.name==='http-equiv'&&a.value.toLowerCase()==='content-security-policy');
const find=(node,test)=>{if(test(node))return node;for(const child of node.childNodes??[]){const found=find(child,test);if(found)return found;}return null;};
const escape=value=>value.replaceAll('&','&amp;').replaceAll('"','&quot;');

// The page with its policy tag, written right after its character set (or at the start of its
// head) so it applies to everything the page loads. A page with a policy of its own keeps it.
export function withPublishedPolicy(html,{analytics=false}={}){
 const root=parse(html,{sourceCodeLocationInfo:true});
 if(find(root,isPolicy))return html;
 const head=find(root,node=>node.tagName==='head');if(!head?.sourceCodeLocation?.startTag)return html;
 const charset=head.childNodes.find(node=>node.tagName==='meta'&&node.attrs.some(a=>a.name==='charset'));
 const at=(charset?.sourceCodeLocation??head.sourceCodeLocation.startTag).endOffset;
 const {forms,frames,scripts}=pageOrigins(root);
 const tag='<meta http-equiv="Content-Security-Policy" content="'+escape(publishedPagePolicy(forms,frames,scripts,{analytics}))+'" '+PUBLISHED_POLICY_MARK+'>';
 return html.slice(0,at)+tag+html.slice(at);
}
// The page as its author saved it: without the tag publishing added.
export function withoutPublishedPolicy(html){
 if(!html.includes(PUBLISHED_POLICY_MARK))return html;
 const root=parse(html,{sourceCodeLocationInfo:true}),spans=[];
 (function visit(node){
  if(isPolicy(node)&&node.attrs.some(a=>a.name===PUBLISHED_POLICY_MARK)&&node.sourceCodeLocation)spans.push([node.sourceCodeLocation.startOffset,node.sourceCodeLocation.endOffset]);
  for(const child of node.childNodes??[])visit(child);
 })(root);
 return spans.reverse().reduce((text,[start,end])=>text.slice(0,start)+text.slice(end),html);
}

export async function applyPageSecurity(manifest,files,{signal}={}){
 if(!pageSecuritySettings(manifest).enabled)return;
 const analytics=cloudflareLinked(manifest);
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=withPublishedPolicy(html,{analytics});
  if(output!==html)files.set(name,Buffer.from(output));
 }
}

// Turns the website's page security on or off. It changes only the published copies of pages, so
// nothing on the website needs to change first.
export async function savePageSecurity(store,siteId,{expectedRevision,path='index.html',enabled,signal}={}){
 if(!researchId(siteId)||typeof expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(expectedRevision))throw new AppError('INVALID');
 withPageSecurity({},{enabled});
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);
  return store.present(await store.commit(withPageSecurity(manifest,{enabled}),{signal}),path,{signal});
 },{write:true,signal});
}
