import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {startServer} from '../../src/server.js';
import {defaultDashboard} from '../../src/web/dashboard-model.js';
import {writeWorkspaceDashboard,readWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {ProjectModuleReader} from '../../src/project-module-reader.js';
import {workspaceModules} from '../../src/modules/index.js';
import {ProjectModuleDrafts} from '../../src/project-module-drafts.js';
import {ProjectDraftCatalogue} from '../../src/project-draft-catalogue.js';
import {navigate} from './preferences-helper.js';
import {setTimeout as delay} from 'node:timers/promises';
import {defaultStructuredCalculationPolicy} from '../../src/web/tools/calculation-policy.js';

async function fixture(page,count){
 page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-module-outline-'));
 const f=await labBookWorkspace(directory,{records:id=>{const seed=sampleRecords(id)[0];return Array.from({length:count},(_,i)=>({...structuredClone(seed),id:randomUUID(),title:'Specimen '+String(i).padStart(3,'0'),body:'PRIVATE_ORIGINAL_'+i,share:false,relations:[],attachments:[],figures:[],sections:[]}));}}),entries=(await f.book.storage.read()).book.entries,settings=defaultDashboard();settings.views[0].panels=[];settings.enabledModules.push('scientific-calculator','stoichiometry','spreadsheet','chemical-import','resources','planning');
 await writeWorkspaceDashboard(f.workspace,settings,(await readWorkspaceDashboard(f.workspace)).etag);
 const app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),bodies=[],requests=[],errors=[],original=ResearchCatalogue.prototype.record;
 ResearchCatalogue.prototype.record=function(id,...args){bodies.push(id);return original.call(this,id,...args);};
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/'))requests.push({path:new URL(r.url()).pathname,data:r.postData()});});
 return {...f,app,entries,bodies,requests,errors,async close(){ResearchCatalogue.prototype.record=original;await page.unrouteAll({behavior:'wait'});await page.close();await app.close();await f.close();await rm(directory,{recursive:true,force:true});}};
}

