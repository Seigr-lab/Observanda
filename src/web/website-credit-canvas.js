import {OBSERVANDA_REPOSITORY} from './product-links.js';

// The "Powered by Observanda" line every published page ends with, shown in the editor where
// publishing puts it: at the end of the website's footer, else of the page's last footer, else in
// a footer of its own. A footer that already links to Observanda keeps its own wording, so no line
// is shown. The line belongs to the editor only: it cannot be edited or selected and is never saved.
export function showCanvasCredit(doc,line,explanation){
 const body=doc.body;if(!body||typeof line!=='string'||!line)return null;
 const footers=[...body.children].filter(node=>node.localName==='footer'&&!node.hasAttribute('data-observanda-editor'));
 if(footers.some(footer=>[...footer.querySelectorAll('a[href]')].some(link=>link.getAttribute('href').startsWith(OBSERVANDA_REPOSITORY))))return null;
 // Parsed as the page itself is, in a detached document, then taken into the page.
 const parsed=new DOMParser().parseFromString(line,'text/html').body.firstElementChild;if(!parsed)return null;
 const credit=doc.importNode(parsed,true);
 credit.dataset.observandaEditor='credit';credit.setAttribute('contenteditable','false');credit.title=explanation;
 for(const link of credit.querySelectorAll('a'))link.tabIndex=-1;
 const footer=footers.find(node=>node.getAttribute('data-website-region')==='footer')??footers.at(-1);
 if(footer){footer.append(credit);return credit;}
 const own=doc.createElement('footer');own.className='observanda-credit';own.dataset.observandaEditor='credit';own.append(credit);body.append(own);
 return credit;
}
