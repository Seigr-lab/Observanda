import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {sampleNotebook} from '../src/sample.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';
import {assertPublicFiles} from '../src/privacy.js';
import {PUBLIC_SCRIPT_VERSIONS,publicScriptFingerprint} from '../src/public-script-versions.js';
import {PUBLIC_LISTS_SCRIPT} from '../src/publication-lists.js';
import {PUBLIC_EMBED_SCRIPT} from '../src/publication-embed.js';
import {PUBLIC_POPUPS_SCRIPT} from '../src/publication-popups.js';
import {PUBLIC_FEEDS_SCRIPT} from '../src/publication-feeds.js';
import {PUBLIC_REGIONS_SCRIPT} from '../src/public-regions.js';
import {PUBLIC_CONSENT_SCRIPT} from '../src/publication-consent.js';

const current={'public-lists.js':PUBLIC_LISTS_SCRIPT,'public-embed.js':PUBLIC_EMBED_SCRIPT,'public-popups.js':PUBLIC_POPUPS_SCRIPT,'public-feeds.js':PUBLIC_FEEDS_SCRIPT,'public-regions.js':PUBLIC_REGIONS_SCRIPT,'public-consent.js':PUBLIC_CONSENT_SCRIPT};

// Changing one of the app's site scripts must record its new version, or sites saved since could
// not be opened again; earlier versions stay recognized, and nothing else passes for them.
test('every app script\'s current version is recorded, and only recorded versions pass',()=>{
 for(const [name,text] of Object.entries(current)){
  assert.ok(PUBLIC_SCRIPT_VERSIONS.get(name)?.has(publicScriptFingerprint(text)),name+': add its new fingerprint to src/public-script-versions.js');
  assertPublicFiles(new Map([[name,text]]));assertPublicFiles(new Map([[name,text.replaceAll('\n','\r\n')]]));
  for(const altered of [text+'alert(1);\n',text.replace('(','( '),'',' '])assert.throws(()=>assertPublicFiles(new Map([[name,altered]])),{code:'UNSAFE'},name);
  assert.throws(()=>assertPublicFiles(new Map([[name,Buffer.from(text)]])),{code:'UNSAFE'},name);
 }
});

// A site saved by an earlier build keeps that build's list script. Saving the list again accepts
// it, as a version this app once made, and replaces it with the current one.
test('a site holding an earlier list script can save its list, which brings the current script',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'public-script-versions-'));await mkdir(path.join(root,'.observanda'));
 const earlier=PUBLIC_LISTS_SCRIPT+'// an earlier version\n',unknown=PUBLIC_LISTS_SCRIPT+'// never made by this app\n',known=PUBLIC_SCRIPT_VERSIONS.get('public-lists.js');
 known.add(publicScriptFingerprint(earlier));
 t.after(async()=>{
  known.delete(publicScriptFingerprint(earlier));
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('public-script-versions-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const notebookId=book.entries[0].notebookId,fields=[{key:'artist',label:'Artist',type:'text',unit:'',required:false,choices:[]}];
 for(const [title,artist] of [['Girth','ZZONEMAN + AWSER DERF'],['Huldren','Sergi']]){
  const record={...book.entries[1],id:randomUUID(),notebookId,title,sections:[],attachments:[],share:true,template:{id:randomUUID(),profileId:null,label:'Label release',description:'',fields,values:{artist}}};
  const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
  const converted=await convertPublicationRecord({},book,record);
  await store.putSource({sourceId,provenance,title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 }
 const start=await store.create({name:'Label'}),site=start.site.id,options={path:'index.html',heading:'Releases',template:'card',criteria:{sort:'title-asc'},pageSize:10};
 const listScript=async(id=site)=>{const manifest=await store.scope(()=>store.raw(id));return {manifest,text:await store.readText(manifest.files.find(file=>file.name==='public-lists.js'))};};
 // The earlier build wrote its own version of the script.
 async function savedBy(text,revision,changes,id=site){
  const siteFile=store.siteFile;
  store.siteFile=function(siteId,name,content,...rest){return siteFile.call(this,siteId,name,name==='public-lists.js'?text:content,...rest);};
  try{return await saveWebsiteFeed(store,id,{...options,expectedRevision:revision,...changes});}finally{delete store.siteFile;}
 }
 const first=await savedBy(earlier,start.site.revision,{visitorControls:['search']});
 let {manifest,text}=await listScript();assert.equal(text,earlier);
 const feedId=manifest.feeds[0].id;
 await saveWebsiteFeed(store,site,{...options,expectedRevision:manifest.revision,feedId,visitorControls:['search'],visitorFields:[{field:'Artist',label:'Artists',split:true}]});
 ({manifest,text}=await listScript());assert.equal(text,PUBLIC_LISTS_SCRIPT);assert.ok(first.html.includes('public-lists.js'));
 // A script this app never made is still refused, and nothing is changed.
 const other=(await store.create({name:'Other label'})).site;
 await savedBy(unknown,other.revision,{visitorControls:['search']},other.id);
 const refused=await listScript(other.id);assert.equal(refused.text,unknown);
 await assert.rejects(saveWebsiteFeed(store,other.id,{...options,expectedRevision:refused.manifest.revision,feedId:refused.manifest.feeds[0].id,visitorControls:['search','order']}),{code:'UNSAFE'});
 assert.equal((await listScript(other.id)).manifest.revision,refused.manifest.revision);
});
