import {AllowedScripts} from './website-scripts.js';
import {randomUUID} from 'node:crypto';
import {AppError} from './errors.js';
import {validateWebsiteHTML} from './website-file-policy.js';
import {componentContext} from './website-component-storage.js';
import {checkComponentInstances,prepareComponent} from './website-file-component.js';
import {REGION_SLOTS,changeRegions,checkRegionVisibility,regionsOf,resolveRegions} from './website-region-model.js';
import {REGION_SCRIPT,REGION_STYLESHEET,regionDocument,regionMarker,regionStylesheet,writePageRegions} from './website-region-markup.js';
import {attr,descendants} from './website-migration-views.js';
import {PUBLIC_REGIONS_SCRIPT} from './public-regions.js';
import {operationTotal,operationAdvance} from './operation-progress.js';

const fail=()=>{throw new AppError('INVALID');};
const revision=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Give a page the regions its site resolves for it. Used when any page is saved
// or created, so every way of writing a page leaves its regions current.
export function placeSiteRegions(manifest,html,page){
 const resolved=resolveRegions(manifest,page.path),current=(page.instances??[]).some(row=>row.region);
 if(!resolved.length&&!current&&!html.includes('data-website-region')&&!html.includes(REGION_STYLESHEET)&&!html.includes(REGION_SCRIPT))return {html,instances:page.instances};
 const placed=writePageRegions(html,page,resolved,componentContext(manifest),randomUUID);
 return {html:placed.html,instances:placed.instances.length?placed.instances:undefined};
}

// The managed region stylesheet and phone script, present while any page shows a region.
export const REGION_FILES=[REGION_STYLESHEET,REGION_SCRIPT];
export async function regionFiles(store,id,manifest,{signal}={}){
 if(!manifest.pages.some(page=>page.instances?.some(row=>row.region)))return [];
 return [await store.siteFile(id,REGION_STYLESHEET,regionStylesheet(regionsOf(manifest).slots),{signal}),await store.siteFile(id,REGION_SCRIPT,PUBLIC_REGIONS_SCRIPT,{signal})];
}

function summary(manifest,path){
 const regions=regionsOf(manifest),components=new Map((manifest.components??[]).map(row=>[row.id,row]));
 const name=id=>id?components.get(id)?.name??null:null;
 return {
  slots:REGION_SLOTS.map(slot=>({slot,component:regions.slots[slot]?.component??null,name:name(regions.slots[slot]?.component),settings:regions.slots[slot]?.settings??null})),
  overrides:regions.overrides.map(row=>({...row,name:name(row.component)})),
  page:resolveRegions(manifest,path).map(({slot,component})=>({slot,component,name:name(component)})),
  components:[...components.values()].map(row=>({id:row.id,name:row.name,draft:Boolean(row.draft)}))
 };
}

