import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {parse} from 'parse5';
import {attr,descendants} from './website-migration-views.js';
import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {escapeWebsiteText as esc} from './website-file-html.js';
import {LANGUAGES,resolveLanguage} from './web/i18n/runtime.js';
import {movedWebsiteText} from './website-page-paths.js';
import {embedProvider} from './web/website-outgoing.js';
import {cookieCategories,embedCookieCategory,embedCookieProviders,consentRecord} from './web/website-cookie-providers.js';
import {PUBLIC_CONSENT_SCRIPT} from './publication-consent.js';
import {cookieNoticeSettings} from './website-options.js';

// The website's cookie notice. Its words are the website's own: the cookie check writes the
// standard text, in the website's language, on a page of the website (the cookie page), where the
// author edits it like any other text. The part of that page marked data-cookie-notice-text is the
// notice itself; publishing places a copy of it on every other page where the author chose (a
// banner at the bottom or top, a corner box or a pop-up window), adds short links to each page's
// footer (the cookie page, and a button that opens the notice) when chosen, links the visitor script (public-consent.js) and marks each player from
// another website with the kind of cookies it uses, so it loads by itself only once accepted. The
// cookie page itself is published only when the author chose a page of its own. Nothing here is
// stored in a page: a site whose content changes gets the notice that fits its current content.
export const CONSENT_SCRIPT='public-consent.js',CONSENT_STYLESHEET='public-consent.css';
export const noticePlaces=Object.freeze(['bottom','top','corner','popup','none']);

const read=async(language,name)=>JSON.parse(await readFile(new URL('./web/locales/'+language+'/'+name+'.json',import.meta.url),'utf8'));
const registry=await read('.','catalogues');
const catalogues=new Map(await Promise.all(LANGUAGES.filter(({id})=>registry.websiteCookies?.includes(id)).map(async({id})=>[id,await read(id,'websiteCookies')])));
// The notice's words in a language a page declares: the website's language when Observanda has
// the notice in it, English otherwise.
export function cookieMessages(language){
 const own=catalogues.get(resolveLanguage(language))??catalogues.get('en'),english=catalogues.get('en');
 return (key,values={})=>String(own[key]??english[key]??key).replace(/\{(\w+)\}/g,(whole,name)=>Object.hasOwn(values,name)?String(values[name]):whole);
}
export const cookieNoticeLanguages=()=>[...catalogues.keys()];


