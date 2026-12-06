import {test,expect} from '@playwright/test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {Workspace} from '../../src/storage.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {sampleNotebook} from '../../src/sample.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {saveWebsiteFeed} from '../../src/website-dynamic-feeds.js';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';

test.use({screenshot:'off',trace:'off',video:'off'});

// A visitor of a published catalogue chooses an artist from an alphabetical list instead of typing
// a name: every release of that artist shows, collaborations included, from every page of the list.
test('a published list lets visitors choose one artist from all the list\'s artists',async({page})=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-artists-'));await mkdir(path.join(root,'.observanda'));
 let server;
 try{
  const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
  const notebookId=book.entries[0].notebookId,fields=[{key:'artist',label:'Artist',type:'text',unit:'',required:false,choices:[]}];
  const releases=[['Aurora','Tombwave'],['Basalt','Svovel I Sørpe'],['Cinder','ZZONEMAN + AWSER DERF'],['Drift','svovel i sørpe'],['Ember','Svovel i Sørpe'],['Fathom','IJIN & AWSER DERF'],['Gale','Svovel i Sørpe']];
  for(const [title,artist] of releases){
   const record={...book.entries[1],id:randomUUID(),notebookId,title,sections:[],attachments:[],share:true,template:{id:randomUUID(),profileId:null,label:'Label release',description:'',fields,values:{artist}}};
   const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
   const converted=await convertPublicationRecord({},book,record);
   await store.putSource({sourceId,provenance,title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  }
  const start=await store.create({name:'Antsy'});
  await saveWebsiteFeed(store,start.site.id,{expectedRevision:start.site.revision,path:'index.html',heading:'Releases',pageSize:2,template:'gallery',layout:'grid',criteria:{sort:'title-asc'},
   visitorControls:['search'],visitorFields:[{field:'Artist',label:'Artists',split:true}]});
  // The website's files, served as a host would serve them.
  const site=await store.scope(()=>store.raw(start.site.id)),files=new Map();
  for(const file of site.files)files.set(file.name,await store.readText(file));
  const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json'};
  server=createServer((req,res)=>{
   const name=decodeURIComponent(new URL(req.url,'http://host').pathname.slice(1))||'index.html';
   if(!files.has(name)){res.statusCode=404;res.end();return;}
   res.setHeader('Content-Type',types[name.split('.').pop()]??'application/octet-stream');res.end(files.get(name));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  await page.setViewportSize({width:1366,height:720});
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
  const list=page.locator('section[data-website-feed]'),covers=list.locator('.website-feed-cover-title'),find=list.getByRole('search');
  const artists=find.getByLabel('Artists');
  await expect(artists).toBeVisible();await expect(covers).toHaveText(['Aurora','Basalt']);
  // Every artist once, in alphabetical order, each under its most common spelling.
  await expect(artists.locator('option')).toHaveText(['All','AWSER DERF','IJIN','Svovel i Sørpe','Tombwave','ZZONEMAN']);
  await artists.selectOption('Svovel i Sørpe');
  await expect(covers).toHaveText(['Basalt','Drift']);await expect(list.getByText('4 matching',{exact:true})).toBeVisible();
  await list.getByRole('button',{name:'Next entries',exact:true}).click();await expect(covers).toHaveText(['Ember','Gale']);
  // A collaboration shows under each of its artists.
  await artists.selectOption('AWSER DERF');await expect(covers).toHaveText(['Cinder','Fathom']);
  await page.screenshot({path:test.info().outputPath('artists-filter.png')});
  // Searching finds an artist by name too.
  await artists.selectOption('');await find.getByLabel('Search this feed').fill('ijin');await expect(covers).toHaveText(['Fathom']);
  await find.getByRole('button',{name:'Clear filters',exact:true}).click();await expect(covers).toHaveText(['Aurora','Basalt']);
 }finally{
  server?.close();await closeIdleMutationFiles();
  if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('website-feed-artists-'))await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 }
});
