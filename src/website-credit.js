import {parse} from 'parse5';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {recordMessages} from './website-record-language.js';
import {OBSERVANDA_REPOSITORY} from './web/product-links.js';

// Every published page ends with "Powered by Observanda", linked to the
// project's repository, in the page's own language. The line closes the
// page's footer (the site footer region when the page has one); a page
// without a footer gets one holding only the line. A footer that already
// links to the repository keeps its own wording. The line is added when the
// website is published or previewed, so no saved page has to carry it.
const elements=node=>(node?.childNodes??[]).filter(child=>child.tagName);
const linksHome=node=>[...descendants(node)].some(child=>child.tagName==='a'&&(attr(child,'href')??'').startsWith(OBSERVANDA_REPOSITORY));

export function creditLine(language){
 // No margins of its own: placed in a footer that lays its items out in a row, it lines up with them.
 return '<p class="observanda-credit" style="margin: 0"><a href="'+esc(OBSERVANDA_REPOSITORY)+'" target="_blank" rel="noopener noreferrer">'+esc(recordMessages(language)('websiteRecordText','poweredBy'))+'</a></p>';
}

// The line in the language a saved page declares, for the editor to show where publishing puts it.
export function pageCreditLine(html){
 return creditLine(/<html\b[^>]*?\slang\s*=\s*["']?([A-Za-z-]+)/i.exec(html)?.[1]??'en');
}

export function applyCredit(html){
 const document=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(document)];
 const body=nodes.find(node=>node.tagName==='body'),end=body?.sourceCodeLocation?.endTag?.startOffset;
 const footers=elements(body).filter(node=>node.tagName==='footer');
 if(end===undefined||footers.some(linksHome))return html;
 const root=nodes.find(node=>node.tagName==='html'),line=creditLine(attr(root,'lang')??'en');
 const footer=footers.find(node=>attr(node,'data-website-region')==='footer')??footers.at(-1);
 // The cookie notice's footer line (website-cookie-notice.js) stays the footer's last row, below the credit.
 const cookies=elements(footer).find(node=>node.tagName==='p'&&(attr(node,'class')??'').split(/\s+/).includes('cookie-footer-line'));
 const close=cookies?.sourceCodeLocation?.startOffset??footer?.sourceCodeLocation?.endTag?.startOffset;
 if(close!==undefined)return html.slice(0,close)+line+html.slice(close);
 return html.slice(0,end)+'<footer class="observanda-credit">'+line+'</footer>'+html.slice(end);
}

export async function applyWebsiteCredit(files,{signal}={}){
 for(const [name,content] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=applyCredit(html);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
