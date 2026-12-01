import {validWebsiteLink} from './website-files-text-link.js';

// Where a link or button goes, chosen without typing addresses: a page of this website, a part
// of the page being edited (a part with a link name), another website, or an email address, and
// whether it opens in a new tab. The same control serves every place that edits a link.
// context(): {pages:[{path,title}], path (the edited page), base (the edited page's address)}
const relative=(from,to)=>{
 const a=from.split('/').slice(0,-1),b=to.split('/');let i=0;while(i<a.length&&i<b.length-1&&a[i]===b[i])i++;
 return '../'.repeat(a.length-i)+b.slice(i).join('/');
};
// The parts of a page a link can go to: those with a link name (id), named by their heading or first words.
export function linkableParts(doc){
 return [...doc.querySelectorAll('main [id], body > [id]')].filter(node=>!node.closest('[data-observanda-editor],template')&&!node.hasAttribute('popover')&&/^[A-Za-z][\w-]*$/.test(node.id)).map(node=>{
  const heading=node.matches('h1,h2,h3,h4,h5,h6')?node:node.querySelector('h1,h2,h3,h4,h5,h6');
  return {id:node.id,label:(heading?.textContent||node.textContent||node.id).trim().replace(/\s+/g,' ').slice(0,60)||node.id};
 });
}
export function websiteLinkTarget({make,t,context,doc,idPrefix}){
 const box=make('fieldset');box.className='website-link-target';box.append(make('legend',t('linkGoesTo')));
 const field=(key,control)=>{const label=make('label',t(key));control.setAttribute('aria-label',t(key));label.append(control);box.append(label);return label;};
 const kind=make('select');for(const value of ['page','part','web','email']){const option=make('option',t('linkKind_'+value));option.value=value;kind.append(option);}
 const page=make('select'),part=make('select'),address=make('input'),email=make('input'),blank=make('input');
 address.type='url';address.placeholder='https://';address.spellcheck=false;email.type='email';email.placeholder=t('linkEmailExample');blank.type='checkbox';
 for(const [control,name] of [[kind,'kind'],[page,'page'],[part,'part'],[address,'address'],[email,'email'],[blank,'blank']])control.dataset.linkTarget=name+(idPrefix?'-'+idPrefix:'');
 const rows={kind:field('linkKind',kind),page:field('linkPage',page),part:field('linkPart',part),web:field('linkAddress',address),email:field('linkEmail',email)};
 const tab=make('label');tab.className='website-link-tab';tab.append(blank,' ',t('linkNewTab'));box.append(tab);
 function fill(){
  const {pages,path}=context();
  page.replaceChildren(...pages.map(item=>{const option=make('option',(item.title||item.path)+(item.path===path?' · '+t('linkThisPage'):''));option.value=item.path;return option;}));
  const top=make('option',t('linkPageTop'));top.value='';
  part.replaceChildren(top,...linkableParts(doc()).map(item=>{const option=make('option',item.label);option.value=item.id;return option;}));
 }
 function show(){
  for(const [name,row] of Object.entries(rows))if(name!=='kind')row.hidden=!(name===kind.value||name==='part'&&kind.value==='page'&&page.value===context().path);
  rows.part.hidden=!(kind.value==='part'||kind.value==='page'&&page.value===context().path);
  tab.hidden=kind.value==='email';
 }
 kind.addEventListener('change',show);page.addEventListener('change',show);
 // An address is read into the choices it stands for.
 function set(href='',newTab=false){
  fill();const {pages,path,base}=context();blank.checked=newTab;address.value='';email.value='';
  if(href.startsWith('mailto:')){kind.value='email';email.value=href.slice(7);}
  else if(href.startsWith('#')){kind.value='part';part.value=href.slice(1);}
  else if(/^[a-z][a-z\d+.-]*:/i.test(href)){kind.value='web';address.value=href;}
  else{
   let target=null,hash='';
   // The website's root is as many folders up from the edited page as the page is deep.
   try{const url=new URL(href||'#',base),root=new URL('./'+'../'.repeat(path.split('/').length-1),base);hash=url.hash.slice(1);if(url.pathname.startsWith(root.pathname))target=decodeURIComponent(url.pathname.slice(root.pathname.length));}catch{}
   const known=pages.find(item=>item.path===target)??pages.find(item=>item.path===path);
   if(href&&!known){kind.value='web';address.value=href;}
   else{kind.value='page';page.value=known?.path??path;part.value=hash;}
  }
  if(!part.value&&part.options.length)part.value='';
  show();
 }
 // The chosen place as an address, or null with the reason shown on the field.
 function get(){
  const {path,base}=context();let href;
  for(const control of [address,email])control.setCustomValidity('');
  if(kind.value==='part')href='#'+part.value;
  else if(kind.value==='page')href=page.value===path?(part.value?'#'+part.value:relative(path,path)):relative(path,page.value)+(part.value&&page.value===path?'#'+part.value:'');
  else if(kind.value==='email'){const value=email.value.trim();if(!email.checkValidity()||!value){email.setCustomValidity(t('linkBadEmail'));email.reportValidity();return null;}href='mailto:'+value;}
  else{href=address.value.trim();if(!validWebsiteLink(href,base)||!/^https?:\/\//i.test(href)){address.setCustomValidity(t('linkBadAddress'));address.reportValidity();return null;}}
  if(kind.value==='part'&&!part.value){part.focus();return null;}
  return {href,blank:kind.value!=='email'&&blank.checked};
 }
 return {node:box,set,get,focus:()=>kind.focus()};
}
// A link opens in a new tab safely, or in the same tab.
export function applyLinkTab(link,blank){
 if(blank){link.setAttribute('target','_blank');link.setAttribute('rel','noopener noreferrer');}
 else{link.removeAttribute('target');if(link.getAttribute('rel')==='noopener noreferrer')link.removeAttribute('rel');}
}
