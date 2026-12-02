import {parse} from 'parse5';
import {movedWebsiteText} from './website-page-paths.js';

// A new page looks like the rest of its website: it starts with the home page's own header
// (its name, logo and menu) and footer, with their links rebased to the new page's address.
// Site regions are placed by their own step, and a header or footer that holds lab book
// content, a linked part or a feed stays on its page: those keep their own identities.
const OWNED=['data-website-region','data-observanda-source','data-observanda-part','data-website-instance','data-website-feed','data-website-feed-source','data-website-source-gallery','data-record-id','data-public-record'];
const elements=node=>(node?.childNodes??[]).filter(child=>child.tagName);
const body=document=>elements(elements(document).find(node=>node.tagName==='html')).find(node=>node.tagName==='body');
function owned(node){
 if(node.attrs?.some(attr=>OWNED.includes(attr.name)))return true;
 return elements(node).some(owned)||(node.content?elements(node.content).some(owned):false);
}
export function inheritPageChrome(html,homeHTML,page){
 if(typeof homeHTML!=='string'||!homeHTML)return html;
 const home=movedWebsiteText(homeHTML,'index.html',page,new Map()),homeBody=body(parse(home,{sourceCodeLocationInfo:true}));
 const chrome=tag=>{
  const found=elements(homeBody).filter(node=>node.tagName===tag);
  const node=tag==='header'?found[0]:found.at(-1),loc=node?.sourceCodeLocation;
  return node&&loc&&!owned(node)?home.slice(loc.startOffset,loc.endOffset):'';
 };
 const header=chrome('header'),footer=chrome('footer');
 if(!header&&!footer)return html;
 const pageBody=body(parse(html,{sourceCodeLocationInfo:true})),own=elements(pageBody);
 if(own.some(node=>node.tagName==='header'||node.tagName==='footer'))return html;
 const main=own.find(node=>node.tagName==='main')?.sourceCodeLocation;
 if(!main)return html;
 return html.slice(0,main.startOffset)+header+html.slice(main.startOffset,main.endOffset)+footer+html.slice(main.endOffset);
}
