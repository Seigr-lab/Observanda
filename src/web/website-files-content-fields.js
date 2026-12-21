// The selected section's texts as labelled fields in the inspector's Content tab. Every text is
// typed straight into its field and the page follows, as it is typed straight in the page: a text
// with bold words or links in it shows them in its field and keeps them. The text a field belongs
// to is outlined in the page while the field is in use.
const formatting=new Set(['b','strong','i','em','u','s','sub','sup','code','mark','small','abbr','br','wbr']);
const kinds={h1:'heading',h2:'heading',h3:'heading',h4:'heading',h5:'heading',h6:'heading',p:'paragraph',li:'listItem',blockquote:'quotation',figcaption:'caption',td:'cell',th:'cell',dt:'term',dd:'definition',summary:'summary',a:'link',button:'button'};
const LIMIT=40;
// A text is made of runs: its words with their formatting and links, up to the next box inside it
// (a list inside a list item, a picture). Each run with words has its own field.
const wordy=node=>node.nodeType===3||node.nodeType===1&&(formatting.has(node.localName)||node.localName==='span'||node.localName==='a')&&!node.querySelector('img,svg,picture,video,audio,button,[data-observanda-editor],[data-observanda-link]')&&!node.matches('[data-observanda-editor],[data-observanda-link]');
function runsOf(owner){
 const runs=[];let run=null;
 for(const node of owner.childNodes){if(!wordy(node)){run=null;continue;}if(!run)runs.push(run=[]);run.push(node);}
 return runs.filter(nodes=>nodes.some(node=>node.textContent.trim()));
}

