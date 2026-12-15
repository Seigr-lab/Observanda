// A site menu's fold-outs (the <details> under a menu item) work like any site
// menu: opening one closes the others at the same level. The browser does this
// for <details> elements that share a name, so the fold-outs of one menu level
// share one name: the top level the menu's own, each nested level its parent
// item's. The published pages, the preview and the editor's canvas all name
// them with this rule.

// The name a menu gives its fold-outs. A named menu is known by its id; menus
// without one by their order on the page.
export function menuFoldOutBase(id,unnamed=0){return id?'website-menu:'+id:unnamed?'website-menu#'+(unnamed+1):'website-menu';}
// The fold-outs under the item at `parent` ('2', '2.0', ...; null for the top level).
export function menuFoldOutName(base,parent){return parent===null?base:base+'/'+parent;}

// Visits every fold-out of a menu with its name. `children` gives an element's
// child elements and `tag` its lower-case tag name, so the rule works on the
// browser's document and on the server's parsed pages alike.
export function visitMenuFoldOuts(nav,base,{children,tag},visit){
 const list=node=>['ul','ol'].includes(tag(node));
 (function walk(container,parent){
  for(const items of children(container).filter(list)){
   let index=0;
   for(const item of children(items)){
    if(tag(item)!=='li')continue;
    const key=parent===null?String(index):parent+'.'+index;index++;
    for(const child of children(item))if(tag(child)==='details'&&children(child).some(list)){visit(child,menuFoldOutName(base,parent));walk(child,key);}
    walk(item,key);
   }
  }
 })(nav,null);
}

const domTree={children:node=>[...node.children],tag:node=>node.localName};
// The editor's canvas shows a stored page as it leaves the editor: its menu
// fold-outs close each other. The name a page stored (or its absence) is kept
// aside and put back by restoreMenuFoldOuts, so showing a page never changes it.
export function nameMenuFoldOuts(document){
 let unnamed=0;
 for(const nav of document.querySelectorAll('nav[data-website-menu]')){
  const id=nav.getAttribute('data-website-menu-id'),base=menuFoldOutBase(id,id?0:unnamed);if(!id)unnamed++;
  visitMenuFoldOuts(nav,base,domTree,(details,name)=>{
   if(details.getAttribute('name')===name)return;
   details.dataset.observandaEditorName=details.getAttribute('name')??'';
   if(!details.hasAttribute('name'))details.dataset.observandaEditorNameAbsent='';
   details.setAttribute('name',name);
  });
 }
}
export function restoreMenuFoldOuts(copy){
 for(const details of copy.querySelectorAll('[data-observanda-editor-name]')){
  if(details.hasAttribute('data-observanda-editor-name-absent'))details.removeAttribute('name');else details.setAttribute('name',details.dataset.observandaEditorName);
  details.removeAttribute('data-observanda-editor-name');details.removeAttribute('data-observanda-editor-name-absent');
 }
}
