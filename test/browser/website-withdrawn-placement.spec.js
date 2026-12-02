import {test,expect} from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Workspace} from '../../src/storage.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {validateWebsiteLibraryRows} from '../../src/website-file-library.js';
import {changeWebsitePlacement} from '../../src/website-file-placements.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {pagePanel} from './website-page-panel-helper.js';
import {mountFilesEditor} from './mount-files-editor.js';

// A record placed on a page is withdrawn from websites (made private, or its lab book moved to
// another project). Its empty places stay on the page: the editor shows them, the author removes
// one, and a page edit that deletes the other is refused with a message saying why.
test('the empty place of a record no longer shared is shown in the editor and removed by the author',async({page})=>{
 test.setTimeout(60000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'website-withdrawn-placement-'));
 try{
  await mkdir(path.join(directory,'.observanda'));const workspace=new Workspace(directory,{id:randomUUID(),key:randomBytes(32)});
  workspace.catalogue=()=>{throw Error('Unexpected research read');};
  const store=new WebsiteFileStore(workspace);
  const provenance={workspaceId:workspace.vault.id,projectId:randomUUID(),notebookId:randomUUID(),recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const put=async visible=>store.putSource({sourceId,title:'Field visit',provenance,visible,html:visible?'<h2 data-observanda-part="title">Field visit</h2><p data-observanda-part="body">Approved writing</p>':''},{token:await store.beginSourceUpdate({sourceId,target:'website'})});
  const shared=await put(true);
  let site=await store.create({name:'Field notes'});const id=site.site.id;
  for(let n=0;n<2;n++)site=await store.insertSource(id,{path:'index.html',expectedRevision:site.site.revision,sourceId,sourceRevision:shared.revision,position:'end'});
  await put(false);
  const marker='data-observanda-source="'+sourceId+'"',places=async()=>(await store.open(id)).html.split(marker).length-1;
  expect(await places()).toBe(2);expect((await store.open(id)).html).not.toContain('Approved writing');
  const fileAPI=async(route,data={})=>{
   switch(route.replace('/api/website-files/','')){
    case 'session':return {workspaceId:workspace.id,title:'Ecology',defaultSiteId:id,sites:(await store.list()).items};
    case 'open':return store.open(data.siteId,data);
    case 'version':return {revision:await store.siteVersion(data.siteId)};
    case 'preparation':return {preparation:{library:{state:'locked'}}};
    case 'library/validate':return store.scope(()=>validateWebsiteLibraryRows(store,data));
    case 'library/remove-placement':return changeWebsitePlacement(store,data.siteId,'remove',data);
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
  const canvas=page.frameLocator('#website-files-canvas'),notes=canvas.getByRole('note');
  // Both empty places say what they are, in the editor only.
  await expect(notes).toHaveCount(2);await expect(notes.first()).toContainText('Lab book record no longer shared');
  // Layers names them too; the chosen one offers Remove, which asks in the place itself.
  await pagePanel(page,'Layers');const list=page.locator('[data-website-files-structure]');
  const rows=list.getByRole('button',{name:'Lab book record no longer shared',exact:true});await expect(rows).toHaveCount(2);
  await rows.nth(1).click();await list.getByRole('button',{name:'Remove place',exact:true}).click();
  const confirm=notes.nth(1).getByRole('button',{name:'Confirm removal',exact:true});await expect(confirm).toBeFocused();
  await expect(notes.first().getByRole('button',{name:'Confirm removal',exact:true})).toBeHidden();
  await confirm.click();
  await expect(page.locator('[data-website-files-notice]')).toContainText('Removed the empty place from the saved page.');
  await expect.poll(places).toBe(1);await expect(notes).toHaveCount(1);
  expect((await store.open(id)).html).not.toContain('no longer shared');
  // Deleting the other place by editing the page is refused: the message says why and what to use.
  await canvas.locator('section['+marker+']').evaluate(section=>{const body=section.ownerDocument.body;section.remove();body.dispatchEvent(new InputEvent('input',{bubbles:true}));});
  await page.getByRole('button',{name:'Save website',exact:true}).click();
  await expect(page.locator('[data-website-files-status]')).toHaveText('This page was not saved: it removes or changes lab book content, which editing the page cannot do. Undo that change. To take a lab book record off the page, use Remove place.');
  expect(await places()).toBe(1);
 }finally{await closeIdleMutationFiles();await rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:100});}
});
