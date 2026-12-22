import {test,expect} from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Workspace} from '../../src/storage.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {validateWebsiteLibraryRows} from '../../src/website-file-library.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {mountFilesEditor} from './mount-files-editor.js';

// A record placed on a page changed in its lab book, and its website copy is being made again.
// The editor opens the website at once with the copy it holds, says on the record's place that it is
// updating, keeps saving the author's work, and drops the note when the new copy has arrived.
test('a website opens and saves while a record it shows is updating, and the record says so',async({page})=>{
 test.setTimeout(60000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'website-updating-placement-'));
 try{
  await mkdir(path.join(directory,'.observanda'));const workspace=new Workspace(directory,{id:randomUUID(),key:randomBytes(32)});
  workspace.catalogue=()=>{throw Error('Unexpected research read');};
  const store=new WebsiteFileStore(workspace);
  const provenance={workspaceId:workspace.vault.id,projectId:randomUUID(),notebookId:randomUUID(),recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const copy=text=>'<h2 data-observanda-part="title">Field visit</h2><p data-observanda-part="body">'+text+'</p>';
  const shared=await store.putSource({sourceId,title:'Field visit',provenance,html:copy('First writing')},{token:await store.beginSourceUpdate({sourceId,target:'website'})});
  let site=await store.create({name:'Field notes'});const id=site.site.id;
  site=await store.insertSource(id,{path:'index.html',expectedRevision:site.site.revision,sourceId,sourceRevision:shared.revision,position:'end'});
  // The record changed: its new copy is being made.
  const token=await store.beginSourceUpdate({sourceId,target:'website'});
  const fileAPI=async(route,data={})=>{
   switch(route.replace('/api/website-files/','')){
    case 'session':return {workspaceId:workspace.id,title:'Ecology',defaultSiteId:id,sites:(await store.list()).items};
    case 'open':return store.open(data.siteId,data);
    case 'version':return store.versionStatus(data.siteId,{...data,updating:true});
    case 'preparation':return {preparation:{library:{state:'locked'}}};
    case 'library/validate':return store.scope(()=>validateWebsiteLibraryRows(store,data));
    case 'save':return store.save(data.siteId,data);
    case 'source/check':return store.checkDraft(data.siteId,data);
    default:throw Error('Unexpected route '+route);
   }
  };
  await page.exposeFunction('filesAPI',(route,data)=>fileAPI(route,data).catch(error=>{
   if(!error.code)throw error;
   return {errorCode:error.code,message:error.message};
  }));
  await page.setViewportSize({width:1280,height:800});await mountFilesEditor(page);
  const canvas=page.frameLocator('#website-files-canvas'),place=canvas.locator('section[data-observanda-source="'+sourceId+'"]');
  // The page opens with the copy the website holds; only the record's place says it is updating.
  await expect(place).toContainText('First writing');
  const note=place.getByRole('status');
  await expect(note).toContainText('Updating from the lab book');
  await expect(page.getByText('Waiting for access to this page')).toHaveCount(0);
  // The author keeps working: a change elsewhere on the page saves, without the note.
  await canvas.locator('body').evaluate(body=>{const p=body.ownerDocument.createElement('p');p.textContent='Notes from the author';body.append(p);body.dispatchEvent(new InputEvent('input',{bubbles:true}));});
  await page.getByRole('button',{name:'Save website',exact:true}).click();
  await expect.poll(async()=>(await store.open(id)).html).toContain('Notes from the author');
  expect((await store.open(id)).html).not.toContain('Updating from the lab book');
  // The new copy arrives: the note goes by itself.
  await store.putSource({sourceId,title:'Field visit',provenance,html:copy('Revised writing')},{token});
  await expect(note).toHaveCount(0,{timeout:15000});
 }finally{await closeIdleMutationFiles();await rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:100});}
});