// The notice: a heading, the summary and, when consent is needed, the choice by kind of cookies.
function noticeBlock(check,text){
 const kinds=check.kinds,host=cookieCategories.some(kind=>kind!=='necessary'&&check.categories[kind].some(entry=>entry.provider==='host'))||check.unknown.length>0;
 const summary=kinds.length?'summaryConsent':host?'summaryHost':check.categories.necessary.length?'summaryNecessary':'summaryNone';
 const button=(action,key)=>'<button type="button" class="website-button cookie-notice-button" data-cookie-action="'+action+'">'+esc(text(key))+'</button>';
 const choices=kinds.length?'<div class="cookie-notice-choices" data-cookie-choices hidden>'+['necessary',...kinds].map(kind=>
  '<p class="cookie-notice-choice"><label><input type="checkbox" data-cookie-category="'+kind+'"'+(kind==='necessary'?' checked disabled':'')+'> <strong>'+esc(text('category_'+kind))+'</strong></label><br><span>'+esc(text('categoryText_'+kind))+'</span></p>').join('')+'</div>':'';
 const actions=kinds.length?button('accept','actionAccept')+button('reject','actionReject')+button('choose','actionChoose')+button('save','actionSave'):button('close','actionOk');
 return '<section class="cookie-notice-text" id="cookie-choice" data-cookie-notice-text aria-labelledby="cookie-notice-heading">'+
  '<h2 id="cookie-notice-heading">'+esc(text('noticeHeading'))+'</h2><p data-cookie-summary>'+esc(text(summary))+'</p>'+choices+'<p class="cookie-notice-actions">'+actions+'</p></section>';
}
const lifetime=(item,text)=>text('lifetime_'+(item.lifetime??'unknown'));
// The standard text of the cookie page, from the check's result.
export function cookiePageContent(check,{language,checkedOn}){
 const text=cookieMessages(language),rows=[];
 const row=(item,provider)=>'<tr><td>'+esc(item.name)+'</td><td>'+esc(provider)+'</td><td>'+esc(text('kind_'+item.kind))+'</td><td>'+esc(text('purpose_'+(item.purpose??'unknown')))+'</td><td>'+esc(lifetime(item,text))+'</td></tr>';
 for(const kind of cookieCategories)for(const entry of check.categories[kind]??[]){
  const items=entry.items.length?entry.items:[];
  for(const item of items)rows.push({kind,html:row(item,entry.provider==='site'?text('providerSite'):entry.provider==='host'?text('providerHost'):entry.name)});
 }
 const tables=cookieCategories.map(kind=>{
  const own=rows.filter(item=>item.kind===kind);if(!own.length)return '';
  return '<h3>'+esc(text('category_'+kind))+'</h3><p>'+esc(text('categoryText_'+kind))+'</p><div class="cookie-table"><table><thead><tr><th scope="col">'+esc(text('tableName'))+'</th><th scope="col">'+esc(text('tableProvider'))+'</th><th scope="col">'+esc(text('tableKind'))+'</th><th scope="col">'+esc(text('tablePurpose'))+'</th><th scope="col">'+esc(text('tableLifetime'))+'</th></tr></thead><tbody>'+own.map(item=>item.html).join('')+'</tbody></table></div>';
 }).join('');
 const providers=check.embeds.map(embed=>embed.provider).filter((id,index,all)=>all.indexOf(id)===index).map(id=>embedCookieProviders[id]).filter(Boolean);
 const others=providers.length?'<h2>'+esc(text('sectionOther'))+'</h2><p>'+esc(text('otherText',{providers:providers.map(provider=>provider.name).join(', ')}))+'</p><ul>'+providers.map(provider=>'<li><a href="'+esc(provider.policy)+'" target="_blank" rel="noopener noreferrer">'+esc(text('policyLink',{provider:provider.name}))+'</a></li>').join('')+'</ul>':'';
 const targets=[...new Set(check.forms.map(form=>form.target).filter(Boolean))];
 const forms=targets.length?'<h2>'+esc(text('sectionForms'))+'</h2><p>'+esc(text('formsText',{targets:targets.join(', ')}))+'</p>':'';
 // Until the published website is checked, what its host adds is not known.
 const host=check.live?'':'<p>'+esc(text('hostNote'))+'</p>';
 const unknown=check.unknown.length?'<h3>'+esc(text('category_unknown'))+'</h3><p>'+esc(text('categoryText_unknown'))+'</p><div class="cookie-table"><table><thead><tr><th scope="col">'+esc(text('tableName'))+'</th><th scope="col">'+esc(text('tableProvider'))+'</th><th scope="col">'+esc(text('tableKind'))+'</th><th scope="col">'+esc(text('tablePurpose'))+'</th><th scope="col">'+esc(text('tableLifetime'))+'</th></tr></thead><tbody>'+check.unknown.map(item=>row(item,text('providerHost'))).join('')+'</tbody></table></div>':'';
 const stored=rows.length||unknown?tables+unknown:'<p>'+esc(text('noneStored'))+'</p>';
 const date=new Intl.DateTimeFormat(resolveLanguage(language),{dateStyle:'long',timeZone:'UTC'}).format(new Date(checkedOn+'T00:00:00Z'));
 return '<h1>'+esc(text('pageTitle'))+'</h1><p>'+esc(text('pageIntro'))+'</p>'+noticeBlock(check,text)+
  '<h2>'+esc(text('sectionWhat'))+'</h2>'+stored+host+others+forms+'<p class="cookie-checked">'+esc(text('checkedOn',{date}))+'</p>';
}

