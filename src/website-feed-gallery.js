// A list shown as a gallery: each item is its first shared picture with its title, and a click on
// it opens a pop-up window with the item's details: the picture, the title leading to the item's own
// page, and the item's fields in the order its type gives them. Fields that hold a link become
// links named by the field, so a run of link fields reads as a row of links and the facts between
// them stay in their place. The window is the browser's own pop-up (the popover attribute), so it
// works without scripts, and its words are given the page's language by the page localizer.
import {parseFragment,serializeOuter} from 'parse5';
import {attr,descendants,words} from './website-migration-views.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {feedContentAtPage,feedTitleLink} from './website-feed-template.js';
import {publicationText} from './web/publication-messages.js';
import {embedFromAddress} from './web/website-outgoing.js';

const hidden=node=>node.tagName==='template'||Boolean(node.attrs?.some(a=>a.name==='hidden'||a.name==='aria-hidden'&&a.value==='true'));
const heading=/^h[1-6]$/;
const classes=node=>(attr(node,'class')??'').split(/\s+/);
const webAddress=/^(https?:\/\/|mailto:)\S+$/i;
const newTab='<span class="website-new-tab" data-observanda-label="publication:newTab"> (opens in a new tab)</span>';

// One field of the record's copy: its label, and either the address it links to or its value as shown.
function field(section){
 const elements=(section.childNodes??[]).filter(node=>node.tagName&&!hidden(node));
 const title=elements.find(node=>heading.test(node.tagName)),value=elements.find(node=>node!==title);
 const label=words(title??{}).replace(/\s+/gu,' ').trim();
 if(!label||!value)return null;
 if(classes(value).includes('record-field-link')){
  const link=[...descendants(value)].find(node=>node.tagName==='a');
  const href=attr(link??{},'href')??'';
  if(webAddress.test(href))return {kind:'link',label,href};
 }
 return {kind:'fact',label,value};
}
// Titles name sections the same way whatever their spacing, letter case or composed accents.
export const sectionTitleKey=title=>title.normalize('NFC').replace(/\s+/gu,' ').trim().toLocaleLowerCase('en');
// The text of the record's fields with the given labels, in that order: '' where it has none.
export function recordFieldTexts(html,labels){
 const fields=galleryParts(html).fields;
 return labels.map(label=>{
  const found=fields.find(item=>item.kind==='fact'&&sectionTitleKey(item.label)===sectionTitleKey(label));
  return found?words(found.value).replace(/\s+/gu,' ').trim():'';
 });
}
// One section of the record's copy: its title and what follows it.
function section(node){
 const elements=(node.childNodes??[]).filter(child=>child.tagName&&!hidden(child));
 const title=elements.find(child=>heading.test(child.tagName));
 const label=words(title??{}).replace(/\s+/gu,' ').trim();
 const content=elements.filter(child=>child!==title);
 return label&&content.length?{label,content}:null;
}
// The parts of a record's website copy the gallery shows: its first picture, its fields and the
// sections the list names, in the order the list names them.
export function galleryParts(html,sections=[]){
 let picture=null;const fields=[],wanted=new Map(sections.map((title,index)=>[sectionTitleKey(title),index])),chosen=[];
 (function visit(node){
  if(hidden(node))return;
  const key=attr(node,'data-observanda-part')??'';
  if(key.startsWith('media:')){picture??=[...descendants(node)].find(child=>child.tagName==='img'&&!hidden(child))??null;return;}
  if(key.startsWith('section:field-')){const item=field(node);if(item)fields.push(item);return;}
  if(key.startsWith('section:')&&wanted.size){
   const item=section(node),index=item?wanted.get(sectionTitleKey(item.label)):undefined;
   if(index!==undefined&&!chosen.some(row=>row.index===index)){chosen.push({...item,index});return;}
  }
  for(const child of node.childNodes??[])visit(child);
 })(parseFragment(html));
 return {picture,fields,sections:chosen.sort((a,b)=>a.index-b.index)};
}
// The picture again, with only what it needs to show: its files, its size and the text given here.
function image(picture,{alt,sizes,page,instance}){
 const kept=['src','srcset','width','height'].map(name=>[name,attr(picture,name)]).filter(([,value])=>value);
 const responsive=kept.some(([name])=>name==='srcset')&&/\d+w(\s*,|\s*$)/.test(attr(picture,'srcset'));
 const markup='<img'+kept.map(([name,value])=>' '+name+'="'+esc(value)+'"').join('')+(responsive?' sizes="'+sizes+'"':'')+' alt="'+esc(alt)+'" loading="lazy" decoding="async">';
 return feedContentAtPage(markup,page,instance);
}
function details(fields,page,instance){
 let markup='',group=null,items=[];
 const close=()=>{if(items.length)markup+=group==='link'?'<ul class="website-feed-links">'+items.join('')+'</ul>':'<dl class="website-feed-facts">'+items.join('')+'</dl>';items=[];};
 fields.forEach((item,index)=>{
  if(item.kind!==group){close();group=item.kind;}
  // A link to another website opens in a new tab, and says so to people using a screen reader.
  items.push(item.kind==='link'?'<li><a href="'+esc(item.href)+'"'+(/^https?:/i.test(item.href)?' target="_blank" rel="noopener noreferrer"><span data-observanda-term="profile">'+esc(item.label)+'</span>'+newTab:'><span data-observanda-term="profile">'+esc(item.label)+'</span>')+'</a></li>':
   '<div><dt data-observanda-term="profile">'+esc(item.label)+'</dt><dd>'+feedContentAtPage(serializeOuter(item.value),page,instance+'-'+(index+1))+'</dd></div>');
 });
 close();
 return markup;
}
// A link to a track or an album in Bandcamp's player becomes a Play link: its words name the track, a
// hidden word says what it does, and public-embed.js plays it in the window's own player. Without
// scripts it opens the player in a new tab, and says so. Returns how many links it changed.
function playLinks(root){
 let count=0;
 for(const link of [...descendants(root)].filter(node=>node.tagName==='a')){
  const embed=embedFromAddress(attr(link,'href')??'');
  if(embed?.provider!=='bandcamp')continue;
  const kept=link.attrs.filter(a=>!['href','target','rel','class'].includes(a.name)&&!a.name.startsWith('data-embed'));
  link.attrs=[...kept,{name:'href',value:embed.page},{name:'target',value:'_blank'},{name:'rel',value:'noopener noreferrer'},{name:'class',value:'website-feed-play'},{name:'data-embed-src',value:embed.source}];
  const [icon,label,name,note]=parseFragment('<span class="website-feed-play-icon" aria-hidden="true">▶</span><span class="website-feed-play-label" data-observanda-label="publication:playTrack">Play </span><span class="website-feed-play-name"></span>'+newTab).childNodes;
  name.childNodes=link.childNodes;for(const child of name.childNodes)child.parentNode=name;
  link.childNodes=[icon,label,name,note];for(const child of link.childNodes)child.parentNode=link;
  count++;
 }
 return count;
}
// A chosen section under its own title, after the fields.
function sectionMarkup(item,page,instance){
 return '<section class="website-feed-details-section"><h4>'+esc(item.label)+'</h4>'+item.content.map((node,index)=>feedContentAtPage(serializeOuter(node),page,instance+'-s'+item.index+'-'+(index+1))).join('')+'</section>';
}
// Where a Play link plays: one player for the whole window, kept at its foot while the window
// scrolls, shown once a track is chosen and emptied when the window closes.
const player='<div class="website-feed-player" data-feed-player hidden></div>';
const playNote='<p class="website-feed-play-note" data-observanda-label="publication:playNote">Choose a track to load it in Bandcamp’s player.</p>';
// One item of the gallery. instance names the item on the page; ids inside it start with it.
export function galleryItem({row,html,page,instance,sections:titles=[]}){
 const {picture,fields,sections}=galleryParts(html,titles),plays=sections.reduce((sum,item)=>sum+item.content.reduce((total,node)=>total+playLinks(node),0),0),id='feed-'+instance+'-details',title=esc(row.title??'');
 const cover=picture?image(picture,{alt:'',sizes:'(max-width: 40rem) 50vw, 16rem',page,instance}):'<span class="website-feed-cover-blank" aria-hidden="true"></span>';
 const large=picture?'<div class="website-feed-details-picture">'+image(picture,{alt:attr(picture,'alt')??'',sizes:'(max-width: 40rem) 90vw, 22rem',page,instance})+'</div>':'';
 const label=publicationText('popupClose');
 return '<button type="button" class="website-feed-cover" popovertarget="'+id+'" aria-haspopup="dialog">'+cover+'<span class="website-feed-cover-title">'+title+'</span></button>'+
  '<div class="site-popup website-feed-details" id="'+id+'" popover role="dialog" aria-labelledby="'+id+'-title">'+
  '<div class="website-feed-details-bar"><button type="button" class="site-popup-close website-feed-details-close" popovertarget="'+id+'" popovertargetaction="hide" aria-label="'+esc(label)+'" data-observanda-aria="publication:popupClose"><span aria-hidden="true">×</span></button></div>'+
  '<div class="website-feed-details-body">'+large+'<div class="website-feed-details-text"><h3 id="'+id+'-title">'+feedTitleLink(row,title)+'</h3>'+details(fields,page,instance)+(plays?playNote:'')+sections.map(item=>sectionMarkup(item,page,instance)).join('')+'</div></div>'+(plays?player:'')+'</div>';
}