export function websiteContentFields({document,host,t,make,listen,writable,beforeChange,change,point}){
 const list=make('div');list.className='website-content-fields';host.prepend(list);
 let section=null,fields=[],editing=null;
 // A text's owner is the nearest element that is not inline formatting.
 function owners(node){
  const found=[],walker=document.createTreeWalker(node,4);
  for(let text=walker.nextNode();text&&found.length<=LIMIT;text=walker.nextNode()){
   if(!text.data.trim()||!writable(text.parentElement))continue;
   // The text a Copy block copies is a text of its own, though it is shown as code.
   let owner=text.parentElement;while(formatting.has(owner.localName)&&!owner.matches('.public-copy>.copy-value')&&owner!==node&&owner.parentElement)owner=owner.parentElement;
   if(!found.includes(owner))found.push(owner);
  }
  return found;
 }
 const plain=owner=>![...owner.children].some(child=>child.localName!=='br');
 function label(owner){return t('contentField_'+(owner.matches('.public-copy>.copy-value')?'copyValue':kinds[owner.localName]??'text'));}
 function render(){
  list.replaceChildren();fields=[];
  // A picture has no text: its description is with the picture.
  if(!section?.isConnected||section.matches('img,svg'))return;
  const found=owners(section);
  // A part that belongs to a reusable component (the website's shared footer or header among them) is
  // changed once for every place it is shown: say so, and open the component from here.
  const instance=section.closest('[data-website-instance]');
  if(instance){
   const open=make('button',t('contentFieldsEditShared'));open.type='button';open.className='button';
   open.dataset.action='website-files-instance-edit';open.dataset.instance=instance.dataset.websiteInstance;
   list.append(make('p',t(instance.closest('[data-website-region]')?'contentFieldsRegion':'contentFieldsShared')),open);
   if(!found.length)return;
  }
  if(!found.length){list.append(make('p',t('contentFieldsNone')));return;}
  list.append(make('p',t('contentFieldsHelp')));
  for(const owner of found.slice(0,LIMIT)){
   const row=make('div');row.className='website-content-field';
   const name=make('label',label(owner));
   if(plain(owner)){
    const input=make('textarea');input.rows=Math.min(6,Math.max(1,Math.ceil(owner.textContent.length/48)));input.value=owner.textContent;
    name.append(input);row.append(name);
    listen(input,'focus',()=>{editing=owner;point(owner);});
    listen(input,'blur',()=>{if(editing===owner){editing=null;point(null);}});
    let started=false;
    listen(input,'input',()=>{if(!owner.isConnected)return;if(!started){beforeChange();started=true;}owner.textContent=input.value;change();point(owner);});
    listen(input,'change',()=>{started=false;});
    fields.push({owner,input});
   }else for(const run of runsOf(owner))row.append(richField(owner,run));
   list.append(row);
  }
  if(found.length>LIMIT)list.append(make('p',t('contentFieldsMore')));
 }
 // A field for words with formatting: it holds a copy of them, and what is typed there takes their place.
 function richField(owner,run){
  const wrap=make('div'),name=make('span',label(owner)),input=make('div');wrap.className='website-content-rich';
  name.id='website-content-'+crypto.randomUUID();input.className='website-content-rich-input';
  input.contentEditable='true';input.spellcheck=false;input.setAttribute('role','textbox');input.setAttribute('aria-multiline','true');input.setAttribute('aria-labelledby',name.id);
  const entry={owner,input,run,rich:true};
  // The page's own marks and looks stay in the page; the field shows the words and their emphasis.
  entry.show=()=>{const copy=entry.run.map(node=>input.ownerDocument.importNode(node,true));input.replaceChildren(...copy);for(const node of input.querySelectorAll('*')){node.removeAttribute('id');}};
  entry.stale=()=>entry.run.some(node=>node.parentNode!==owner)||entry.run.map(node=>node.textContent).join('')!==input.textContent;
  entry.show();
  let started=false;
  listen(input,'focus',()=>{editing=owner;point(owner);});
  listen(input,'blur',()=>{started=false;if(editing===owner){editing=null;point(null);}});
  listen(input,'click',event=>{if(event.target.closest('a'))event.preventDefault();});
  // A field holds one text: Enter makes a line break in it, and pasted words come without their looks.
  listen(input,'beforeinput',event=>{
   if(event.inputType==='insertParagraph'){event.preventDefault();input.ownerDocument.execCommand('insertLineBreak');}
   else if(/^format/.test(event.inputType)&&!/Bold|Italic|Underline|StrikeThrough|script$/i.test(event.inputType))event.preventDefault();
  });
  listen(input,'paste',event=>{event.preventDefault();input.ownerDocument.execCommand('insertText',false,event.clipboardData?.getData('text/plain')??'');});
  listen(input,'drop',event=>event.preventDefault());
  listen(input,'input',()=>{
   if(!owner.isConnected)return;if(entry.run.some(node=>node.parentNode!==owner)){entry.run=runsOf(owner)[0]??[];}
   if(!started){beforeChange();started=true;}
   const next=[...input.childNodes].map(node=>document.importNode(node,true)),place=document.createTextNode('');
   // Nodes that did not change stay the page's own, with their identity.
   const kept=new Map(entry.run.filter(node=>node.nodeType===1).map(node=>[node.outerHTML.replace(/ id="[^"]*"/g,''),node]));
   const nodes=next.map(node=>{const old=node.nodeType===1?kept.get(node.outerHTML):null;if(old)kept.delete(node.outerHTML);return old??node;});
   if(!nodes.length)nodes.push(place);
   const mark=document.createComment('');if(entry.run[0])entry.run[0].before(mark);else owner.prepend(mark);
   for(const node of entry.run)node.remove();mark.replaceWith(...nodes);entry.run=nodes;
   change();point(owner);
  });
  wrap.append(name,input);fields.push(entry);return wrap;
 }
 // Text typed in the page shows in its field, except in the field being typed into.
 function sync(){for(const field of fields){
  const {owner,input}=field;if(!owner.isConnected||owner===editing)continue;
  if(!field.rich){if(input.value!==owner.textContent)input.value=owner.textContent;continue;}
  if(!field.stale())continue;
  const at=fields.filter(other=>other.rich&&other.owner===owner).indexOf(field),run=runsOf(owner)[at];if(run){field.run=run;field.show();}
 }}
 listen(document,'input',sync);
 return {
  select(node){if(node===section){sync();return;}section=node;render();},
  focusFirst(){const first=list.querySelector('textarea,[role=textbox],button');first?.focus();return Boolean(first);},
 };
}