// The notice block of a cookie page, as stored on it: its whole markup, the text of its heading
// and the name of the footer's button that opens it.
export function cookieNoticeBlock(html){
 const document=parse(html,{sourceCodeLocationInfo:true});
 const block=[...descendants(document)].find(node=>node.tagName==='section'&&attr(node,'data-cookie-notice-text')!==undefined);
 if(!block?.sourceCodeLocation?.endTag)return null;
 const text=node=>[...descendants(node)].filter(child=>child.nodeName==='#text').map(child=>child.value).join('').replace(/\s+/g,' ').trim();
 const inner=html.slice(block.sourceCodeLocation.startTag.endOffset,block.sourceCodeLocation.endTag.startOffset);
 const find=test=>[...descendants(block)].find(test);
 return {
  inner,
  heading:text(find(node=>/^h[1-6]$/.test(node.tagName))??{childNodes:[]}),
  // The footer's button that opens the notice again is named in the cookie page's language.
  settings:cookieMessages(attr([...descendants(document)].find(node=>node.tagName==='html')??{attrs:[]},'lang')||'en')('footerSettings')
 };
}

const elements=node=>(node?.childNodes??[]).filter(child=>child.tagName);
const insertAt=(html,edits)=>edits.sort((a,b)=>b.at-a.at).reduce((out,edit)=>out.slice(0,edit.at)+edit.text+out.slice(edit.at),html);
// One page with the notice: the floating copy, the footer line, the marks on players, and the
// script and stylesheet. plan comes from cookieNoticePlan.
export function applyCookieNoticePage(html,name,plan){
 if(!plan)return html;
 const document=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(document)];
 const head=nodes.find(node=>node.tagName==='head'),body=nodes.find(node=>node.tagName==='body');
 if(!head?.sourceCodeLocation?.endTag||!body?.sourceCodeLocation?.startTag||!body.sourceCodeLocation.endTag)return html;
 const language=attr(nodes.find(node=>node.tagName==='html'),'lang')??plan.language;
 const own=plan.pages.get(name),notice=own??plan.notice(language),edits=[],base=path.posix.dirname(name);
 if(!notice)return html;
 const relative=target=>path.posix.relative(base,target)||path.posix.basename(target);
 for(const node of nodes){
  if(node.tagName!=='figure'||attr(node,'data-cookie-category')!==undefined)continue;
  const provider=embedProvider(attr(node,'data-embed-src')),kind=provider&&embedCookieCategory(provider);
  if(kind)edits.push({at:node.sourceCodeLocation.startTag.endOffset-1,text:' data-cookie-category="'+kind+'"'});
 }
 const version=esc(plan.kinds.join(' '));
 // The footer never repeats the notice: it holds short links only. A button there opens the notice
 // again, for the choice of kinds, or for the notice itself when the footer is its only way in.
 const opener=!own&&(plan.kinds.length>0&&plan.place!=='none'||plan.footer&&!plan.page);
 // With no banner, the notice waits on the page as a pop-up window that only that button opens.
 const place=!own&&plan.place==='none'&&opener?'request':plan.place;
 if(!own&&place!=='none'){
  const inner=movedWebsiteText(notice.inner,notice.path,name,new Map());
  const label=esc(notice.heading||'Cookies');
  const markup=place==='popup'||place==='request'
   ?'<dialog class="cookie-notice cookie-notice-popup" data-cookie-notice="'+place+'" data-cookie-version="'+version+'" aria-label="'+label+'">'+inner+'</dialog>'
   :'<div class="cookie-notice cookie-notice-'+place+'" data-cookie-notice="'+place+'" data-cookie-version="'+version+'" role="region" aria-label="'+label+'" hidden>'+inner+'</div>';
  edits.push(place==='top'?{at:body.sourceCodeLocation.startTag.endOffset,text:markup}:{at:body.sourceCodeLocation.endTag.startOffset,text:markup});
 }
 // The notice on the cookie page keeps the kinds the website uses now.
 if(own){
  const section=nodes.find(node=>node.tagName==='section'&&attr(node,'data-cookie-notice-text')!==undefined);
  if(section&&attr(section,'data-cookie-version')===undefined)edits.push({at:section.sourceCodeLocation.startTag.endOffset-1,text:' data-cookie-version="'+version+'"'});
 }
 if(plan.footer||plan.page){
  const parts=[];
  if(plan.page&&!own)parts.push('<a href="'+esc(relative(plan.path))+'">'+esc(notice.heading||'Cookies')+'</a>');
  if(opener){
   const label=plan.kinds.length&&notice.settings?notice.settings:notice.heading||'Cookies';
   parts.push('<button type="button" class="cookie-footer-settings" data-cookie-open hidden>'+esc(label)+'</button>');
  }
  if(parts.length){
   const line='<p class="cookie-footer-line">'+parts.join(' ')+'</p>';
   const footers=elements(body).filter(node=>node.tagName==='footer'),footer=footers.find(node=>attr(node,'data-website-region')==='footer')??footers.at(-1);
   edits.push(footer?.sourceCodeLocation?.endTag?{at:footer.sourceCodeLocation.endTag.startOffset,text:line}:{at:body.sourceCodeLocation.endTag.startOffset,text:'<footer class="cookie-footer">'+line+'</footer>'});
  }
 }
 edits.push({at:head.sourceCodeLocation.endTag.startOffset,text:'<link rel="stylesheet" href="'+esc(relative(CONSENT_STYLESHEET))+'"><script defer src="'+esc(relative(CONSENT_SCRIPT))+'"></script>'});
 return insertAt(html,edits.filter(edit=>edit.text));
}

