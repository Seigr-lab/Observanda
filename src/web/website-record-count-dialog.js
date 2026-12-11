const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
function field(parent,label,node){const wrap=make('label');wrap.append(label,node);parent.append(wrap);return node;}

// Inserts the number of records a list or saved search of the website holds, with the words that
// follow it. The page keeps the number it is given here; the preview and the published website show
// the current number (src/website-record-counts.js). The words can be edited like any text.
// place, when given, puts the new element where it was dropped instead of after the selection.
export function openRecordCountDialog({doc,at,t,site,request,apply,place=null}){
 const modal=make('dialog');modal.className='website-author-dialog website-record-count-dialog';modal.dataset.recordCountDialog='';
 const heading=make('h2',t('recordCountBlock'));heading.id='website-dialog-'+crypto.randomUUID();modal.setAttribute('aria-labelledby',heading.id);
 const form=make('form'),status=make('p');status.setAttribute('role','status');
 const help=make('p',t('recordCountHelp'));help.className='muted';
 const source=field(form,t('recordCountOf'),make('select'));source.required=true;source.dataset.recordCountSource='';
 const words=field(form,t('recordCountWords'),make('input'));words.maxLength=120;words.value=t('recordCountWordsDefault');words.dataset.recordCountWords='';
 const submit=make('button',t('recordCountInsert'));submit.type='submit';submit.className='button primary';submit.disabled=true;
 const cancel=make('button',t('cancel'));cancel.type='button';cancel.className='button';cancel.onclick=()=>modal.close();
 const actions=make('div');actions.className='inline-actions';actions.append(submit,cancel);
 form.prepend(help);form.append(status,actions);modal.append(heading,form);
 const counts=new Map();let busy=false;
 request('record-counts/choices',{siteId:site.id}).then(({lists,searches})=>{
  for(const [label,rows] of [[t('recordCountLists'),lists.map(row=>({...row,label:(row.label||t('feedEditor'))+' · '+row.path}))],[t('recordCountSearches'),searches]]){
   if(!rows.length)continue;
   const group=make('optgroup');group.label=label;
   for(const row of rows){group.append(new Option(row.label,row.key));if(Number.isInteger(row.count))counts.set(row.key,row.count);}
   source.append(group);
  }
  if(!source.options.length){status.textContent=t('recordCountNone');return;}
  submit.disabled=false;
 }).catch(error=>{status.textContent=error.message;});
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!source.value)return;
  busy=true;submit.disabled=true;
  try{
   const key=source.value,count=counts.get(key)??(await request('record-counts/count',{siteId:site.id,key})).count;
   const language=doc.documentElement.getAttribute('lang')||'en';
   const paragraph=doc.createElement('p'),number=doc.createElement('span');
   paragraph.className='website-record-count';number.setAttribute('data-website-count',key);number.textContent=new Intl.NumberFormat(language).format(count);
   paragraph.append(number);const after=words.value.trim();if(after)paragraph.append(' '+after);
   if(place)place(paragraph);else if(at&&at.parentElement&&!at.closest('header,nav,footer,[data-observanda-source],[data-observanda-link]'))at.after(paragraph);else (doc.querySelector('main:not([hidden])')??doc.body).append(paragraph);
   modal.close();apply(doc);
  }catch(error){status.textContent=error.message;submit.disabled=false;}
  finally{busy=false;}
 };
 modal.addEventListener('close',()=>modal.remove(),{once:true});document.body.append(modal);modal.showModal();source.focus();
}
