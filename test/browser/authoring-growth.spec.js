import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {authoringGrowthLabBookFixture} from '../authoring-growth-fixture.js';
import {startServer} from '../../src/server.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {ResearchDrafts} from '../../src/research-drafts.js';
import {navigate,preferences} from './preferences-helper.js';

test('large saved workspaces open, edit, recover drafts and change lab-book settings without complete reads',async({page})=>{
 test.setTimeout(360000);
 // Ten projects with two lab books each; one lab book holds the whole workload. The fixture's database
 // provider serves the workspace and the projects created in it.
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-authoring-app-'));let f,app;
 const errors=[],fullReads=[],sizes=[],measured=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.url().includes('/workspace/read/page'))fullReads.push(request.url());});
 page.on('response',response=>{if(response.url().includes('/api/'))measured.push(response.body().then(bytes=>sizes.push(bytes.length),()=>{}));});
 try{
  f=await authoringGrowthLabBookFixture(directory,{copies:10});
  app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  // A step that cannot finish names itself instead of using up the whole test budget.
  page.setDefaultTimeout(60000);
  const complete=ResearchCatalogue.prototype.read;ResearchCatalogue.prototype.read=()=>{throw Error('Unexpected complete document in the current app');};
  try{
   await page.goto(app.url);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
   await page.evaluate(id=>location.hash=id,f.addressOf(f.first.id));
   // The title is edited in its own dialog, which keeps an unsaved edit as a draft.
   const heading=name=>page.getByRole('heading',{level:1,name,exact:true}),titleDialog=page.locator('dialog[open]'),title=titleDialog.getByLabel('Record title',{exact:true});
   await expect(heading(f.first.title)).toBeVisible();await page.getByRole('button',{name:'Edit record title',exact:true}).click();await expect(title).toHaveValue(f.first.title);
   await title.fill('Large workspace recovered draft');await expect(titleDialog.locator('[data-writing-status]')).toHaveText('Draft kept.');
   await titleDialog.getByRole('button',{name:'Keep as draft and close',exact:true}).click();
   await page.reload();await expect(heading(f.first.title)).toBeVisible();
   await page.getByRole('button',{name:'Review drafts',exact:true}).click();
   await page.getByRole('dialog',{name:'Recoverable record drafts',exact:true}).getByRole('button',{name:'Review draft',exact:true}).click();
   await expect(title).toHaveValue('Large workspace recovered draft');
   await titleDialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(titleDialog).toHaveCount(0);await expect(heading('Large workspace recovered draft')).toBeVisible();
   await expect.poll(async()=> (await new ResearchDrafts(f.book.storage).list({workspaceId:f.book.workspaceId})).drafts.length).toBe(0);
   await page.locator('[data-action="new-project"]').first().click();
   await page.getByRole('dialog').getByLabel('Name',{exact:true}).fill('Created from a selected record');
   // A project gets its own encrypted store, which takes longer than an ordinary save.
   await page.getByRole('button',{name:'Create project',exact:true}).click();
   await expect(page.getByRole('heading',{name:'Created from a selected record',exact:true})).toBeVisible({timeout:60000});
   const nav=page.locator('#workspace-navigation'),main=page.locator('main');
   await nav.locator('[data-action=open-project][data-id="'+f.project.id+'"]').click();
   await expect(page.getByRole('heading',{level:1,name:f.project.title,exact:true})).toBeVisible();
   // Settings and deletion use metadata counts, including records not in the
   // current view. Merely opening this dialog must never mislabel it as empty.
   await nav.locator('[data-action=filter-notebook][data-id="'+f.book.id+'"]').click();
   await expect(page.getByRole('heading',{level:1,name:f.book.title,exact:true})).toBeVisible({timeout:15000});
   await main.getByRole('button',{name:'Lab book settings',exact:true}).click();
   await page.getByRole('dialog').getByRole('button',{name:'Delete lab book',exact:true}).click();
   await expect(page.getByRole('dialog')).toContainText('This lab book contains '+f.ids.length+' records.');
   await page.locator('[data-action="lab-book-delete-cancel"]').click();
   await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
   await nav.locator('[data-action=open-project][data-id="'+f.project.id+'"]').click();
   await main.locator('[data-action=edit-project][data-id="'+f.project.id+'"]').click();
   await page.locator('#structure-project-form').getByLabel('Name',{exact:true}).fill('Renamed large study');
   await page.getByRole('button',{name:'Save project',exact:true}).click();
   await expect(page.getByRole('heading',{name:'Renamed large study',exact:true})).toBeVisible();
   await page.evaluate(id=>location.hash=id,f.addressOf(f.first.id));await expect(heading('Large workspace recovered draft')).toBeVisible();
   // Cross from selected-record state into metadata and optional tools using
   // real controls. None may silently rebuild the complete research document.
   await preferences(page,'General');
   await page.getByLabel('Workspace name',{exact:true}).fill('Capacity workspace');
   // Renaming the workspace renames its folder and reopens it, which takes longer for a large workspace.
   await page.getByRole('button',{name:'Save workspace',exact:true}).click();
   await expect(page.locator('[data-workspace-status]')).toHaveText('Saved',{timeout:60000});
   await preferences(page,'Modules');
   await page.getByRole('switch',{name:'Enable Scientific calculator',exact:true}).check();
   await expect(page.locator('#desk-save-state')).toHaveText('');
   await navigate(page,'Scientific calculator');
   await page.getByRole('button',{name:'New calculation',exact:true}).click();
   await page.locator('main').getByLabel('Name',{exact:true}).fill('Large workspace calculation');
   await page.getByLabel('Expression 1',{exact:true}).fill('mean(2, 4, 6)');
   await expect(page.getByLabel('Result 1',{exact:true})).toHaveText('4');
   await page.getByRole('button',{name:'Save calculation',exact:true}).click();
   await expect(page.locator('[data-module-status]')).toHaveText('Saved');
   await page.reload();
   await expect(page.getByLabel('Expression 1',{exact:true})).toHaveValue('mean(2, 4, 6)');
   await page.locator('#main-navigation [data-action="help"]').click();
   await page.getByRole('searchbox',{name:'Search documentation',exact:true}).fill('record');
   await expect(page.locator('main')).toContainText('matching section');
   await preferences(page,'General');await expect(page.getByLabel('Workspace name',{exact:true})).toHaveValue('Capacity workspace');
   await page.evaluate(id=>location.hash=id,f.addressOf(f.first.id));await expect(heading('Large workspace recovered draft')).toBeVisible();
   await Promise.all(measured);expect(sizes.length).toBeGreaterThan(10);
   const heap=await page.evaluate(()=>performance.memory?.usedJSHeapSize??null);
   expect(fullReads).toEqual([]);expect(errors).toEqual([]);expect(Math.max(...sizes)).toBeLessThan(3*1024*1024);if(heap!==null)expect(heap).toBeLessThan(128*1024*1024);
   console.log(JSON.stringify({...f.metrics,browserHeapMiB:heap===null?null:Math.ceil(heap/1024/1024),largestResponseBytes:Math.max(...sizes),completePageRequests:0}));
  }finally{ResearchCatalogue.prototype.read=complete;}
 }finally{await app?.close();await f?.close();await rm(directory,{recursive:true,force:true});}
});
