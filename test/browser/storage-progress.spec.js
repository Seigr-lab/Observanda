import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {updateWorkspaceAccess,workspaceAccess} from '../../src/security/workspace-access.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {workspaceCommands} from './preferences-helper.js';

test('portable copy exposes measured verification progress inline and completes without changing the active workspace',async({page})=>{
 test.setTimeout(90000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-progress-ui-')),f=await labBookWorkspace(directory),destination=path.join(directory,'portable');
 const access=await workspaceAccess(f.workspace.root,f.vault,{deviceStore:f.deviceStore}),kit=await updateWorkspaceAccess(f.workspace.root,f.vault,{action:'recovery',etag:access.etag,confirmed:true},{deviceStore:f.deviceStore});
  const app=await startServer({root:f.workspace.root,port:0,headless:true,deviceStore:f.deviceStore});
 let release;const gate=new Promise(resolve=>{release=resolve;}),verify=ResearchCatalogue.prototype.verifyRecordHistory;
 ResearchCatalogue.prototype.verifyRecordHistory=async function(...args){await gate;return verify.apply(this,args);};
 try{
  await page.goto(app.url);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible({timeout:60000});
  // A portable copy carries every project and lab book only when each has its own password; the owner sets them in this session.
  await page.evaluate(async owners=>{const context=(await (await fetch('/api/storage')).json()).contextId;const call=async(route,data={})=>{const response=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json','X-Observanda-Workspace':context,'X-Observanda-Wait':'1'},body:JSON.stringify(data)});if(!response.ok)throw Error(route+' '+await response.text());return response.json();};for(const owner of owners){const details=await call(owner+'/access/details');await call(owner+'/access/password',{etag:details.etag,username:'',password:'Portable copy passphrase 482!'});}},['/api/projects/'+f.project.id,'/api/projects/'+f.project.id+'/lab-books/'+f.book.id]);
  await workspaceCommands(page);await page.getByRole('button',{name:'Create portable workspace copy',exact:true}).click();const dialog=page.locator('#dialog');
  await dialog.getByLabel('Workspace folder',{exact:true}).fill(destination);await dialog.getByText('Use a recovery key',{exact:true}).click();await dialog.getByLabel('Recovery key',{exact:true}).fill(kit.recovery);
  await dialog.getByRole('button',{name:'Create verified portable copy',exact:true}).click();
  const progress=dialog.getByRole('region',{name:'Operation progress'});
  await expect(progress.getByRole('heading',{name:'Verifying record history'})).toBeVisible({timeout:60000});
  expect(await page.evaluate(()=>fetch('/api/activity').then(response=>response.json()).then(activity=>activity.busy))).toBe(true);
  await expect(progress.locator('[data-detail]')).toContainText('0 of');
  await expect(progress.locator('[data-count]')).toContainText(/Files copied and checked|files copied/);await expect(progress.locator('[data-work]')).toContainText(/Data copied|copied/);
  await expect(progress).not.toContainText('Stored objects');await expect(progress).not.toContainText(kit.recovery);
  await expect(dialog.locator('button[type="submit"]')).toBeDisabled();
  await page.setViewportSize({width:760,height:900});await page.evaluate(()=>document.documentElement.style.fontSize='24px');
  expect(await progress.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await progress.locator('[data-wait]').scrollIntoViewIfNeeded();await expect(progress.locator('[data-wait]')).toBeInViewport();
  release();await expect(dialog.getByRole('heading',{name:'Portable copy ready'})).toBeVisible();await expect(progress).toHaveCount(0);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(page.locator('.storage-path').first()).toHaveText(f.workspace.root);
 }finally{release();ResearchCatalogue.prototype.verifyRecordHistory=verify;await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
