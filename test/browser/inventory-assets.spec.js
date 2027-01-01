import {test,expect} from '@playwright/test';
import {workDirectory} from '../../scripts/work-directory.js';
import {mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {createNotebook} from '../../src/model.js';
import {ModuleReader} from '../../src/modules/reader.js';
import {defaultDashboard} from '../../src/web/dashboard-model.js';
import {readWorkspaceDashboard,writeWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {startServer} from '../../src/server.js';

// The workbench's back button names the list it returns to ("Back to Items").
test('individual equipment and software use dedicated inventory forms and placement history',async({page})=>{
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'inventory-assets-')),book=createNotebook('Creative collective'),studio=randomUUID();
 book.projects.push({id:studio,title:'Studio',parentId:null,kind:'Team',description:'',share:false,logoId:null,tools:['resources']});
 const {workspace,deviceStore}=await encryptedFixture(directory,book);
 const settings=defaultDashboard(),preferencesFile=path.join(directory,'preferences.json');settings.enabledModules.push('resources');
 await writeWorkspaceDashboard(workspace,settings,(await readWorkspaceDashboard(workspace)).etag);
 const app=await startServer({root:workspace.root,port:0,preferencesFile,deviceStore}),main=page.locator('#main'),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(app.url);await page.locator('#main-navigation [data-module-nav="resources"]').getByRole('button',{name:'Inventory',exact:true}).click();
  await main.getByRole('button',{name:'New item',exact:true}).click();
  await main.getByLabel('Item name',{exact:true}).fill('Guitar');
  await main.getByLabel('Item kind',{exact:true}).selectOption('equipment');
  await main.getByLabel('Storage place',{exact:true}).fill('Instrument rack');
  await main.getByRole('button',{name:'Save item',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Placement',exact:true})).toBeVisible();
  await main.getByRole('button',{name:'Move item',exact:true}).click();
  await main.getByLabel('To',{exact:true}).selectOption(studio);
  await main.getByLabel('Reason / reference').fill('Studio recording');
  await main.getByRole('button',{name:'Move item',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Placement history',exact:true})).toBeVisible();
  await expect(main.locator('.module-ledger')).toContainText('Studio recording');
  await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  await main.getByRole('button',{name:'New item',exact:true}).click();
  await main.getByLabel('Item name',{exact:true}).fill('Audio software');
  await main.getByLabel('Item kind',{exact:true}).selectOption('software');
  await expect(main.getByLabel('Stock unit',{exact:true})).toHaveValue('licences');
  await main.getByLabel('Opening quantity',{exact:true}).fill('3');
  await main.getByLabel('Initially held at',{exact:true}).selectOption(studio);
  await page.evaluate(()=>window.scrollTo(0,0));
  if(await page.locator('#notice').isVisible())await page.locator('#notice').getByRole('button',{name:'Dismiss'}).click();
  await page.screenshot({path:path.join(directory,'software-entry.png'),fullPage:true});
  await main.getByRole('button',{name:'Save item',exact:true}).click();
  await expect(main.getByRole('table',{name:'Where this stock is held'}).getByRole('row').filter({hasText:'Studio'})).toContainText('3');
  await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  await main.getByLabel('Inventory location').selectOption(studio);
  // The list is one table; each item's name opens it.
  const itemTable=main.getByRole('table',{name:'Inventory items',exact:true});
  await expect(itemTable.getByRole('button',{name:'Guitar',exact:true})).toBeVisible();
  await expect(itemTable.getByRole('button',{name:'Audio software',exact:true})).toBeVisible();
  await expect(itemTable.getByRole('row').filter({has:page.getByRole('button',{name:'Guitar',exact:true})}).locator('[data-column="held"]')).toHaveText('Studio');
  await expect(itemTable.getByRole('row').filter({has:page.getByRole('button',{name:'Audio software',exact:true})}).locator('[data-column="onHand"]')).toHaveText('3 licences');
  await page.evaluate(()=>window.scrollTo(0,0));
  if(await page.locator('#notice').isVisible())await page.locator('#notice').getByRole('button',{name:'Dismiss'}).click();
  await page.screenshot({path:path.join(directory,'studio-items.png'),fullPage:true});
  await page.setViewportSize({width:800,height:600});
  await page.evaluate(()=>window.scrollTo(0,0));
  if(await page.locator('#notice').isVisible())await page.locator('#notice').getByRole('button',{name:'Dismiss'}).click();
  await page.screenshot({path:path.join(directory,'studio-items-mobile.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  // In a narrow window the table keeps to the window: less important columns give way, the name and stock stay.
  expect(await main.locator('.module-table-region').evaluate(node=>node.getBoundingClientRect().right<=innerWidth+1)).toBe(true);
  await expect(itemTable.getByRole('columnheader',{name:'Item',exact:true})).toBeVisible();await expect(itemTable.getByRole('columnheader',{name:'At this location',exact:true})).toBeVisible();
  await expect(itemTable.getByRole('columnheader',{name:'Kind',exact:true})).toBeHidden();
  // Current workspaces are read one item at a time, never as one module document.
  const reader=new ModuleReader(workspace),items=(await reader.list({workspaceId:book.id,type:'resource'})).items.filter(item=>item.title==='Guitar');
  expect(items).toHaveLength(1);const guitar=(await reader.selected({workspaceId:book.id,id:items[0].id})).entity;
  expect(guitar.data.projectId).toBe(null);expect(guitar.data.placementId).toBe(studio);
  expect((await workspace.read()).book.entries).toHaveLength(0);expect(errors).toEqual([]);
 }finally{await app.close();}
});

// An item entered by mistake is deleted from its form, after a confirmation that names it.
test('an inventory item entered by mistake is deleted from its form and leaves the list',async({page})=>{
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'inventory-delete-')),book=createNotebook('Creative collective');
 const {workspace,deviceStore}=await encryptedFixture(directory,book);
 const settings=defaultDashboard(),preferencesFile=path.join(directory,'preferences.json');settings.enabledModules.push('resources');
 await writeWorkspaceDashboard(workspace,settings,(await readWorkspaceDashboard(workspace)).etag);
 const app=await startServer({root:workspace.root,port:0,preferencesFile,deviceStore}),main=page.locator('#main'),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(app.url);await page.locator('#main-navigation [data-module-nav="resources"]').getByRole('button',{name:'Inventory',exact:true}).click();
  for(const name of ['Wrong cable','Patch cable']){
   await main.getByRole('button',{name:'New item',exact:true}).click();
   await main.getByLabel('Item name',{exact:true}).fill(name);
   await main.getByLabel('Item kind',{exact:true}).selectOption('software');
   await main.getByLabel('Opening quantity',{exact:true}).fill('4');
   await main.getByRole('button',{name:'Save item',exact:true}).click();
   await expect(main.getByRole('table',{name:'Where this stock is held'})).toBeVisible();
   if(name==='Patch cable')break;
   await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  }
  await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  await main.getByRole('table',{name:'Inventory items',exact:true}).getByRole('button',{name:'Wrong cable',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Wrong cable',exact:true})).toBeVisible();
  await main.getByRole('button',{name:'Details',exact:true}).click();
  // A new item has nothing to delete; a saved one offers Delete beside saving, named for the item.
  const remove=main.getByRole('button',{name:'Delete Wrong cable',exact:true});
  await remove.focus();await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog',{name:'Delete Wrong cable? This can\'t be undone. Its own stock history is deleted with it.'});
  await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:'Cancel',exact:true})).toBeFocused();
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(dialog).toHaveCount(0);await expect(remove).toBeFocused();
  await remove.click();await page.getByRole('dialog').getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.locator('#notice')).toContainText('Wrong cable deleted.');
  const rows=main.getByRole('table',{name:'Inventory items',exact:true}).locator('tbody tr');
  await expect(rows).toHaveCount(1);await expect(rows).toContainText('Patch cable');
  const reader=new ModuleReader(workspace),items=(await reader.list({workspaceId:book.id,type:'resource'})).items;
  expect(items.map(item=>item.title)).toEqual(['Patch cable']);
  expect((await reader.list({workspaceId:book.id,type:'movement'})).items.map(item=>item.title)).toEqual(['Opening stock']);
  expect(errors).toEqual([]);
 }finally{await app.close();}
});

