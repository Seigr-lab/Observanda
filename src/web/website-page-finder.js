// Finding a page of a website by typing, instead of scrolling one long list. The bar shows
// the open page; its button opens a search with the pages grouped (the site's own pages,
// then one group per folder of lab book entries) and sorted by name. Arrow keys move
// through the results, Enter opens one, Escape closes.
const LIMIT=100;
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase();
const folder=path=>path.includes('/')?path.slice(0,path.lastIndexOf('/')):'';

// A page title "Entry · Lab book · Project" names its entry first; the rest names its group.
export function websitePageGroups(pages,{mainLabel,draftLabel}){
 const groups=new Map();
 for(const page of pages){
  const parts=(page.title||page.path).split(' · '),name=parts[0]||page.path,key=folder(page.path);
  if(!groups.has(key))groups.set(key,{key,labels:new Map(),pages:[]});
  const group=groups.get(key);if(parts.length>1){const rest=parts.slice(1).join(' · ');group.labels.set(rest,(group.labels.get(rest)??0)+1);}
  group.pages.push({path:page.path,name:page.draft?draftLabel(name):name,query:normalize((page.title||'')+' '+page.path)});
 }
 const compare=new Intl.Collator(undefined,{sensitivity:'base',numeric:true}).compare;
 return [...groups.values()].map(group=>{
  const label=group.key===''?mainLabel:[...group.labels].sort((a,b)=>b[1]-a[1])[0]?.[0]??group.key;
  group.pages.sort((a,b)=>compare(a.name,b.name)||compare(a.path,b.path));
  return {key:group.key,label,pages:group.pages};
 }).sort((a,b)=>a.key===''?-1:b.key===''?1:compare(a.label,b.label));
}

export function websitePageFinder({t,esc,pages,current,open}){
 let search='',host=null;
 const name=()=>{const page=pages().find(page=>page.path===current());return page?(page.title||page.path).split(' · ')[0]:current()??'';};
 function button(){
  return '<div class="website-page-finder" data-website-page-finder data-place="'+esc(t('page'))+'" data-current="'+esc(current()??'')+'"><button type="button" class="website-file-select website-page-finder-button" data-page-finder-toggle aria-haspopup="dialog" aria-expanded="false" title="'+esc(current()??'')+'"><span class="website-hidden-label">'+esc(t('page'))+': </span><span data-page-finder-name>'+esc(name())+'</span></button></div>';
 }
 function results(){
  const words=normalize(search.trim()).split(/\s+/).filter(Boolean);let shown=0,total=0;
  const groups=websitePageGroups(pages(),{mainLabel:t('pageFinderMain'),draftLabel:title=>t('draftPage',{title})}).map(group=>{
   const matches=group.pages.filter(page=>words.every(word=>page.query.includes(word)));total+=matches.length;
   const visible=matches.slice(0,Math.max(0,LIMIT-shown));shown+=visible.length;
   return {...group,matches,visible};
  }).filter(group=>group.visible.length);
  if(!total)return '<p class="website-page-finder-note">'+esc(t('pageFinderNone'))+'</p>';
  return groups.map(group=>'<section class="website-page-finder-group" aria-label="'+esc(group.label)+'"><h3>'+esc(group.label)+' <span>'+group.matches.length+'</span></h3><ul>'+group.visible.map(page=>
   '<li><button type="button" data-page-finder-open="'+esc(page.path)+'"'+(page.path===current()?' aria-current="page"':'')+'><span>'+esc(page.name)+'</span><small>'+esc(page.path)+'</small></button></li>').join('')+'</ul></section>').join('')+
   (total>shown?'<p class="website-page-finder-note">'+esc(t('pageFinderMore',{shown,total}))+'</p>':'');
 }
 function panel(){return host?.querySelector('[data-page-finder-panel]');}
 function paint(){const list=panel()?.querySelector('[data-page-finder-results]');if(list)list.innerHTML=results();}
 function close(focus=true){
  const node=panel();if(!node)return;node.remove();
  const toggle=host.querySelector('[data-page-finder-toggle]');toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus();
 }
 function show(restore=null){
  if(panel()){close();return;}
  const node=document.createElement('div');node.className='website-page-finder-panel';node.dataset.pageFinderPanel='';node.setAttribute('role','dialog');node.setAttribute('aria-label',t('pageFinderSearch'));
  node.innerHTML='<label>'+esc(t('pageFinderSearch'))+'<input type="search" data-page-finder-search autocomplete="off" placeholder="'+esc(t('pageFinderHint'))+'" value="'+esc(search)+'"></label><div class="website-page-finder-results" data-page-finder-results>'+results()+'</div>';
  host.append(node);host.querySelector('[data-page-finder-toggle]').setAttribute('aria-expanded','true');
  const input=node.querySelector('[data-page-finder-search]');
  // Reopened after a redraw: the typing goes on where it was, nothing selected to be overwritten.
  if(!restore){input.focus();input.select();}else if(restore.focus){input.focus();input.setSelectionRange(restore.caret,restore.caret);}
  input.oninput=()=>{search=input.value;paint();};
  node.onkeydown=event=>{
   const items=[...node.querySelectorAll('[data-page-finder-open]')],at=items.indexOf(document.activeElement);
   if(event.key==='Escape'){event.preventDefault();close();return;}
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();if(!items.length)return;
    const next=event.key==='ArrowDown'?(at<0?0:Math.min(items.length-1,at+1)):(at<=0?-1:at-1);
    if(next<0)input.focus();else{items[next].focus();items[next].scrollIntoView({block:'nearest'});}
    return;
   }
   if(event.key==='Enter'&&event.target===input&&items.length){event.preventDefault();items[0].click();}
  };
  node.onclick=event=>{const target=event.target.closest('[data-page-finder-open]');if(!target)return;const path=target.dataset.pageFinderOpen;close(false);open(path);};
 }
 function bind(root){
  // The bar is drawn again when the editor learns something new (a publication check, a save); an open search stays open.
  const was=panel(),field=was?.querySelector('[data-page-finder-search]'),restore=was?{focus:!document.activeElement||document.activeElement===document.body||was.contains(document.activeElement),caret:field?.selectionStart??search.length}:null;
  host=root?.querySelector?.('[data-website-page-finder]')??null;if(!host)return;
  host.querySelector('[data-page-finder-toggle]').onclick=()=>show();
  // A click anywhere else closes the search, as a menu does.
  host.ownerDocument.addEventListener('pointerdown',event=>{if(host?.isConnected&&!host.contains(event.target))close(false);},{signal:bindSignal()});
  if(restore&&!panel())show(restore);
 }
 let controller=null;
 function bindSignal(){controller?.abort();controller=new AbortController();return controller.signal;}
 // The site changed underneath (a page renamed or added): the bar shows the open page's current name.
 function refresh(){if(!host)return;host.dataset.current=current()??'';const label=host.querySelector('[data-page-finder-name]');if(label)label.textContent=name();if(panel())paint();}
 return {button,bind,refresh,close};
}
