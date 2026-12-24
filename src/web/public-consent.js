// The cookie notice on a published page. Publishing places the notice the author wrote on the
// website's cookie page where the author chose (a banner, a corner box or a pop-up window) and links
// this script. Until a visitor chooses, the notice shows; their choice is kept in their own
// browser, so it is not asked again on every page, and is asked again when the website starts
// using other kinds of cookies. Players and maps from other websites whose kind the visitor
// accepted load by themselves; the others keep their Load button, which loads only that one.
// Without scripts the notice stays hidden and every player keeps its link.
// Written without backslash escapes, so the script's own text never resembles a local path.
export function enhancePublicConsent(document,window){
 const root=document.documentElement;
 if(root.hasAttribute('data-cookie-ready'))return;
 root.setAttribute('data-cookie-ready','');
 const key='observanda-cookie-choice';
 const floating=document.querySelector('[data-cookie-notice]');
 const panels=[...document.querySelectorAll('[data-cookie-notice-text]')];
 const source=floating??panels[0];
 if(!source)return;
 const version=source.getAttribute('data-cookie-version')??'';
 const kinds=version.split(' ').filter(Boolean);
 const read=()=>{
  try{
   const value=JSON.parse(window.localStorage.getItem(key)??'null');
   if(value&&typeof value==='object'&&value.version===version&&value.choices&&typeof value.choices==='object')return value.choices;
  }catch{}
  return null;
 };
 let choices=read();
 const remember=value=>{
  choices=Object.fromEntries(kinds.map(kind=>[kind,value[kind]===true]));
  try{window.localStorage.setItem(key,JSON.stringify({version,choices,at:new Date().toISOString().slice(0,10)}));}catch{}
 };
 // Players whose kind is accepted load now; a player already loaded stays.
 const load=()=>{
  if(!choices)return;
  for(const embed of document.querySelectorAll('figure.site-embed[data-cookie-category]')){
   const kind=embed.getAttribute('data-cookie-category');
   if(kind==='necessary'||choices[kind]!==true)continue;
   embed.querySelector('button.site-embed-load')?.click();
  }
 };
 const boxes=panel=>[...panel.querySelectorAll('input[type="checkbox"][data-cookie-category]')];
 const show=(panel,choosing)=>{
  for(const box of boxes(panel)){
   const kind=box.getAttribute('data-cookie-category');
   if(kind==='necessary'){box.checked=true;box.disabled=true;}else box.checked=choices?.[kind]===true;
  }
  const list=panel.querySelector('[data-cookie-choices]');
  if(list&&choosing)list.hidden=false;
  const listed=!list?.hidden;
  for(const button of panel.querySelectorAll('[data-cookie-action="save"]'))button.hidden=!listed;
  // Once the kinds show, Choose has nothing more to open.
  for(const button of panel.querySelectorAll('[data-cookie-action="choose"]'))button.hidden=listed;
 };
 const close=()=>{
  if(!floating)return;
  if(floating.tagName==='DIALOG'){if(floating.open)floating.close();}else floating.hidden=true;
 };
 const open=choosing=>{
  if(!floating)return;
  show(floating,choosing);
  if(floating.tagName==='DIALOG'){if(!floating.open)floating.showModal();}else floating.hidden=false;
  (floating.querySelector('[data-cookie-choices]:not([hidden]) input:not([disabled])')??floating.querySelector('button'))?.focus();
 };
 const decide=(panel,action)=>{
  if(action==='choose'){show(panel,true);boxes(panel).find(box=>!box.disabled)?.focus();return;}
  const value=action==='accept'?Object.fromEntries(kinds.map(kind=>[kind,true])):action==='save'?Object.fromEntries(boxes(panel).map(box=>[box.getAttribute('data-cookie-category'),box.checked])):{};
  remember(value);
  for(const other of panels)show(other,false);
  close();load();
 };
 for(const panel of [floating,...panels].filter(Boolean)){
  show(panel,false);
  for(const button of panel.querySelectorAll('[data-cookie-action]'))button.addEventListener('click',event=>{event.preventDefault();decide(panel,button.getAttribute('data-cookie-action'));});
 }
 for(const link of document.querySelectorAll('[data-cookie-open]')){
  link.hidden=false;
  link.addEventListener('click',event=>{
   if(!floating)return;
   event.preventDefault();open(kinds.length>0);
  });
 }
 // A notice placed only for the footer's button (data-cookie-notice="request") waits for it.
 const asked=floating?.getAttribute('data-cookie-notice')==='request';
 const start=()=>{if(choices)load();else if(!asked)open(false);};
 // Players are prepared by their own script, which runs before the page has finished loading.
 if(document.readyState==='complete')start();else window.addEventListener('DOMContentLoaded',start,{once:true});
}