// Items entered in the wrong place are chosen in the list, or from one item's
// form, and moved wholly to the right place with what they carry.
test('inventory items are moved to the right place from the list and from an item\u2019s form',async({page})=>{
 // A workspace with its own database and registered projects takes longer to set up than the plain fixture.
 test.setTimeout(180000);
 // Projects are created the way the app creates them, each listed in the workspace's project registry.
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'inventory-move-')),f=await labBookWorkspace(directory,{workspaceTitle:'Creative collective',records:()=>[]}),{workspace,deviceStore}=f,book=f.metadata;
 const studio=(await f.addProject('Studio',{tools:['resources']})).id;
 const settings=defaultDashboard(),preferencesFile=path.join(directory,'preferences.json');settings.enabledModules.push('resources');
 await writeWorkspaceDashboard(workspace,settings,(await readWorkspaceDashboard(workspace)).etag);
 const app=await startServer({root:f.root,port:0,preferencesFile,deviceStore}),main=page.locator('#main'),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const reader=new ModuleReader(workspace),saved=async name=>{const [found]=(await reader.list({workspaceId:book.id,type:'resource'})).items.filter(item=>item.title===name);return (await reader.selected({workspaceId:book.id,id:found.id})).entity;};
 const transfers=async()=>(await reader.list({workspaceId:book.id,type:'stock-transfer'})).items.length;
 try{
  await page.goto(app.url);await page.locator('#main-navigation [data-module-nav="resources"]').getByRole('button',{name:'Inventory',exact:true}).click();
  for(const [name,quantity] of [['Patch cable','4'],['Wrong cable','2']]){
   await main.getByRole('button',{name:'New item',exact:true}).click();
   await main.getByLabel('Item name',{exact:true}).fill(name);
   await main.getByLabel('Item kind',{exact:true}).selectOption('software');
   await main.getByLabel('Opening quantity',{exact:true}).fill(quantity);
   await main.getByRole('button',{name:'Save item',exact:true}).click();
   await expect(main.getByRole('table',{name:'Where this stock is held'})).toBeVisible();
   await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  }
  // Nothing chosen: nothing to move.
  const moveSelected=main.locator('[data-inventory-move-bar]').getByRole('button',{name:'Move selected items',exact:true});
  await expect(moveSelected).toBeDisabled();
  await main.getByRole('checkbox',{name:'Select Patch cable',exact:true}).check();
  await main.getByRole('checkbox',{name:'Select Wrong cable',exact:true}).check();
  await expect(main.locator('[data-inventory-selection]')).toHaveText('2 items selected');
  await main.getByRole('button',{name:'Move 2 selected items',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Move 2 items',exact:true});
  await expect(dialog).toBeVisible();await expect(dialog.getByLabel('Move to inventory',{exact:true})).toBeFocused();
  await expect(dialog).toContainText('The items stay in this inventory.');
  const place=dialog.getByLabel('Place',{exact:true});await expect(place).toBeEnabled();
  await place.selectOption(studio);
  await dialog.getByRole('button',{name:'Move',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#notice')).toContainText('2 items moved to Studio.');
  for(const name of ['Patch cable','Wrong cable'])expect((await saved(name)).data.projectId).toBe(studio);
  // Each item keeps its opening stock and gains one transfer: the history stays, the stock follows.
  expect(await transfers()).toBe(2);
  await expect(main.getByRole('checkbox',{name:'Select Patch cable',exact:true})).not.toBeChecked();
  await expect(moveSelected).toBeDisabled();
  // From the item's form, back to central stock.
  await main.getByRole('table',{name:'Inventory items',exact:true}).getByRole('button',{name:'Wrong cable',exact:true}).click();
  // Moving sits with the item's stock, beside transfers and receipts.
  await main.getByRole('button',{name:'Stock & allocations',exact:true}).click();
  await main.getByRole('button',{name:'Move Wrong cable to another place or inventory',exact:true}).click();
  const single=page.getByRole('dialog',{name:'Move 1 item',exact:true});
  await expect(single).toContainText('Wrong cable');
  await single.getByLabel('Place',{exact:true}).selectOption('central');
  await single.getByLabel('Reason',{exact:true}).fill('Back to the shared shelf');
  await single.getByRole('button',{name:'Move',exact:true}).click();
  await expect(page.locator('#notice')).toContainText(/1 item moved to Central stock of [^.]+\./);
  expect((await saved('Wrong cable')).data.projectId).toBe(null);expect((await saved('Patch cable')).data.projectId).toBe(studio);expect(await transfers()).toBe(3);
  await expect(main.getByRole('table',{name:'Where this stock is held'})).not.toContainText('Studio');
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();}
});