// What publishing needs to place the notice: the author's choices, the cookie page and its
// translations, and the kinds of cookies the website's content uses now. Null without a notice.
// found: the kinds of cookies of the players the published pages hold.
export async function cookieNoticePlan(manifest,readPage,{found=[],signal}={}){
 const settings=cookieNoticeSettings(manifest);
 if(!settings)return null;
 const page=manifest.pages.find(row=>row.pageId===settings.page&&!row.archived);
 if(!page)return null;
 const group=(manifest.discovery?.translations??[]).find(row=>row.pages.includes(page.pageId));
 const members=[page,...(group?manifest.pages.filter(row=>row.pageId!==page.pageId&&group.pages.includes(row.pageId)&&!row.archived):[])];
 const notices=new Map();
 for(const member of members){
  signal?.throwIfAborted();
  const html=await readPage(member.path);if(html===null)continue;
  const block=cookieNoticeBlock(html);if(!block)continue;
  const language=resolveLanguage(attr([...descendants(parse(html))].find(node=>node.tagName==='html'),'lang')??'en');
  notices.set(member.path,{...block,path:member.path,language});
 }
 const main=notices.get(page.path)??[...notices.values()][0];
 if(!main)return null;
 const byLanguage=new Map([...notices.values()].map(notice=>[notice.language,notice]));
 // Only players can wait for a choice: what the host itself sets reaches the visitor before any script.
 const kinds=new Set(found);
 return {
  place:settings.notice,footer:settings.footer,page:settings.ownPage,path:page.path,language:main.language,
  kinds:cookieCategories.filter(kind=>kinds.has(kind)),
  pages:new Map([...notices].map(([name,notice])=>[name,notice])),
  notice:language=>byLanguage.get(resolveLanguage(language))??main
 };
}

