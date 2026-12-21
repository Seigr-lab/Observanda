import {websitePartName} from './website-layer-model.js';
import {websitePictureSize} from './website-picture-size.js';
import {applyVisualStyle, readVisualStyle, visualClass, visualStyleFields, writeVisualStyle, backgroundPictureValue} from './website-files-visual-style.js';
import {applyCanvasCSS} from './website-html-document.js';
import {websiteRichText} from './website-files-visual-rich.js';
import {websiteTableTools} from './website-files-table.js';
import {responsiveLayout} from './website-files-responsive.js';
import {pinStyleText,websiteTextRuns} from './website-text-style.js';
import {websiteScientificReferences} from './website-files-science.js';
import {uiTheme} from './ui-theme-values.js';
import {websiteContentFields} from './website-files-content-fields.js';
import {websiteElementTools} from './website-element-tools.js';
import {websiteGallerySettings} from './website-gallery-settings.js';
import {openPopup,closePopup} from './website-popups.js';
import {clickTarget,looseText,movedPart} from './website-click-target.js';

const chrome = '[data-observanda-editor]';
const source = '[data-observanda-source]';
const part = '[data-observanda-part]';
const linked = '[data-observanda-link]';
const editable = 'h1,h2,h3,h4,h5,h6,p,li,figcaption,blockquote,summary,dt,dd,td,th,pre';
const blocks = 'section,article,header,footer,aside,nav,figure,table,[data-section-id],[data-region-kind],[data-website-annotation],'+part+
  ',:is(body,main) > :is(h1,h2,h3,h4,h5,h6,p,ul,ol,blockquote,table,hr,img,video,audio,details,pre),:is(body,main) > div:not(.page-composition,.container-content)';
const protectedNodes = source+','+part+','+linked+',[data-website-feed]';
const clickParts = blocks+',li,div:not(.page-composition,.container-content)';
const isPicture=node=>Boolean(node?.matches('img,svg'));
// Looks that only words have; a chosen picture is not offered them.
const wordLooks=new Set(['color','font-family','font-size','font-weight','line-height','letter-spacing','text-align']);
const clickedPart=target=>clickTarget(target,{blocks,parts:clickParts});
const outlineContents='h1,h2,h3,h4,h5,h6,p,ul,ol,li,dl,dt,dd,blockquote,details,summary,figcaption,pre,hr,img,video,audio,.website-columns>div,[data-website-instance],button,input,select,textarea,a[href]';

/** Paths are relative to body and use element-child indices in the saved HTML. */
export function websiteVisualSections(document,{includeContents=false}={}) {
  const entries = [], stack = [];
  function children(parent, prefix, depth) {
    for (let i=parent.children.length-1; i>=0; --i) stack.push({node:parent.children[i], path:prefix+i, depth});
  }
  children(document.body, '', 0);
  while (stack.length) {
    const row = stack.pop();
    // A named drawing (a placeholder for a picture) is a part like a picture; what it is drawn with is not.
    if (includeContents&&row.node.matches('svg:is([role="img"],[aria-label])')&&!row.node.closest(protectedNodes+',nav')) entries.push(row);
    if (row.node.matches(chrome+',script,style,template,svg,[hidden]')) continue;
    // Layers hold every part a click can choose (boxes and list items too), so the layer list
    // and the breadcrumb always show the chosen part; lab book content stays one part.
    const section = row.node.matches(blocks)||(includeContents&&(row.node.matches(outlineContents)||(row.node.matches(clickParts)||looseText(row.node))&&!row.node.parentElement.closest(protectedNodes)));
    if (section) entries.push(row);
    if(!row.node.hasAttribute('data-website-feed'))children(row.node, row.path+'/', row.depth+(section ? 1 : 0));
  }
  return entries;
}

function pathOf(node, body) {
  const path = [];
  while (node && node!==body) {
    path.push(Array.prototype.indexOf.call(node.parentElement.children, node));
    node = node.parentElement;
  }
  return path.reverse().join('/');
}
function element(node) { return node?.nodeType===1 ? node : node?.parentElement; }
function writable(node) {
  if (!node || node.closest(chrome+','+linked) || !node.isContentEditable) return false;
  const owner=node.closest(source);
  return !owner || node.closest(part)?.closest(source)===owner;
}
function safeRange(range, body) {
  const first=element(range.startContainer), last=element(range.endContainer);
  if (!writable(first) || !writable(last) || first.closest(part)!==last.closest(part)) return false;
  if (range.collapsed || range.commonAncestorContainer.nodeType===3) return true;
  for (const node of range.commonAncestorContainer.querySelectorAll(protectedNodes+','+chrome)) {
    if (range.intersectsNode(node) && !(node.contains(first) && node.contains(last))) return false;
  }
  return body.contains(first) && body.contains(last);
}
function colour(value) {
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*1)?\)$/.exec(value);
  return rgb ? '#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('') : '';
}
function editableText(node, document) {
  if (!node) return null;
  const walker=document.createTreeWalker(node, 4);
  for (let text=walker.nextNode(); text; text=walker.nextNode()) {
    if (text.data.trim() && writable(text.parentElement)) return text;
  }
  return null;
}
function styleRange(range, body) {
  if (!range || range.collapsed || !safeRange(range, body)) return false;
  const first=element(range.startContainer), last=element(range.endContainer);
  return first.closest(editable)===last.closest(editable) && first.closest(blocks)===last.closest(blocks);
}