test('recovery pages preserve unfinished calculations, retry failed navigation and restore only the chosen checkpoint',async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,42),main=page.locator('main'),drafts=new ProjectModuleDrafts(f.workspace,f.metadata.id),ids=[],original=ProjectDraftCatalogue.prototype.objectValue,loaded=[];
 try{
  for(let i=0;i<25;i++){
   const id=randomUUID();ids.push(id);await drafts.write({workspaceId:f.metadata.id,moduleId:'scientific-calculator',id,etag:null,drafts:[{id:randomUUID(),type:'calculation',expectedRevision:null,base:null,data:{name:'Recovered calculation '+i,links:[],engine:4,policy:defaultStructuredCalculationPolicy(),mode:'expression',angle:'rad',expression:'sqrt(4)',digits:'',fromBase:10,toBase:6}}]});
  }
  ProjectDraftCatalogue.prototype.objectValue=function(id,...args){if(ids.some(item=>id==='metadata:.observanda/module-drafts/'+item+'.json'))loaded.push(id);return original.call(this,id,...args);};
  const lists=[];page.on('response',async response=>{if(new URL(response.url()).pathname.endsWith('/modules/drafts/list')&&response.ok())lists.push(await response.json());});
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await expect(main.locator('[data-recovery-item]')).toHaveCount(10);expect(loaded).toEqual([]);
  await main.getByRole('button',{name:'New calculation',exact:true}).click();await main.getByLabel('Name',{exact:true}).fill('My unfinished calculation');await main.getByLabel('Expression 1',{exact:true}).fill('sqrt(9)');
  await page.evaluate(()=>{window.retainedCalculatorInput=document.querySelector('[data-calc-expression="0"]');});await main.getByRole('button',{name:'Next drafts',exact:true}).focus();await page.keyboard.press('Enter');await expect(main.locator('.module-recovery')).toContainText('Recovered calculation 14');await expect(main.getByRole('button',{name:'Next drafts',exact:true})).toBeFocused();expect(await page.evaluate(()=>window.retainedCalculatorInput===document.querySelector('[data-calc-expression="0"]'))).toBe(true);await expect(main.getByLabel('Expression 1',{exact:true})).toHaveValue('sqrt(9)');
  await page.context().route('**/modules/drafts/list',route=>route.fulfill({status:503,json:{message:'Synthetic recovery interruption'}}),{times:1});
  await main.getByRole('button',{name:'Next drafts',exact:true}).click();await expect(main.getByRole('alert')).toContainText('Synthetic recovery interruption');await expect(main.locator('[data-recovery-item]')).toHaveCount(10);
  await main.getByRole('button',{name:'Retry recovery list',exact:true}).click();await expect(main.locator('[data-recovery-item]')).toHaveCount(5);await expect(main.getByRole('button',{name:'Next drafts',exact:true})).toBeDisabled();
  await expect(main.getByLabel('Name',{exact:true})).toHaveValue('My unfinished calculation');expect(loaded).toEqual([]);
  await main.getByRole('button',{name:'Previous drafts',exact:true}).click();await expect(main.locator('[data-recovery-item]')).toHaveCount(10);
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='20px');
  const selected=await main.locator('[data-recovery-item]').first().getAttribute('data-recovery-item');await main.getByRole('button',{name:'Restore draft',exact:true}).first().focus();await page.keyboard.press('Enter');
  await expect(main.getByLabel('Name',{exact:true})).toHaveValue('Recovered calculation 14');await expect(main.locator('[data-recovery-item="'+selected+'"]')).toHaveCount(0);
  expect(loaded.length).toBeGreaterThan(0);expect(new Set(loaded)).toEqual(new Set(['metadata:.observanda/module-drafts/'+selected+'.json']));
  await main.locator('[data-recovery-item]').filter({hasText:'My unfinished calculation'}).getByRole('button',{name:'Restore draft',exact:true}).click();await expect(main.getByLabel('Expression 1',{exact:true})).toHaveValue('sqrt(9)');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(lists.length).toBeGreaterThan(3);expect(lists.every(p=>p.drafts.length<=10&&!JSON.stringify(p).includes('sqrt(4)'))).toBe(true);expect(f.errors).toEqual([]);
 }finally{ProjectDraftCatalogue.prototype.objectValue=original;await f.close();}
});
test('navigation keeps an unfinished item after a lost draft reply, confirmed by reading it back, without duplicate drafts',async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,42),main=page.locator('main');let lost=true,writes=0;
 try{
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'New calculation',exact:true}).click();
  await page.context().route('**/modules/drafts/write',async route=>{
   const response=await route.fetch();expect(response.ok(),response.ok()?'':await response.text()).toBe(true);writes++;
   if(lost)await route.fulfill({status:503,json:{message:'Synthetic lost checkpoint reply'}});else await route.fulfill({response});
  });
  await main.getByLabel('Name',{exact:true}).fill('Unfinished protected calculation');await main.getByLabel('Expression 1',{exact:true}).fill('sqrt(81)');
  await main.getByRole('button',{name:'Back to Calculations',exact:true}).click();
  // The reply was lost but the write was kept: reading the draft back confirms it, so it is offered for recovery
  // once and nothing is reported as lost.
  await expect(main.locator('[data-recovery-item]')).toHaveCount(1);await expect(main.locator('[data-module-form]')).toHaveCount(0);
  await expect(main.locator('[data-recovery-status]')).not.toContainText('could not');
  lost=false;
  await page.reload();await expect(main.locator('[data-recovery-item]')).toHaveCount(1);
  await main.getByRole('button',{name:'Restore draft',exact:true}).click();await expect(main.getByLabel('Name',{exact:true})).toHaveValue('Unfinished protected calculation');await expect(main.getByLabel('Expression 1',{exact:true})).toHaveValue('sqrt(81)');
  expect(writes).toBeGreaterThan(0);expect(f.errors).toEqual([]);
 }finally{
  // A later autosave may still pass through the interception while the server closes; it belongs to no assertion.
  await page.context().unrouteAll({behavior:'ignoreErrors'});await f.close();
 }
});

