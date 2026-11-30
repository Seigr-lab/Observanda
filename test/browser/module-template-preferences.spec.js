import {sessionRequest} from './session-fixture.js';
import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {defaultDashboard} from '../../src/web/dashboard-model.js';
import {starterTemplate} from '../../src/web/project-templates.js';
import {readWorkspaceDashboard,writeWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {navigate,preferences} from './preferences-helper.js';

// This journey uses an actual dedicated workspace writer, not a blocked request
// pretending to be a background database operation.
test('module and template switches save independently, retain failed edits, keep navigation usable and leave project tools to project settings',async({page})=>{
 test.setTimeout(180000);page.setDefaultTimeout(12000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-preference-sections-'));
 let app,f,writer;const errors=[];
 try{
  const configuration=starterTemplate('research-development').configuration;configuration.sections[0].label='Custom research question';
  f=await labBookWorkspace(directory,{workspaceTitle:'workspace',configuration});const settings=defaultDashboard();settings.enabledModules=['laboratory-research-development','publishing'];settings.views[0].panels=[];
  await writeWorkspaceDashboard(f.workspace,settings,(await readWorkspaceDashboard(f.workspace)).etag);
  app=await startServer({root:f.workspace.root,port:0,headless:true,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
  // Template and module switches are dashboard settings: the workspace's own details stay unchanged.
  const workspaceDetails=async()=>(await f.workspace.outline()).metadata,before=await workspaceDetails(),main=page.locator('main');page.on('pageerror',error=>errors.push(error.message));
  await page.goto(app.url);await navigate(page,'Preferences');await preferences(page,'Modules');
  const labels=await main.locator('.desk-modules > .module-preference-branch > .desk-module strong').allTextContents();
  expect(labels).toEqual([...labels].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})));
  await expect(main.getByRole('switch',{name:'Enable Research & development',exact:true})).toHaveCount(0);
  await expect(main.getByRole('button',{name:'Discard pending changes',exact:true})).toBeHidden();
  writer=await f.workspace.openCatalogue();await writer.run('BEGIN');await writer.lock();
  await main.getByRole('switch',{name:'Enable Inventory',exact:true}).check();
  await expect.poll(async()=>(await readWorkspaceDashboard(f.workspace)).settings.enabledModules).toContain('resources');
  await preferences(page,'Templates');await expect(page).toHaveURL(/#\/preferences\/templates$/);
  const templates=main.getByRole('group',{name:'Lab-book templates',exact:true}),research=templates.getByRole('switch',{name:'Enable Research & development',exact:true});
  await expect(research).toBeChecked();await expect(main.getByRole('switch',{name:'Enable Inventory',exact:true})).toHaveCount(0);
  // A switch keeps its full track with the knob inside it, whatever stylesheet a view's checkboxes use.
  const track=await research.boundingBox();expect([track.width,track.height]).toEqual([42,24]);
  const knob=await research.evaluate(element=>{const style=getComputedStyle(element,'::before');return [parseFloat(style.left),parseFloat(style.width)];});expect(knob[0]+knob[1]).toBeLessThanOrEqual(42);
  const templateLabels=await templates.locator('.desk-module strong').allTextContents();expect(templateLabels).toEqual([...templateLabels].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})));
  await research.uncheck();await expect.poll(async()=>(await readWorkspaceDashboard(f.workspace)).settings.enabledModules).not.toContain('laboratory-research-development');
  expect(await workspaceDetails()).toEqual(before);
  await research.check();await expect.poll(async()=>(await readWorkspaceDashboard(f.workspace)).settings.enabledModules).toContain('laboratory-research-development');
  await main.locator('[data-module-settings-id="laboratory-research-development"]').click();await expect(main.getByLabel('Record type name',{exact:true})).toHaveValue('Custom research question');
  await main.locator('[data-module-settings-id="laboratory-research-development"]').click();
  // A template no lab book uses yet shows its own record types, all of which a lab book starts with.
  const beekeeping=templates.getByRole('switch',{name:'Enable Beekeeping',exact:true});await beekeeping.check();
  await main.locator('[data-module-settings-id="laboratory-beekeeping"]').click();
  const beeSettings=main.locator('[data-module-settings-slot="laboratory-beekeeping"]');
  await expect(beeSettings).toContainText('No lab book uses this template yet.',{timeout:30000});
  await expect(beeSettings.locator('.profile-record-types strong')).toContainText(['Apiary register','Hive register','Hive inspection']);
  await main.locator('[data-module-settings-id="laboratory-beekeeping"]').click();await beekeeping.uncheck();
  await expect(main.locator('.desk-save-message')).toBeHidden();
  expect((await sessionRequest(page,'get',app.origin+'/api/activity').then(r=>r.json())).operations.filter(item=>item.kind==='/api/dashboard')).toEqual([]);
  await writer.run('ROLLBACK');await writer.close();writer=null;
  await preferences(page,'Modules');
  const fail=async route=>route.request().method()==='POST'?route.fulfill({status:503,json:{code:'IO',message:'Synthetic settings save failure'}}):route.continue();
  await page.context().route('**/api/dashboard/pending',fail);
  await main.getByRole('switch',{name:'Enable Planning',exact:true}).check();await expect(main.locator('#desk-save-state')).toContainText('could not be saved');
  // Inventory has no project selector in Preferences: each project chooses its tools in its own settings.
  await expect(main.locator('[data-module-settings-id="resources"]')).toHaveCount(0);
  await preferences(page,'General');await expect(page.locator('#leave-dialog')).not.toBeVisible();await expect(main.getByLabel('Workspace name',{exact:true})).toBeVisible();
  await preferences(page,'Modules');await expect(main.getByRole('switch',{name:'Enable Planning',exact:true})).toBeChecked();await expect(main.locator('#desk-save-state')).toContainText('could not be saved');
  await preferences(page,'General');await expect(page.locator('#leave-dialog')).not.toBeVisible();await expect(main.getByLabel('Workspace name',{exact:true})).toBeVisible();
  await preferences(page,'Modules');await expect(main.getByRole('switch',{name:'Enable Planning',exact:true})).toBeChecked();await expect(main.locator('#desk-save-state')).toContainText('could not be saved');
  await navigate(page,'Preferences');await preferences(page,'Modules');await expect(main.locator('#desk-save-state')).toContainText('could not be saved');
  await page.context().unroute('**/api/dashboard/pending',fail);await main.getByRole('button',{name:'Retry',exact:true}).click();
  await expect.poll(async()=>(await readWorkspaceDashboard(f.workspace)).settings.enabledModules).toContain('planning');
  await expect(main.locator('.desk-save-message')).toBeHidden();
  const nav=page.locator('#workspace-navigation'),projectId=f.project.id,projectForm=page.locator('#structure-project-form');
  await nav.locator('[data-action=open-project][data-id="'+projectId+'"]').click();await main.locator('[data-action=edit-project][data-id="'+projectId+'"]').click();
  await projectForm.getByText('Optional project details and template',{exact:true}).click();await projectForm.getByRole('checkbox',{name:'Inventory',exact:true}).check();
  await projectForm.getByRole('button',{name:'Save project',exact:true}).click();await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(nav.locator('details[data-project-id="'+projectId+'"] > [data-module-id="resources"]')).toBeVisible();
  expect((await f.project.storage.outline()).metadata.projects[0].tools).toEqual(['resources']);
  await navigate(page,'Preferences');await preferences(page,'Templates');await page.reload();await expect(page).toHaveURL(/#\/preferences\/templates$/);await expect(research).toBeChecked();
  await page.screenshot({path:test.info().outputPath('templates-desktop.png')});
  await page.setViewportSize({width:800,height:600});await expect(main.getByLabel('Preferences section',{exact:true})).toHaveValue('templates');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:test.info().outputPath('templates-narrow.png')});
  await preferences(page,'Modules');await expect(main.getByRole('switch',{name:'Enable Planning',exact:true})).toBeChecked();await expect(main.getByRole('switch',{name:'Enable Inventory',exact:true})).toBeChecked();
  expect(await workspaceDetails()).toEqual(before);expect(errors).toEqual([]);
 }finally{if(writer){await writer.run('ROLLBACK');await writer.close();}await app?.close();await f?.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
