import {websiteLinkTarget,applyLinkTab} from './website-link-target.js';
import {embedFromAddress,embedProviders} from './website-outgoing.js';
import {createEmbed,syncPagePolicy} from './website-forms-embeds.js';

function dialog(title,build){
 const modal=document.createElement('dialog');modal.className='website-author-dialog';
 const heading=document.createElement('h2');heading.textContent=title;heading.id='website-dialog-'+crypto.randomUUID();modal.setAttribute('aria-labelledby',heading.id);modal.append(heading);
 build(modal);document.body.append(modal);modal.addEventListener('close',()=>modal.remove(),{once:true});modal.showModal();return modal;
}
function control(parent,label,node){const field=document.createElement('label');field.append(label,node);parent.append(field);return node;}
function action(parent,text,click){const button=document.createElement('button');button.className='button';button.type='button';button.textContent=text;button.onclick=click;parent.append(button);return button;}
// A Logos block shows the logos Branding gives one scope. Automatic follows each
// page: the record it presents, then its lab book and project, then the website.
// place, when given, puts a new element where it was dropped instead of after the selection.
// It shows the website's logo, and choosing it applies the block first, then opens Website logo.
export function editLogos({doc,at,t,choices,apply,place=null,websiteLogos=[],previewURL=()=>'',chooseLogo=null}){
 const current=at?.closest?.('[data-observanda-logos]')??null;
 dialog(t('logosTitle'),modal=>{
  const form=document.createElement('form');modal.append(form);
  const help=document.createElement('p');help.className='hint';help.textContent=t('logosHelp');form.append(help);
  const scope=control(form,t('logosScope'),document.createElement('select'));
  for(const [value,label] of choices)scope.add(new Option(label,value));
  const saved=current?.getAttribute('data-observanda-logos');scope.value=choices.some(([value])=>value===saved)?saved:'auto';
  const shown=document.createElement('div');shown.className='website-logo-current';
  if(websiteLogos.length)for(const logo of websiteLogos){const image=document.createElement('img');image.className='website-logo-thumb';image.alt=logo.alt;image.src=previewURL(logo.name);shown.append(image);}
  else{const none=document.createElement('p');none.className='hint';none.textContent=t('websiteLogoNone');shown.append(none);}
  form.append(shown);
  let thenChoose=false;
  if(chooseLogo){const choose=action(form,t(websiteLogos.length?'websiteLogoChange':'websiteLogoChoose'),()=>{thenChoose=true;form.requestSubmit();});choose.dataset.chooseWebsiteLogo='';}
  const submit=document.createElement('button');submit.type='submit';submit.className='button primary';submit.textContent=t('logosApply');form.append(submit);action(form,t('cancel'),()=>modal.close());
  form.onsubmit=e=>{
   e.preventDefault();let node=current;
   if(!node){
    node=doc.createElement('div');node.className='site-logos';node.dataset.sectionId='ow-section-'+crypto.randomUUID();
    const main=doc.querySelector('main:not([hidden])')??doc.body;if(place)place(node);else if(at&&at!==main&&main.contains(at))at.after(node);else main.append(node);
   }
   node.setAttribute('data-observanda-logos',scope.value);modal.close();apply(doc);
   if(thenChoose)chooseLogo();
  };
 });
}
export const buttonCSS='\n.website-button{display:inline-flex;align-items:center;justify-content:center;padding:.65em 1.15em;border:2px solid currentColor;border-radius:.35em;text-decoration:none;font-weight:600}.website-button:hover{text-decoration:underline}.website-button:focus-visible{outline:3px solid currentColor;outline-offset:3px}\n';
export function editActionLink({doc,at,t,path,directory,pages,apply,place=null}){
 const scope=at&&!at.closest('[data-observanda-source],[data-observanda-link]')?at:null;
 const links=scope?[...(scope.matches('a[href]')?[scope]:scope.querySelectorAll('a[href]'))].filter(a=>!a.closest('[data-observanda-source],[data-observanda-link]')&&!a.querySelector('[data-observanda-source],[data-observanda-link]')):[];
 dialog(t('actionLink'),modal=>{
  const form=document.createElement('form');modal.append(form);
  const choose=document.createElement('select');choose.add(new Option(t('addBlock'),'-1'));
  links.forEach((link,i)=>choose.add(new Option(link.textContent.trim()||link.getAttribute('href'),String(i))));
  // Opened from Add, the dialog adds a new button; a link already in the part can still be chosen to change it.
  if(links.length){control(form,t('actionLink'),choose);choose.value='-1';}
  const label=control(form,t('linkLabel'),document.createElement('input'));label.required=true;
  // Where the button goes: a page, a part of this page, another website or an email address.
  const target=websiteLinkTarget({make:(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;},t,doc:()=>doc,
   context:()=>({pages:pages.map(page=>({path:page.path,title:page.title})),path,base:new URL(path,directory).href})});
  form.append(target.node);
  function display(){const link=links[Number(choose.value)];label.value=link?.textContent.trim()??'';target.set(link?.getAttribute('href')??'',link?.target==='_blank');}
  choose.onchange=display;display();
  const submit=document.createElement('button');submit.type='submit';submit.className='button primary';submit.textContent=t('applyButton');form.append(submit);action(form,t('cancel'),()=>modal.close());
  form.onsubmit=e=>{
   e.preventDefault();const value=label.value.trim(),chosen=target.get();
   if(!value){label.reportValidity();return;}if(!chosen)return;const href=chosen.href;
   const link=links[Number(choose.value)]??doc.createElement('a');
   if(!link.parentElement){const box=doc.createElement('p');box.append(link);if(place)place(box);else if(scope&&scope.parentElement&&!scope.closest('header,nav,footer'))scope.after(box);else (doc.querySelector('main:not([hidden])')??doc.body).append(box);}
   if(link.textContent.trim()!==value)link.textContent=value;
   link.classList.add('website-button');link.setAttribute('href',href);
   applyLinkTab(link,chosen.blank);
   modal.close();apply(doc);
  };
 });
}

