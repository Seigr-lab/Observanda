import {websiteHTML} from './website-html-document.js';
import {confirmAction} from './confirm-action.js';

const windowSize=40;
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function suggestedPagePath(title,taken){
 if(!title.trim())return '';
 let base=normalize(title.normalize('NFKC')).replaceAll('ø','o').replaceAll('æ','ae').replaceAll('ß','ss')
  .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'page';
 if(/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(base))base+='-page';
 let file=base+'.html';
 for(let number=2;taken.has(file);number++)file=base+'-'+number+'.html';
 return file;
}
const ownsMetadata=element=>Boolean(element?.closest('[data-observanda-source],[data-observanda-link]'));
const description=head=>Array.from(head.children).filter(node=>node.localName==='meta'&&node.getAttribute('name')?.toLowerCase()==='description');
const titleElement=head=>Array.from(head.children).find(node=>node.localName==='title');
// A page's own logos are website pictures kept in an inert template; they are
// shown only when the page is previewed or published (src/website-logos.js).
const logoTemplates=doc=>[...doc.querySelectorAll('template[data-observanda-page-logos]')];
export const maxPageLogos=4;
function pageLogos(doc){
 const template=logoTemplates(doc)[0];
 return template?[...template.content.querySelectorAll('img[src]')].slice(0,maxPageLogos).map(image=>({src:image.getAttribute('src'),alt:image.getAttribute('alt')??''})):[];
}
function properties(doc){
 const title=titleElement(doc.head),descriptions=description(doc.head);
 return {title:title?.textContent??'',description:descriptions[0]?.getAttribute('content')??'',language:doc.documentElement.getAttribute('lang')??'',logos:pageLogos(doc),
  titleManaged:ownsMetadata(title),descriptionManaged:descriptions.some(ownsMetadata)};
}
const sameLogos=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validLanguage(language){
 if(!language||/^x(?:-[a-z0-9]{1,8})+$/i.test(language))return true;
 // The HTML lang attribute also accepts registered grandfathered tags that
 // the ICU locale identifier used by Intl does not always recognize.
 if(/^(?:art-lojban|cel-gaulish|en-gb-oed|i-(?:ami|bnn|default|enochian|hak|klingon|lux|mingo|navajo|pwn|tao|tay|tsu)|no-(?:bok|nyn)|sgn-(?:be-fr|be-nl|ch-de)|zh-(?:guoyu|hakka|min|min-nan|xiang))$/i.test(language))return true;
 try{return Intl.getCanonicalLocales(language).length===1;}catch{return false;}
}
function applyProperties(doc,original,draft){
 const {head,documentElement}=doc,current=properties(doc);
 if(draft.title!==original.title&&!current.titleManaged){
  const title=titleElement(head)??head.appendChild(doc.createElement('title'));title.textContent=draft.title.trim();
 }
 if(draft.description!==original.description&&!current.descriptionManaged){
  const nodes=description(head),text=draft.description.trim();
  if(text){const first=nodes.shift()??head.appendChild(doc.createElement('meta'));first.setAttribute('name','description');first.setAttribute('content',text);}
  for(const obsolete of nodes)obsolete.remove();
 }
 if(draft.language!==original.language){
  const language=draft.language.trim();if(language)documentElement.setAttribute('lang',language);else documentElement.removeAttribute('lang');
 }
 if(!sameLogos(draft.logos,original.logos)){
  for(const template of logoTemplates(doc))template.remove();
  if(draft.logos.length){
   const template=doc.createElement('template');template.setAttribute('data-observanda-page-logos','');
   for(const logo of draft.logos){const image=doc.createElement('img');image.setAttribute('src',logo.src);image.setAttribute('alt',logo.alt.trim());template.content.append(image);}
   head.append(template);
  }
 }
}
export function websitePageRows(pages){
 return pages.map(page=>({...page,query:normalize(page.title+' '+page.path)}));
}
export function websitePageWindow(rows,{search='',state='all',offset=0}={}){
 const words=normalize(search.trim()).split(/\s+/).filter(Boolean);
 const wanted=Math.max(0,offset),selected=[],last=[];let total=0;
 for(const row of rows){
  if(state!=='all'&&(state==='draft')!==Boolean(row.draft)||!words.every(word=>row.query.includes(word)))continue;
  if(total%windowSize===0)last.length=0;
  last.push(row);if(total>=wanted&&selected.length<windowSize)selected.push(row);total++;
 }
 const start=Math.min(wanted,Math.max(0,Math.ceil(total/windowSize)-1)*windowSize);
 return {rows:start===wanted?selected:last,total,start,end:Math.min(start+windowSize,total),previous:Math.max(0,start-windowSize)};
}
export function websiteFilesPages({site,esc,tr,render,openPage,edit,save:saveDocument,request,adopt,changed=()=>{},close,addPicture,choosePicture,pictureURL,notify=()=>{},revised=()=>{},addNotFound=null}){
 let signature='',pageSignature='',base=null,draft=null,rows=[],search='',state='all',offset=0,touched=false;
 let review=null,delivery=null,addresses=null;
 const key=()=>{const current=site();return current?current.site.id+'/'+current.site.revision+'/'+current.path:'';};
 function reset(){signature=pageSignature='';base=draft=null;rows=[];search='';state='all';offset=0;touched=false;review=delivery=null;}
 function sync(){
  const current=site();if(!current)return;
  const listKey=current.site.id+'/'+current.site.revision;
  if(signature!==listKey){rows=websitePageRows(current.site.pages);signature=listKey;}
  if(pageSignature!==key()&&!touched){
   base=properties(websiteHTML(current.html));draft={...base,logos:base.logos.map(logo=>({...logo}))};pageSignature=key();review=delivery=null;
  }
 }
 function open(){sync();render();void loadAddresses().catch(error=>notify(error.message,true));}
 // The page for missing addresses, the old addresses of moved pages and the parts of the open page
 // an address can lead to, read once per revision and page.
 async function loadAddresses(){
  const current=site();if(!current)return;
  if(addresses?.siteId===current.site.id&&addresses.revision===current.site.revision&&addresses.path===current.path)return;
  let result;
  try{
   const pin={siteId:current.site.id,expectedRevision:current.site.revision};
   const [read,parts]=await Promise.all([request('addresses/read',pin),request('addresses/parts',{...pin,path:current.path})]);
   result={...read,parts:parts.parts,path:current.path};
  }
  catch(error){
   // The site changed while they were read (a page was just moved, archived or deleted): they are
   // read again for the site as it is now, never reported as a conflict the author caused.
   if(error.code==='CONFLICT'&&site()?.site.id===current.site.id&&site().site.revision!==current.site.revision)return loadAddresses();
   throw error;
  }
  if(site()?.site.id!==current.site.id||site().site.revision!==current.site.revision)return;
  addresses={...result,siteId:current.site.id};repaintAddresses();
 }
 function repaintAddresses(){const host=document.querySelector('[data-pages-addresses]');if(host)host.innerHTML=addressesView();}
 function addressesView(){
  if(!addresses)return '<p role="status">'+esc(tr('pageAddressesLoading'))+'</p>';
  const missing=addresses.notFound;
  const notFound='<h4>'+esc(tr('notFoundPageTitle'))+'</h4><p class="muted">'+esc(tr('notFoundPageHelp'))+'</p>'+
   (missing?'<p><button type="button" class="button" data-action="website-files-pages-open" data-saved-page="'+esc(missing.path)+'">'+esc(tr('notFoundPageOpen'))+'</button></p>'+(missing.state!=='public'?'<p class="hint">'+esc(tr('notFoundPagePrivate'))+'</p>':'')+(addresses.publicAddress?'':'<p class="hint">'+esc(tr('notFoundPageAddress'))+'</p>')
   :addNotFound?'<p>'+button('notFoundPageAdd','not-found')+'</p>':'');
  const partName=row=>{const part=row.path===addresses.path&&addresses.parts?.find(item=>item.fragment===row.fragment);return part?' · '+esc(part.label):' <code>#'+esc(row.fragment)+'</code>';};
  const rows=addresses.forwards.map(row=>'<li><span><code>'+esc(row.from)+'</code> → '+(row.path?'<strong>'+esc(row.title||row.path)+'</strong> <code>'+esc(row.path)+'</code>'+(row.fragment?partName(row):''):'')+(row.state!=='public'?' · '+esc(tr('forward_'+row.state)):'')+'</span><button type="button" class="button" data-action="website-files-pages-unforward" data-forward-from="'+esc(row.from)+'" aria-label="'+esc(tr('forwardStopLabel',{address:row.from}))+'">'+esc(tr('forwardStop'))+'</button></li>').join('');
  const forwards='<h4>'+esc(tr('forwardsTitle'))+'</h4><p class="muted">'+esc(tr('forwardsHelp'))+'</p>'+(rows?'<ul class="website-page-forwards">'+rows+'</ul>':'<p>'+esc(tr('forwardsNone'))+'</p>');
  // Any old address can lead to the page open here, such as the address of a page merged into it.
  // It can lead to a part of the page: a record placed on it or a heading.
  const parts=addresses.parts??[],part=parts.length?'<label>'+esc(tr('forwardPartLabel'))+'<select data-forward-part><option value="">'+esc(tr('forwardPartTop'))+'</option>'+parts.map(item=>'<option value="'+esc(item.fragment)+'">'+esc(item.label)+'</option>').join('')+'</select></label><p class="hint">'+esc(tr('forwardPartHelp'))+'</p>':'';
  const add='<div class="website-page-forward-add"><label>'+esc(tr('forwardAddLabel'))+'<input id="website-page-forward-from" data-forward-from maxlength="240" autocomplete="off" spellcheck="false"></label><p class="hint">'+esc(tr('forwardAddHelp'))+'</p>'+part+button('forwardAdd','forward-add')+'</div>';
  return '<section class="website-page-addresses" aria-labelledby="website-page-addresses-title"><h3 id="website-page-addresses-title" tabindex="-1">'+esc(tr('pageAddresses'))+'</h3>'+notFound+forwards+add+'</section>';
 }
 const button=(key,id,disabled=false)=>'<button type="button" class="button" data-action="website-files-pages-'+id+'"'+(disabled?' disabled':'')+'>'+esc(tr(key))+'</button>';
 const differs=()=>['title','description','language'].some(k=>draft[k]!==base[k])||!sameLogos(draft.logos,base.logos);
 function markTouched(){touched=differs();changed();const save=document.querySelector('[data-action="website-files-pages-save"]');if(save)save.disabled=!touched;}
 const pictureName=src=>{try{return new URL(src,new URL(site().path,'https://website.invalid/')).pathname.slice(1);}catch{return '';}};
 function logosView(){
  const rows=draft.logos.map((logo,index)=>'<li data-page-logo="'+index+'"><img class="website-logo-thumb" alt="" src="'+esc(pictureURL?.(pictureName(logo.src))??'')+'"><label>'+esc(tr('altText'))+'<input data-page-logo-alt="'+index+'" maxlength="160" value="'+esc(logo.alt)+'"></label><div class="inline-actions"><button type="button" class="button" data-action="website-files-pages-logo-up" data-index="'+index+'"'+(index?'':' disabled')+'>'+esc(tr('up'))+'</button><button type="button" class="button" data-action="website-files-pages-logo-remove" data-index="'+index+'">'+esc(tr('remove'))+'</button></div></li>').join('');
  // The home page's logos are the website's logos (src/website-logos.js): they are chosen in
  // Website logo, from any page, so the home page shows them and leads there.
  if(site().path==='index.html'){
   const shown=draft.logos.map(logo=>'<img class="website-logo-thumb" alt="'+esc(logo.alt)+'" src="'+esc(pictureURL?.(pictureName(logo.src))??'')+'">').join('');
   return '<section class="website-page-logos" aria-labelledby="website-page-logos-title"><h3 id="website-page-logos-title">'+esc(tr('websiteLogo'))+'</h3><p class="muted">'+esc(tr('websiteLogoHelp'))+'</p>'+(shown?'<div class="website-logo-current">'+shown+'</div>':'<p>'+esc(tr('websiteLogoNone'))+'</p>')+'<button type="button" class="button" data-action="website-files-website-logo">'+esc(tr(shown?'websiteLogoChange':'websiteLogoChoose'))+'</button></section>';
  }
  const add=draft.logos.length<maxPageLogos?button('pageLogosAdd','logo-add'):'<p>'+esc(tr('pageLogosFull'))+'</p>';
  return '<section class="website-page-logos" aria-labelledby="website-page-logos-title"><h3 id="website-page-logos-title">'+esc(tr('pageLogos'))+'</h3><p class="muted">'+esc(tr('pageLogosHelp'))+'</p>'+(rows?'<ol>'+rows+'</ol>':'')+add+'</section>';
 }
 // A page's own logo is chosen like any picture: one the website has, or a new file.
 async function addLogo(){
  const stamp=key();if(!draft||draft.logos.length>=maxPageLogos)return;
  const chosen=await choosePicture();if(!chosen||stamp!==key()||!draft)return;
  const name=chosen.file?await addPicture(chosen.file):chosen.name;if(stamp!==key()||!draft||draft.logos.length>=maxPageLogos)return;
  draft.logos.push({src:'../'.repeat(site().path.split('/').length-1)+name,alt:''});markTouched();render();
 }
 function inclusionView(){
  const page=site().site.pages.find(p=>p.path===site().path);if(!page)return '';
  const status=delivery?'<p role="status">'+esc(tr('pageDelivery_'+delivery.state))+'</p>':'';
  const controls=page.path==='index.html'?'<span>'+esc(tr('pageHomeIncluded'))+'</span>':button(page.draft?'pageReviewInclude':'pageReviewPrivate','review-inclusion',touched);
  if(!review)return '<section class="website-page-inclusion"><h3>'+esc(tr('pageInclusion'))+'</h3><p><strong>'+esc(tr(page.draft?'pagePrivate':'pageIncludeNext'))+'</strong></p>'+status+'<div class="inline-actions">'+controls+button('pageCheckDelivery','delivery')+'</div></section>';
  const items=review.items.map(row=>{
   const origin=row.target?tr(row.shared?'pagePublic':'pagePrivate'):row.shared?tr('pageSharedAsset'):'';
   return '<li><strong>'+esc(tr('pageImpact_'+row.kind))+'</strong><span><code>'+esc(row.name)+'</code>'+(row.target?' → <code>'+esc(row.target)+'</code>':'')+(row.count!==undefined?' · '+esc(String(row.count)):'')+(origin?' · '+esc(origin):'')+'</span></li>';
  }).join('');
  return '<section class="website-page-inclusion" aria-label="'+esc(tr('pageChangeReview'))+'"><h3>'+esc(tr('pageChangeReview'))+'</h3><p>'+esc(tr(page.draft?'pageReviewIncludeHint':'pageReviewPrivateHint'))+'</p><ul>'+items+'</ul><p>'+esc(tr('pageRange',{start:review.offset+1,end:review.offset+review.items.length,total:review.total}))+'</p>'+
   (review.offset||review.next!==null?'<div class="inline-actions">'+button('pageBack','inclusion-back',!review.offset)+button('pageForward','inclusion-next',review.next===null)+'</div>':'')+
   '<div class="inline-actions">'+button(page.draft?'pageConfirmInclude':'pageConfirmPrivate','apply-inclusion',touched)+button('cancel','cancel-inclusion')+'</div></section>';
 }
 function results(){
  const result=websitePageWindow(rows,{search,state,offset});offset=result.start;
  // Each page has its own actions here, so a page is renamed, moved, copied or archived without opening it first.
  const actions=page=>'<span class="website-page-actions">'+['rename',...(page.path==='index.html'?[]:['move']),'duplicate',...(page.path==='index.html'?[]:['archive']),...(page.draft&&page.path!=='index.html'?['delete']:[])].map(choice=>'<button type="button" class="button" data-action="website-files-pages-life" data-life-choice="'+choice+'" data-saved-page="'+esc(page.path)+'" aria-label="'+esc(tr('pageAction_'+choice,{page:page.title||page.path}))+'">'+esc(tr('pageActionShort_'+choice))+'</button>').join('')+'</span>';
  const list=result.rows.map(page=>'<li><button type="button" class="button" data-action="website-files-pages-open" data-saved-page="'+esc(page.path)+'"'+(site().path===page.path?' aria-current="page"':'')+'><strong>'+esc(page.title)+'</strong> <code>'+esc(page.path)+'</code> · '+esc(tr(page.draft?'pagePrivate':'pagePublic'))+'</button>'+actions(page)+'</li>').join('');
  return '<p role="status">'+esc(result.total?tr('pageRange',{start:result.start+1,end:result.end,total:result.total}):tr('noPageMatches'))+'</p>'+
   (list?'<ul>'+list+'</ul>':'')+(result.total>windowSize?button('pageBack','back',offset===0)+button('pageForward','forward',result.end>=result.total):'');
 }
 function view(){
  sync();if(!draft)return '';
  const conflict=touched&&pageSignature!==key();
  // A new page is added where the pages are listed, as well as from the editor's bar.
  return '<section class="panel website-file-pages"><div class="website-file-pages-head"><h2>'+esc(tr('pagePanel'))+'</h2><button type="button" class="button primary" data-action="website-files-new-page">'+esc(tr('addPage'))+'</button></div><label>'+esc(tr('pageSearch'))+'<input type="search" data-pages-search value="'+esc(search)+'"></label>'+
   '<label>'+esc(tr('pageVisibility'))+'<select data-pages-state>'+[['all','allPages'],['public','pagePublic'],['draft','pagePrivate']].map(([value,label])=>'<option value="'+value+'"'+(state===value?' selected':'')+'>'+esc(tr(label))+'</option>').join('')+'</select></label>'+
   '<div data-pages-results>'+results()+'</div><div data-pages-addresses>'+addressesView()+'</div><h3>'+esc(tr('pageSettings'))+'</h3><p><code>'+esc(site().path)+'</code></p><button type="button" class="button" data-action="website-files-manage-page">'+esc(tr('lifeManagePage'))+'</button>'+inclusionView()+
   (conflict?'<p role="alert">'+esc(tr('changed'))+'</p>'+button('reopen','reload'):
   '<label>'+esc(tr('pageTitle'))+'<input data-page-setting="title" value="'+esc(draft.title)+'" maxlength="200"'+(base.titleManaged?' readonly':'')+'></label>'+
   '<label>'+esc(tr('pageDescription'))+'<textarea data-page-setting="description"'+(base.descriptionManaged?' readonly':'')+'>'+esc(draft.description)+'</textarea></label>'+
   '<label>'+esc(tr('pageLanguage'))+'<input data-page-setting="language" value="'+esc(draft.language)+'" placeholder="en" autocapitalize="none" spellcheck="false"></label>'+
   logosView()+
   (base.titleManaged||base.descriptionManaged?'<p>'+esc(tr('pageManaged'))+'</p>':'')+button('savePageSettings','save',!touched))+
   (!site().site.pages.find(p=>p.path===site().path)?.draft?'<button type="button" class="button" data-action="website-files-design-manage">'+esc(tr('designManage'))+'</button>':'')+'</section>';
 }
 function repaintResults(){const host=document.querySelector('[data-pages-results]');if(host)host.innerHTML=results();}
 function input(el){
  if(el.matches('[data-pages-search]')){search=el.value;offset=0;repaintResults();return true;}
  if(el.matches('[data-pages-state]')){state=el.value;offset=0;repaintResults();return true;}
  if(el.matches('[data-page-logo-alt]')){const logo=draft?.logos[Number(el.dataset.pageLogoAlt)];if(logo&&pageSignature===key()){logo.alt=el.value;markTouched();}return true;}
  const field=el.dataset.pageSetting;if(!['title','description','language'].includes(field))return false;
  if(!draft||pageSignature!==key()||field==='title'&&base.titleManaged||field==='description'&&base.descriptionManaged)return true;
  draft[field]=el.value;markTouched();
  return true;
 }
 async function save(){
  if(!touched)return;
  if(pageSignature!==key())throw Error(tr('changed'));
  if(draft.title!==base.title&&!draft.title.trim())throw Error(tr('pageTitleRequired'));
  if(draft.language!==base.language&&!validLanguage(draft.language.trim()))throw Error(tr('pageLanguageInvalid'));
  edit(doc=>applyProperties(doc,base,draft));await saveDocument();
  touched=false;pageSignature='';sync();changed();render();
 }
 async function handle(operation,el){
  if(!operation.startsWith('pages-'))return false;
  const action=operation.slice(6);
  if(action==='cancel-inclusion'){review=null;render();return true;}
  if(['review-inclusion','inclusion-back','inclusion-next','apply-inclusion','delivery'].includes(action)){
   if(touched&&action!=='delivery')return true;
   const current=site(),pin={siteId:current.site.id,expectedRevision:current.site.revision,path:current.path},stamp=key();
   if(action==='delivery'){
    const result=await request('page/delivery',pin);if(key()===stamp){delivery=result;render();}return true;
   }
   const inclusion=current.site.pages.find(p=>p.path===current.path)?.draft?'included':'private';
   if(action==='apply-inclusion'){
    if(!review||review.revision!==pin.expectedRevision||review.path!==pin.path)return true;
    const result=await request('page/apply-inclusion',{...pin,inclusion,reviewId:review.reviewId});
    if(key()===stamp){review=null;adopt(result);sync();delivery={state:'reviewed'};render();}
    return true;
   }
   const offset=action==='inclusion-next'?review.next:action==='inclusion-back'?review.previous:0;
   const result=await request('page/review-inclusion',{...pin,inclusion,offset});
   if(key()===stamp){review={...result,offset};render();}return true;
  }
  if(action==='save'){await save();return true;}
  if(action==='logo-add'){if(pageSignature===key())addLogo().catch(error=>notify(error.message,true));return true;}
  if(action==='logo-up'||action==='logo-remove'){
   const index=Number(el.dataset.index),logos=draft?.logos;if(!logos?.[index]||pageSignature!==key())return true;
   if(action==='logo-remove')logos.splice(index,1);else if(index>0)[logos[index-1],logos[index]]=[logos[index],logos[index-1]];
   markTouched();render();return true;
  }
  if(action==='close'||action==='reload'){
   if(touched&&!await confirmAction(tr('discardConfirm'),{action:'discard'}))return true;
   touched=false;pageSignature='';changed();
   if(action==='close')close();else{sync();render();}return true;
  }
  if(action==='open'){
   if(touched){if(!await confirmAction(tr('saveBeforeLeave'),{action:'save'}))return true;await save();}
   await openPage(el.dataset.savedPage);return true;
  }
  if(action==='not-found'&&addNotFound){await addNotFound();return true;}
  if(action==='forward-add'){
   const current=site(),field=document.querySelector('[data-forward-from]'),from=field?.value.trim();if(!current||!from){field?.focus();return true;}
   const fragment=document.querySelector('[data-forward-part]')?.value||null;
   const result=await request('addresses/add-forward',{siteId:current.site.id,expectedRevision:current.site.revision,from,path:current.path,fragment});
   revised(result.revision);addresses={...result,siteId:current.site.id,parts:addresses?.parts,path:addresses?.path};repaintAddresses();
   // The editor's controls are disabled while the request runs, so the field takes focus once they are back.
   requestAnimationFrame(()=>document.getElementById('website-page-forward-from')?.focus());
   return true;
  }
  if(action==='unforward'){
   const current=site(),from=el.dataset.forwardFrom;if(!current||!from)return true;
   const result=await request('addresses/remove-forward',{siteId:current.site.id,expectedRevision:current.site.revision,from});
   revised(result.revision);addresses={...result,siteId:current.site.id,parts:addresses?.parts,path:addresses?.path};repaintAddresses();
   // The removed row is gone, so focus returns to the section's heading.
   document.getElementById('website-page-addresses-title')?.focus();
   return true;
  }
  if(action==='back'||action==='forward'){offset+=action==='back'?-windowSize:windowSize;repaintResults();return true;}
  return false;
 }
 return {view,open,input,handle,save,reset,dirty:()=>touched};
}
