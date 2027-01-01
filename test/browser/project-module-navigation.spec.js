import {test,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,projectContent} from '../lab-book-fixture.js';
import {clearVault} from '../../src/encryption.js';
import {testServer} from '../device-fixture.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {initializeProjectLocation} from '../../src/project-storage.js';
import {ProjectRegistry} from '../../src/project-registry.js';
import {createWorkspaceAccess,takeCreatedVault} from '../../src/access.js';
import {ProjectModuleCommands} from '../../src/project-module-commands.js';
import {ProjectModuleReader} from '../../src/project-module-reader.js';
import {defaultDashboard} from '../../src/web/dashboard-model.js';
import {writeWorkspaceDashboard,readWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {assetPlacement} from '../../src/web/modules/inventory-model.js';

// The inventory is one for the whole workspace: a project's Inventory opens it at that project. Planning keeps the project's own database.
test('project sidebar inventory opens the workspace inventory at the project while planning keeps the project database',async({page})=>{
 test.setTimeout(120000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-project-module-navigation-'));
 const runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime),vaults=[],errors=[],requests=[];
 let app,f;
 try{
  f=await labBookWorkspace(directory,{database:false});
  const settings=defaultDashboard();settings.views[0].panels=[];settings.enabledModules=['resources','planning'];await writeWorkspaceDashboard(f.workspace,settings,(await readWorkspaceDashboard(f.workspace)).etag);
  const book=projectContent('Project instruments');book.projects[0].tools=['resources','planning'];
  const projectId=book.projects[0].id,access=await createWorkspaceAccess('','',f.deviceStore),vault=takeCreatedVault(access);vaults.push(vault);
  const storage=await initializeProjectLocation(path.join(f.workspace.root,book.title),projectId,book,access,vault),commands=new ProjectModuleCommands(storage,book.id);await commands.initialize();
  const registry=new ProjectRegistry(f.workspace,f.metadata.id);await registry.attach(storage,{expected:(await registry.read()).revision});
  const options={root:f.root,deviceStore:f.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')};app=await testServer(options);
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.endsWith('/modules/command'))requests.push({path:new URL(r.url()).pathname,data:r.postDataJSON()});});
  const main=page.locator('main'),nav=page.locator('#workspace-navigation'),projectTool=id=>nav.locator('details[data-project-id="'+projectId+'"] > [data-module-id="'+id+'"]');
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+projectId+'/projects/'+projectId);
  await expect(projectTool('resources')).toBeVisible();await projectTool('resources').click();
  await expect(page).toHaveURL(new RegExp('#/modules/resources/scope/'+projectId+'/resource'));expect(page.url()).not.toContain('/owners/');
  await expect(main.getByLabel('Inventory location')).toHaveValue(projectId);
  // A project of a workspace whose inventory is still empty keeps the inventory's first-item guidance.
  await expect(main.locator('[data-module-items-status]')).toHaveText('Add owned equipment, materials, instruments or software. Receive stock centrally and allocate it to projects.');
  await main.getByRole('button',{name:'New item',exact:true}).click();await main.getByLabel('Item name',{exact:true}).fill('Bench instrument');await main.getByRole('button',{name:'Save item',exact:true}).click();await expect(main.getByRole('heading',{name:'Placement',exact:true})).toBeVisible();await main.getByRole('button',{name:'Details',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  // The item is the workspace's, placed at the project; the project's own inventory stays empty.
  const reader=new ProjectModuleReader(storage,book.id),rootReader=new ProjectModuleReader(f.workspace,f.metadata.id),list=await rootReader.list({workspaceId:f.metadata.id,type:'resource'}),item=list.items[0];
  expect(list.total).toBe(1);expect(item.title).toBe('Bench instrument');expect((await reader.list({workspaceId:book.id,type:'resource'})).total).toBe(0);
  expect(assetPlacement((await rootReader.selected({workspaceId:f.metadata.id,id:item.id})).entity)).toBe(projectId);
  await main.getByRole('button',{name:'Details',exact:true}).click();await main.getByLabel('Item name',{exact:true}).fill('Calibrated bench instrument');await main.getByRole('button',{name:'Save item',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  await page.goto(app.origin+'/#/owners/'+projectId+'/projects/'+projectId);await projectTool('planning').click();await expect(page).toHaveURL(new RegExp('/owners/'+projectId+'/modules/planning/'));await expect(main.locator('[data-calendar-view]')).toBeVisible();
  await main.locator('[data-command="list"][data-type="task"]').click();await main.getByRole('button',{name:'New task',exact:true}).click();await main.getByLabel('Task title',{exact:true}).fill('Inspect the instrument');await main.getByRole('button',{name:'Save task',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  expect((await reader.list({workspaceId:book.id,type:'task'})).items.map(item=>item.title)).toEqual(['Inspect the instrument']);expect((await rootReader.list({workspaceId:f.metadata.id,type:'task'})).total).toBe(0);
  // The sidebar's Inventory, opened inside the project, also opens the workspace inventory at the project.
  await nav.locator('[data-module-nav="resources"] [data-module-id="resources"]').click();await expect(page).toHaveURL(new RegExp('#/modules/resources/scope/'+projectId+'/resource'));await expect(main.getByLabel('Inventory location')).toHaveValue(projectId);await expect(main.getByRole('table',{name:'Inventory items',exact:true}).getByRole('button',{name:'Calibrated bench instrument',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'Projects',exact:true}).click();await main.locator('.location-tools [data-module-id="resources"]').click();await expect(page).toHaveURL(/#\/modules\/resources\/scope\/workspace\/resource/);await expect(main.getByRole('table',{name:'Inventory items',exact:true}).getByRole('button',{name:'Calibrated bench instrument',exact:true})).toBeVisible();
  expect(requests.map(request=>[request.path,request.data.workspaceId])).toEqual([['/api/modules/command',f.metadata.id],['/api/modules/command',f.metadata.id],['/api/projects/'+projectId+'/modules/command',book.id]]);
  await page.goto('about:blank');await app.close();app=await testServer(options);
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+projectId+'/projects/'+projectId);await expect(projectTool('resources')).toBeVisible();await projectTool('resources').click();await main.getByRole('table',{name:'Inventory items',exact:true}).getByRole('button',{name:'Calibrated bench instrument',exact:true}).click();
  await expect(main.getByLabel('Item name',{exact:true})).toHaveValue('Calibrated bench instrument');await main.getByRole('button',{name:'History',exact:true}).click();await main.locator('[data-command="history-open"][data-revision="1"]').click();await expect(main.locator('.module-history')).toContainText('Bench instrument');
  expect((await rootReader.selected({workspaceId:f.metadata.id,id:item.id})).entity.data.name).toBe('Calibrated bench instrument');expect((await reader.list({workspaceId:book.id,type:'resource'})).total).toBe(0);expect(errors).toEqual([]);
  await page.screenshot({path:test.info().outputPath('project-inventory-history.png'),fullPage:true});
 }finally{
  await page.close();await app?.close();await runtime.close();detach();await Promise.all(vaults.map(clearVault));await f?.close();
  assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-project-module-navigation-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 }
});