// Rewrites the pages whose resolved regions differ between two site states
// (the saved `manifest` and `next`, with its new regions and components) and
// returns `next` with those pages, their files and the managed region files.
export async function placeChangedRegions(store,id,manifest,next,{signal,stage,transform}={}){
 checkRegionVisibility(next,manifest.pages);
 const context=componentContext(next),allowed=await store.scripts(manifest.files,manifest),scripts=new AllowedScripts([...allowed,REGION_SCRIPT],allowed.origins),files=new Map(next.files.map(file=>[file.name,file])),pages=[];
 operationTotal(manifest.pages.length);
 for(const page of manifest.pages){
  signal?.throwIfAborted();
  const before=resolveRegions(manifest,page.path),after=resolveRegions(next,page.path);
  if(same(before,after)){pages.push(page);operationAdvance(1,stage);continue;}
  const read=await store.readText(files.get(page.path),{signal});
  checkComponentInstances(read,page,componentContext(manifest));
  const text=transform?transform(page,read):read;
  const placed=writePageRegions(text,page,after,context,randomUUID);
  const pictures=new Set(),recordings=new Set();validateWebsiteHTML(placed.html,{file:page.path,scripts,pictures,recordings});
  const changed={...page,pictures:[...pictures],recordings:[...recordings]};
  if(placed.instances.length)changed.instances=placed.instances;else delete changed.instances;
  checkComponentInstances(placed.html,changed,context);
  files.set(page.path,await store.siteFile(id,page.path,placed.html,{draft:page.draft,signal}));pages.push(changed);
  operationAdvance(1,stage);
 }
 const candidate={...next,pages};
 for(const name of REGION_FILES)files.delete(name);
 for(const file of await regionFiles(store,id,candidate,{signal}))files.set(file.name,file);
 candidate.files=[...files.values()];
 return candidate;
}
// A page's own header or footer: the body children of that element the site
// does not own. A site region can take one over for every page ("adopt"): its
// content becomes a reusable component in the site slot, and the pages that
// follow the site slot lose their own header or footer. The component's root
// does not draw a box of its own (display: contents), so the content keeps
// the layout the website's stylesheet gives the page's header or footer.
const ADOPTABLE=['header','footer'];
function ownElements(html,slot){
 const body=[...descendants(regionDocument(html))].find(node=>node.tagName==='body');
 return (body?.childNodes??[]).filter(node=>node.tagName===slot&&attr(node,regionMarker)===undefined);
}
function ownContent(html,slot,page,context){
 const [element]=slot==='footer'?ownElements(html,slot).slice(-1):ownElements(html,slot),loc=element?.sourceCodeLocation;
 if(!element)return null;
 if(!Number.isInteger(loc?.startTag?.endOffset)||!Number.isInteger(loc?.endTag?.startOffset))return {adoptable:false};
 try{return {adoptable:true,...prepareComponent('<div style="display: contents">'+html.slice(loc.startTag.endOffset,loc.endTag.startOffset)+'</div>',page,{...context,draft:false})};}
 catch(error){if(['INVALID','CONFLICT','NOT_FOUND'].includes(error.code))return {adoptable:false};throw error;}
}
function withoutOwn(html,slot){
 for(const node of ownElements(html,slot).reverse()){const loc=node.sourceCodeLocation;html=html.slice(0,loc.startOffset)+html.slice(loc.endOffset);}
 return html;
}
// The pages that show whatever fills the site slot (no page or folder override).
function followers(manifest,slot){
 const probe={...manifest,regions:{...regionsOf(manifest),slots:{...regionsOf(manifest).slots,[slot]:{component:'\u0000',settings:null}}}};
 return new Set(manifest.pages.filter(page=>resolveRegions(probe,page.path).some(row=>row.slot===slot&&row.component==='\u0000')).map(page=>page.path));
}
async function pageOwns(store,manifest,path,signal){
 const page=manifest.pages.find(row=>row.path===path),text=await store.readText(manifest.files.find(file=>file.name===path),{signal}),context=componentContext(manifest);
 return {page,text,own:Object.fromEntries(ADOPTABLE.map(slot=>{const found=ownContent(text,slot,path,context);return [slot,found?found.adoptable:null];}))};
}
// What adopting the page's own header or footer changes: the pages that will
// show it, those that lose their own (and which of those differ from it), and
// the pages that keep theirs because they choose their own region.
async function adoptionPlan(store,manifest,path,slot,signal){
 const {text}=await pageOwns(store,manifest,path,signal),context=componentContext(manifest),source=ownContent(text,slot,path,context);
 if(!source)throw new AppError('NOT_FOUND');
 if(!source.adoptable)fail();
 const follow=followers(manifest,slot),files=new Map(manifest.files.map(file=>[file.name,file])),different=[];let replaced=0;
 for(const page of manifest.pages){
  if(!follow.has(page.path))continue;signal?.throwIfAborted();
  const html=await store.readText(files.get(page.path),{signal}),own=ownElements(html,slot);if(!own.length)continue;
  replaced++;
  const found=own.length===1?ownContent(html,slot,page.path,context):null;
  if(found?.html!==source.html)different.push(page.path);
 }
 return {source,follow,review:{slot,pages:follow.size,replaced,different:different.slice(0,50),differentTotal:different.length,keeping:manifest.pages.length-follow.size}};
}
const regionNameLimit=100;
function freeName(manifest,value){
 if(typeof value!=='string'||!value.trim()||value.length>regionNameLimit)fail();
 const names=new Set((manifest.components??[]).map(row=>row.name.toLowerCase())),base=value.trim();
 for(let count=1;;count++){const name=count===1?base:base+' '+count;if(!names.has(name.toLowerCase()))return name;}
}

export function regionOperation(store,operation,id,options={}){
 const {expectedRevision,path='index.html',signal}=options;
 if(!revision(expectedRevision)||!['list','assign','adopt-review','adopt'].includes(operation))fail();
 return store.scope(async()=>{
  const manifest=await store.current(id,expectedRevision);
  if(!manifest.pages.some(page=>page.path===path))throw new AppError('NOT_FOUND');
  if(operation==='list')return {revision:expectedRevision,...summary(manifest,path),own:(await pageOwns(store,manifest,path,signal)).own};
  if(operation==='adopt-review'||operation==='adopt'){
   if(!ADOPTABLE.includes(options.slot))fail();
   const {source,follow,review}=await adoptionPlan(store,manifest,path,options.slot,signal);
   if(operation==='adopt-review')return {revision:expectedRevision,...review};
   const {html,pictures,recordings}=source,definition={id:randomUUID(),name:freeName(manifest,options.name),html,pictures,recordings};
   const withComponent={...manifest,components:[...(manifest.components??[]),definition]};
   const next={...withComponent,regions:changeRegions(withComponent,{slot:options.slot,component:definition.id})};
   const candidate=await placeChangedRegions(store,id,manifest,next,{signal,stage:'regionSave',transform:(page,text)=>follow.has(page.path)?withoutOwn(text,options.slot):text});
   await store.assertSources(candidate);
   return {...await store.present(await store.commit(candidate,{signal}),path,{signal}),componentId:definition.id};
  }
  const {slot,scope='site',target='',component,settings}=options;
  if(!REGION_SLOTS.includes(slot))fail();
  if(scope==='page'&&!manifest.pages.some(page=>page.path===target))throw new AppError('NOT_FOUND');
  const regions=changeRegions(manifest,{slot,scope,path:target,component,settings}),next={...manifest,regions};
  if(!Object.keys(regions.slots).length&&!regions.overrides.length)delete next.regions;
  const candidate=await placeChangedRegions(store,id,manifest,next,{signal,stage:'regionSave'});
  await store.assertSources(candidate);
  return store.present(await store.commit(candidate,{signal}),path,{signal});
 },{write:operation!=='list',signal});
}
