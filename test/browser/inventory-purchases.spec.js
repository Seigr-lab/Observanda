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
import {inventoryQuantity} from '../../src/web/modules/inventory-model.js';

const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','..','.local','probes','work');
const item=(name,unit='g')=>({projectId:null,placementId:null,name,code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit,capacity:1,status:'available',links:[]});
// A person records where things were bought and what they cost: a supplier, a purchase with a
// line and a shipping charge, received into a project, then sees the stock and the costs and
// filters the item list by the supplier. The project is created the way the app creates it.
test('a purchase from a supplier is received into a project and its costs show on the item',async({page})=>{
 test.setTimeout(180000);
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'inventory-purchases-')),f=await labBookWorkspace(directory,{records:()=>[]}),{workspace,deviceStore}=f,root=f.root,book=f.metadata;
 const project=await f.addProject('Workshop',{tools:['resources']}),store=workspaceModules(workspace);
 const command=(action,payload)=>store.execute({workspaceId:book.id,commandId:randomUUID(),action,payload});
 const solder=randomUUID(),glue=randomUUID();
 await command('resource.create',{id:solder,data:item('Solder wire'),openingStock:{quantity:'0',projectId:null}});
 await command('resource.create',{id:glue,data:item('Wood glue','ml'),openingStock:{quantity:'250',projectId:null}});
 const settings=defaultDashboard(),preferencesFile=path.join(directory,'preferences.json');settings.enabledModules.push('resources');
 await writeWorkspaceDashboard(workspace,settings,dashboardSnapshot(defaultDashboard()).etag);
 const app=await startServer({root,port:0,preferencesFile,deviceStore}),main=page.locator('#main'),nav=page.locator('#main-navigation'),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const inventory=()=>nav.locator('[data-module-nav="resources"]').getByRole('button',{name:'Inventory',exact:true});
 const tab=name=>main.locator('.module-tabs').getByRole('button',{name,exact:true});
 const subtab=name=>main.locator('.module-subtabs').getByRole('button',{name,exact:true});
 // Every inventory tab is one table; a row is found by the name that opens it.
 const card=name=>main.locator('.module-table tbody tr').filter({has:page.getByRole('button',{name,exact:true})});
 const choose=async(button,title,search,choice)=>{
  await main.getByRole('button',{name:button,exact:true}).click();
  const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:title,exact:true})).toBeVisible();
  await dialog.getByLabel(search,{exact:true}).fill(choice);
  await dialog.getByRole('button',{name:'Select '+choice,exact:true}).click();await expect(dialog).toBeHidden();
 };
 try{
  await page.goto(app.url);await inventory().click();
  // A new item form opens at its top, with its name ready, and the category picker names categories.
  await main.getByRole('button',{name:'New item',exact:true}).click();
  await expect(main.getByLabel('Item name',{exact:true})).toBeFocused();
  expect(await page.evaluate(()=>window.scrollY)).toBe(0);
  await main.getByRole('button',{name:'Choose category',exact:true}).click();
  await expect(page.getByRole('dialog').getByRole('heading',{name:'Choose category',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog').getByLabel('Search categories',{exact:true})).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
  await main.getByRole('button',{name:'Back to Items',exact:true}).click();

  // The supplier.
  await tab('Suppliers').click();
  // An empty list names its own kind, never generic items.
  await expect(main.locator('[data-module-items-status]')).toHaveText('No suppliers yet. Add the shops and vendors you buy from.');
  await expect(main.getByLabel('Search suppliers',{exact:true})).toBeVisible();
  await main.getByRole('button',{name:'New supplier',exact:true}).click();
  await expect(main.getByLabel('Supplier name',{exact:true})).toBeFocused();
  // A text field's outline uses the theme's control border, which keeps 3:1 contrast, not the faint divider colour.
  expect(await main.getByLabel('Supplier name',{exact:true}).evaluate(input=>{const probe=document.createElement('div');probe.style.border='1px solid var(--ui-control-border)';document.body.append(probe);const expected=getComputedStyle(probe).borderTopColor;probe.remove();return getComputedStyle(input).borderTopColor===expected;})).toBe(true);
  await main.getByLabel('Supplier name',{exact:true}).fill('Parts shop');
  await main.getByLabel('Website',{exact:true}).fill('https://parts.example');
  await main.getByLabel('Country',{exact:true}).fill('Norway');
  await main.getByLabel('Default currency',{exact:true}).fill('nok');
  await main.getByLabel('Prices include VAT',{exact:true}).check();
  await main.getByRole('button',{name:'Save supplier',exact:true}).click();
  await expect(page.locator('#notice')).toContainText('Saved.');
  const saved=(await store.current()).entities.find(e=>e.type==='supplier');
  expect([saved.data.name,saved.data.currency,saved.data.pricesIncludeVat]).toEqual(['Parts shop','NOK',true]);

  // A purchase from it, started on the supplier's page: it takes the supplier's currency and VAT setting.
  await subtab('Purchases and items').click();
  await main.getByRole('button',{name:'New purchase',exact:true}).click();
  // The notice of the previous save no longer covers the new form.
  await expect(page.locator('#notice')).toBeHidden();
  await expect(main.getByRole('button',{name:'Choose supplier',exact:true})).toHaveText('Parts shop');
  await expect(main.getByLabel('Currency',{exact:true})).toHaveValue('NOK');
  await expect(main.getByLabel('Prices include VAT',{exact:true})).toBeChecked();
  await main.getByLabel('Order number',{exact:true}).fill('ORD-1042');
  await main.getByLabel('Order date',{exact:true}).fill('2026-12-15');
  await main.getByLabel('VAT rate (%)',{exact:true}).fill('25');
  await main.getByRole('button',{name:'Add line',exact:true}).click();
  await choose('Choose inventory item','Choose inventory item','Search inventory items','Solder wire');
  await main.getByLabel('Supplier part number',{exact:true}).fill('SW-100');
  await main.getByLabel('Quantity',{exact:true}).fill('500');
  await main.getByLabel('Unit price',{exact:true}).fill('0.2');
  await main.getByRole('button',{name:'Add charge',exact:true}).click();
  await expect(main.getByLabel('Kind of charge',{exact:true})).toHaveValue('shipping');
  await main.getByLabel('Amount',{exact:true}).fill('49');
  // The totals follow what is typed: 500 at 0.20 and 49 for shipping.
  const totals=main.locator('[data-purchase-totals]');
  await expect(totals).toContainText('NOK 49.00');await expect(totals).toContainText('NOK 149.00');
  await main.getByRole('button',{name:'Save purchase',exact:true}).click();

  // Receiving: the saved purchase opens on its lines.
  await expect(main.getByRole('heading',{name:'Receive purchase lines',exact:true})).toBeVisible();
  // A saved purchase is named by its order number.
  await expect(main.getByRole('heading',{level:1,name:'ORD-1042',exact:true})).toBeVisible();
  await expect(main.locator('.module-ledger')).toContainText('0 of 500 received');
  await main.locator('.module-ledger').getByRole('button',{name:'Receive',exact:true}).click();
  const receive=main.locator('form[data-operation="purchase-receive"]');
  await expect(receive.getByLabel('Quantity received now',{exact:true})).toHaveValue('500');
  await receive.getByLabel('Quantity received now',{exact:true}).fill('300');
  await receive.getByLabel('Receive into',{exact:true}).selectOption(project.id);
  await expect(receive.getByLabel('Reason',{exact:true})).toHaveValue('Received from purchase ORD-1042');
  await receive.getByRole('button',{name:'Receive',exact:true}).click();
  await expect(main.locator('.module-ledger')).toContainText('300 of 500 received');
  await expect(main.getByText('Partly received',{exact:true})).toBeVisible();
  const entities=(await store.current()).entities,purchase=entities.find(e=>e.type==='purchase'),receipt=entities.find(e=>e.type==='movement'&&e.data.receipt);
  expect([purchase.data.status,purchase.data.lines[0].received,purchase.data.charges[0].amount]).toEqual(['partly-received','300','49']);
  expect([receipt.data.delta,receipt.data.projectId,receipt.data.receipt]).toEqual(['300',project.id,{purchaseId:purchase.id,lineId:purchase.data.lines[0].id}]);
  expect(inventoryQuantity((await workspace.read()).book,entities,solder,project.id).physical).toBe('300');

  // The item list shows what items cost and where they were bought, and filters by supplier.
  await tab('Items').click();
  await expect(main.getByRole('columnheader',{name:'Last price',exact:true})).toBeVisible();
  await expect(card('Solder wire').locator('[data-column="lastPrice"]')).toContainText('NOK');
  await expect(card('Solder wire').locator('[data-column="supplier"]')).toHaveText('Parts shop');
  await expect(card('Wood glue').locator('[data-column="lastPrice"]')).toContainText('Not bought through a recorded purchase yet.');
  await main.getByLabel('Supplier',{exact:true}).selectOption({label:'Parts shop'});
  await expect(card('Wood glue')).toHaveCount(0);
  await expect(card('Solder wire')).toBeVisible();
  await main.getByLabel('Supplier',{exact:true}).selectOption('');
  await expect(card('Wood glue')).toBeVisible();

  // The item's own costs: received quantity, total and average, with the purchase it came from.
  await card('Solder wire').getByRole('button',{name:'Solder wire',exact:true}).click();
  await subtab('Costs').click();
  const costs=main.getByRole('table',{name:'Costs',exact:true});
  await expect(costs.getByRole('row').filter({hasText:'NOK'})).toContainText('300');
  await expect(costs.getByRole('row').filter({hasText:'NOK'})).toContainText('60');
  await expect(main.locator('[data-item-costs]')).toContainText('SW-100');

  // The supplier's page totals what was spent there, charges included, and lists what was bought.
  await main.getByRole('button',{name:'Back to Items',exact:true}).click();
  await tab('Suppliers').click();
  await card('Parts shop').getByRole('button',{name:'Parts shop',exact:true}).click();
  await subtab('Purchases and items').click();
  const spent=main.getByRole('table',{name:'Spent',exact:true});
  await expect(spent.getByRole('row').filter({hasText:'NOK'})).toContainText('109');
  await expect(main.locator('[data-supplier-report]')).toContainText('Solder wire');
  await expect(main.locator('[data-supplier-purchases]')).toContainText('ORD-1042');
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
