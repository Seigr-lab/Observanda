// A website editor tool that opens in the Site tools sidebar, inside its own section, while the page stays
// in view beside it. The list stays in view: choosing another entry closes the tool first, through the same
// cancel event as its own Cancel and Escape, so a tool that asks before discarding still asks, and one that
// refuses to close while it works keeps refusing. While it is open the page and its properties are held
// still, since the tool works on them. A tool without a section of its own opens at the top of the sidebar.
// wide: a tool with its own preview asks for a wider sidebar.
let docked=null;
// A closed tool is let go at once: its close event comes later, as a task of its own.
function alive(doc=document){if(docked&&!docked.dialog.open){paint(doc,false);docked.holder?.remove();docked=null;}return docked;}
// The open tool's section, for drawing the sidebar with it open.
export function dockedSheet(){return alive()?{section:docked.section,wide:docked.wide}:null;}
const slot=(doc,section)=>doc.querySelector('.website-sidebar [data-sheet-slot="'+section+'"]');
function paint(doc,open){
 const editor=doc.querySelector('.website-files-editor,.website-files-code-layout');
 editor?.toggleAttribute('data-sheet-open',open);editor?.toggleAttribute('data-sheet-wide',open&&docked?.wide===true);
 for(const node of doc.querySelectorAll('.website-files-stage,.website-files-inspection'))node.inert=open;
 const host=docked&&slot(doc,docked.section);if(!host)return;
 const section=host.closest('[data-sidebar-section]');
 if(docked.section==='task')section.hidden=!open;
 section.toggleAttribute('data-open',open);section.classList.toggle('website-files-dock',open);host.hidden=!open;
 section.querySelector(':scope>.website-sidebar-heading .website-sidebar-toggle')?.setAttribute('aria-expanded',String(open));
 doc.querySelector('.website-sidebar-strip [data-sidebar-reveal="'+docked.section+'"]')?.toggleAttribute('aria-current',open);
}
// The open section moves to the top of Site tools, as an opened tool's does, and the setting takes the
// sidebar's height below its heading: its own parts scroll and its buttons stay in view.
function fit(doc){
 const dialog=docked?.dialog,aside=dialog?.closest('.website-sidebar');if(!aside||aside.hasAttribute('data-collapsed'))return;
 const section=dialog.closest('[data-sidebar-section]'),head=aside.querySelector('.website-sidebar-head');
 aside.scrollTop+=section.getBoundingClientRect().top-(head?head.getBoundingClientRect().bottom:aside.getBoundingClientRect().top);
 const bottom=Math.min(aside.getBoundingClientRect().bottom,doc.defaultView.innerHeight)-8;
 dialog.style.height=Math.max(240,Math.floor(bottom-dialog.getBoundingClientRect().top))+'px';
}
const move=(host,node)=>typeof host.moveBefore==='function'&&node.isConnected?host.moveBefore(node,null):host.append(node);
// Before the editor is drawn again the open tool is set aside, moved (not copied) so what is typed in it and
// its focus stay; placeSheet puts it back in its section once the sidebar is drawn.
export function keepSheet(doc=document){
 if(!alive(doc)||!docked.dialog.isConnected)return;
 const holder=doc.createElement('div');holder.hidden=true;holder.dataset.websiteKeptSheet='';doc.documentElement.append(holder);
 move(holder,docked.dialog);docked.holder=holder;
}
export function placeSheet(doc=document){
 if(!alive(doc))return;
 const host=slot(doc,docked.section);
 // A screen without Site tools (a form, a changed website) closes the setting, as its own close does.
 if(!host){const {dialog}=docked;docked.holder?.remove();docked.holder=null;dialog.close();return;}
 if(docked.dialog.parentNode!==host)move(host,docked.dialog);
 docked.holder?.remove();docked.holder=null;paint(doc,true);fit(doc);
}
export function showSideSheet(dialog,{doc=document,wide=false,section='task'}={}){
 if(docked&&docked.dialog!==dialog)docked.dialog.close();
 const host=slot(doc,section)??slot(doc,'task');
 dialog.classList.add('website-side-sheet');
 docked={dialog,section:host?.dataset.sheetSlot??section,wide,holder:null};
 if(host)host.append(dialog);else if(!dialog.isConnected)doc.body.append(dialog);
 // Its section's heading already names it: its own title stays as its name, out of sight.
 doc.getElementById(dialog.getAttribute('aria-labelledby')??'')?.classList.add('website-hidden-label');
 dialog.show();paint(doc,true);fit(doc);
 // After fitting a resized window, the field being worked on stays in view.
 const resize=()=>{if(docked?.dialog!==dialog)return;fit(doc);const active=doc.activeElement;if(active&&dialog.contains(active))active.scrollIntoView({block:'nearest'});};doc.defaultView.addEventListener('resize',resize);
 const keys=event=>{
  if(event.key!=='Escape'||event.defaultPrevented||!dialog.open)return;
  // A dialog opened from the tool (a confirmation) closes first.
  if(doc.querySelector('dialog:modal'))return;
  event.preventDefault();const cancel=new Event('cancel',{cancelable:true});dialog.dispatchEvent(cancel);if(!cancel.defaultPrevented)dialog.close();
 };
 // Escape closes it wherever focus is.
 doc.addEventListener('keydown',keys);
 dialog.addEventListener('close',()=>{
  doc.removeEventListener('keydown',keys);doc.defaultView.removeEventListener('resize',resize);
  if(docked?.dialog===dialog){paint(doc,false);docked.holder?.remove();docked=null;}
 },{once:true});
 const first=dialog.querySelector('[autofocus],select,input:not([type=hidden]),button,textarea,[tabindex]:not([tabindex="-1"])');first?.focus({preventScroll:true});
}
// Closes the open tool as its own Cancel would, after any question it asks first (unapplied changes).
// Resolves true when no tool is open any more.
export async function closeSheet(doc=document){
 if(!alive(doc))return true;
 const {dialog}=docked,cancel=new Event('cancel',{cancelable:true});
 dialog.dispatchEvent(cancel);if(!cancel.defaultPrevented&&dialog.open)dialog.close();
 await new Promise(resolve=>setTimeout(resolve));
 for(let ask;(ask=doc.querySelector('dialog:modal'));)await new Promise(resolve=>ask.addEventListener('close',resolve,{once:true}));
 await new Promise(resolve=>setTimeout(resolve));
 return !dialog.open;
}
