import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {RecordWriting} from '../../src/record-writing.js';
import {operationStage} from '../../src/operation-progress.js';
import {AppError} from '../../src/errors.js';
import {preferences,workspaceCommands,navigate} from './preferences-helper.js';
import {websiteLibraryState} from './website-preparation-helper.js';

for(const kind of ['copy','record','failed-record'])test(`${kind} activity remains available after navigation and reload while the writer is busy`,async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-activity-')),f=await labBookWorkspace(directory),destination=path.join(directory,'copied');
 const app=await startServer({root:f.root,port:0,headless:true,deviceStore:f.deviceStore});
 let release;const gate=new Promise(resolve=>release=resolve),verify=ResearchCatalogue.prototype.verifyRecordHistory,save=RecordWriting.prototype.save;
 if(kind==='copy')ResearchCatalogue.prototype.verifyRecordHistory=async function(...args){await gate;return verify.apply(this,args);};
 else RecordWriting.prototype.save=async function(...args){await operationStage('write-records',{unit:'records',total:1},()=>gate);if(kind==='failed-record')throw new AppError('CONFLICT');return save.apply(this,args);};
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(app.url);await preferences(page,'General');
  // Signing in starts the workspace's own website preparation, a separate activity.
  // Let it finish and clear it, so the panel below shows only the operation under test.
  await expect.poll(async()=>await websiteLibraryState(f.workspace),{timeout:60000}).toBe('ready');
  await expect.poll(()=>page.evaluate(async()=>(await(await fetch('/api/activity')).json()).operations.filter(entry=>['running','queued'].includes(entry.state)).length),{timeout:30000}).toBe(0);
  expect(await page.evaluate(async()=>{
   const {sessionHeaders}=await import('/session-store.js'),snapshot=await(await fetch('/api/activity')).json();
   await fetch('/api/activity/clear',{method:'POST',headers:await sessionHeaders({'Content-Type':'application/json','X-Observanda-Workspace':snapshot.contextId}),body:'{}'});
   return (await(await fetch('/api/activity')).json()).operations;
  })).toEqual([]);
  const command=kind==='copy'?{path:destination,confirmed:true}:await new RecordWriting(f.book.storage).read({workspaceId:f.book.workspaceId,recordId:f.records[0].id,sectionId:null});
  await page.evaluate(async({kind,command,prefix})=>{
   const status=await (await fetch('/api/storage')).json();
   const data=kind==='copy'?command:{workspaceId:command.workspaceId,recordId:command.recordId,sectionId:null,expectedRevision:command.revision,value:{body:'Saved while navigating.'}};
   window.activityOperation=fetch(kind==='copy'?'/api/storage/copy':prefix+'/research/records/writing/save',{method:'POST',headers:{Origin:location.origin,'Content-Type':'application/json',Accept:'application/x-ndjson','X-Observanda-Workspace':status.contextId,'X-Observanda-View':location.hash},body:JSON.stringify(data)}).then(response=>response.text());
  },{kind,command,prefix:'/api/projects/'+f.project.id+'/lab-books/'+f.book.id});
  await expect(page.locator('.app-activity [data-toggle]')).toContainText('1 running');
  if(kind==='copy'){
   // Configuration browsing remains a read while the destination verifies.
   const configuration=await page.evaluate(async({prefix,sharingWorkspaceId,...owner})=>{
    const context=(await(await fetch('/api/storage')).json()).contextId;
    const request=async(route,data)=>{const response=await fetch(route.startsWith('/api/research/')?prefix+route.slice(4):route,{method:'POST',headers:{'Content-Type':'application/json','X-Observanda-Workspace':context,'X-Observanda-Wait':'1'},body:JSON.stringify(data),signal:AbortSignal.timeout(10000)});return {status:response.status,value:await response.json()};};
    const opened=await request('/api/research/configurations/open',{...owner,saved:true});
    const window=opened.status===200?await request('/api/research/configurations/window',{...owner,configurationPin:opened.value.configurationPin,collection:'sections',offset:0,limit:20}):null;
    const invalidReview=await request('/api/sharing/configuration',{workspaceId:sharingWorkspaceId,reviewId:'invalid',notebookId:owner.notebookId,version:'incoming',operation:'open'});
    return {opened,window,invalidReview};
   },{workspaceId:f.book.workspaceId,sharingWorkspaceId:f.metadata.id,projectId:f.project.id,notebookId:f.book.id,slot:'configuration',prefix:'/api/projects/'+f.project.id+'/lab-books/'+f.book.id});
   expect(configuration.opened.status).toBe(200);expect(configuration.window.status).toBe(200);expect(configuration.window.value.rows.length).toBeLessThanOrEqual(20);expect(configuration.invalidReview.status).toBe(422);expect(configuration.invalidReview.value.code).toBe('INVALID');
   await preferences(page,'Integrations');
   await expect(page.locator('#github-connection')).toBeVisible();
   await expect(page.locator('#server-logins')).toBeVisible();
   await expect(page.locator('#notice.error')).toBeHidden();
   await preferences(page,'Your profile');await expect(page.getByLabel('Display name',{exact:true})).toBeVisible();
   await page.getByLabel('Display name',{exact:true}).fill('Profile during copy');await page.getByRole('button',{name:'Save profile',exact:true}).click();await expect(page.locator('#notice')).toContainText('Profile saved.');
   await expect(page.locator('#notice [role=alert]')).toHaveCount(0);await page.locator('#notice .notice-message').hover();await page.waitForTimeout(9000);await expect(page.locator('#notice .notice-message')).toHaveText('Profile saved.');await page.mouse.move(1,1);await expect(page.locator('#notice')).toBeHidden({timeout:15000});
   // App settings save independently of the busy workspace writer.
   await preferences(page,'App appearance');const interfaceSave=page.waitForResponse(response=>response.url().endsWith('/api/interface')&&response.request().method()==='POST');
   await page.getByRole('region',{name:'App theme',exact:true}).getByRole('button',{name:/^Studio/}).click();await page.getByRole('button',{name:'Save app settings',exact:true}).click();expect((await interfaceSave).status()).toBe(200);
   await preferences(page,'Your profile');await expect(page.getByLabel('Display name',{exact:true})).toHaveValue('Profile during copy');
   await preferences(page,'Modules');await expect(page.locator('#notice.error')).toBeHidden();
   await navigate(page,'Help');await expect(page.getByRole('heading',{level:1,name:'Help',exact:true})).toBeVisible();await expect(page.locator('#notice.error')).toBeHidden();
   // The website files editor refuses its session while the workspace writer copies,
   // offers Retry and a way back, and leaves no activity of its own.
   await page.getByRole('button',{name:'Menu',exact:true}).waitFor({state:'visible'});const websiteEditor=page.locator('#main-navigation').getByRole('button',{name:'Website editor',exact:true});
   if(!await websiteEditor.isVisible())await page.getByRole('button',{name:'Menu',exact:true}).click();await websiteEditor.click();
   const files=page.locator('[data-website-files-app]');await expect(files.getByRole('alert')).toHaveText('Another operation is currently using this writer.');await expect(files.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
   const activity=await page.evaluate(async()=>(await(await fetch('/api/activity')).json()).operations);
   expect(activity.map(entry=>entry.kind)).toEqual(['/api/storage/copy']);
   await page.getByRole('button',{name:'Back',exact:true}).click();await expect(files).toHaveCount(0);
  }
  // A workspace copy shows its progress on the Workspaces page; a record save on the page it started from.
  if(kind==='copy')await workspaceCommands(page);else await preferences(page,'General');
  const panel=page.locator('#app-activity-panel'),owned=page.locator('#main [data-owned-activity]');
  await expect(panel).toBeHidden();await expect(owned.locator('[data-status]')).toHaveText('Running');
  await expect(owned.locator('.operation-progress')).toBeVisible();await expect(owned).not.toContainText('Stored objects');
  await page.reload();await expect(owned.locator('[data-status]')).toHaveText('Running');
  await preferences(page,kind==='copy'?'General':'Storage & access');
  await expect(page.locator('#main [data-owned-activity] .operation-progress')).toHaveCount(0);
  await page.locator('.app-activity [data-toggle]').click();await expect(panel.locator('[data-status]')).toHaveText('Running');
  // The panel shows how far the task is itself, and offers the page it belongs to, which is not the one open.
  await expect(panel.locator('.operation-progress')).toBeVisible();
  expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await panel.getByRole('link',{name:'Go to its page'}).click();await expect(panel).toBeHidden();
  await expect(owned.locator('.operation-progress')).toBeVisible();
  await page.setViewportSize({width:800,height:600});
  expect(await owned.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const unauthorized=await fetch(app.origin+'/api/activity');expect(unauthorized.status).toBe(401);
  await page.locator('.app-activity [data-toggle]').click();
  release();await expect(panel.locator('[data-status]')).toHaveText(kind==='failed-record'?'Failed':'Completed',{timeout:45000});
  if(kind==='failed-record')await expect(panel.locator('[data-error]')).toBeVisible();
  await expect(owned.locator('article')).toHaveCount(kind==='failed-record'?1:0);
  await expect(page.locator('#main')).not.toContainText('Workspace operation in progress');
  if(kind==='record')expect((await new RecordWriting(f.book.storage).read({workspaceId:f.book.workspaceId,recordId:f.records[0].id,sectionId:null})).value.body).toBe('Saved while navigating.');
  await expect(page.locator('#notice.error')).toBeHidden();
  if(!await panel.isVisible())await page.locator('.app-activity [data-toggle]').click();
  await panel.getByRole('button',{name:'Clear finished activity'}).click();await expect(panel).toContainText('No operations to show.');
  await expect.poll(()=>page.evaluate(async()=>{
   const response=await fetch('/api/access/lock',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   return {status:response.status,body:await response.json()};
  })).toEqual({status:200,body:{ok:true}});
  expect(await page.evaluate(async()=>(await fetch('/api/activity')).status)).toBe(401);
  await expect(page.locator('.app-activity')).toBeHidden();
  expect(errors).toEqual([]);
 }finally{release();ResearchCatalogue.prototype.verifyRecordHistory=verify;RecordWriting.prototype.save=save;await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('queued and cancelled saves stay compact and never count as running work',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-activity-queue-')),f=await labBookWorkspace(directory),destination=path.join(directory,'copied');
 const app=await startServer({root:f.root,port:0,headless:true,deviceStore:f.deviceStore});
 let release,entered;const gate=new Promise(resolve=>release=resolve),ready=new Promise(resolve=>entered=resolve),verify=ResearchCatalogue.prototype.verifyRecordHistory;
 ResearchCatalogue.prototype.verifyRecordHistory=async function(...args){entered();await gate;return verify.apply(this,args);};
 try{
  await page.goto(app.url);await preferences(page,'General');
  const read=await new RecordWriting(f.book.storage).read({workspaceId:f.book.workspaceId,recordId:f.records[0].id,sectionId:null});
  await page.evaluate(async({destination,read,prefix})=>{
   // The application's own requests carry the session credential, as api() sends them.
   const {sessionHeaders}=await import('/session-store.js'),storage=await(await fetch('/api/storage')).json(),headers=await sessionHeaders({'Content-Type':'application/json','X-Observanda-Workspace':storage.contextId,'X-Observanda-View':location.hash,'X-Observanda-Wait':'1'});
   window.queuedSave=new AbortController();window.copyResponse=fetch('/api/storage/copy',{method:'POST',headers,body:JSON.stringify({path:destination,confirmed:true})});
   window.queueSave=()=>{window.saveResponse=fetch(prefix+'/research/records/writing/save',{method:'POST',headers,signal:window.queuedSave.signal,body:JSON.stringify({workspaceId:read.workspaceId,recordId:read.recordId,sectionId:null,expectedRevision:read.revision,value:{body:'Not admitted'}})}).catch(error=>error.name);};
  },{destination,read,prefix:'/api/projects/'+f.project.id+'/lab-books/'+f.book.id});
  await ready;await page.evaluate(()=>window.queueSave());
  await expect(page.locator('.app-activity [data-toggle]')).toHaveText('Activity (1 running, 1 queued)');
  const owned=page.locator('#main [data-owned-activity]');await expect(owned).toContainText('Waiting for: Copying workspace');await expect(owned.locator('progress')).toHaveCount(0);
  await page.locator('.app-activity [data-toggle]').click();const panel=page.locator('#app-activity-panel');
  await expect(panel.locator('article').first().locator('[data-title]')).toHaveText('Copying workspace');
  // The running copy shows its progress in the panel; the queued save says what it waits for and shows no progress.
  await expect(panel.locator('article').first().locator('.operation-progress')).toBeVisible();
  await expect(panel.locator('article').last().locator('[data-waiting]')).toHaveText('Waiting for: Copying workspace');
  await expect(panel.locator('article').last().locator('progress')).toHaveCount(0);await expect(panel).not.toContainText('No progress reported');
  await page.evaluate(()=>window.queuedSave.abort());await expect(panel.locator('article').last().locator('[data-status]')).toHaveText('Cancelled');
  await expect(panel.locator('article').last().locator('[data-error]')).toBeHidden();await expect(page.locator('.app-activity [data-toggle]')).toHaveText('Activity (1 running)');
  release();await expect(panel.locator('article').filter({has:page.locator('[data-title]',{hasText:'Copying workspace'})}).locator('[data-status]')).toHaveText('Completed',{timeout:45000});
 }finally{release();ResearchCatalogue.prototype.verifyRecordHistory=verify;await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
