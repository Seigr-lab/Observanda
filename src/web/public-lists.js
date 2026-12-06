// Lets visitors search, filter and reorder a record list on a published website.
// Each list page carries the list's settings in data-feed-visitor; the list's public index
// names every item with the page that shows it, so a search covers the whole list and loads
// only the pages that hold the items it shows. Without scripts the list stays as plain pages
// with previous and next links. Self-contained: published as text (src/publication-lists.js).
export function enhancePublicLists(document,view,fetchPage,{baseURL=view.location.href}={}){
 for(const section of document.querySelectorAll('section[data-website-feed][data-feed-visitor]')){
  if(section.__listReady)continue;
  let config;try{config=JSON.parse(section.getAttribute('data-feed-visitor'));}catch{continue;}
  const items=section.querySelector('.website-feed-items');if(!items||!config||!Array.isArray(config.controls))continue;
  section.__listReady=true;
  const m=config.messages??{},types=config.types??{},controls=config.controls,id=section.getAttribute('data-website-feed');
  const pageSize=Math.max(1,Math.min(100,Number(config.pageSize)||12)),language=config.language||undefined;
  const here=new URL(baseURL);here.hash='';here.search='';
  let indexURL;try{indexURL=new URL(config.index,here);}catch{continue;}if(indexURL.origin!==here.origin)continue;
  const make=(tag,attributes={})=>{const node=document.createElement(tag);for(const [key,value] of Object.entries(attributes))if(key==='text')node.textContent=value;else node.setAttribute(key,value);return node;};
  const fill=(text,values)=>String(text??'').replace(/\{(\w+)\}/g,(whole,key)=>key in values?String(values[key]):whole);
  const fold=value=>String(value??'').toLocaleLowerCase(language).normalize('NFD').replace(/[̀-ͯ]/g,'');
  const collator=new Intl.Collator(language,{sensitivity:'base',numeric:true});
  const staticNav=section.querySelector('.website-feed-nav'),original=[...items.children];
  // The controls, drawn only once the index has loaded.
  const form=make('form',{class:'website-feed-find',role:'search','aria-label':m.findLabel??m.search??''});form.hidden=true;
  const fields={};
  const field=(key,control,text=m[key]??key)=>{
   control.name=key;control.id='website-feed-'+id+'-'+key;
   const label=make('label',{for:control.id});label.append(make('span',{text}),control);form.append(label);fields[key]=control;return control;
  };
  if(controls.includes('search'))field('search',make('input',{type:'search',maxlength:'160',autocomplete:'off'}));
  if(controls.includes('type'))field('type',make('select'));
  if(controls.includes('tag'))field('tag',make('select'));
  // Record fields chosen by the author, each a list of the values the list's records hold, under
  // the name the author gave it.
  const facets=(Array.isArray(config.fields)?config.fields:[]).slice(0,4).map(item=>String(item?.label??''));
  facets.forEach((label,i)=>field('facet-'+i,make('select'),label));
  if(controls.includes('order')){
   const select=field('order',make('select'));
   for(const [value,key] of [['listed','listed'],['newest','newest'],['oldest','oldest'],['title','alphabetical'],['title-desc','reverse-alphabetical']])select.append(make('option',{value,text:m[key]??value}));
  }
  form.append(make('button',{type:'reset',text:m.clear??''}));
  const status=make('p',{class:'website-feed-find-status',role:'status'});
  const pager=make('nav',{class:'website-feed-nav','aria-label':m.pages??''});pager.hidden=true;
  const previous=make('button',{type:'button',text:m.previous??''}),next=make('button',{type:'button',text:m.next??''}),position=make('span');
  pager.append(previous,position,next);
  items.before(form,status);(staticNav??items).after(pager);
  let index=null,page=0,generation=0,timer=0;const state={search:'',type:'',tag:'',order:'listed'},cache=new Map();
  facets.forEach((label,i)=>{state['facet-'+i]='';});
  // The page in view already holds its own items.
  const own=new Map(original.filter(node=>node.hasAttribute('data-website-feed-source')).map(node=>[node.getAttribute('data-website-feed-source'),node]));
  cache.set(here.href,own);if(here.pathname.endsWith('/'))cache.set(new URL('index.html',here).href,own);
  const pinned=new Set(cache.keys());
  async function pageItems(href){
   const url=new URL(href,indexURL);url.hash='';if(url.origin!==here.origin)throw Error('origin');
   if(cache.has(url.href))return cache.get(url.href);
   const response=await fetchPage(url.href,{});if(!response.ok)throw Error('status');
   const parsed=new view.DOMParser().parseFromString(await response.text(),'text/html');
   const source=[...parsed.querySelectorAll('section[data-website-feed]')].find(node=>node.getAttribute('data-website-feed')===id);if(!source)throw Error('missing');
   // Addresses inside an item are relative to the page that shows it.
   const absolute=value=>{try{return new URL(value,url).href;}catch{return value;}};
   for(const link of source.querySelectorAll('link[rel="stylesheet"][href]')){
    const target=absolute(link.getAttribute('href'));
    if(![...section.querySelectorAll('link[rel="stylesheet"]')].some(node=>node.href===target))section.prepend(make('link',{rel:'stylesheet',href:target}));
   }
   const value=new Map();
   for(const node of source.querySelectorAll('.website-feed-items > [data-website-feed-source]')){
    for(const element of [node,...node.querySelectorAll('*')]){
     for(const name of ['src','href','poster']){const raw=element.getAttribute(name);if(raw&&!raw.startsWith('#'))element.setAttribute(name,absolute(raw));}
     const set=element.getAttribute('srcset');
     if(set)element.setAttribute('srcset',set.split(',').map(part=>{const [address,...rest]=part.trim().split(/\s+/);return [absolute(address),...rest].join(' ');}).join(', '));
    }
    value.set(node.getAttribute('data-website-feed-source'),document.importNode(node,true));
   }
   for(const key of cache.keys()){if(cache.size<12)break;if(!pinned.has(key))cache.delete(key);}
   cache.set(url.href,value);return value;
  }
  const listed=()=>Object.entries(state).every(([key,value])=>key==='order'?value==='listed':!String(value).trim());
  function matching(){
   const words=fold(state.search).split(/\s+/).filter(Boolean);
   const chosen=facets.map((label,i)=>fold(state['facet-'+i]));
   let rows=index.filter(item=>(!state.type||item.type===state.type)&&(!state.tag||item.tags.includes(state.tag))&&chosen.every((value,i)=>!value||item.facets[i].some(name=>fold(name)===value))&&words.every(word=>item.words.includes(word)));
   if(state.order==='newest'||state.order==='oldest'){
    const sign=state.order==='newest'?-1:1;
    rows=[...rows].sort((a,b)=>a.date&&b.date?sign*(a.date<b.date?-1:a.date>b.date?1:0):a.date?-1:b.date?1:0);
   }else if(state.order==='title'||state.order==='title-desc'){
    const sign=state.order==='title'?1:-1;rows=[...rows].sort((a,b)=>sign*collator.compare(a.title,b.title));
   }
   return rows;
  }
  async function show(){
   const request=++generation;
   if(listed()){
    items.replaceChildren(...original);if(staticNav)staticNav.hidden=false;pager.hidden=true;status.textContent='';section.removeAttribute('aria-busy');return;
   }
   const rows=matching(),pages=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.min(page,pages-1);
   const slice=rows.slice(page*pageSize,(page+1)*pageSize);
   section.setAttribute('aria-busy','true');status.textContent=m.loading??'';
   try{
    const loaded=new Map();
    for(const href of new Set(slice.map(item=>item.page)))loaded.set(href,pageItems(href));
    const nodes=[];
    for(const item of slice){const found=(await loaded.get(item.page)).get(item.id);if(found)nodes.push(found.cloneNode(true));}
    if(request!==generation)return;
    items.replaceChildren(...nodes);if(staticNav)staticNav.hidden=true;
    pager.hidden=pages<2;previous.disabled=page===0;next.disabled=page>=pages-1;position.textContent=fill(m.page,{page:page+1,pages});
    status.textContent=rows.length?fill(m.matches,{count:rows.length}):m.empty??'';
   }catch{if(request===generation)status.textContent=m.failed??'';}
   finally{if(request===generation)section.removeAttribute('aria-busy');}
  }
  const read=()=>{for(const [key,control] of Object.entries(fields))state[key]=control.value;page=0;};
  form.addEventListener('submit',event=>{event.preventDefault();view.clearTimeout(timer);read();void show();});
  form.addEventListener('input',event=>{if(event.target!==fields.search)return;view.clearTimeout(timer);timer=view.setTimeout(()=>{read();void show();},250);});
  form.addEventListener('change',event=>{if(event.target===fields.search)return;read();void show();});
  form.addEventListener('reset',()=>{view.clearTimeout(timer);view.setTimeout(()=>{read();void show();},0);});
  const turn=step=>{page=Math.max(0,page+step);void show().then(()=>{if(section.getBoundingClientRect().top<0)section.scrollIntoView({block:'start'});});};
  previous.addEventListener('click',()=>turn(-1));next.addEventListener('click',()=>turn(1));
  Promise.resolve().then(()=>fetchPage(indexURL.href,{})).then(response=>{if(!response.ok)throw Error('status');return response.json();}).then(value=>{
   if(value?.format!==1||!Array.isArray(value.items))throw Error('format');
   index=value.items.filter(item=>item&&typeof item.id==='string'&&typeof item.page==='string').map(item=>{
    const tags=Array.isArray(item.tags)?item.tags.filter(tag=>typeof tag==='string'):[],type=typeof item.type==='string'?item.type:'';
    const values=facets.map((label,i)=>Array.isArray(item.facets?.[i])?item.facets[i].filter(name=>typeof name==='string'):[]);
    return {id:item.id,page:item.page,title:String(item.title??''),date:typeof item.date==='string'?item.date:'',type,tags,facets:values,words:fold([item.title,item.text,type,types[type],...tags,...values.flat()].filter(Boolean).join(' '))};
   });
   const choices=(key,values,name)=>{
    const select=fields[key];if(!select)return;
    select.append(make('option',{value:'',text:m.any??''}));
    for(const value of [...new Set(values)].sort((a,b)=>collator.compare(name(a),name(b))))select.append(make('option',{value,text:name(value)}));
    // A choice of one would filter nothing.
    if(select.options.length<3)select.closest('label').hidden=true;
   };
   choices('type',index.map(item=>item.type).filter(Boolean),type=>types[type]??type);
   choices('tag',index.flatMap(item=>item.tags),tag=>tag);
   // Names written with other letter case or accents are one choice, under their most common spelling.
   facets.forEach((label,i)=>{
    const spellings=new Map();
    for(const item of index)for(const name of item.facets[i]){const key=fold(name),seen=spellings.get(key)??new Map();seen.set(name,(seen.get(name)??0)+1);spellings.set(key,seen);}
    choices('facet-'+i,[...spellings.values()].map(seen=>[...seen].sort((a,b)=>b[1]-a[1])[0][0]),name=>name);
   });
   form.hidden=false;
  }).catch(()=>{form.remove();status.remove();pager.remove();});
 }
}
