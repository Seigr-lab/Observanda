import {uiTheme} from './ui-theme-values.js';

// A lab book record whose website copy is withdrawn (the record made private, or its lab book
// moved to another project, which gives its records new copies) leaves an empty place on every
// page that placed it. The place publishes nothing and the library no longer lists its record, so
// the editor shows it in the canvas with a way to remove it. The note is editor chrome
// ([data-observanda-editor]): it is never saved and never reaches the published website.
const mark='withdrawn';
const note=section=>section.querySelector(':scope > [data-observanda-editor="'+mark+'"]');
const hex=value=>/^[a-f0-9]{64}$/.test(value??'');
// What the page saves inside the place: nothing but editor chrome and white space.
function emptyPlace(section){
 return [...section.childNodes].every(child=>child.nodeType===1?child.hasAttribute('data-observanda-editor'):child.nodeType!==3||!child.data.trim());
}
// A record's own block on the page (not a view or a record list's copy) whose
// saved content is empty. Only these can be withdrawn places.
function candidate(section){
 return section.isConnected&&section.localName==='section'&&hex(section.getAttribute('data-observanda-source'))&&hex(section.getAttribute('data-observanda-source-revision'))&&
  !section.hasAttribute('data-observanda-view')&&!section.parentElement?.closest('[data-website-feed]')&&emptyPlace(section);
}
// The service removes a place only where page edits could: outside menus, headers, footers,
// components and other managed content. Editor attributes in the canvas do not count.
function removable(section){
 for(let node=section.parentElement;node;node=node.parentElement){
  if(['nav','header','footer','template'].includes(node.localName))return false;
  for(const {name} of node.attributes)if(name.startsWith('data-observanda-')&&!name.startsWith('data-observanda-editor')||['data-website-instance','data-website-menu','data-record-id','data-public-record','hidden'].includes(name))return false;
 }
 return true;
}
/** The place's identity as the service names it: the copy and revision written on the place, and
 * its position among that copy's places and links on the page, in page order. */
export function withdrawnPlacement(section){
 if(!section||!note(section))return null;
 const sourceId=section.getAttribute('data-observanda-source'),sourceRevision=section.getAttribute('data-observanda-source-revision');
 const found=[...section.ownerDocument.querySelectorAll('[data-observanda-source="'+sourceId+'"],[data-observanda-link="'+sourceId+'"]')]
  .filter(node=>!node.parentElement?.closest('[data-website-feed]')&&!node.closest('[data-observanda-editor]'));
 const ordinal=found.indexOf(section);
 return ordinal<0?null:{sourceId,sourceRevision,ordinal};
}
export function isWithdrawnPlace(node){return !!node&&!!note(node);}

export function websiteWithdrawnPlaces({request,t,remove}){
 // Remove asks once more before the place goes. The buttons ignore the site's styles
 // (`all:initial`), so their display follows `hidden` explicitly.
 function confirm(section,on){
  const box=note(section);if(!box)return false;
  for(const [selector,shown] of [['[data-withdrawn-remove]',!on],['[data-withdrawn-confirm]',on],['[data-withdrawn-cancel]',on]]){
   const button=box.querySelector(selector);if(!button)return false;
   button.hidden=!shown;button.style.display=shown?'inline-block':'none';
  }
  box.querySelector(on?'[data-withdrawn-confirm]':'[data-withdrawn-remove]').focus({preventScroll:true});
  return true;
 }
 function show(section){
  const doc=section.ownerDocument,box=doc.createElement('div');
  box.dataset.observandaEditor=mark;box.contentEditable='false';box.setAttribute('role','note');
  const accent=uiTheme('accent'),surface=uiTheme('surface'),ink=uiTheme('text'),font=uiTheme('font'),radius=uiTheme('control-radius')||'4px';
  // The note is the app's, not the website's: it takes the author's app theme and none of the site's styles.
  box.style.cssText='all:initial;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;box-sizing:border-box;margin:8px 0;padding:12px 16px;border:2px dashed '+accent+';border-radius:'+radius+';background:'+surface+';color:'+ink+';font:400 15px/1.4 '+font;
  const text=doc.createElement('span');text.style.cssText='all:initial;flex:1 1 20em;color:inherit;font:inherit';
  const title=doc.createElement('strong');title.style.cssText='all:initial;display:block;color:inherit;font:inherit;font-weight:600';title.textContent=t('withdrawnPlace');
  const help=doc.createElement('span');help.style.cssText='all:initial;display:block;color:inherit;font:inherit';help.textContent=t('withdrawnPlaceHelp');
  text.append(title,help);box.append(text);
  const action=(key,attribute,hidden)=>{
   const button=doc.createElement('button');button.type='button';button.textContent=t(key);button.setAttribute(attribute,'');button.hidden=hidden;
   button.style.cssText='all:initial;box-sizing:border-box;cursor:pointer;padding:6px 12px;border:1px solid '+accent+';border-radius:'+radius+';background:'+surface+';color:'+ink+';font:600 15px/1.4 '+font+';display:'+(hidden?'none':'inline-block');
   box.append(button);return button;
  };
  // A place inside a menu, header, footer or component is removed with its owner, not alone.
  if(removable(section)){
   action('withdrawnRemove','data-withdrawn-remove',false).addEventListener('click',()=>confirm(section,true));
   action('pickerConfirmRemove','data-withdrawn-confirm',true).addEventListener('click',()=>{const place=withdrawnPlacement(section);if(place)remove(place);});
   action('cancel','data-withdrawn-cancel',true).addEventListener('click',()=>confirm(section,false));
  }
  section.prepend(box);
 }
 return {
  /** Shows a note in every withdrawn place of the canvas page. Earlier notes are kept. */
  async mark(doc,{signal}={}){
   const places=[...doc.body.querySelectorAll('section[data-observanda-source]')].filter(section=>candidate(section)&&!note(section));
   const key=section=>section.getAttribute('data-observanda-source')+':'+section.getAttribute('data-observanda-source-revision');
   const ask=[...new Map(places.map(s=>[key(s),{id:s.getAttribute('data-observanda-source'),revision:s.getAttribute('data-observanda-source-revision')}])).entries()];
   // The library accepts a copy only while it is shared at the revision written on the place.
   const withdrawn=new Set();
   try{
    for(let i=0;i<ask.length;i+=40){
     const rows=ask.slice(i,i+40),result=await request('library/validate',{items:rows.map(([,row])=>row),generation:null},{signal});
     const accepted=new Set(result.accepted);
     for(const [name,row] of rows)if(!accepted.has(row.id))withdrawn.add(name);
    }
   }catch{
    // The note only helps the author find the place; the page stays editable without it, and
    // the next canvas load asks again.
    return;
   }
   for(const section of places){
    if(candidate(section)&&!note(section)&&withdrawn.has(key(section)))show(section);
   }
  },
  /** From Layers: shows the place and asks there to confirm its removal. */
  confirm(section){
   if(!note(section))return false;
   section.scrollIntoView({block:'nearest'});return confirm(section,true);
  }
 };
}
