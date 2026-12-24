import {embedFromAddress,embedProvider,embedProviders,formTarget,formMethods,pagePolicy,scriptSourceOrigin} from './website-outgoing.js';
import {embedCSS} from './public-embed.js';
import {publicationText} from './publication-messages.js';

// Forms that send visitors' answers to an address the author chose, and videos and maps from
// other websites that load only when a visitor asks. Built here for the editor; what a page may
// carry is checked by the service (website-outgoing.js, website-file-policy.js).
export const formCSS='.site-form{display:grid;gap:1rem;max-inline-size:36rem}.site-form label{display:grid;gap:.35rem;font-weight:600}.site-form :is(input,textarea,select){font:inherit;padding:.55rem .7rem;border:1px solid var(--page-border,#c8c8c8);border-radius:var(--corner-radius,.5rem);background:var(--page-surface,#fff);color:inherit}.site-form .site-form-check{display:flex;align-items:center;gap:.5rem;font-weight:400}.site-form p{margin:0}';
export const fieldKinds=['text','email','tel','number','date','textarea','checkbox'];
const slug=text=>text.normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'field';
// A page carrying the strict policy tag is opened exactly for its own forms, embeds and scripts
// from listed addresses.
export function syncPagePolicy(doc){
 const meta=doc.querySelector('meta[http-equiv="Content-Security-Policy" i],meta[data-observanda-editor-http-equiv]');if(!meta)return;
 const forms=[...doc.querySelectorAll('form[action]')].map(form=>formTarget(form.getAttribute('action'))).filter(Boolean);
 const frames=[...doc.querySelectorAll('[data-embed-src]')].map(node=>embedProvider(node.getAttribute('data-embed-src'))).filter(Boolean).map(key=>embedProviders[key].origin);
 const scripts=[...doc.querySelectorAll('script[src]')].map(script=>scriptSourceOrigin(script.getAttribute('src'))).filter(Boolean);
 meta.setAttribute('content',pagePolicy(forms,frames,scripts));
}
function ensureScript(doc,page){
 const relative='../'.repeat(page.split('/').length-1)+'public-embed.js';
 if([...doc.querySelectorAll('script[src]')].some(script=>script.getAttribute('src').endsWith('public-embed.js')))return;
 const script=doc.createElement('script');script.src=relative;script.defer=true;doc.head.append(script);
}
// A field's name, used by the receiving service, follows its label and stays unique in the form.
function fieldName(form,label,own=null){
 const base=slug(label);let name=base,n=2;
 while([...form.elements].some(control=>control!==own&&control.name===name))name=base+'-'+n++;
 return name;
}
export function createFormField(doc,form,{label,kind='text',required=false}){
 const holder=doc.createElement('p'),caption=doc.createElement('label');
 const control=doc.createElement(kind==='textarea'?'textarea':'input');
 if(kind==='textarea')control.rows=5;else control.type=kind;
 control.name=fieldName(form,label);if(required)control.required=true;
 if(kind==='checkbox'){caption.className='site-form-check';caption.append(control,' '+label);}
 else{caption.append(label);caption.append(control);}
 holder.append(caption);return holder;
}
export function createForm(doc,t){
 const section=doc.createElement('section'),heading=doc.createElement('h2'),form=doc.createElement('form'),send=doc.createElement('p'),button=doc.createElement('button');
 section.dataset.sectionId='ow-section-'+crypto.randomUUID();heading.textContent=t('formNewHeading');
 form.className='site-form';form.method='post';
 for(const field of [{label:t('formFieldName'),kind:'text',required:true},{label:t('formFieldEmail'),kind:'email',required:true},{label:t('formFieldMessage'),kind:'textarea',required:true}])form.append(createFormField(doc,form,field));
 button.type='submit';button.className='website-button';button.textContent=t('formSend');send.append(button);form.append(send);
 section.append(heading,form);return section;
}
export function createEmbed(doc,found,title,page){
 const provider=embedProviders[found.provider],figure=doc.createElement('figure'),link=doc.createElement('a');
 figure.className='site-embed';figure.dataset.embed=found.provider;figure.dataset.embedSrc=found.source;figure.dataset.embedTitle=title;
 figure.dataset.embedLoad=publicationText('embedLoad',{provider:provider.name});figure.dataset.embedNotice=publicationText('embedNotice',{provider:provider.name});
 figure.dataset.sectionId='ow-section-'+crypto.randomUUID();
 link.className='site-embed-link';link.href=found.page;link.target='_blank';link.rel='noopener noreferrer';link.textContent=publicationText('embedOpen',{title:title||provider.name,provider:provider.name});
 figure.append(link);ensureScript(doc,page);return figure;
}
export const outgoingCSS=formCSS+embedCSS;