// A video, music or a map from another website: its address, or the embed code the provider gives,
// is pasted as copied from the provider's page. The field is plain text so embed code is accepted.
export function editEmbed({doc,at,t,path,apply,place=null}){
 dialog(t('embedHeading'),modal=>{
  const form=document.createElement('form');modal.append(form);
  const help=document.createElement('p');help.textContent=t('embedHelp');form.append(help);
  const address=control(form,t('embedAddress'),document.createElement('input'));address.type='text';address.inputMode='url';address.spellcheck=false;address.autocomplete='off';address.required=true;address.placeholder='https://';
  const found=document.createElement('p');found.setAttribute('role','status');form.append(found);
  const title=control(form,t('embedTitle'),document.createElement('input'));
  const recognise=()=>{const value=embedFromAddress(address.value);found.textContent=address.value.trim()?(value?t('embedFrom',{provider:embedProviders[value.provider].name}):t('embedAddressInvalid')):'';return value;};
  address.oninput=()=>{address.setCustomValidity('');recognise();};
  const submit=document.createElement('button');submit.type='submit';submit.className='button primary';submit.textContent=t('embedInsert');form.append(submit);action(form,t('cancel'),()=>modal.close());
  form.onsubmit=event=>{
   event.preventDefault();const value=recognise();
   if(!value){address.setCustomValidity(t('embedAddressInvalid'));address.reportValidity();return;}
   const figure=createEmbed(doc,value,title.value.trim(),path);
   if(place)place(figure);else if(at&&at.parentElement&&!at.closest('header,nav,footer,[data-observanda-source],[data-observanda-link]'))at.after(figure);else (doc.querySelector('main:not([hidden])')??doc.body).append(figure);
   syncPagePolicy(doc);modal.close();apply(doc);
  };
  address.focus();
 });
}
