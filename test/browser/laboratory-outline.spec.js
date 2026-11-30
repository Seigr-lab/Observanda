import {sessionRequest} from './session-fixture.js';
import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {Laboratory} from '../../src/laboratory.js';
import {AppError} from '../../src/errors.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {startServer} from '../../src/server.js';
import {defaultDashboard,createPanel} from '../../src/web/dashboard-model.js';
import {writeWorkspaceDashboard,readWorkspaceDashboard} from '../../src/security/dashboard-storage.js';
import {navigate} from './preferences-helper.js';

for(const count of [42,420])test('sample review, amendment and dashboard cards do not read a '+count+'-record research corpus',async({page,context})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-sample-scope-'));
 // The research corpus lives in a lab book; the laboratory tool keeps its samples with the workspace.
 const f=await labBookWorkspace(directory,{records:id=>Array.from({length:count},(_,i)=>({...sampleRecords(id)[0],chart:null,title:'Record '+i,body:'UNRELATED_BODY_'+i}))}),settings=defaultDashboard();settings.enabledModules.push('laboratory');settings.views[0].panels=['samples','analyses','lab-events','laboratory'].map(id=>createPanel(id,id));
 await writeWorkspaceDashboard(f.workspace,settings,(await readWorkspaceDashboard(f.workspace)).etag);
 const app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),read=ResearchCatalogue.prototype.read,record=ResearchCatalogue.prototype.record,errors=[],requests=[];
 ResearchCatalogue.prototype.read=()=>{throw Error('Full research read in sample analysis');};ResearchCatalogue.prototype.record=()=>{throw Error('Unrelated research body in sample analysis');};
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(new URL(r.url()).pathname));
 const change=Laboratory.prototype.change;
 const dialog=page.locator('#dialog'),observed='0.10000000000000000001',lower='0.10000000000000000002';
 try{
  await page.goto(app.url);await expect(page.getByRole('heading',{name:'Sample analysis overview',exact:true})).toBeVisible();
  await page.evaluate(()=>location.hash='#/laboratory/samples');await page.getByRole('button',{name:'Register sample',exact:true}).click();
  await dialog.getByLabel('Sample code',{exact:true}).fill('S-01');await dialog.getByLabel('Material / specimen',{exact:true}).fill('Synthetic water');await dialog.getByLabel('Source reference (optional)').fill('PRIVATE_SOURCE_REFERENCE');
  let rejectNext=true;Laboratory.prototype.change=function(command,options){if(rejectNext&&command.action==='create-sample'){rejectNext=false;throw new AppError('LAB_STALE');}return change.call(this,command,options);};
  await dialog.getByRole('button',{name:'Register sample',exact:true}).click();await expect(dialog.getByLabel('Sample code',{exact:true})).toHaveValue('S-01');
  await expect(dialog.getByRole('status')).toContainText('Laboratory records changed in another view');await dialog.getByRole('button',{name:'Register sample',exact:true}).click();await expect(dialog).not.toBeVisible();
  await page.getByRole('button',{name:'Record analysis',exact:true}).click();await dialog.getByLabel('Analysis code',{exact:true}).fill('A-01');await dialog.getByLabel('Method / version',{exact:true}).fill('Optical method v1');await dialog.getByLabel('Analyte',{exact:true}).fill('Absorbance');await dialog.getByLabel('Result value',{exact:true}).fill(observed);await dialog.getByLabel('Unit (required for numeric results)').fill('AU');await dialog.getByLabel('Lower interval limit (optional)').fill(lower);const upper=dialog.getByLabel('Upper interval limit (optional)');
  await upper.fill('oops');await dialog.getByRole('button',{name:'Save analysis',exact:true}).click();await expect.poll(()=>upper.evaluate(el=>el.validationMessage)).toContain('number format');
  await upper.fill('0');await dialog.getByRole('button',{name:'Save analysis',exact:true}).click();await expect.poll(()=>upper.evaluate(el=>el.validationMessage)).toContain('upper limit');
  await upper.fill('1');await dialog.getByRole('button',{name:'Save analysis',exact:true}).click();
  await page.getByRole('button',{name:'A-01',exact:true}).click();await dialog.getByRole('button',{name:'Save and submit for review',exact:true}).click();await page.getByRole('button',{name:'A-01',exact:true}).click();await dialog.getByRole('button',{name:'Review result',exact:true}).click();
  await dialog.getByLabel('Reviewer name',{exact:true}).fill('Synthetic reviewer');await dialog.getByLabel('I checked sample identity').check();await expect(dialog).toContainText('It is not an authenticated electronic signature.');await dialog.getByRole('button',{name:'Record review',exact:true}).click();
  await page.getByRole('button',{name:/^Analyses /}).click();await page.getByRole('button',{name:'A-01',exact:true}).click();
  const popup=context.waitForEvent('page');await dialog.getByRole('link',{name:'Open printable result',exact:true}).click();const sheet=await popup;await sheet.waitForLoadState();await expect(sheet.getByRole('cell',{name:observed,exact:true})).toBeVisible();await expect(sheet.getByRole('cell',{name:'Below interval',exact:true})).toBeVisible();await expect(sheet.getByRole('cell',{name:lower+' to 1',exact:true})).toBeVisible();const oldSheet=sheet.url();
  const printedReport=getDocument({data:new Uint8Array(await sheet.pdf()),useSystemFonts:false}),pdf=await printedReport.promise;
  try{const printed=await (await pdf.getPage(1)).getTextContent(),text=printed.items.map(item=>item.str??'').join(' ');expect(text).toContain(observed);expect(text).toContain(lower);expect(text).toMatch(/Below\s+interval/);}finally{await printedReport.destroy();}
  await sheet.close();
  await dialog.getByRole('button',{name:'Amend result',exact:true}).click();await dialog.getByLabel('Reason for amendment').fill('Transcription correction');await dialog.getByRole('button',{name:'Start amendment',exact:true}).click();await dialog.getByLabel('Result value',{exact:true}).fill('0.35');await dialog.getByRole('button',{name:'Save result',exact:true}).click();await expect(dialog).not.toBeVisible();
  await page.reload();await page.getByRole('button',{name:/^Analyses /}).click();await page.getByRole('button',{name:'A-01',exact:true}).click();await expect(dialog.getByLabel('Result value',{exact:true})).toHaveValue('0.35');await expect(dialog).not.toContainText('Reviewed by Synthetic reviewer');const retained=await sessionRequest(page,'get',oldSheet);expect(retained.status()).toBe(200);const html=await retained.text();expect(html).toContain('<td>'+observed+'</td>');expect(html).toContain('<td>Below interval</td>');await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await navigate(page,'Dashboard');await expect(page.locator('main')).toContainText('S-01');await expect(page.locator('main')).toContainText('A-01');expect(requests.filter(p=>p==='/api/notebook'||p.endsWith('/workspace/read/page'))).toEqual([]);expect(errors).toEqual([]);
 }finally{Laboratory.prototype.change=change;ResearchCatalogue.prototype.read=read;ResearchCatalogue.prototype.record=record;await app.close();await f.close();await rm(directory,{recursive:true,force:true});}
});