test('when a lost draft reply cannot be confirmed, navigation reports it, keeps the item open and replays it without duplicate drafts',async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,42),main=page.locator('main');let lost=true,writes=0;
 try{
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'New calculation',exact:true}).click();
  await page.context().route('**/modules/drafts/write',async route=>{
   const response=await route.fetch();expect(response.ok(),response.ok()?'':await response.text()).toBe(true);writes++;
   if(lost)await route.fulfill({status:503,json:{message:'Synthetic lost checkpoint reply'}});else await route.fulfill({response});
  });
  // Reading the draft back fails too, so the write stays uncertain.
  await page.context().route('**/modules/drafts/read',async route=>{if(lost)await route.fulfill({status:503,json:{message:'Synthetic unavailable read'}});else await route.continue();});
  await main.getByLabel('Name',{exact:true}).fill('Unfinished protected calculation');await main.getByLabel('Expression 1',{exact:true}).fill('sqrt(81)');
  await main.getByRole('button',{name:'Back to Calculations',exact:true}).click();
  await expect(main.locator('[data-recovery-status]')).toContainText('could not be kept');await main.locator('.module-drafts').getByRole('button',{name:'Unfinished protected calculation',exact:true}).click();await expect(main.getByLabel('Expression 1',{exact:true})).toHaveValue('sqrt(81)');
  lost=false;await main.getByRole('button',{name:'Back to Calculations',exact:true}).click();
  await expect(main.locator('[data-recovery-item]')).toHaveCount(1);await expect(main.locator('[data-module-form]')).toHaveCount(0);
  await page.reload();await expect(main.locator('[data-recovery-item]')).toHaveCount(1);
  await main.getByRole('button',{name:'Restore draft',exact:true}).click();await expect(main.getByLabel('Name',{exact:true})).toHaveValue('Unfinished protected calculation');await expect(main.getByLabel('Expression 1',{exact:true})).toHaveValue('sqrt(81)');
  expect(writes).toBeGreaterThan(1);expect(f.errors).toEqual([]);
 }finally{
  // A later autosave may still pass through the interception while the server closes; it belongs to no assertion.
  await page.context().unrouteAll({behavior:'ignoreErrors'});await f.close();
 }
});

test('module history pages open one original, retain drafts and recover failed navigation',async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,42),main=page.locator('main'),id=randomUUID(),modules=workspaceModules(f.workspace);
 const save=async revision=>{
  const command={workspaceId:f.metadata.id,commandId:randomUUID(),action:'calculation.save',payload:{id,expectedRevision:revision||null,data:{name:'Calculation revision '+(revision+1),links:[],engine:4,policy:defaultStructuredCalculationPolicy(),mode:'expression',angle:'rad',expression:'sqrt(4)',digits:'',fromBase:10,toBase:6}}};
  // This second writer can overlap the browser's automatic draft checkpoint.
  // Retry only lock contention, retaining the same idempotency key.
  for(let attempt=0;;attempt++)try{return await modules.execute(command);}catch(error){if(error.code!=='LOCKED'||attempt===9)throw error;await delay(100);}
 };
 try{
  for(let i=0;i<45;i++)await save(i);
  const lists=[];page.on('response',async response=>{const url=new URL(response.url());if(url.pathname.endsWith('/modules/history')&&!url.searchParams.has('revision')&&response.ok())lists.push(await response.json());});
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'Open calculation',exact:true}).click();
  await main.getByLabel('Name',{exact:true}).fill('Unfinished local name');await main.getByRole('button',{name:'History',exact:true}).click();
  await expect(main.getByRole('button',{name:/^Open revision /})).toHaveCount(20);await expect(main.getByRole('button',{name:'Open revision 45',exact:true})).toBeVisible();
  await main.getByRole('button',{name:'Open revision 45',exact:true}).click();await expect(main.locator('.module-history pre')).toContainText('Calculation revision 45');
  await expect(main.locator('.module-history pre')).not.toContainText('Unfinished local name');await main.getByRole('button',{name:'Close revision',exact:true}).click();await expect(main.locator('.module-history pre')).toHaveCount(0);
  await main.getByRole('button',{name:'Next history page',exact:true}).click();await expect(main.getByRole('button',{name:'Open revision 25',exact:true})).toBeVisible();
  await page.context().route('**/modules/history?*',route=>route.fulfill({status:503,json:{message:'Synthetic history interruption'}}),{times:1});
  await main.getByRole('button',{name:'Next history page',exact:true}).click();await expect(main.getByRole('alert')).toContainText('Synthetic history interruption');
  await main.getByRole('button',{name:'Retry history',exact:true}).click();await expect(main.getByRole('button',{name:/^Open revision /})).toHaveCount(5);await expect(main.getByRole('button',{name:'Next history page',exact:true})).toBeDisabled();
  await save(45);await main.getByRole('button',{name:'Previous history page',exact:true}).click();await expect(main.getByText('New revisions are available. Refresh history to see them.',{exact:true})).toBeVisible();
  await main.getByRole('button',{name:'Refresh history',exact:true}).click();await expect(main.getByRole('button',{name:'Open revision 46',exact:true})).toBeVisible();
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='20px');await main.getByRole('button',{name:'Open revision 46',exact:true}).focus();await page.keyboard.press('Enter');await expect(main.locator('.module-history pre')).toContainText('Calculation revision 46');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await main.getByRole('button',{name:'Details',exact:true}).click();await expect(main.getByLabel('Name',{exact:true})).toHaveValue('Unfinished local name');
  expect(lists.length).toBeGreaterThan(3);expect(lists.every(p=>p.items.length<=20&&!JSON.stringify(p).includes('sqrt(4)'))).toBe(true);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
