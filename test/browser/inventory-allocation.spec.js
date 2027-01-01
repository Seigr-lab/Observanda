import {test,expect} from '@playwright/test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {workspaceModules} from '../../src/modules/index.js';
import {defaultDashboard} from '../../src/web/dashboard-model.js';
import {dashboardSnapshot} from '../../src/preferences.js';
import {writeWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {startServer} from '../../src/server.js';
import {balance} from '../../src/web/modules/quantities.js';
import {inventoryQuantity} from '../../src/web/modules/inventory-model.js';

const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','..','.local','probes','work');
// One inventory holds the stock of every project in the workspace. The projects and the lab book
// are created the way the app creates them, each in its own storage, listed in the project registry.
test('workspace inventory owns stock, allocates it to the workspace\'s projects and keeps one live total',async({page})=>{
 test.setTimeout(180000);
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'inventory-allocations-')),f=await labBookWorkspace(directory,{records:()=>[]}),{workspace,deviceStore}=f,root=f.root,book=f.metadata;
 const a=await f.addProject('Music studio',{tools:['resources']}),b=await f.addProject('Field work',{tools:['resources']}),labBook=await f.addLabBook(a,'Session notes');
 const store=workspaceModules(workspace);
 const settings=defaultDashboard(),preferencesFile=path.join(directory,'preferences.json');settings.enabledModules.push('resources');
 await writeWorkspaceDashboard(workspace,settings,dashboardSnapshot(defaultDashboard()).etag);
 const app=await startServer({root,port:0,preferencesFile,deviceStore}),main=page.locator('#main'),nav=page.locator('#main-navigation'),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const rootInventory=()=>nav.locator('[data-module-nav="resources"]').getByRole('button',{name:'Inventory',exact:true});
 const table=()=>main.getByRole('table',{name:'Where this stock is held'});
 // The item list is one table; each item's row shows its stock, and its name opens it.
 const itemRow=name=>main.getByRole('table',{name:'Inventory items',exact:true}).getByRole('row').filter({has:page.getByRole('button',{name,exact:true})});
 const cell=(name,column)=>itemRow(name).locator('[data-column="'+column+'"]');
 const transfer=async(to,quantity)=>{
  await main.getByRole('button',{name:'Transfer stock',exact:true}).click();
  await main.getByLabel('From',{exact:true}).selectOption('workspace');
  await main.getByLabel('To',{exact:true}).selectOption(to);
  await main.getByLabel('Quantity (apples)',{exact:true}).fill(quantity);
  await main.getByLabel('Reason / reference').fill('Allocate to wing');
  await main.locator('form').getByRole('button',{name:'Transfer stock',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Stock ledger',exact:true})).toBeVisible();
 };
 try{
  await page.goto(app.url);await rootInventory().click();
  // A workspace is named after its folder.
  await expect(main.getByRole('heading',{name:path.basename(root)+' inventory',exact:true})).toBeVisible();
  await main.getByRole('button',{name:'New item',exact:true}).click();
  await expect(main.getByLabel('Owned by',{exact:true})).toHaveValue('');
  await main.getByLabel('Item name',{exact:true}).fill('Apples');
  await main.getByLabel('Item kind',{exact:true}).selectOption('material');
  await main.getByLabel('Stock unit',{exact:true}).fill('apples');
  await main.getByLabel('Opening quantity',{exact:true}).fill('100');
  await main.getByRole('button',{name:'Save item',exact:true}).click();
  await expect(table().getByRole('row').filter({hasText:'Central stock'})).toContainText('100');
  await expect(main.locator('.inventory-metrics')).toContainText('100 apples');
  expect((await store.current()).entities.filter(e=>e.type==='resource')).toHaveLength(1);
  await rootInventory().click();
  await expect(cell('Apples','onHand')).toHaveText('100 apples');await expect(cell('Apples','held')).toContainText('Central stock');
  await expect(table()).toHaveCount(0);
  await main.getByLabel('Inventory location').selectOption(a.id);
  await expect(main.getByRole('heading',{name:path.basename(root)+' inventory',exact:true})).toBeVisible();await expect(main.getByLabel('Inventory location')).toHaveValue(a.id);
  await expect(main.locator('[data-module-items-status]')).toContainText('Nothing is held at');await expect(itemRow('Apples')).toHaveCount(0);
  await main.getByLabel('Inventory location').selectOption(b.id);
  await expect(main.locator('[data-module-items-status]')).toContainText('Nothing is held at');await expect(itemRow('Apples')).toHaveCount(0);
  await rootInventory().click();
  await itemRow('Apples').getByRole('button',{name:'Apples',exact:true}).click();
  await main.getByRole('button',{name:'Stock & allocations',exact:true}).click();
  await transfer(a.id,'40');await transfer(b.id,'35');
  await expect(table().getByRole('row').filter({hasText:'Central stock'})).toContainText('25');
  await expect(table().getByRole('row').filter({hasText:'Music studio'})).toContainText('40');
  await expect(table().getByRole('row').filter({hasText:'Field work'})).toContainText('35');
  await expect(main.locator('.inventory-metrics')).toContainText('100 apples');
  await main.getByRole('button',{name:'Transfer stock',exact:true}).click();
  await main.getByLabel('To',{exact:true}).selectOption(a.id);await main.getByLabel('Quantity (apples)',{exact:true}).fill('20');
  await main.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(table().getByRole('row').filter({hasText:'Central stock'})).toContainText('25');
  await main.getByRole('button',{name:'Transfer stock',exact:true}).click();
  await main.getByLabel('To',{exact:true}).selectOption(a.id);await main.getByLabel('Quantity (apples)',{exact:true}).fill('10');
  await main.getByLabel('Reason / reference').fill('Draft allocation');
  const before=(await store.current()).entities.find(e=>e.type==='resource');
  await store.execute({workspaceId:book.id,commandId:randomUUID(),action:'resource.save',payload:{id:before.id,expectedRevision:before.revision,data:{...before.data,description:'Checked by a second editor'}}});
  await main.locator('form').getByRole('button',{name:'Transfer stock',exact:true}).click();
  await expect(main.getByRole('alert')).toContainText('Nothing was transferred or consumed');
  await expect(main.getByLabel('Quantity (apples)',{exact:true})).toHaveValue('10');
  await main.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(table().getByRole('row').filter({hasText:'Central stock'})).toContainText('25');
  await page.evaluate(()=>window.scrollTo(0,0));
  if(await page.locator('#notice').isVisible())await page.locator('#notice').getByRole('button',{name:'Dismiss'}).click();
  await page.setViewportSize({width:800,height:600});
  await page.evaluate(()=>window.scrollTo(0,0));
  if(await page.locator('#notice').isVisible())await page.locator('#notice').getByRole('button',{name:'Dismiss'}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.setViewportSize({width:1440,height:1000});
  await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  await main.getByLabel('Inventory location').selectOption(a.id);
  // The inventory stays the workspace's; the chosen location shows its own stock.
  await expect(main.getByRole('heading',{name:path.basename(root)+' inventory',exact:true})).toBeVisible();
  await expect(main.getByLabel('Inventory location')).toHaveValue(a.id);
  // At a chosen location the row shows the stock there and across all locations.
  await expect(main.getByRole('columnheader',{name:'At this location',exact:true})).toBeVisible();await expect(cell('Apples','onHand')).toHaveText('40 apples');await expect(cell('Apples','reserved')).toHaveText('100 apples');
  expect(await nav.locator('[aria-current="page"]').count()).toBeLessThanOrEqual(1);
  await itemRow('Apples').getByRole('button',{name:'Apples',exact:true}).click();
  await main.getByRole('button',{name:'Stock & allocations',exact:true}).click();
  await main.getByRole('button',{name:'Consume',exact:true}).click();
  await expect(main.getByLabel('Stock location',{exact:true})).toHaveValue(a.id);
  await main.getByLabel('Quantity (apples)',{exact:true}).fill('5');await main.getByLabel('Reason / reference').fill('Used at studio');
  await main.getByRole('button',{name:'Record movement',exact:true}).click();
  await expect(main.locator('.inventory-metrics')).toContainText('35 apples');await expect(main.locator('.inventory-metrics')).toContainText('95 apples');
  await page.evaluate(()=>window.scrollTo(0,0));
  if(await page.locator('#notice').isVisible())await page.locator('#notice').getByRole('button',{name:'Dismiss'}).click();
  await rootInventory().click();await expect(main.getByRole('heading',{name:path.basename(root)+' inventory',exact:true})).toBeVisible();await page.reload();
  await expect(cell('Apples','onHand')).toHaveText('95 apples');
  const entities=(await store.current()).entities,item=entities.find(e=>e.type==='resource'),saved=(await workspace.read()).book;
  expect(item.data.projectId).toBe(null);expect(balance(entities,item.id).physical).toBe('95');
  expect(inventoryQuantity(saved,entities,item.id,a.id).physical).toBe('35');
  expect(inventoryQuantity(saved,entities,item.id,b.id).physical).toBe('35');
  expect(entities.filter(e=>e.type==='resource')).toHaveLength(1);
  expect(saved.notebooks).toHaveLength(0);expect(saved.entries).toHaveLength(0);
  // A pinned Inventory opened inside a lab book opens the workspace inventory at the lab book's project.
  await nav.getByRole('button',{name:'Tools',exact:true}).click();
  await main.locator('[data-tool-card="resources"]').getByRole('button',{name:'Pin tool',exact:true}).click();
  const pinned=nav.locator('[data-action="tool-launch"][data-module-id="resources"]');await expect(pinned).toBeVisible();
  const openLabBook=async()=>{
   await page.evaluate(({project,id})=>{location.hash='#/owners/'+project+'/books/'+id+'/notebooks/'+id;},{project:a.id,id:labBook.id});
   await expect(page).toHaveURL(new RegExp('/books/'+labBook.id+'/'));await expect(main.locator('[data-project-trail="'+a.id+'"] [aria-current="page"]')).toHaveText('Session notes');
  };
  const atLabBookProject=async()=>{
   await expect(main.getByRole('heading',{name:path.basename(root)+' inventory',exact:true})).toBeVisible();
   await expect(main.getByLabel('Inventory location')).toHaveValue(a.id);
   await expect(itemRow('Apples')).toBeVisible();
   await expect(cell('Apples','onHand')).toHaveText('35 apples');
   expect(page.url()).not.toContain('/owners/');
  };
  await openLabBook();await pinned.click();await atLabBookProject();
  // Back returns to the lab book.
  await page.goBack();await expect(page).toHaveURL(new RegExp('/books/'+labBook.id+'/'));
  // The Tools page opens the same inventory.
  await openLabBook();await nav.getByRole('button',{name:'Tools',exact:true}).click();
  await main.locator('[data-tool-card="resources"]').getByRole('button',{name:'Open',exact:true}).click();await atLabBookProject();
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
