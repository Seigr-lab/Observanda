import {test,expect} from '@playwright/test';
import path from 'node:path';
import {figureValueFixture,labBookRoute} from '../record-figure-values-fixture.js';
import {testServer} from '../device-fixture.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {openEvidence,revealInEditor} from './record-editor-helper.js';

test('large-record reader links completion evidence and changes progress without loading a full editor',async({page})=>{
 test.setTimeout(120000);const f=await figureValueFixture({large:true}),app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(f.directory,'preferences.json')}),read=ResearchCatalogue.prototype.record,owner=ResearchMaterials.prototype.owner,errors=[],requests=[];
 ResearchCatalogue.prototype.record=()=>{throw Error('Readiness reconstructed a record');};ResearchMaterials.prototype.owner=()=>{throw Error('Readiness reconstructed the owner');};page.on('pageerror',error=>errors.push(error.message));page.on('request',r=>{if(r.url().includes('/api/'))requests.push(labBookRoute(new URL(r.url()).pathname));});
 // The record page (the address without /read) offers Open evidence & analysis, as run-receipt-pages uses it.
 const dialog=page.locator('#dialog'),open=async()=>{await openEvidence(page);await dialog.getByRole('button',{name:'Run readiness',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Run readiness',exact:true}),'the Run readiness dialog opens').toBeVisible();};
 try{
  await test.step('open the reader and its run readiness',async()=>{await page.goto(app.url);await page.goto(app.origin+'/'+f.addressOf(f.record.id));await open();await dialog.getByRole('button',{name:'Link receipt',exact:true}).click();});
  await test.step('fill the manual receipt',async()=>{for(const [label,value] of [['Private source revision','Acquisition one'],['Source SHA-256','a'.repeat(64)],['Scope and verification statement','Exact source inspected; interpretation remains bounded.'],['Validation tool','Independent inspection'],['Tool version','1'],['Tool source SHA-256','b'.repeat(64)]])await dialog.getByLabel(label,{exact:true}).fill(value);});
  await test.step('save the receipt and the completion policy',async()=>{await dialog.getByRole('button',{name:'Save receipt',exact:true}).click();await expect(dialog).toContainText('Exact source inspected; interpretation remains bounded.');await dialog.getByText('Project completion policy',{exact:true}).click();await dialog.getByLabel('Validation',{exact:true}).check();await dialog.getByRole('button',{name:'Save completion policy',exact:true}).click();await expect(dialog.getByLabel('Validation',{exact:true})).not.toBeVisible();await dialog.getByRole('button',{name:'Back to evidence',exact:true}).click();await dialog.getByRole('button',{name:'Close',exact:true}).click();});
  await test.step('complete progress from Record details',async()=>{await (await revealInEditor(page,page.locator('main [data-action=record-value-edit][data-value-field="status"]').first(),'Record details')).click();const editor=page.getByRole('dialog',{name:'Edit progress',exact:true});await editor.getByRole('combobox',{name:'Progress',exact:true}).selectOption('completed');
  const saved=page.waitForResponse(response=>labBookRoute(new URL(response.url()).pathname)==='/api/research/records/values/save'),removed=page.waitForResponse(response=>labBookRoute(new URL(response.url()).pathname)==='/api/research/drafts/remove');await editor.getByRole('button',{name:'Save changes',exact:true}).click();expect((await saved).ok()).toBe(true);expect((await removed).ok()).toBe(true);
  await expect(editor).not.toBeVisible();expect((await f.values.read({workspaceId:f.book.id,recordId:f.record.id,field:'status'})).value.value).toBe('completed');});
  await test.step('reopen readiness with the receipt in place',async()=>{await open();await expect(dialog).not.toContainText('Required completion receipts missing');await expect(dialog).toContainText('Exact source inspected; interpretation remains bounded.');expect(requests).not.toContain('/api/workspace/read/selection');expect(errors).toEqual([]);});
 }finally{ResearchCatalogue.prototype.record=read;ResearchMaterials.prototype.owner=owner;await app.close();await f.close();}
});