// The parts of Edit section for a form or an embed inside the chosen part.
export function websiteOutgoingTools({document,t,make,listen,beforeChange,change,addCSS,page}){
 const panel=make('div');panel.className='website-outgoing-tools';
 let part=null;
 const field=(key,control,help='')=>{const label=make('label',t(key));control.setAttribute('aria-label',t(key));label.append(control);if(help)label.append(make('small',help));return label;};
 const button=(key,data)=>{const node=make('button',t(key));node.type='button';node.className='button';Object.assign(node.dataset,data);return node;};
 function formOf(){return part?.closest('form:not([method="dialog" i])')??part?.querySelector('form:not([method="dialog" i])')??null;}
 function embedOf(){return part?.closest('.site-embed[data-embed-src]')??part?.querySelector('.site-embed[data-embed-src]')??null;}
 function fields(form){return [...form.querySelectorAll('input:not([type=submit]):not([type=button]):not([type=hidden]),textarea,select')];}
 function labelOf(control){const label=control.closest('label')??document.querySelector('label[for="'+CSS.escape(control.id)+'"]');const copy=label?.cloneNode(true);copy?.querySelectorAll('input,textarea,select').forEach(node=>node.remove());return copy?.textContent.trim()||control.name;}
 function render(){
  panel.replaceChildren();const form=formOf(),embed=embedOf();
  if(form){
   panel.append(make('h3',t('formHeading')));
   const address=make('input');address.type='url';address.placeholder='https://';address.value=form.getAttribute('action')??'';address.dataset.formAction='';
   panel.append(field('formAddress',address,t('formAddressHelp')));
   if(!form.getAttribute('action'))panel.append(Object.assign(make('p',t('formNoAddress')),{className:'website-outgoing-warning'}));
   const method=make('select');for(const value of formMethods){const option=make('option',t('formMethod_'+value));option.value=value;option.selected=(form.getAttribute('method')??'get').toLowerCase()===value;method.append(option);}
   method.dataset.formMethod='';panel.append(field('formMethod',method));
   const list=make('ol');list.className='website-element-list';
   fields(form).forEach((control,index)=>{
    const row=make('li');row.className='website-element-action';row.dataset.formField=String(index);
    const kind=make('select');for(const value of fieldKinds){const option=make('option',t('formKind_'+value));option.value=value;option.selected=(control.localName==='textarea'?'textarea':control.type||'text')===value;kind.append(option);}
    kind.dataset.formKind=String(index);kind.setAttribute('aria-label',t('formKindFor',{name:labelOf(control)}));
    const label=make('label',t('formKindFor',{name:labelOf(control)}));label.append(kind);
    const required=make('label');required.className='website-link-tab';const box=make('input');box.type='checkbox';box.checked=control.required;box.dataset.formRequired=String(index);required.append(box,' '+t('formRequired'));
    row.append(label,required,button('formRemoveField',{formRemove:String(index)}));list.append(row);
   });
   panel.append(make('h4',t('formFields')),list);
   const name=make('input');name.dataset.formNewLabel='';name.placeholder=t('formNewFieldPlaceholder');
   panel.append(field('formNewField',name),button('formAddField',{formAdd:''}));
  }
  if(embed){
   const provider=embedProviders[embedProvider(embed.dataset.embedSrc)];
   panel.append(make('h3',t('embedHeading')),make('p',t('embedFrom',{provider:provider?.name??''})));
   const address=make('input');address.type='url';address.value=embed.querySelector('.site-embed-link')?.getAttribute('href')??'';address.dataset.embedAddress='';
   panel.append(field('embedAddress',address,t('embedAddressHelp')));
   const title=make('input');title.value=embed.dataset.embedTitle??'';title.dataset.embedTitle='';panel.append(field('embedTitle',title));
  }
  panel.hidden=!form&&!embed;
 }
 function commit(apply){beforeChange();apply();syncPagePolicy(document);addCSS(outgoingCSS);change();render();}
 listen(panel,'change',event=>{
  const control=event.target,form=formOf(),embed=embedOf();
  if(control.matches('[data-form-action]')&&form){
   const value=control.value.trim();control.setCustomValidity(value&&!formTarget(value)?t('formAddressInvalid'):'');if(!control.reportValidity())return;
   commit(()=>{if(value)form.setAttribute('action',value);else form.removeAttribute('action');});panel.querySelector('[data-form-action]')?.focus();return;
  }
  if(control.matches('[data-form-method]')&&form){commit(()=>form.setAttribute('method',control.value));return;}
  const controls=form?fields(form):[];
  if(control.matches('[data-form-required]')){const target=controls[Number(control.dataset.formRequired)];if(target)commit(()=>{target.required=control.checked;});return;}
  if(control.matches('[data-form-kind]')){
   const target=controls[Number(control.dataset.formKind)];if(!target)return;
   // A field of another kind is made anew with the same label, name and requirement.
   commit(()=>{const fresh=createFormField(document,form,{label:labelOf(target),kind:control.value,required:target.required});fresh.querySelector('input,textarea').name=target.name;(target.closest('p')??target.closest('label')??target).replaceWith(fresh);});return;
  }
  if(control.matches('[data-embed-address]')&&embed){
   const found=embedFromAddress(control.value);control.setCustomValidity(found?'':t('embedAddressInvalid'));if(!control.reportValidity())return;
   commit(()=>{embed.replaceWith(createEmbed(document,found,embed.dataset.embedTitle??'',page()));});return;
  }
  if(control.matches('[data-embed-title]')&&embed){commit(()=>{embed.dataset.embedTitle=control.value.trim();const provider=embedProviders[embedProvider(embed.dataset.embedSrc)];const link=embed.querySelector('.site-embed-link');if(link)link.textContent=publicationText('embedOpen',{title:control.value.trim()||provider.name,provider:provider.name});});}
 });
 listen(panel,'click',event=>{
  const control=event.target.closest('button');if(!control)return;const form=formOf();if(!form)return;
  if(control.dataset.formRemove!==undefined){const target=fields(form)[Number(control.dataset.formRemove)];if(target)commit(()=>(target.closest('p')??target.closest('label')??target).remove());return;}
  if(control.dataset.formAdd!==undefined){
   const input=panel.querySelector('[data-form-new-label]'),label=input.value.trim();if(!label){input.focus();return;}
   const send=form.querySelector('button[type=submit],button:not([type])');
   commit(()=>{const fresh=createFormField(document,form,{label,kind:'text'});const holder=send?.closest('p');if(holder&&holder.parentElement===form)holder.before(fresh);else form.append(fresh);});
   panel.querySelector('[data-form-new-label]')?.focus();
  }
 });
 return {node:panel,select(node){part=node;render();}};
}
