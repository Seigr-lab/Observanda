// Where logos appear on a website page, shared by publishing (src/website-logos.js) and the
// editor, which shows the same logos in the same places without saving them.
// Besides its Logos blocks, a page shows its logos where their place says: by default inside the
// header's link to the home page, before the website's name; without such a link at the start of the
// header; without a header at the top.

// Zero-specificity rules, so any style the author writes takes precedence.
export const LOGOS_CSS=':where(.site-logos){display:flex;flex-wrap:wrap;align-items:center;gap:.75rem;margin:.75rem auto;padding:0 1rem;max-width:72rem}\n'+
 ':where(.site-logos:empty){display:none}\n'+
 ':where(.site-logos img){display:block;width:auto;height:auto;max-height:4rem;max-width:12rem}\n'+
 ':where(header .site-logos){display:inline-flex;vertical-align:middle;gap:.5rem;margin:0 .5em 0 0;padding:0;max-width:none}\n'+
 ':where(header .site-logos img){max-height:1.5em;max-width:8em}\n';

// How a set of logos is shown, kept on its template: `place` is where a page without a Logos block
// shows them (beside the website's name, at the top of the page, or only in Logos blocks), and
// `height` their height in pixels (none: the stylesheet's default).
export const logoPlaces=['name','top','blocks'];
export const logoHeights={min:16,max:240};
export function logoOptions(read){
 const place=read('data-logo-place'),height=Number(read('data-logo-height'));
 return {place:logoPlaces.includes(place)?place:'name',height:Number.isInteger(height)&&height>=logoHeights.min&&height<=logoHeights.max?height:null};
}
export const logoImageStyle=height=>height?'height:'+height+'px;width:auto;max-height:none;max-width:none':'';
// A link to the website's home page, written relative to the page `file`.
export function isHomeLink(href,file){
 if(typeof href!=='string'||!href||href.startsWith('#'))return false;
 try{
  const base=new URL(file,'https://website.invalid/'),url=new URL(href,base);
  return url.origin===base.origin&&(url.pathname==='/'||url.pathname==='/index.html');
 }catch{return false;}
}

const EDITOR='logos';

// Shows the logos a page will publish with, as editor-only marks that are never saved.
// `home` are the website's logos ({name, alt}, from the site root) and `homeOptions` how they show;
// the page's own logos and options come from its template.
export function markWebsiteLogos(doc,{home=[],homeOptions={place:'name',height:null},page='index.html'}={}){
 if(!doc?.body)return;
 for(const node of doc.querySelectorAll('[data-observanda-editor="'+EDITOR+'"]'))node.remove();
 const prefix='../'.repeat(page.split('/').length-1);
 const template=doc.querySelector('template[data-observanda-page-logos]');
 const own=template?[...template.content.querySelectorAll('img[src]')].slice(0,4).map(image=>({src:image.getAttribute('src'),alt:image.getAttribute('alt')??''})):[];
 const website=home.map(logo=>({src:prefix+logo.name,alt:logo.alt}));
 const sized=logos=>logos.map(logo=>({...logo,height:(logos===own?ownOptions:homeOptions)?.height??null}));
 const mark=(tag,logos)=>{
  const node=doc.createElement(tag);node.className='site-logos';node.dataset.observandaEditor=EDITOR;node.contentEditable='false';
  for(const logo of logos){const image=doc.createElement('img');image.src=logo.src;image.alt=logo.alt;const style=logoImageStyle(logo.height);if(style)image.setAttribute('style',style);node.append(image);}
  return node;
 };
 const ownOptions=template?logoOptions(name=>template.getAttribute(name)):null;
 const blocks=[...doc.querySelectorAll('[data-observanda-logos]')].filter(node=>!node.closest('[data-observanda-editor]'));
 let shown=false;
 for(const block of blocks){
  const logos=sized(block.getAttribute('data-observanda-logos')==='home'?website:own.length?own:website);
  if(!logos.length)continue;
  // Inside a Logos block the pictures stand on their own, without a second box around them.
  const node=mark('span',logos);node.style.display='contents';block.append(node);shown=true;
 }
 const logos=sized(own.length?own:website),place=(own.length?ownOptions:homeOptions)?.place??'name';
 if(logos.length&&place!=='blocks'){
  const children=[...doc.body.children].filter(node=>!node.matches('[data-observanda-editor]')),header=children.find(node=>node.localName==='header');
  if(header&&place==='name'){
   const link=[...header.querySelectorAll('a[href]')].find(node=>isHomeLink(node.getAttribute('href'),page));
   (link??header).prepend(mark('span',logos));
  }else{
   const first=children[0],skip=first?.localName==='a'&&(first.getAttribute('href')??'').startsWith('#');
   if(skip)first.after(mark('div',logos));else doc.body.prepend(mark('div',logos));
  }
  shown=true;
 }
 if(shown){const style=doc.createElement('style');style.dataset.observandaEditor=EDITOR;style.textContent=LOGOS_CSS;doc.head?.append(style);}
}
