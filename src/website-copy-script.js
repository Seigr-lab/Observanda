import path from 'node:path';
import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {PUBLIC_POPUPS_SCRIPT} from './publication-popups.js';

// Copy blocks (and the older pop-ups built on <details>) work through one small script of
// Observanda's own. Whatever writes a page (the editor, a shared footer, a list's later pages),
// the site is kept so: every page that uses them links the script, no other page does, and the
// script file exists exactly while a page uses it. A page is read again only when it changed.
export const POPUPS_SCRIPT='public-popups.js';
const classes=node=>(attr(node,'class')??'').split(/\s+/);
const usesScript=nodes=>nodes.some(node=>node.tagName&&(classes(node).includes('public-copy')||attr(node,'data-public-popup')!==undefined));
const linksScript=(node,file)=>node.tagName==='script'&&path.posix.normalize(path.posix.join(path.posix.dirname(file),attr(node,'src')??''))===POPUPS_SCRIPT;

export function linkPopupsScript(html,file){
 if(!/public-copy|data-public-popup|public-popups\.js/.test(html))return {html,uses:false};
 const document=parse(html,{sourceCodeLocationInfo:true}),nodes=[...descendants(document)];
 const uses=usesScript(nodes),links=nodes.filter(node=>linksScript(node,file));
 if(uses&&links.length===1)return {html,uses};
 // Remove every link, then add one when the page needs it.
 const edits=links.map(node=>({from:node.sourceCodeLocation.startOffset,to:node.sourceCodeLocation.endOffset,value:''}));
 if(uses){
  const head=nodes.find(node=>node.tagName==='head'),at=head?.sourceCodeLocation?.endTag?.startOffset;
  if(at===undefined)throw new AppError('INVALID');
  edits.push({from:at,to:at,value:'<script defer src="'+path.posix.relative(path.posix.dirname(file),POPUPS_SCRIPT)+'"></script>'});
 }
 let output='',offset=0;for(const edit of edits.sort((a,b)=>a.from-b.from)){output+=html.slice(offset,edit.from)+edit.value;offset=edit.to;}
 return {html:output+html.slice(offset),uses};
}

export async function syncPopupsScript(store,manifest,signal){
 const prior=manifest.files.find(file=>file.name===POPUPS_SCRIPT);
 if(!prior&&!manifest.files.some(file=>file.name.endsWith('.html')&&file.popupsSeal!==file.sha256))return manifest;
 const files=[];let used=false,publicUse=false;
 for(const file of manifest.files){
  signal?.throwIfAborted();
  if(file.name===POPUPS_SCRIPT)continue;
  if(!file.name.endsWith('.html')){files.push(file);continue;}
  let next=file;
  if(file.popupsSeal!==file.sha256){
   const html=await store.readText(file,{signal}),result=linkPopupsScript(html,file.name);
   next={...file,...(result.html===html?{}:await store.siteFile(manifest.id,file.name,result.html,{draft:file.draft,signal}))};
   if(result.uses)next.usesPopups=true;else delete next.usesPopups;
   next.popupsSeal=next.sha256;
  }
  if(next.usesPopups){used=true;if(!file.draft)publicUse=true;}
  files.push(next);
 }
 if(used){
  if(prior?.sourceId||prior?.feedAsset)throw new AppError('CONFLICT');
  files.push(prior&&prior.size===Buffer.byteLength(PUBLIC_POPUPS_SCRIPT)&&await store.readText(prior,{signal})===PUBLIC_POPUPS_SCRIPT&&!!prior.draft===!publicUse?prior:await store.siteFile(manifest.id,POPUPS_SCRIPT,PUBLIC_POPUPS_SCRIPT,{draft:!publicUse,signal}));
 }
 return {...manifest,files};
}
