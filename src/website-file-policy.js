import path from 'node:path';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {outputName} from './local-export-files.js';
import {safeEquationElement} from './web/website-equation-markup.js';
import {imageCandidates,imageResourceURLs} from './web/website-image-candidates.js';
import {websiteReferencePath} from './web/website-local-fragment.js';
import {embedProvider,embedProviders,formTarget,formMethods,pagePolicy,scriptSourceOrigin} from './web/website-outgoing.js';
import {decodedWebsiteCSS,websiteCSSURLs,websiteCSSURLTokens,websiteCSSSourceRange,websiteCSSByteLimit} from './web/website-css-urls.js';

const forbidden=new Set(['base','iframe','frame','frameset','object','embed','portal','fencedframe','foreignObject','animate','animateMotion','animateTransform','set']);
// A page may carry the strict policy, opened only for its own forms' and embeds' addresses (website-outgoing.js).
const resources=new Set(['src','poster','background','action','formaction','srcset']);
export const websiteFileName=outputName;
export function websiteLocalURL(value,file){
 const local=websiteReferencePath(String(value).trim());if(local===null||!local)return local;
 const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),local));
 try{websiteFileName(resolved);return /^(?:api|\.observanda)(?:\/|$)/i.test(resolved)?null:resolved;}catch{return null;}
}
const localURL=websiteLocalURL;
// An incomplete code edit is stored as private text and never rendered.
// Identify its owned-media references separately from the admission that an
// actual editable or published document must pass.
export function draftWebsiteMediaReferences(html,css,page,style){
 const pictures=new Set(),recordings=new Set();
 const add=(value,base)=>{const name=localURL(value,base);if(name?.startsWith('pictures/'))pictures.add(name);else if(name?.startsWith('recordings/'))recordings.add(name);};
 const stylesheet=(text,base)=>{for(const url of websiteCSSURLs(decodedWebsiteCSS(text)))add(url,base);};
 stylesheet(css,style);
 const pending=[parse(html)];
 while(pending.length){
  const node=pending.pop();
  for(const attr of node.attrs??[]){
   if(resources.has(attr.name)||attr.name==='href')for(const url of imageResourceURLs(attr.name,attr.value))add(url,page);
   if(attr.name==='style')stylesheet(attr.value,page);
  }
  if(node.tagName==='style')stylesheet((node.childNodes??[]).map(n=>n.value??'').join(''),page);
  for(const child of node.childNodes??[])if(child.tagName)pending.push(child);
  if(node.content)pending.push(node.content);
 }
 return {pictures,recordings};
}
function invalidSource(kind,reason,start,end){
 const error=new AppError('INVALID');
 if(Number.isSafeInteger(start)&&Number.isSafeInteger(end))error.sourceDiagnostic={kind,reason,start,end};
 throw error;
}
export function validateWebsiteCSS(css,{file='style.css',pictures,diagnose=false}={}){
 if(typeof css!=='string'||Buffer.byteLength(css)>websiteCSSByteLimit)throw new AppError('LIMIT');
 const decoded=decodedWebsiteCSS(css);
 function reject(reason,start,end){
  if(diagnose){const range=websiteCSSSourceRange(css,start,end);invalidSource('css',reason,range.start,range.end);}
  throw new AppError('INVALID');
 }
 const feature=/@import\b|(?:image-set|cross-fade|expression|src)\s*\(|-moz-binding\s*:|(?:^|[;{])\s*behavior\s*:/i.exec(decoded);
 if(feature)reject('cssFeature',feature.index,feature.index+feature[0].length);
 for(const token of websiteCSSURLTokens(decoded)){
  const name=localURL(token.value,file);if(name===null)reject('localResource',token.start,token.end);if(name.startsWith('pictures/'))pictures?.add(name);
 }
 return css;
}
function externalLink(value){
 try{const url=new URL(value);return url.protocol==='mailto:'||['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!/^(?:localhost|127\.|\[::1\])/.test(url.hostname)&&!/^\/api(?:\/|$)/i.test(url.pathname);}catch{return false;}
}
export const websiteHTMLByteLimit=16*1024*1024;
// The policy a page's own content calls for: open only to the addresses its forms send to and its
// embeds load from.
// A page with the author's own scripts from listed addresses opens script-src to exactly those.
function ownPagePolicy(root){const {forms,frames,scripts}=pageOrigins(root);return pagePolicy(forms,frames,scripts);}
// The addresses a page's forms send to, its embeds load from and its scripts come from.
export function pageOrigins(root){
 const formOrigins=[],frameOrigins=[],scriptOrigins=[];
 (function collect(node){
  const value=name=>node.attrs?.find(attr=>attr.name===name)?.value;
  if(node.tagName==='form'&&value('action')!==undefined){const origin=formTarget(value('action'));if(origin)formOrigins.push(origin);}
  const provider=embedProvider(value('data-embed-src'));if(provider)frameOrigins.push(embedProviders[provider].origin);
  if(node.tagName==='script'){const origin=scriptSourceOrigin(value('src'));if(origin)scriptOrigins.push(origin);}
  for(const child of node.childNodes??[])collect(child);if(node.content)collect(node.content);
 })(root);
 return {forms:formOrigins,frames:frameOrigins,scripts:scriptOrigins};
}
// A page written by the app rather than its author (a list's pages, a page a list is placed on)
// keeps a policy tag the author gave it, brought up to date with what the page now holds.
export function withPagePolicy(html){
 if(!/http-equiv\s*=\s*["']?content-security-policy/i.test(html))return html;
 const root=parse(html,{sourceCodeLocationInfo:true}),policy=ownPagePolicy(root),edits=[];
 (function visit(node){
  if(node.tagName==='meta'&&node.attrs.some(a=>a.name==='http-equiv'&&a.value.toLowerCase()==='content-security-policy')){
   const content=node.attrs.find(a=>a.name==='content'),at=node.sourceCodeLocation?.attrs?.content;
   if(content&&at&&content.value!==policy)edits.push([at.startOffset,at.endOffset]);
  }
  for(const child of node.childNodes??[])visit(child);if(node.content)visit(node.content);
 })(root);
 // The policy has no characters that need escaping inside a quoted attribute besides the quote itself.
 const written='content="'+policy.replaceAll('"','&quot;')+'"';
 return edits.reverse().reduce((text,[start,end])=>text.slice(0,start)+written+text.slice(end),html);
}
// scripts: the website's script files a page may load. scriptOrigins: the addresses its author
// listed for scripts from other websites (by default those the scripts set carries,
// src/website-scripts.js); empty unless the website's Scripts switch is on.
export function validateWebsiteHTML(html,{scripts=new Set(),scriptOrigins=scripts.origins??[],file='index.html',pictures,recordings,pictureSets,diagnose=false,tree}={}){
 if(typeof html!=='string'||Buffer.byteLength(html)>websiteHTMLByteLimit)throw new AppError('LIMIT');
 const listedOrigins=new Set(scriptOrigins);
 const root=tree??parse(html,diagnose?{sourceCodeLocationInfo:true}:undefined);
 const policy=ownPagePolicy(root);
 function visit(node,inPlacement=false,inEquation=false,inMath=false){
  const reject=(reason,attribute)=>{
   const location=node.sourceCodeLocation;
   const span=attribute&&location?.attrs?.[attribute]||location?.startTag||location;
   invalidSource('html',reason,span?.startOffset,span?.endOffset);
  };
  inPlacement ||= node.attrs?.some(attr=>attr.name==='data-observanda-source'||attr.name==='data-observanda-link')??false;
  inEquation ||= node.attrs?.some(attr=>attr.name==='data-website-equation')??false;
  inMath ||= inEquation&&node.tagName==='math';
  if(node.tagName&&inMath&&!safeEquationElement(node.tagName,node.namespaceURI,node.attrs))reject('equation');
  if(forbidden.has(node.tagName))reject('element');
  if(node.tagName==='meta'&&node.attrs?.some(attr=>attr.name==='http-equiv')){
   if(node.attrs.find(attr=>attr.name==='http-equiv').value.toLowerCase()!=='content-security-policy')reject('documentPolicy','http-equiv');
   if(node.attrs.find(attr=>attr.name==='content')?.value!==policy)reject('documentPolicy','content');
  }
  // A script is a file of the website or, with the Scripts switch on, a file at a listed address;
  // inline code is never accepted.
  const externalScript=node.tagName==='script'&&listedOrigins.has(scriptSourceOrigin(node.attrs?.find(attr=>attr.name==='src')?.value));
  if(node.tagName==='script'){
   const src=node.attrs?.find(attr=>attr.name==='src')?.value;
   if(!src||!externalScript&&!scripts.has(localURL(src,file))||(node.childNodes??[]).some(child=>(child.value??'').trim()))reject('script',src?'src':null);
  }
  for(const {name,value} of node.attrs??[]){
   if(/^on/i.test(name)||['srcdoc','formaction','ping','is'].includes(name))reject('attribute',name);
   // A form sends only to an https address on another website, by post or get.
   if(name==='action'&&(node.tagName!=='form'||!formTarget(value)))reject('formAction',name);
   // A form that only closes its dialog window (method="dialog") sends nothing.
   const closesDialog=name==='method'&&value.toLowerCase()==='dialog'&&!node.attrs.some(attr=>attr.name==='action');
   if(name==='method'&&node.tagName==='form'&&!closesDialog&&!formMethods.includes(value.toLowerCase()))reject('formAction',name);
   if(name==='data-embed-src'&&!embedProvider(value))reject('embedSource',name);
   if(name==='srcset'){
    const candidates=imageCandidates(value);
    if(!['img','source'].includes(node.tagName)||node.tagName==='source'&&node.parentNode?.tagName!=='picture'||!candidates)reject('localResource',name);
    if(node.attrs.some(a=>a.name==='sizes')&&candidates.some(c=>!c.descriptor.endsWith('w')))reject('attribute','sizes');
    for(const {url} of candidates){
     const resource=localURL(url,file);if(!resource||!/\.(?:png|jpe?g|svg|webp|gif|avif)$/i.test(resource))reject('localResource',name);
     if(resource.startsWith('pictures/'))pictures?.add(resource);
    }
    // The sizes of one picture, smallest first, so the picture can be used again with all of them.
    if(pictureSets&&node.tagName==='img'){
     const sizes=candidates.map(({url,descriptor})=>[localURL(url,file),Number.parseInt(descriptor,10)]).filter(([name,width])=>name?.startsWith('pictures/')&&width>0).sort((a,b)=>a[1]-b[1]);
     if(sizes.length>1)pictureSets.set(sizes.map(([name])=>name).join(' '),sizes);
    }
    continue;
   }
   if(name==='style'){try{validateWebsiteCSS(value,{file,pictures});}catch(e){if(e.code==='INVALID')reject('inlineStyle',name);throw e;}}
   if(pictures&&(resources.has(name)||name==='href')){const resource=localURL(value,file);if(resource?.startsWith('pictures/'))pictures.add(resource);}
   if(recordings&&(resources.has(name)||name==='href')){
    const resource=localURL(value,file);if(resource?.startsWith('recordings/')){
     if(inPlacement)reject('protectedMedia',name);recordings.add(resource);
    }
   }
   if(resources.has(name)&&name!=='action'&&!(externalScript&&name==='src')&&value&&localURL(value,file)===null)reject('localResource',name);
   if(name==='href'){
    if(node.tagName==='link'){if(localURL(value,file)===null)reject('localResource',name);if(!['stylesheet','icon','alternate','canonical'].includes(node.attrs.find(attr=>attr.name==='rel')?.value))reject('linkRelation','rel');}
    else if(value&&localURL(value,file)===null&&(node.tagName!=='a'||!externalLink(value)))reject('link',name);
   }
  }
  if(node.tagName==='style'){
   const first=node.childNodes?.[0];
   try{validateWebsiteCSS((node.childNodes??[]).map(child=>child.value??'').join(''),{file,pictures,diagnose});}catch(e){
    if(e.sourceDiagnostic&&first?.sourceCodeLocation){
     const {reason,start,end}=e.sourceDiagnostic,raw=html.slice(first.sourceCodeLocation.startOffset,first.sourceCodeLocation.endOffset);
     if(raw===first.value)invalidSource('html',reason,first.sourceCodeLocation.startOffset+start,first.sourceCodeLocation.startOffset+end);
    }
    if(e.code==='INVALID')reject('inlineStyle');throw e;
   }
  }
  for(const child of node.childNodes??[])visit(child,inPlacement,inEquation,inMath);if(node.content)visit(node.content,inPlacement,inEquation,inMath);
 }
 visit(root);return html;
}
