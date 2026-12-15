import {contentBuffer} from './file-content.js';
import {websiteHTMLByteLimit} from './website-file-policy.js';
import {componentContext} from './website-component-storage.js';
import {regionsOf,resolveRegions} from './website-region-model.js';
import {REGION_SCRIPT,REGION_STYLESHEET,regionStylesheet,writePageRegions} from './website-region-markup.js';
import {PUBLIC_REGIONS_SCRIPT} from './public-regions.js';
import {publicText} from './website-page-dependencies.js';

// A site stores its region settings and the instances its pages place; the
// region wrappers, the region stylesheet and the phone script are what the
// engine makes of them. Every page that leaves the editor (the published
// edition, the preview and pictures of pages) gets them from the current
// engine, so an engine change reaches every site without saving it again.
export const isRegionFile=name=>name===REGION_STYLESHEET||name===REGION_SCRIPT;
export const regionFileText=(manifest,name)=>name===REGION_STYLESHEET?regionStylesheet(regionsOf(manifest).slots):PUBLIC_REGIONS_SCRIPT;

const keepStored=()=>{throw Object.assign(new Error('stored'),{stored:true});};

// The page with its regions drawn by the current engine. Instances keep the
// ids and author values the site saved; a page whose saved instances do not
// match its resolved regions keeps what it stored. `blocked` names the site's
// private files, whose links a public page leaves out.
export function currentRegionPage(manifest,html,name,blocked){
 const page=manifest.pages.find(row=>row.path===name);
 if(!page?.instances?.some(row=>row.region))return html;
 let output;
 try{output=writePageRegions(html,page,resolveRegions(manifest,name),componentContext(manifest),keepStored).html;}
 catch(error){if(error.stored||['CONFLICT','NOT_FOUND'].includes(error.code))return html;throw error;}
 return blocked?.size?publicText(output,name,blocked):output;
}

// The published edition: pages and region files from the current engine.
export async function applyCurrentRegions(manifest,files,{blocked,signal}={}){
 for(const [name,content] of [...files]){
  signal?.throwIfAborted();
  if(isRegionFile(name)){files.set(name,Buffer.from(regionFileText(manifest,name)));continue;}
  if(!name.endsWith('.html')||!manifest.pages.some(row=>row.path===name&&row.instances?.some(item=>item.region)))continue;
  const html=(await contentBuffer(content,{signal,maxBytes:websiteHTMLByteLimit})).toString('utf8'),output=currentRegionPage(manifest,html,name,blocked);
  if(output!==html)files.set(name,Buffer.from(output));
 }
}
