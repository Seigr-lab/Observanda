// An SVG drawing added to a website. It is kept as a drawing, so it stays sharp at every size, and it
// holds only shapes, text, colours and simple motion: a published SVG can be opened on its own, where
// scripts and outside addresses in it would work. The browser cleans a drawing (cleanSVG); the service
// accepts only a drawing that needs no cleaning (checkSVG). Both use the rules below.
export const SVG_MAX_BYTES=4*1024*1024;
const DRAWING_WIDTH=2400,DRAWING_HEIGHT=600;
const namespace='http://www.w3.org/2000/svg',xlink='http://www.w3.org/1999/xlink';
const elements=new Set(('svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath title desc style switch image '+
 'linearGradient radialGradient stop clipPath mask pattern marker filter animate animateTransform animateMotion mpath '+
 'feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence').split(' '));
const prefixed=new Set(['xmlns:xlink','xlink:href','xml:space','xml:lang']);
const embeddedPicture=/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]*$/i;
const embeddedFont=/^data:(?:font\/[\w.+-]+|application\/(?:x-)?font[\w.+-]*);[^,()]*,[A-Za-z0-9+/=\s]*$/i;
const safeTarget=value=>/^#[^\s"'()<>\\]*$/.test(value.trim())||embeddedPicture.test(value.trim());
const cssAddress=/url\(([^()]*)\)/gi,unquoted=text=>{const value=text.trim(),quote=value[0];return (quote==='"'||quote==="'")&&value.length>1&&value.endsWith(quote)?value.slice(1,-1):value;};
// Each part is read once, however long the drawing is. An unfinished comment is not a style.
function withoutComments(css){
 let plain='',from=0;
 for(let at=css.indexOf('/*');at!==-1;at=css.indexOf('/*',from)){const end=css.indexOf('*/',at+2);if(end===-1)return null;plain+=css.slice(from,at)+' ';from=end+2;}
 return plain+css.slice(from);
}
export function safeSVGStyle(css){
 if(css.includes('\\'))return false;
 const plain=withoutComments(css);if(plain===null)return false;
 let safe=true;
 const rest=plain.replace(cssAddress,(match,text)=>{const value=unquoted(text);if(!safeTarget(value)&&!embeddedFont.test(value.trim()))safe=false;return ' ';});
 return safe&&!/url\s*\(|@import|@namespace|image-set|src\s*\(|image\s*\(|expression|:\/\/|\/\*/i.test(rest);
}
function safeAttribute(element,name,value){
 if(/^on/i.test(name)||name.includes(':')&&!prefixed.has(name))return false;
 if(name==='xmlns')return value===namespace;
 if(name==='xmlns:xlink')return value===xlink;
 if(name==='href'||name==='xlink:href')return safeTarget(value);
 if(name==='attributeName')return !/href|^on|^style$|^class$/i.test(value);
 return safeSVGStyle(value)||!/url|image|src|\\|expression|:\/\/|@/i.test(value);
}
const length=value=>{const match=/^\s*(\d+(?:\.\d+)?|\.\d+)\s*(px|pt|pc|mm|cm|in)?\s*$/i.exec(value??'');if(!match)return null;const size=Number(match[1])*({pt:4/3,pc:16,mm:96/25.4,cm:96/2.54,in:96}[match[2]?.toLowerCase()]??1);return size>0?size:null;};
const box=value=>{const parts=(value??'').trim().split(/[\s,]+/).map(Number);return parts.length===4&&parts.every(Number.isFinite)&&parts[2]>0&&parts[3]>0?parts:null;};
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
function decode(text){
 let valid=true;
 const plain=text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));|&/gi,(match,decimal,hex,name)=>{
  if(decimal||hex){const code=parseInt(decimal??hex,decimal?10:16);if(code>0&&code<=0x10ffff&&(code<0xd800||code>0xdfff))return String.fromCodePoint(code);}
  else if(name&&Object.hasOwn(entities,name))return entities[name];
  valid=false;return '';
 });
 return valid?plain:null;
}
// Reads the drawing strictly: tags, attributes in double quotes and text, nothing else. Returns its size, or null.
export function checkSVG(text){
 if(typeof text!=='string'||!text.startsWith('<svg'))return null;
 const token=/<(\/?)([A-Za-z][A-Za-z]*)((?:\s+[A-Za-z_][\w.-]*(?::[\w-]+)?="[^"<]*")*)\s*(\/?)>|([^<]+)/y,open=[];
 let size=null,closed=false;
 while(token.lastIndex<text.length){
  const match=token.exec(text);if(!match)return null;
  const [,end,name,attributes,single,words]=match;
  if(words!==undefined){
   const plain=decode(words);if(plain===null)return null;
   if(!open.length){if(plain.trim())return null;}
   else if(open.at(-1)==='style'&&!safeSVGStyle(plain))return null;
   continue;
  }
  if(end){if(attributes||single||open.pop()!==name)return null;if(!open.length)closed=true;continue;}
  if(closed||!elements.has(name)||!open.length&&name!=='svg')return null;
  if(open.length>=256||['style','title','desc'].includes(open.at(-1)))return null;
  const values=new Map();
  for(const [,key,raw] of attributes.matchAll(/([A-Za-z_][\w.:-]*)="([^"]*)"/g)){
   const value=decode(raw);if(value===null||values.has(key)||!safeAttribute(name,key,value))return null;values.set(key,value);
  }
  if(!open.length){
   const view=box(values.get('viewBox')),width=length(values.get('width')),height=length(values.get('height'));
   if(values.get('xmlns')!==namespace||!view||!width||!height)return null;
   size={width:Math.max(1,Math.round(width)),height:Math.max(1,Math.round(height))};
  }
  if(!single)open.push(name);else if(!open.length)closed=true;
 }
 return closed&&!open.length?size:null;
}
// Makes an added drawing fit those rules (browser only): what is not part of the picture is left out, and
// it always carries its own proportions, so it scales as a whole. Returns {text,width,height}, or null.
export function cleanSVG(source){
 const parsed=new DOMParser().parseFromString(source.replace(/^\uFEFF/,''),'image/svg+xml'),root=parsed.documentElement;
 if(!root||root.localName!=='svg'||root.namespaceURI!==namespace||parsed.querySelector('parsererror'))return null;
 const target=document.implementation.createDocument(namespace,'svg'),depthLimit=250;
 function attributes(from,to){
  for(const {name,value,namespaceURI,localName} of [...from.attributes]){
   if(name==='xmlns'||name.startsWith('xmlns:'))continue;
   if(namespaceURI===xlink){if(localName==='href'&&!from.hasAttribute('href')&&safeTarget(value))to.setAttribute('href',value.trim());continue;}
   if(name.startsWith('xml:')){if(prefixed.has(name))to.setAttributeNS('http://www.w3.org/XML/1998/namespace',name,value);continue;}
   if(name==='style'){
    // Declarations that reach outside the drawing are left out; the others stay.
    const kept=value.split(/;(?![^(]*\))/).filter(part=>part.trim()&&safeSVGStyle(part)).join(';');if(kept)to.setAttribute('style',kept);continue;
   }
   if(safeAttribute(from.localName,name,value))to.setAttribute(name,value);
  }
 }
 function children(from,to,depth){
  for(const node of from.childNodes){
   if(node.nodeType===3||node.nodeType===4){if(from.localName!=='style')to.append(node.data);continue;}
   if(node.nodeType!==1||depth>depthLimit)continue;
   if(node.namespaceURI!==namespace||!elements.has(node.localName)){
    // A link around shapes keeps its shapes; everything else unknown is left out with what it holds.
    if(node.namespaceURI===namespace&&node.localName==='a')children(node,to,depth+1);
    continue;
   }
   const copy=target.createElementNS(namespace,node.localName);attributes(node,copy);
   if(node.localName==='style'){
    const css=(withoutComments(node.textContent)??'').replace(/@(?:import|namespace)[^;]*;/gi,'').trim();
    if(!css||!safeSVGStyle(css))continue;copy.textContent=css;
   }else if(['title','desc'].includes(node.localName))copy.textContent=node.textContent;
   else children(node,copy,depth+1);
   to.append(copy);
  }
 }
 const drawing=target.documentElement;attributes(root,drawing);
 let view=box(root.getAttribute('viewBox')),width=length(root.getAttribute('width')),height=length(root.getAttribute('height'));
 if(!view)view=[0,0,width??300,height??150];
 if(!width&&!height){width=view[2];height=view[3];}else{width??=height*view[2]/view[3];height??=width*view[3]/view[2];}
 // An icon's own size in its file says little about its place in a page. A drawing is sharp at any size, so it is
 // given room: a wide one fills the width it is put in, a tall one still fits on a screen. The author then resizes it.
 const scale=Math.max(1,Math.min(DRAWING_WIDTH/width,DRAWING_HEIGHT/height));width*=scale;height*=scale;
 drawing.setAttribute('viewBox',view.join(' '));drawing.setAttribute('width',String(Number(width.toFixed(3))));drawing.setAttribute('height',String(Number(height.toFixed(3))));
 children(root,drawing,1);
 const text=new XMLSerializer().serializeToString(target).trim(),size=checkSVG(text);
 return size?{text,...size}:null;
}