// The kinds of cookies, other than strictly necessary ones, of the players a page holds.
export function embedKinds(html){
 const kinds=new Set();
 for(const match of html.matchAll(/data-embed-src="([^"]+)"/g)){const kind=embedCookieCategory(embedProvider(match[1].replaceAll('&amp;','&')));if(kind&&kind!=='necessary')kinds.add(kind);}
 return kinds;
}
// Every published page with the notice, and the script and stylesheet it links.
// stored reads a page the website does not publish, such as a cookie page that is not a page of its own.
export async function applyCookieNotice(manifest,files,{stored,signal}={}){
 const text=async name=>{const content=files.get(name);return content===undefined?null:(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8');};
 if(!cookieNoticeSettings(manifest))return [];
 const found=new Set();
 for(const [name] of files)if(name.endsWith('.html'))for(const kind of embedKinds(await text(name)))found.add(kind);
 const plan=await cookieNoticePlan(manifest,async name=>files.has(name)?text(name):stored?stored(name):null,{found,signal});
 if(!plan)return [];
 for(const [name] of [...files]){
  if(!name.endsWith('.html'))continue;signal?.throwIfAborted();
  const html=await text(name),output=applyCookieNoticePage(html,name,plan);
  if(output!==html)files.set(name,Buffer.from(output));
 }
 files.set(CONSENT_SCRIPT,Buffer.from(PUBLIC_CONSENT_SCRIPT));
 files.set(CONSENT_STYLESHEET,Buffer.from(CONSENT_CSS));
 return [CONSENT_SCRIPT,CONSENT_STYLESHEET];
}

// The notice's look, in the website's own colours and corners (the site's --page-* and --accent
// tokens, as the embed card uses), above the page on every screen size. On a phone a banner and a
// corner box span the width and scroll when the text is long.
export const CONSENT_CSS=[
 '.cookie-notice{box-sizing:border-box;z-index:2147483000;color:var(--page-text,#1f1f1f);background:var(--page-surface,#fff);border:1px solid var(--page-border,#c8c8c8);border-radius:var(--corner-radius,.5rem);box-shadow:0 .5rem 2rem rgb(0 0 0 / .2);padding:1rem 1.25rem;max-block-size:min(80vh,40rem);overflow:auto}',
 '.cookie-notice[hidden]{display:none}',
 '.cookie-notice-bottom,.cookie-notice-top{position:fixed;inset-inline:max(.75rem,env(safe-area-inset-left));margin-inline:auto;max-inline-size:60rem}',
 '.cookie-notice-bottom{inset-block-end:max(.75rem,env(safe-area-inset-bottom))}',
 '.cookie-notice-top{inset-block-start:.75rem}',
 '.cookie-notice-corner{position:fixed;inset-block-end:max(.75rem,env(safe-area-inset-bottom));inset-inline-end:max(.75rem,env(safe-area-inset-right));inline-size:min(24rem,calc(100vw - 1.5rem))}',
 '.cookie-notice-popup{inline-size:min(36rem,calc(100vw - 2rem));padding:1.25rem 1.5rem}',
 '.cookie-notice-popup::backdrop{background:rgb(0 0 0 / .45)}',
 '.cookie-notice h2,.cookie-notice-text h2{margin-block:0 .5rem;font-size:1.15em}',
 '.cookie-notice p{margin-block:.5rem}',
 '.cookie-notice-actions{display:flex;flex-wrap:wrap;gap:.5rem;margin-block-start:.75rem}',
 '.cookie-notice-button{font:inherit;cursor:pointer;min-block-size:2.75rem;padding:.55rem 1rem;border:1px solid var(--accent,#2a6f97);border-radius:var(--corner-radius,.5rem);background:var(--page-surface,#fff);color:var(--accent,#2a6f97)}',
 '.cookie-notice-button[data-cookie-action="accept"],.cookie-notice-button[data-cookie-action="close"],.cookie-notice-button[data-cookie-action="save"]{background:var(--accent,#2a6f97);color:#fff}',
 '.cookie-notice-button[hidden]{display:none}',
 '.cookie-notice-choices[hidden]{display:none}',
 '.cookie-notice-choice label{cursor:pointer}',
 '.cookie-notice-choice input{inline-size:1.1rem;block-size:1.1rem;vertical-align:-.15rem}',
 '.cookie-notice-text{margin-block:1.5rem;padding:1rem 1.25rem;border:1px solid var(--page-border,#c8c8c8);border-radius:var(--corner-radius,.5rem)}',
 '.cookie-table{overflow-x:auto}.cookie-table table{border-collapse:collapse;inline-size:100%}.cookie-table th,.cookie-table td{text-align:start;padding:.4rem .6rem;border-block-end:1px solid var(--page-border,#c8c8c8);vertical-align:top}',
 // The footer line holds short links only, so it takes its place among the footer's other items.
 '.cookie-footer-line{margin:0}.cookie-footer-line>*+*{margin-inline-start:.75rem}',
 '.cookie-footer-settings{font:inherit;color:inherit;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer}.cookie-footer-settings[hidden]{display:none}',
 '@media (max-width:40rem){.cookie-notice-bottom,.cookie-notice-top,.cookie-notice-corner{inset-inline:.5rem;inline-size:auto}.cookie-notice-actions>*{flex:1 1 auto}}'
].join('\n')+'\n';