/** All editor decorations are outside the saved tree or marked for removal by
 * websiteCanvasValue. Selection and pointer events are delegated once per frame. */
// The properties tab the author chose stays while they select other parts.
let inspectorTab='content';
export function bindWebsiteVisual({linkContext=null,choosePicture=null,galleryPictures,document, inspector, t, beforeChange, change, getCSS, setCSS, onSelect, stylesheet, getViewport,getWidth,previewWidth,getRanges,manageRanges,layerDrag,menuTarget,openMenu,component=false,pictures=[],stylesheetPath='style.css',uploadPicture=null,resource=null,revealInspector=()=>{}}) {
  const win=document.defaultView, body=document.body, host=inspector.ownerDocument;
  const controller=new AbortController(), signal=controller.signal;
  const listen=(node,type,fn,opts={})=>node.addEventListener(type,fn,{...opts,signal});
  const make=(tag, text)=>{const el=host.createElement(tag); if(text!==undefined)el.textContent=text; return el;};
  const temporary=tag=>{const el=document.createElement(tag); el.dataset.observandaEditor=''; return el;};
  const sheet=temporary('style');
  // Keep the outer composition visible. The pointer and keyboard overlay
  // outlines the precise nested part being edited.
  sheet.textContent=':where('+blocks+'):not(:where([data-observanda-source] *,[data-website-instance] *,[data-website-region] *)){outline:1px dashed #4968a699;outline-offset:-1px}';
  document.head.append(sheet);
  const savedStyle=document.head.querySelector('style[data-observanda-editor]');
  const frame=temporary('div');
  frame.contentEditable='false';frame.setAttribute('popover','manual');
  frame.style.cssText='all:initial!important;position:fixed!important;top:0!important;left:0!important;z-index:2147483647!important;pointer-events:none!important;';
  body.append(frame);
  const shadow=frame.attachShadow({mode:'open'});
  const outline=document.createElement('div'), actions=document.createElement('div'), action=document.createElement('button'), grip=document.createElement('button'), popupAction=document.createElement('button'),pictureAction=document.createElement('button');
  const overlayStyle=document.createElement('style');
  outline.className='outline';actions.className='actions';grip.className='grip';
  // The selection marks are app chrome: they take the author's app theme, not the website's.
  const accent=uiTheme('accent'),onAccent=uiTheme('on-accent'),surface=uiTheme('surface'),ink=uiTheme('text'),font=uiTheme('font'),radius=uiTheme('control-radius')||'4px';
  // The canvas is shown shrunk or enlarged to fit; --unzoom undoes that so these marks keep
  // one readable size on screen at any zoom (set in position()).
  overlayStyle.textContent='.outline{position:fixed;box-sizing:border-box;border:calc(2px * var(--unzoom,1)) solid '+accent+';pointer-events:none}.actions{display:flex;position:fixed;gap:calc(4px * var(--unzoom,1))}.actions button{pointer-events:auto;border:calc(1px * var(--unzoom,1)) solid '+accent+';border-radius:calc('+radius+' * var(--unzoom,1));background:'+surface+';color:'+ink+';font:600 calc(15px * var(--unzoom,1))/1.4 '+font+';padding:calc(6px * var(--unzoom,1)) calc(12px * var(--unzoom,1));white-space:nowrap;cursor:pointer}.actions button:hover{background:'+accent+';color:'+onAccent+'}.actions .grip{cursor:grab}.actions .grip:active{cursor:grabbing}button:focus-visible{outline:3px solid '+accent+';outline-offset:1px}[hidden]{display:none!important}';
  action.type='button'; action.textContent=t('sectionEdit');
  grip.type='button';grip.style.touchAction='none';grip.textContent='⠿ '+t('layerDrag');grip.hidden=true;
  // A part that opens a pop-up window has its window one click away, beside it.
  popupAction.type='button';popupAction.hidden=true;
  // A picture is replaced from the page itself, wherever it stands.
  pictureAction.type='button';pictureAction.hidden=true;pictureAction.textContent=t('elementReplacePicture');
  overlayStyle.textContent+='.actions.moving button{pointer-events:none}';
  // The text being edited from the Content tab has its own outline, apart from the pointer's.
  const editing=document.createElement('div');editing.className='outline editing';editing.hidden=true;
  overlayStyle.textContent+='.outline.editing{border-style:dashed}';
  // A small tip beside a link to another page of the site says how to open that page: a plain
  // click edits the link's text, Ctrl+click (⌘+click on a Mac) opens the page.
  const tip=document.createElement('div');tip.className='tip';tip.hidden=true;tip.setAttribute('role','tooltip');
  tip.textContent=t(/Mac|iPhone|iPad/.test(win.navigator.platform)?'linkOpenTipMac':'linkOpenTip');
  overlayStyle.textContent+='.tip{position:fixed;max-width:calc(22rem * var(--unzoom,1));padding:calc(3px * var(--unzoom,1)) calc(8px * var(--unzoom,1));border-radius:calc('+radius+' * var(--unzoom,1));background:'+ink+';color:'+surface+';font:500 calc(12px * var(--unzoom,1))/1.4 '+font+';pointer-events:none;white-space:nowrap}';
  overlayStyle.textContent+='.corner{position:fixed;box-sizing:border-box;width:calc(14px * var(--unzoom,1));height:calc(14px * var(--unzoom,1));margin:calc(-7px * var(--unzoom,1)) 0 0 calc(-7px * var(--unzoom,1));border:calc(2px * var(--unzoom,1)) solid '+accent+';border-radius:50%;background:'+surface+';pointer-events:auto;touch-action:none;cursor:nwse-resize}.corner:is(.ne,.sw){cursor:nesw-resize}.corner[hidden]{display:none}';
  actions.append(grip,pictureAction,popupAction,action);outline.hidden=actions.hidden=true;shadow.append(overlayStyle,outline,editing,actions,tip);

  // An open pop-up window is drawn above everything else in the page, so the marks are shown the same
  // way, after it. They are placed inside the window while it is open: a click on them is then a
  // click in the window, which would otherwise close.
  function raiseMarks(){
    const open=[...document.querySelectorAll('[popover]:popover-open')].filter(node=>node!==frame).at(-1),home=open??body;
    if(frame.matches(':popover-open'))frame.hidePopover();
    if(frame.parentElement!==home)home.append(frame);
    frame.showPopover();
  }
  raiseMarks();
  listen(document,'toggle',event=>{if(event.target===frame||!event.target?.hasAttribute?.('popover'))return;raiseMarks();if(event.newState==='closed'&&event.target.contains(selected)){const opener=document.querySelector('[popovertarget="'+CSS.escape(event.target.id)+'"]:not([popovertargetaction="hide"])');if(opener)setSelected(opener);}schedule();},{capture:true});

  // A linked label and its destination belong to the linked entry's privacy
  // grant. Keep both intact even inside a freely editable source paragraph.
  const links=[];
  for (const link of body.querySelectorAll(linked)) {
    if (link.hasAttribute('data-observanda-editor-editable')) continue;
    links.push(link); link.dataset.observandaEditorEditable=link.getAttribute('contenteditable')??'absent';
    link.contentEditable='false';
  }

  let selected=null, hover=null, pointed=null, link=null, range=null, activePath=null, timer=0;
  // Links the editor opens with Ctrl+click: those to other pages of this site.
  const pageLink=node=>{const anchor=node?.closest?.('a[href]'),href=anchor?.getAttribute('href')?.trim()??'';return anchor&&body.contains(anchor)&&href&&!/^(#|[a-z][a-z0-9+.-]*:)/i.test(href)?anchor:null;};
  const observer=new win.ResizeObserver(schedule);
  const fields=visualStyleFields(document,t,{pictures,stylesheetPath}), controls=new Map(), paintLabels=new Map(), touched=new Set();
  const form=make('form'); form.className='website-visual-style';
  // Other inspector tools (such as adding an annotation) validate their
  // own inputs. An empty field in a closed tool cannot block a style edit.
  form.noValidate=true;
  const title=make('h3',t('sectionAppearance')), prompt=make('p',t('sectionSelectPrompt'));
  const scope=make('select'); scope.dataset.visualScope='';
  // A chosen part can look different when a visitor points at it or reaches it with the keyboard.
  const state=make('select');state.dataset.visualState='';
  // A control is named by its label alone, not by the label and the value shown in it.
  const labelled=(text,control)=>{const label=make('label');if(!control.hasAttribute('aria-label'))control.setAttribute('aria-label',text);label.append(make('span',text),control);return label;};
  const option=(value,text)=>{const el=make('option',text);el.value=value;return el;};
  for(const [value,key] of [['','sectionStateNormal'],['hover','sectionStateHover'],['focus-visible','sectionStateFocus']])state.append(option(value,t(key)));
  for(const [value,key] of [['section','sectionScopeSection'],['selection','sectionScopeSelection'],['page','sectionScopePage'],['site','sectionScopeSite']])scope.append(option(value,t(key)));
  if(component)for(const o of scope.options)if(['site','page'].includes(o.value))o.hidden=true;
  const grid=make('div');grid.className='website-visual-fields';
  // Pictures, overlays, spacing and effects sit in their own collapsed group,
  // so the everyday text and colour controls stay in view.
  const extra=make('details');extra.className='website-visual-extra';extra.append(make('summary',t('sectionMoreAppearance')));
  const extraGrid=make('div');extraGrid.className='website-visual-fields';extra.append(extraGrid);
  for (const field of fields) {
    let control;
    if (field.options) {
      control=make('select');control.append(option('',t('sectionInherit')));
      for (const [value,text] of field.options)control.append(option(value,text));
    } else {
      control=make('input');control.type=field.type;
      for (const attr of ['min','max','step'])if(field[attr]!==undefined)control.setAttribute(attr,field[attr]);
    }
    control.dataset.visualProperty=field.name;controls.set(field.name,control);
    const unit=field.unit?' ('+field.unit+')':'';
    const label=labelled(t(field.label)+unit,control);(field.group==='more'?extraGrid:grid).append(label);
    // A new picture can be added here; it uses the gallery's picture copies.
    if(field.name==='background-image'&&uploadPicture&&choosePicture){
     // It is chosen as every picture is: from the website's pictures, or added from this computer.
     const pick=make('button',t('elementChoosePicture'));pick.type='button';pick.className='button';pick.dataset.visualPictureChoose='';
     listen(pick,'click',async()=>{
      const chosen=await choosePicture();if(!chosen)return;pick.disabled=true;
      try{
       const name=chosen.file?await uploadPicture(chosen.file):chosen.name,value=backgroundPictureValue(name,stylesheetPath);
       if(![...control.options].some(o=>o.value===value))control.append(option(value,t('sectionPictureNumber',{number:control.options.length-1,name:name.slice(9,17)})));
       // It applies at once, like every other look change.
       control.value=value;touched.add(field.name);control.dispatchEvent(new Event('change',{bubbles:true}));
      }finally{pick.disabled=false;pick.focus();}
     });
     label.after(pick);
    }
    if(field.type==='color'){
      const value=make('small');value.id='website-paint-'+field.name;value.setAttribute('aria-hidden','true');control.setAttribute('aria-describedby',value.id);
      label.append(value);paintLabels.set(field.name,value);
    }
    const touch=()=>{
      if(field.type==='color')showPaint(control,field.name,control.value);
      touched.add(field.name);apply.disabled=false;
    };
    listen(control,'input',touch);listen(control,'change',touch);
  }
  const apply=make('button',t('sectionApply')), reset=make('button',t('sectionReset'));
  reset.type='button';apply.type='submit';reset.className='button';apply.className='button primary';
  const styleActions=make('div');styleActions.className='website-visual-actions';styleActions.append(apply,reset);
  const rich=websiteRichText({document,host,t,listen,make,beforeChange,change,linkContext,safeRange:range=>safeRange(range,body)});
  const tableHost=make('div');
  // A rule a tool needs goes into the site's stylesheet once, and into the page shown here.
  // A tool may give several rules at once, and earlier versions of its rules that it replaces.
  const addCSS=(rule,{replaces=[]}={})=>{
    let css=getCSS(),canvas=savedStyle.textContent;
    for(const stale of replaces)if(stale&&css.includes(stale)){css=css.replace(stale,'');canvas=canvas.replace(stale,'');}
    const missing=(Array.isArray(rule)?rule:[rule]).filter(text=>text&&!css.includes(text)).map(text=>'\n'+text).join('');
    if(missing||css!==getCSS())persistStyle(css+missing,canvas+missing);
  };
  const table=websiteTableTools({document,inspector:tableHost,translate:t,beforeChange,changed:change,addCSS});
  // The selected part's properties in three tabs: what it says, how it looks, where it sits.
  const tabList=make('div');tabList.className='inspector-tabs';tabList.setAttribute('role','tablist');tabList.setAttribute('aria-label',t('inspectorTabs'));
  const panels={content:make('div'),style:make('div'),layout:make('div')};
  for(const [name,panel] of Object.entries(panels)){
   const tab=make('button',t('inspectorTab_'+name));tab.type='button';tab.setAttribute('role','tab');tab.id='inspector-tab-'+name;tab.dataset.inspectorTab=name;
   panel.setAttribute('role','tabpanel');panel.id='inspector-panel-'+name;panel.setAttribute('aria-labelledby',tab.id);tab.setAttribute('aria-controls',panel.id);panel.className='inspector-panel';
   listen(tab,'click',()=>showTab(name,true));tabList.append(tab);
  }
  listen(tabList,'keydown',event=>{const order=Object.keys(panels),at=order.indexOf(inspectorTab),step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;if(!step)return;event.preventDefault();showTab(order[(at+step+order.length)%order.length],true);});
  function showTab(name,focus=false){
   inspectorTab=name;
   for(const tab of tabList.children){const on=tab.dataset.inspectorTab===name;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;if(on&&focus)tab.focus();}
   for(const [key,panel] of Object.entries(panels))panel.hidden=key!==name;
  }
  // The section's texts as fields; the one in use is outlined in the page.
  const elementTools=websiteElementTools({document,host:panels.content,t,make,listen,beforeChange,change,addCSS:rule=>addCSS(rule),pictures:galleryPictures,point:node=>{pointed=node;schedule();},linkContext,pathOf:node=>pathOf(node,body),choosePicture,openWindow:popup=>togglePopup({popup,open:false}),closeWindow:popup=>togglePopup({popup,open:true}),changed:(image,old)=>{
    if(selected===old){selected=image;observer.disconnect();observer.observe(image);}gallerySettings.select(selected);pictureSize.select(selected);schedule();
    // The layer list forgets a part that left the page; the new picture is chosen in its place.
    if(selected===image)win.requestAnimationFrame(()=>{if(selected===image&&image.isConnected){activePath=pathOf(image,body);onSelect?.({path:activePath});}});}});
  const contentFields=websiteContentFields({document,host:panels.content,t,make,listen,writable,beforeChange,change,point:node=>{pointed=node;schedule();}});
  // A gallery's own settings come first in the Content tab, above its texts.
  const gallerySettings=websiteGallerySettings({choosePicture,host:panels.content,t,make,listen,beforeChange,change,addCSS,pictures:galleryPictures});
  panels.style.append(labelled(t('sectionScope'),scope),labelled(t('sectionState'),state),grid,...(extraGrid.children.length?[extra]:[]),styleActions);
  // Text formatting and table tools stay above the tabs: they follow the cursor in text and tables.
  // The tabs stay at the top, in one place; the text tools beneath them serve every tab.
  form.append(title,prompt,tabList,rich.toolbar,tableHost,panels.content,panels.style,panels.layout);showTab(inspectorTab);
  const responsive=responsiveLayout({document,host:panels.layout,before:null,t,scope,selected:()=>selected,selectNode:node=>setSelected(node,true),getCSS,getViewport,getWidth,previewWidth,getRanges,manageRanges,beforeChange,change,make,listen,signal,
    write:(css,transform)=>{persistStyle(css,transform(savedStyle.textContent));schedule();}});
  for(const details of panels.layout.querySelectorAll(':scope > details'))details.open=true;
  // A chosen picture's size comes first in its properties, and is dragged by its corners in the page.
  const pictureSize=websitePictureSize({document,host:panels.content,shadow,t,make,listen,signal,layout:responsive,isPicture:node=>elementTools.pictureOf(node)===node,selected:()=>selected,redraw:schedule,
    mark:busy=>{hover=null;actions.style.visibility=busy?'hidden':'';schedule();}});
  websiteScientificReferences({document,host:panels.content,t,listen,beforeChange,change,selected:()=>selected});
  inspector.replaceChildren(form);

  function position() {
    timer=0;
    // A deleted window took the marks inside it with it.
    if(!frame.isConnected)raiseMarks();
    const shownText=pointed?.isConnected&&pointed.getBoundingClientRect();editing.hidden=!shownText;
    if(shownText)Object.assign(editing.style,{left:shownText.left+'px',top:shownText.top+'px',width:shownText.width+'px',height:shownText.height+'px'});
    const linked=link?.isConnected&&link.getBoundingClientRect();tip.hidden=!linked||!linked.width;
    if(!tip.hidden){const height=tip.offsetHeight,width=tip.offsetWidth;Object.assign(tip.style,{top:(linked.bottom+4+height<=win.innerHeight?linked.bottom+4:Math.max(0,linked.top-4-height))+'px',left:Math.max(0,Math.min(win.innerWidth-width,linked.left))+'px'});}
    pictureSize.position();
    const node=hover??selected;
    if(!node?.isConnected){outline.hidden=actions.hidden=true;return;}
    const rect=node.getBoundingClientRect();
    const visible=rect.width>0&&rect.height>0&&rect.bottom>0&&rect.right>0&&rect.top<win.innerHeight&&rect.left<win.innerWidth;
    outline.hidden=actions.hidden=!visible;
    if(!visible)return;
    grip.hidden=!layerDrag?.canMove(movedPart(node));
    grip.title=t('layerDragHint',{name:node.getAttribute('aria-label')||websitePartName(node,t)});
    action.textContent=t(openMenu&&menuTarget?.(node)?'menuEdit':'sectionEdit');
    pictureAction.hidden=!elementTools.pictureOf(node);
    const pop=popupFor(node);popupAction.hidden=!pop;if(pop)popupAction.textContent=t(pop.open?'popupCloseBar':'popupOpenBar');
    const host=win.frameElement,shown=host?.offsetWidth?host.getBoundingClientRect().width/host.offsetWidth:1;
    frame.style.setProperty('--unzoom',String(shown>0?1/shown:1));
    Object.assign(outline.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
    // The buttons stay outside what is edited: beside an open pop-up window, never over the lines in it.
    const around=(node.closest('[popover]:popover-open')??node).getBoundingClientRect();
    // Prefer the area outside the section. A floating action over the first
    // line would eat its clicks in narrow canvases and small text sections.
    const buttonHeight=actions.offsetHeight;
    const above=around.top-buttonHeight, below=around.bottom;
    actions.style.top=(above>=0?above:Math.min(win.innerHeight-buttonHeight,below))+'px';
    actions.style.left=Math.max(0,Math.min(win.innerWidth,around.right)-actions.offsetWidth)+'px';
  }
  function schedule(){if(!timer)timer=win.requestAnimationFrame(position);}
  // The pop-up window a part opens (a card or its button), or the open window the part is in.
  function popupFor(node){
    if(!node?.isConnected)return null;
    const inside=node.closest('[popover]');if(inside?.matches(':popover-open'))return {popup:inside,open:true};
    const opener=node.closest('[popovertarget]')??node.querySelector('[popovertarget]:not([popovertargetaction="hide"])');
    const popup=opener&&document.getElementById(opener.getAttribute('popovertarget'));
    return popup?.matches('[popover]')?{popup,open:popup.matches(':popover-open')}:null;
  }
  // Opened for editing, the window is chosen so its parts can be edited at once; closed, its opener is chosen again.
  function togglePopup(pop,opener=null){
    if(pop.open){closePopup(pop.popup);const back=opener&&!pop.popup.contains(opener)?opener:document.querySelector('[popovertarget="'+CSS.escape(pop.popup.id)+'"]:not([popovertargetaction="hide"])');if(back)setSelected(back);}
    else{openPopup(pop.popup);setSelected(pop.popup);}
    schedule();
  }
  function showPaint(control,name,value){
    const transparent=value==='transparent'||value==='rgba(0, 0, 0, 0)';
    control.style.setProperty('--website-paint',value);
    paintLabels.get(name).textContent=transparent?t('sectionTransparent'):colour(value)||value;
  }
  function refresh() {
    const text=styleRange(range,body);
    scope.querySelector('[value="selection"]').disabled=!text;
    scope.querySelector('[value="section"]').disabled=!selected;
    scope.querySelector('[value="site"]').disabled=component||!getCSS||!setCSS;
    scope.querySelector('[value="page"]').disabled=component;
    if(scope.selectedOptions[0]?.disabled)scope.value=selected||component?'section':'page';
    const selectionScope=scope.value==='selection', site=scope.value==='site';
    const target=(selectionScope?element(range.startContainer):scope.value==='section'?selected:body)??body;
    // States belong to a chosen part; the page, the website and selected text have one look.
    state.disabled=scope.value!=='section';if(state.disabled)state.value='';
    // Changes apply as they are made, except for selected text, which is styled when Apply is chosen.
    apply.hidden=!selectionScope;
    const inline=readVisualStyle(document,getCSS(),site?'site':visualClass(target),site?'':state.value);
    const computed=win.getComputedStyle(target);
    for(const field of fields){
      controls.get(field.name).closest('label').hidden=wordLooks.has(field.name)&&isPicture(target);
      const control=controls.get(field.name),value=inline.getPropertyValue(field.name),resolved=computed.getPropertyValue(field.name);
      if(field.type==='color'){
        control.value=colour(resolved)||'#000000';showPaint(control,field.name,resolved);
      }else if(field.type==='number'){
        control.value=field.unit?(/^[-.\d]+px$/.test(value)?parseFloat(value):''):(value&&Number.isFinite(Number(value))?value:'');
        const lineRatio=field.name==='line-height'&&resolved.endsWith('px')?parseFloat(resolved)/parseFloat(computed.fontSize):NaN;
        control.placeholder=Number.isFinite(lineRatio)?String(Number(lineRatio.toFixed(3))):resolved;
      }else{
        control.options[0].textContent=t('sectionInherit')+' · '+resolved;
        control.value=[...control.options].find(o=>o.value.replaceAll(' ','')===value.replaceAll(' ',''))?.value??'';
      }
      control.disabled=scope.value==='section'&&!!selected?.hasAttribute('data-website-feed')||selectionScope&&['padding','text-align'].includes(field.name);
    }
    touched.clear();apply.disabled=true;reset.disabled=scope.value==='section'&&!!selected?.hasAttribute('data-website-feed');
    prompt.hidden=!!selected;
    responsive.refresh();pictureSize.refresh();
  }
  function setSelected(node, scroll=false) {
    node=node?.closest('[data-website-feed]')??node;
    if (!node || node===body || !body.contains(node) || node.closest(chrome)) return;
    // A part inside a closed pop-up window, chosen from Layers, opens its window.
    const held=node.closest('[popover]');if(held&&!held.matches(':popover-open'))openPopup(held);
    // A chosen picture shows its size, file and description first, whatever was edited before it.
    const same=node===selected;if(!same&&isPicture(node)&&!isPicture(selected))showTab('content');
    selected=node;hover=null;
    if(!same){
      range=null;pointed=null;scope.value='section';observer.disconnect();observer.observe(node);
      rich.toolbar.hidden=isPicture(node);
      activePath=pathOf(node,body);onSelect?.({path:activePath});refresh();contentFields.select(node);elementTools.select(node);gallerySettings.select(node);pictureSize.select(node);
      // The panel shows the newly chosen part from its top, where its text and picture tools are.
      inspector.closest('.website-files-inspection')?.scrollTo(0,0);
    }
    if(scroll)node.scrollIntoView({block:'nearest',inline:'nearest'});schedule();
  }
  // Put a visible cursor at the end of a text in the page, outlined, and scroll to it.
  function caretIn(node){
    const walker=document.createTreeWalker(node,4);let text=null;for(let next=walker.nextNode();next;next=walker.nextNode())if(next.data.trim()&&writable(next.parentElement))text=next;
    if(!text)return;
    text.parentElement.closest('[contenteditable="true"]')?.focus({preventScroll:true});const caret=document.createRange();caret.setStart(text,text.data.length);caret.collapse(true);
    const selection=win.getSelection();selection.removeAllRanges();selection.addRange(caret);node.scrollIntoView({block:'nearest'});pointed=node;schedule();
  }
  // Edit section opens the section's texts in the Content tab, opening a collapsed inspector; a section without plain texts gets the cursor in its first text.
  function editSelected(){
    revealInspector();showTab('content',true);if(gallerySettings.focusFirst()||contentFields.focusFirst())return;
    const text=editableText(selected,document);if(text)caretIn(text.parentElement);
  }
  listen(action,'click',()=>{const node=hover??selected,menu=openMenu&&menuTarget?.(node);if(menu){openMenu(menu);return;}setSelected(node);editSelected();});
  listen(popupAction,'click',()=>{const node=hover??selected,pop=popupFor(node);if(pop)togglePopup(pop,pop.open?null:node);});
  listen(pictureAction,'click',()=>{const node=hover??selected;setSelected(node);elementTools.replacePicture(node);});
  layerDrag?.bindGrip(grip,()=>movedPart(hover??selected),signal);
  listen(scope,'change',refresh);listen(state,'change',refresh);
  listen(body,'pointerover',event=>{
    if(frame.contains(event.target))return;
    // With a pop-up window open, pointing at the page behind it leaves the marks on the window's parts.
    const open=[...document.querySelectorAll('[popover]:popover-open')].filter(node=>!node.matches('[data-observanda-editor]')).at(-1);
    if(open&&!open.contains(event.target)){if(hover||link){hover=null;link=null;schedule();}return;}
    const node=clickedPart(element(event.target)),pointedLink=pageLink(element(event.target));
    if(hover!==node||link!==pointedLink){hover=node;link=pointedLink;schedule();}
  });
  listen(body,'pointerleave',()=>{hover=null;link=null;schedule();});
  // A button that opens or closes a pop-up window is chosen by a click, not used; Ctrl+click (⌘+click) opens or
  // closes its window for editing, as it opens a linked page.
  listen(document,'click',event=>{
    const opener=element(event.target)?.closest('[popovertarget]');if(!opener||frame.contains(event.target))return;
    event.preventDefault();if(!event.ctrlKey&&!event.metaKey)return;
    const popup=document.getElementById(opener.getAttribute('popovertarget'));if(!popup?.matches('[popover]'))return;
    event.stopImmediatePropagation();togglePopup({popup,open:popup.matches(':popover-open')},opener);
  },{capture:true});
  listen(document,'click',event=>{
    if(frame.contains(event.target))return;
    table.select(event.target);
    const node=clickedPart(element(event.target));if(!node)return;
    setSelected(node);
    // A chosen picture has no text of its own: the text tools leave the text edited before.
    if(isPicture(node)){win.getSelection().removeAllRanges();rich.release();}
  });
  listen(document,'selectionchange',()=>{
    const selection=win.getSelection();if(!selection.rangeCount)return;
    const next=selection.getRangeAt(0);
    table.select(next.startContainer);
    if(styleRange(next,body)){
      const node=selected?.contains(next.startContainer)?selected:clickedPart(element(next.startContainer));
      if(node)setSelected(node);
      range=next.cloneRange();scope.querySelector('[value="selection"]').disabled=false;
    }else if(host.activeElement?.contentDocument===document){
      range=null;scope.querySelector('[value="selection"]').disabled=true;
      if(scope.value==='selection')refresh();
    }
  });
  // A triple click selects the text block that was clicked, as in a word processor. Browsers end that selection
  // at the start of the next block, which the edit guard below refuses, so the selection stays inside the block.
  listen(body,'click',event=>{
    if(event.detail<3)return;
    const block=event.target.closest?.('p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption,caption,td,th,dt,dd,summary,pre');
    if(block&&body.contains(block)&&block.isContentEditable)win.getSelection().selectAllChildren(block);
  });
  listen(body,'beforeinput',event=>{
    // Keys pressed with a picture chosen change no text elsewhere in the page.
    if(isPicture(selected)){event.preventDefault();event.stopImmediatePropagation();return;}
    // Chromium supplies the exact range about to be deleted or replaced,
    // including neighbouring markup for Backspace and forward Delete.
    for(const candidate of event.getTargetRanges()){
      const target=document.createRange();target.setStart(candidate.startContainer,candidate.startOffset);target.setEnd(candidate.endContainer,candidate.endOffset);
      if(!safeRange(target,body)){event.preventDefault();return;}
    }
  },{capture:true});
  listen(document,'scroll',schedule,{capture:true,passive:true});listen(win,'resize',schedule);

  // Live changes made one after another are one step in the undo history.
  let grouped=false,liveTimer=0;
  const step=()=>{if(!grouped){beforeChange();grouped=true;}};
  function commit(resetAll) {
    if(scope.value==='section'&&selected?.hasAttribute('data-website-feed'))return;
    const selectionScope=scope.value==='selection',site=scope.value==='site';
    if(selectionScope&&!styleRange(range,body))return;
    const changes=new Map();
    for(const field of fields){
      const control=controls.get(field.name);
      if(control.disabled||(!resetAll&&!touched.has(field.name)))continue;
      if(!resetAll&&!control.reportValidity())return;
      changes.set(field.name,resetAll||!control.value?'':control.value+(field.unit??''));
    }
    if(!changes.size)return;
    let css=getCSS(), canvasCSS=savedStyle.textContent;
    const look=scope.value==='section'?state.value:'';
    function write(name, text=false) {
      const style=readVisualStyle(document,css,name,text?'':look);applyVisualStyle(style,changes,{text});
      css=writeVisualStyle(css,name,style,text?'':look);canvasCSS=writeVisualStyle(canvasCSS,name,style,text?'':look);
    }
    if(selectionScope){
      // Style individual text runs, in place. Emphasis, links and the DOM
      // ancestry of each word survive selections spanning multiple inline tags.
      const runs=websiteTextRuns(document,range);
      if(!runs.length)return;
      beforeChange();
      const name='ow-visual-'+crypto.randomUUID();
      for(const run of runs){
        let text=run.node;
        if(run.end<text.length)text.splitText(run.end);if(run.start)text=text.splitText(run.start);
        let span=text.parentElement;
        if(!resetAll){
          span=document.createElement('span');text.replaceWith(span);span.append(text);
          span.className=name;
        }else if(span.tagName==='SPAN'&&span.childNodes.length===1&&span.attributes.length===1&&span.classList.length===1&&visualClass(span)){
          span.replaceWith(text);
        }
        run.text=text;
      }
      if(!resetAll)write(name,true);
      range=document.createRange();range.setStart(runs[0].text,0);range.setEnd(runs.at(-1).text,runs.at(-1).text.length);change();
    } else if(site){
      step();write('site');
    } else {
      const target=scope.value==='section'?selected:body;if(!target||target.closest(linked))return;
      const previous=visualClass(target);if(resetAll&&!previous)return;
      step();
      const name=previous??'ow-visual-'+crypto.randomUUID();
      // Resetting a state clears only that state's look; the part keeps its class for its other looks.
      if(resetAll&&!look)target.classList.remove(name);else target.classList.add(name);
      write(name);change();
    }
    persistStyle(css,canvasCSS);
    refresh();schedule();
  }
  function persistStyle(css,canvasCSS){
    if(css!==getCSS()){
      // Hand-authored pages can omit the shared stylesheet. Link it on the
      // first actual style change, keeping untouched HTML byte-for-byte saved.
      if(stylesheet&&!document.querySelector('link[data-observanda-editor-stylesheet]')){
        const from=new URL('.',document.location.href),to=new URL(stylesheet,from);
        if(from.origin===to.origin){
          const a=from.pathname.split('/').slice(1,-1),b=to.pathname.split('/').slice(1);
          let i=0;while(i<a.length && a[i]===b[i])i++;
          const link=document.createElement('link');link.rel='stylesheet';
          link.dataset.observandaEditorStylesheet='../'.repeat(a.length-i)+b.slice(i).join('/');
          document.head.append(link);change();
        }
      }
      // Pictures in the stylesheet resolve against the stylesheet, and one not
      // saved yet is shown from its local copy.
      if(stylesheet)applyCanvasCSS(savedStyle,canvasCSS,stylesheet,resource);else savedStyle.textContent=canvasCSS;setCSS(css);
    }
  }
  listen(form,'submit',event=>{event.preventDefault();grouped=false;commit(false);grouped=false;});
  listen(reset,'click',()=>{grouped=false;commit(true);grouped=false;});
  // A value being changed is applied shortly after the last change, in place.
  listen(form,'input',event=>{if(!event.target.matches('[data-visual-property]')||scope.value==='selection')return;clearTimeout(liveTimer);liveTimer=setTimeout(()=>commit(false),180);});
  listen(form,'change',event=>{if(!event.target.matches('[data-visual-property]')||scope.value==='selection')return;clearTimeout(liveTimer);commit(false);});
  listen(form,'focusout',event=>{if(!form.contains(event.relatedTarget))grouped=false;});
  refresh();
  return {
    styleTarget(){return (styleRange(range,body)?element(range.startContainer):selected)??body;},
    textStyleSelection(){return styleRange(range,body)?pinStyleText(document,range):null;},
    selectedNode(){return selected?.isConnected?selected:null;},
    viewportChanged(){responsive.refresh();schedule();},
    select(path,{edit:focus=false}={}){
      if(typeof path!=='string'||!/^\d+(?:\/\d+)*$/.test(path))return false;
      let node=body;for(const index of path.split('/'))node=node?.children[Number(index)];
      // Every part listed in Layers and the breadcrumb can be chosen, boxes inside boxes included.
      if(!node||!(node.matches(clickParts)||node.matches(outlineContents)||looseText(node)||isPicture(node))||node.closest(chrome))return false;
      setSelected(node,true);table.select(node);if(focus)editSelected();return true;
    },
    destroy(){
      controller.abort();table.destroy();observer.disconnect();if(timer)win.cancelAnimationFrame(timer);
      for(const link of links){const value=link.dataset.observandaEditorEditable;if(value==='absent')link.removeAttribute('contenteditable');else link.setAttribute('contenteditable',value);delete link.dataset.observandaEditorEditable;}
      frame.remove();sheet.remove();form.remove();
    }
  };
}