// Records are kept in lab books: the linked-work picker starts at the workspace's own items, and its
// location step reaches the lab book (project, then its lab books).
async function labBookItems(dialog,f){
 await dialog.getByRole('button',{name:'Choose another location',exact:true}).click();
 await dialog.locator('.research-link-targets li').filter({hasText:f.project.title}).getByRole('button',{name:'Lab books',exact:true}).click();
 await dialog.getByRole('button',{name:'Choose '+f.book.title,exact:true}).click();
}
for(const count of [42,420])test('tools, linked inventory and planning retain no '+count+'-record corpus',async({page})=>{
 test.setTimeout(150000);const f=await fixture(page,count),main=page.locator('main'),dialog=page.locator('[data-module-reference-picker]');
 try{
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'New calculation',exact:true}).click();
  await main.getByLabel('Name',{exact:true}).fill('Retained calculation');await main.getByLabel('Expression 1',{exact:true}).fill('sqrt(4)');await expect(main.getByLabel('Result 1',{exact:true})).toHaveText('2');
  await page.context().route('**/modules/references/query',route=>route.fulfill({status:503,json:{message:'Synthetic search interruption'}}),{times:1});
  await main.getByRole('button',{name:'Link research',exact:true}).click();await expect(dialog.getByRole('alert')).toHaveText('Synthetic search interruption');
  await dialog.getByRole('button',{name:'Retry linked work',exact:true}).click();await expect(dialog.locator('[data-reference-content] > [role="status"]')).not.toHaveText('Loading linked work…');
  await labBookItems(dialog,f);await expect(dialog.locator('.research-link-targets li')).toHaveCount(25);
  await dialog.getByRole('button',{name:'Next items',exact:true}).click();await expect(dialog.locator('[data-reference-content] > [role="status"]')).toContainText('26');
  await dialog.getByLabel('Search linked work').fill('Specimen 030');await expect(dialog.locator('.research-link-targets li')).toHaveCount(1);
  await dialog.locator('[data-reference-command="choose"]').focus();await page.keyboard.press('Enter');await expect(dialog).not.toBeVisible();
  await expect(main.locator('.module-link')).toContainText('Specimen 030');await expect(main.getByLabel('Expression 1',{exact:true})).toHaveValue('sqrt(4)');
  await page.context().route('**/modules/command*',route=>route.fulfill({status:503,json:{message:'Synthetic save interruption'}}),{times:1});
  await main.getByRole('button',{name:'Save calculation',exact:true}).click();await expect(main.getByRole('alert')).toContainText('Synthetic save interruption');
  await expect(main.locator('.module-link')).toContainText('Specimen 030');await main.getByRole('button',{name:'Save calculation',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  await page.context().route('**/modules/references/labels',route=>route.fulfill({status:503,json:{message:'Synthetic title interruption'}}),{times:1});
  await page.reload();await expect(main.getByRole('alert')).toContainText('Synthetic title interruption');await main.getByRole('button',{name:'Retry linked item titles',exact:true}).click();await expect(main.locator('.module-link')).toContainText('Specimen 030');
  const reader=new ProjectModuleReader(f.workspace,f.metadata.id),item=(await reader.list({workspaceId:f.metadata.id,type:'calculation'})).items[0],saved=(await reader.selected({workspaceId:f.metadata.id,id:item.id})).entity;expect(saved.data.links).toEqual([{workspaceId:f.book.workspaceId,type:'record',id:f.entries[30].id}]);
  for(const [name,create,label,value,save] of [['Spreadsheet','New spreadsheet','Name','Measurement table','Save spreadsheet'],['Chemical structures','New chemical import','Name','Editable structure','Save chemical import']]){
   await navigate(page,name);await main.getByRole('button',{name:create,exact:true}).click();await main.getByLabel(label,{exact:true}).fill(value);
   if(name==='Spreadsheet')await main.getByLabel('Cell A1',{exact:true}).fill('9007199254740993');else await main.getByLabel('Chemical source').fill('CCO');
   await main.getByRole('button',{name:save,exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  }
  await navigate(page,'Inventory');await main.getByRole('button',{name:'New item',exact:true}).click();await main.getByLabel('Item name',{exact:true}).fill('Bench instrument');
  await main.getByRole('button',{name:'Link research',exact:true}).click();
  // A lab book is listed in its own location.
  await labBookItems(dialog,f);await dialog.getByLabel('Look for').selectOption('notebook');await dialog.locator('[data-reference-command="choose"]').first().click();
  await main.getByRole('button',{name:'Save item',exact:true}).click();await expect(main.getByRole('heading',{name:'Placement',exact:true})).toBeVisible();
  await navigate(page,'Calendar & planning');await main.getByRole('button',{name:'Tasks',exact:true}).click();await main.getByRole('button',{name:'New task',exact:true}).click();await main.getByLabel('Task title',{exact:true}).fill('Inspect prototype');
  await main.getByRole('button',{name:'Link research',exact:true}).click();await labBookItems(dialog,f);await dialog.getByLabel('Search linked work').fill('Specimen 031');await expect(dialog.locator('.research-link-targets li')).toHaveCount(1);await dialog.locator('[data-reference-command="choose"]').click();
  await main.getByRole('button',{name:'Save task',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');await page.reload();await expect(main.locator('.module-link')).toContainText('Specimen 031');
  await main.getByRole('button',{name:'Link research',exact:true}).click();await labBookItems(dialog,f);await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='20px');await expect(dialog.locator('.research-link-targets li')).toHaveCount(25);await page.screenshot({path:test.info().outputPath('module-research-narrow.png')});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.keyboard.press('Escape');
  expect(f.bodies).toEqual([]);expect(f.requests.filter(r=>r.path==='/api/workspace/read/page')).toEqual([]);expect(f.errors).toEqual([]);
  const sources=(await f.book.storage.read()).book.entries;expect(sources).toEqual(f.entries);
 }finally{await f.close();}
});

test('module link searches discard late replies and retain an unfinished item on cancel',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page,42),main=page.locator('main'),dialog=page.locator('[data-module-reference-picker]');
 try{
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'New calculation',exact:true}).click();await main.getByLabel('Name',{exact:true}).fill('Unfinished calculation');
  let release,arrived;const held=new Promise(r=>release=r),received=new Promise(r=>arrived=r);
  await main.getByRole('button',{name:'Link research',exact:true}).click();await labBookItems(dialog,f);await expect(dialog.locator('.research-link-targets li')).toHaveCount(25);
  // A search whose reply arrives after a newer one must not replace it.
  await page.context().route('**/modules/references/query',async route=>{const response=await route.fetch();arrived();await held;await route.fulfill({response}).catch(()=>{});},{times:1});
  await dialog.getByLabel('Search linked work').fill('Specimen');await received;await dialog.getByLabel('Search linked work').fill('Specimen 041');await expect(dialog.locator('.research-link-targets li')).toHaveCount(1);release();await expect(dialog.locator('.research-link-targets li')).toHaveCount(1);await expect(dialog.locator('.research-link-targets')).toContainText('Specimen 041');
  await page.keyboard.press('Escape');await expect(main.getByLabel('Name',{exact:true})).toHaveValue('Unfinished calculation');expect(f.bodies).toEqual([]);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
test('BOM research selection accepts a newly saved record without reading its original',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page,42),main=page.locator('main'),dialog=page.locator('[data-module-reference-picker]');
 try{
  await page.goto(f.app.url);await navigate(page,'Inventory');await main.getByRole('button',{name:'Bills of materials',exact:true}).click();await main.getByRole('button',{name:'New BOM',exact:true}).click();
  await main.getByLabel('BOM title',{exact:true}).fill('Pinned component plan');
  const record={...structuredClone(f.entries[0]),id:randomUUID(),title:'New prototype'};
  const creation=await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:record.id,expectedRevision:null,record}]},{compact:true,recordIds:[record.id]}),created=creation.book.entries.find(r=>r.id===record.id);f.bodies.length=0;
  await main.getByRole('button',{name:'Prototype / run record',exact:true}).click();await expect(dialog.getByLabel('Look for')).toBeHidden();
  // The workspace's Inventory holds no records: the record field chooses the lab book through the location step.
  await expect(dialog.getByRole('heading',{name:'Choose a saved record',exact:true})).toBeVisible();await labBookItems(dialog,f);
  await dialog.getByLabel('Search linked work').fill('New prototype');await expect(dialog.locator('.research-link-targets li')).toHaveCount(1);await dialog.locator('[data-reference-command="choose"]').click();await expect(dialog).toHaveCount(0);
  await expect(main.getByRole('button',{name:'Prototype / run record',exact:true})).toContainText(record.title);await expect(main.getByRole('button',{name:'Prototype / run record',exact:true})).toBeFocused();expect(f.bodies).toEqual([]);
  await main.getByRole('button',{name:'Add component',exact:true}).click();await main.getByLabel('Value / description',{exact:true}).fill('Optional capacitor');await main.getByLabel('Do not populate (DNP)',{exact:true}).check();
  await main.getByRole('button',{name:'Save BOM',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  const reader=new ProjectModuleReader(f.workspace,f.metadata.id),item=(await reader.list({workspaceId:f.metadata.id,type:'bom'})).items[0],saved=(await reader.selected({workspaceId:f.metadata.id,id:item.id})).entity;expect(saved.data.recordId).toBe(record.id);expect(saved.data.links).toEqual([{workspaceId:f.book.workspaceId,type:'record',id:record.id}]);expect(saved.data.projectId).toBe(f.project.id);expect(saved.data.recordRevision).toBe(recordRevision(created));expect(f.bodies).toEqual([]);
  await page.reload();await expect(main.getByRole('button',{name:'Prototype / run record',exact:true})).toContainText(record.title);expect(f.bodies).toEqual([]);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('invalid and missing record labels retain saved module links and allow recovery',async({page})=>{
 test.setTimeout(90000);const f=await fixture(page,42),main=page.locator('main'),record=f.entries[0],data={name:'Linked calculation',links:[{workspaceId:f.book.workspaceId,type:'record',id:record.id}],engine:4,policy:defaultStructuredCalculationPolicy(),mode:'expression',angle:'rad',expression:'2+2',digits:'',fromBase:10,toBase:6};
 try{
  // The linked record is kept in a lab book, so the calculation is linked to it the way a person links it.
  const picker=page.locator('[data-module-reference-picker]');
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'New calculation',exact:true}).click();
  await main.getByLabel('Name',{exact:true}).fill(data.name);await main.getByLabel('Expression 1',{exact:true}).fill(data.expression);
  await main.getByRole('button',{name:'Link research',exact:true}).click();await labBookItems(picker,f);await picker.getByLabel('Search linked work').fill(record.title);await expect(picker.locator('.research-link-targets li')).toHaveCount(1);await picker.locator('[data-reference-command="choose"]').click();
  await main.getByRole('button',{name:'Save calculation',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  const id=(await new ProjectModuleReader(f.workspace,f.metadata.id).list({workspaceId:f.metadata.id,type:'calculation'})).items[0].id;
  await page.context().route('**/modules/references/labels',async route=>{const payload=route.request().postDataJSON();await route.fulfill({json:{workspaceId:payload.workspaceId,etag:payload.etag,items:[null]}});},{times:1});
  await page.goto(f.app.url);await navigate(page,'Scientific calculator');await main.getByRole('button',{name:'Open calculation',exact:true}).click();
  await expect(main.getByRole('alert')).toContainText('The linked-work response could not be verified');await main.getByRole('button',{name:'Retry linked item titles',exact:true}).click();await expect(main.locator('.module-link')).toContainText(record.title);
  expect(f.bodies).toEqual([]);
  await new ResearchRecords(f.book.storage,{}).remove({workspaceId:f.book.workspaceId,recordId:record.id,expectedRevision:recordRevision(record)});f.bodies.length=0;
  await page.reload();await expect(main.locator('.module-link')).toContainText('Linked item unavailable');await expect(main.locator('.module-link button')).toBeDisabled();
  await main.getByLabel('Name',{exact:true}).fill('Reference preserved');await main.getByRole('button',{name:'Save calculation',exact:true}).click();await expect(main.locator('[data-module-status]')).toHaveText('Saved');
  expect((await new ProjectModuleReader(f.workspace,f.metadata.id).selected({workspaceId:f.metadata.id,id})).entity.data.links).toEqual(data.links);expect(f.bodies).toEqual([]);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