test('choose retained scientific sources kept in a lab book and keep their exact reading when reopening the sample result',async({page})=>{
 test.setTimeout(120000);
 // The record and its materials live in a lab book; the workspace Laboratory keeps the samples.
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-lab-source-ui-'));
 const f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0]={...list[0],title:'Calibration procedure'};return list;}});
 const recordId=f.records[0].id,materials=new ResearchMaterials(f.book.storage);
 let app;
 try{
  const settings=defaultDashboard();settings.enabledModules.push('laboratory');
  await writeWorkspaceDashboard(f.workspace,settings,(await readWorkspaceDashboard(f.workspace)).etag);
  const bytes=Buffer.from('Reading\n0.1\n0'),upload=await materials.startImport({name:'readings.csv',recordId,size:bytes.length});
  await materials.appendImport(upload.id,0,[bytes]);const artifact=await materials.finishImport(upload.id);
  const columns=[{name:'Reading',representation:'radix-fraction',radix:6,unit:'',missing:[],time:{kind:'none',reference:'',resolution:'',uncertainty:''}}];
  const dataset=await materials.dataset({recordId,title:'Retained sensor dataset',artifact,columns});
  const lab=new Laboratory(f.workspace);
  await lab.change({etag:'new',action:'create-sample',sample:{code:'S1',material:'Sample',source:'',receivedOn:'2026-01-01',collectedOn:'2026-01-01'}},{compact:true});
  app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.goto(app.url);await page.getByRole('button',{name:'Dashboard',exact:true}).waitFor();
  await page.evaluate(()=>location.hash='#/laboratory/samples');
  await page.getByRole('button',{name:'Record analysis',exact:true}).click();
  const dialog=page.locator('#dialog'),linked=page.locator('[data-module-reference-picker]');
  await dialog.getByLabel('Analysis code',{exact:true}).fill('Bound result');
  await dialog.getByLabel('Method / version',{exact:true}).fill('Method v1');
  await dialog.getByLabel('Analyte',{exact:true}).fill('Signal');
  await dialog.locator('[data-lab-sources] > summary').click();
  // The material picker reaches the lab book through Choose another location.
  const calibration=dialog.getByRole('group',{name:'Calibration',exact:true});
  await calibration.getByRole('button',{name:'Choose research material'}).click();
  await dialog.getByRole('button',{name:'Choose another location',exact:true}).click();
  await linked.getByRole('button',{name:'Lab books',exact:true}).click();await linked.getByRole('button',{name:'Choose Field journal',exact:true}).click();
  await expect(linked).toHaveCount(0);await expect(dialog.locator('[data-source-location]')).toContainText('Field journal');
  const material=dialog.locator('[data-material-picker] [data-choices] select');
  const calibrationOption=material.locator('option').filter({hasText:'readings.csv'});
  await expect(calibrationOption).toHaveCount(1);await material.selectOption(await calibrationOption.getAttribute('value'));
  await dialog.getByRole('button',{name:'Use selected source'}).click();await expect(calibration).toContainText('readings.csv');
  // The record picker starts in the chosen lab book.
  const method=dialog.getByRole('group',{name:'Method record',exact:true});
  await method.getByRole('button',{name:'Choose source'}).click();
  await expect(linked.locator('[data-reference-location]')).toContainText('Field journal');
  await linked.getByRole('button',{name:'Calibration procedure',exact:true}).click();
  await expect(linked).toHaveCount(0);await expect(method).toContainText('Calibration procedure');
  // Another location can be chosen inside the record picker too.
  const evidence=dialog.getByRole('group',{name:'Supporting evidence',exact:true});
  await evidence.getByRole('button',{name:'Choose lab-book entry'}).click();
  await linked.getByRole('button',{name:'Choose another location',exact:true}).click();
  await linked.getByRole('button',{name:'Lab books',exact:true}).click();await linked.getByRole('button',{name:'Choose Field journal',exact:true}).click();
  await linked.getByRole('button',{name:'Calibration procedure',exact:true}).click();await expect(evidence).toContainText('Calibration procedure');
  await dialog.getByRole('button',{name:'Choose dataset cell'}).click();
  const picker=dialog.locator('[data-material-picker]');
  await expect(picker.locator('[data-choices] option').filter({hasText:'Retained sensor dataset'})).toHaveCount(1);
  await picker.getByRole('combobox',{name:'Choose dataset cell',exact:true}).selectOption({index:1});
  await dialog.getByRole('button',{name:'Browse columns'}).click();
  await expect(dialog.getByLabel('Row and value')).toBeVisible();
  await dialog.getByRole('button',{name:'Use selected source'}).click();
  await expect(dialog.getByLabel('Result value',{exact:true})).toHaveValue('0.1');
  await expect(dialog.getByLabel('The selected source is unitless')).toHaveValue('');
  await expect(dialog.getByLabel('Result value',{exact:true})).toHaveAttribute('readonly','');
  await dialog.getByRole('button',{name:'Save analysis',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button',{name:'Bound result',exact:true}).click();
  await expect(dialog.getByLabel('Result value',{exact:true})).toHaveValue('0.1');
  await expect(dialog.getByRole('group',{name:'Source of the numeric result'})).toContainText(dataset.revision.slice(0,12));
  await expect(calibration).toContainText(artifact.revision.slice(0,12));
  await expect(evidence.getByRole('button',{name:'Inspect saved revision'})).toBeVisible();
  await method.getByRole('button',{name:'Inspect saved revision'}).click();
  await expect(method).toContainText('Calibration procedure');
  await dialog.getByRole('group',{name:'Source of the numeric result'}).getByRole('button',{name:'Unlink source'}).click();
  await expect(dialog.getByLabel('Result value',{exact:true})).toBeEditable();
  await dialog.getByLabel('Unit (required for numeric results)').fill('V');await dialog.getByLabel('Result value',{exact:true}).fill('0.2');
  await dialog.getByRole('button',{name:'Save result',exact:true}).click();await expect(dialog).not.toBeVisible();
 }finally{await app?.close();await f.close();await rm(directory,{recursive:true,force:true});}
});
