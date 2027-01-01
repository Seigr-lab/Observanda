import {sessionRequest} from './session-fixture.js';
import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {encryptedFixture} from './encrypted-fixture.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {startServer} from '../../src/server.js';
import {ModuleCatalogue} from '../../src/modules/catalogue.js';
import {defaultDashboard,createPanel} from '../../src/web/dashboard-model.js';
import {readWorkspaceDashboard,writeWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {seedModuleCurrent} from '../module-current-fixture.js';
for(const count of [65,650])test('inventory cards and selected-item choices stay paged with '+count+' items',async({page})=>{
 // Seeding hundreds of large items is fixture setup and gets its own allowance; every
 // step in the app keeps the ten-second limit below.
 test.setTimeout(90000+count*300);page.setDefaultTimeout(10000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-inventory-cards-')),book=createNotebook('A closer look'),f=await encryptedFixture(directory,book),now=new Date().toISOString();
 const entity=(type,data)=>({id:randomUUID(),type,revision:1,createdAt:now,updatedAt:now,data});
 const resources=Array.from({length:count},(_,i)=>entity('resource',{projectId:null,placementId:null,name:'Item '+String(i).padStart(3,'0'),code:'',kind:'material',description:'Private part notes. '.repeat(3000),categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'Bench',unit:'pieces',capacity:1,status:'available',links:[]}));
 const movements=resources.map(r=>entity('movement',{resourceId:r.id,projectId:null,delta:'100.000000000000000001',unit:'pieces',reason:'Opening stock',links:[],reservationId:null}));
 const ledger=Array.from({length:count},(_,i)=>({...entity('movement',{resourceId:resources[0].id,projectId:null,delta:'1',unit:'pieces',reason:'Receipt '+String(i).padStart(3,'0'),links:[],reservationId:null}),createdAt:new Date(Date.parse(now)+i+1).toISOString(),updatedAt:new Date(Date.parse(now)+i+1).toISOString()}));
 const category=entity('category',{name:'Component details',description:'Selected schema',archived:false,fields:[{key:'package',label:'Package',type:'text',unit:'',required:false,choices:[]}]});
 await seedModuleCurrent(f.workspace,book.id,[...resources,...movements,...ledger,category]);
 const settings=defaultDashboard();settings.enabledModules=['resources'];const card=createPanel('resources','inventory-growth');card.moduleId='resources';card.count=5;settings.views[0].panels=[card];await writeWorkspaceDashboard(f.workspace,settings,(await readWorkspaceDashboard(f.workspace)).etag);
 const app=await startServer({root:f.workspace.root,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences')}),selected=ModuleCatalogue.prototype.selected,opened=[],requests=[],errors=[];
 ModuleCatalogue.prototype.selected=async function(head,id){const value=await selected.call(this,head,id);if(value)opened.push(id);return value;};
 page.on('request',r=>requests.push(new URL(r.url()).pathname));page.on('pageerror',e=>errors.push(e.message));const cdp=await page.context().newCDPSession(page);
 try{
  const auth=await sessionRequest(page,'post',app.origin+'/api/session',{data:{token:app.launchToken},headers:{Origin:app.origin}});expect(auth.ok()).toBe(true);await page.goto(app.origin+'/#/workspace');
  const panel=page.locator('[data-desk-card="inventory-growth"]'),inspector=page.locator('.desk-inspector');
  await expect(panel.locator('.desk-item')).toHaveCount(5);await expect(panel).toContainText('Item 000');await expect(panel).toContainText('100.000000000000000001');expect(new Set(opened).size).toBe(5);
  await panel.getByRole('button',{name:'Next items',exact:true}).click();await expect(panel).toContainText('Item 005');await expect(panel).not.toContainText('Item 000');expect(new Set(opened).size).toBe(10);
  await page.getByRole('button',{name:'Settings for Inventory',exact:true}).click();await inspector.getByLabel('Inventory items',{exact:true}).selectOption('selected');
  await expect(inspector.locator('[data-desk-option="resourceIds"]')).toHaveCount(25);
  const before=opened.length,target=resources.at(-1),other=resources[0];
  await inspector.getByRole('searchbox',{name:'Find inventory items',exact:true}).fill(target.data.name);await expect(inspector.locator('[data-desk-option="resourceIds"]')).toHaveCount(1);expect(opened.length).toBe(before);
  await inspector.locator('[data-desk-option="resourceIds"][value="'+book.id+'/'+target.id+'"]').check();await expect(panel).toContainText(target.data.name);
  await inspector.getByRole('searchbox',{name:'Find inventory items',exact:true}).fill(other.data.name);await expect(inspector.locator('[data-desk-option="resourceIds"][value="'+book.id+'/'+other.id+'"]')).toBeVisible();await expect(inspector.locator('[data-desk-option="resourceIds"][value="'+book.id+'/'+target.id+'"]')).toBeChecked();
  await inspector.locator('[data-desk-option="resourceIds"][value="'+book.id+'/'+other.id+'"]').check();await expect(panel.locator('.desk-item')).toHaveCount(2);
  await inspector.getByLabel('Presentation',{exact:true}).selectOption('holdings');await inspector.getByRole('button',{name:'Close card settings',exact:true}).click();await expect(panel.getByRole('table')).toHaveCount(2);await expect(panel).toContainText('100.000000000000000001');
  await expect.poll(async()=>{const saved=(await readWorkspaceDashboard(f.workspace)).settings.views[0].panels[0];return [saved.options?.resourceIds?.length,saved.presentation];}).toEqual([2,'holdings']);
  await page.reload();await expect(panel.getByRole('table')).toHaveCount(2);await page.getByRole('button',{name:'Settings for Inventory',exact:true}).click();await expect(inspector.locator('[data-desk-option="resourceIds"][value="'+book.id+'/'+target.id+'"]')).toBeChecked();await inspector.getByRole('button',{name:'Close card settings',exact:true}).click();
  await page.setViewportSize({width:800,height:600});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  // Narrowing the window lays the card out again; let its reads finish before counting.
  await expect.poll(async()=>{const seen=opened.length;await page.waitForTimeout(400);return opened.length===seen;}).toBe(true);
  const beforeCounts=opened.length;await page.goto(app.origin+'/#/projects');await expect(page.locator('[data-location-tool-count="resources"]')).toHaveText(count+' items');expect(opened.length).toBe(beforeCounts);
  await page.setViewportSize({width:1440,height:1000});await page.goto(app.origin+'/#/modules/resources/resource');const main=page.locator('main'),dialog=page.locator('#dialog');
  // The items are rows of one table, 25 to a page; an item's name opens it.
  const rows=main.getByRole('table',{name:'Inventory items',exact:true}).locator('tbody tr');
  await expect(rows).toHaveCount(25);await main.getByLabel('Search items',{exact:true}).fill('Item 000');await expect(rows).toHaveCount(1);await rows.getByRole('button',{name:'Item 000',exact:true}).click();await expect(main.getByLabel('Item name',{exact:true})).toHaveValue('Item 000');
  const beforeCategory=opened.length;await main.getByRole('button',{name:'Choose category',exact:true}).click();await expect(dialog.locator('.module-item')).toHaveCount(1);expect(opened.length).toBe(beforeCategory);await dialog.getByRole('button',{name:'Select Component details',exact:true}).click();await main.getByLabel('Package',{exact:true}).fill('DIP-8');expect(opened).toContain(category.id);
  await main.getByRole('button',{name:'Save item',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');await main.getByRole('button',{name:'Stock & allocations',exact:true}).click();
  const movementsRegion=main.locator('.module-block').filter({has:page.getByRole('heading',{name:'Stock ledger',exact:true})});await expect(movementsRegion.locator('.module-ledger')).toHaveCount(25);await expect(movementsRegion).toContainText('Receipt '+String(count-1).padStart(3,'0'));await movementsRegion.getByRole('button',{name:'Next ledger items',exact:true}).click();await expect(movementsRegion).toContainText('Receipt '+String(count-26).padStart(3,'0'));await expect(movementsRegion).not.toContainText('Receipt '+String(count-1).padStart(3,'0'));
  await expect(main.locator('.inventory-metrics')).toContainText((100+count)+'.000000000000000001 pieces');await main.getByRole('button',{name:'Receive',exact:true}).click();await main.getByLabel('Quantity (pieces)',{exact:true}).fill('2');await main.getByLabel('Reason / reference',{exact:true}).fill('Latest receipt');await main.getByRole('button',{name:'Record movement',exact:true}).click();await expect(main.locator('.inventory-metrics')).toContainText((102+count)+'.000000000000000001 pieces');
  const heap=(await cdp.send('Runtime.getHeapUsage')).usedSize;expect(heap).toBeLessThan(96*1024*1024);expect(errors).toEqual([]);expect(requests).not.toContain('/api/modules/data');expect(requests).not.toContain('/api/notebook');expect(requests).not.toContain('/api/workspace/read/page');
  console.log(JSON.stringify({items:count,browserHeapMiB:Math.round(heap/1024/1024),openedOriginals:new Set(opened).size}));
 }finally{ModuleCatalogue.prototype.selected=selected;await cdp.detach();await app.close();await clearVault(f.vault);await rm(directory,{recursive:true,force:true});}
});
