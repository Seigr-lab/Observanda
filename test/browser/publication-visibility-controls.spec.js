import {test,expect} from '@playwright/test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {LabBookSettings} from '../../src/lab-book-settings.js';
import {testServer} from '../device-fixture.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {newRecordOpened,setNewRecordTitle,saveNewRecord,saveRecordValue} from './record-editing-helper.js';
import {revealInEditor} from './record-editor-helper.js';

test('book, entry and section controls update an existing website placement and independently grant PDF parts',async({page})=>{
 test.setTimeout(240000);page.setDefaultTimeout(20000);await page.setViewportSize({width:1600,height:1000});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-publication-controls-')),section={id:randomUUID(),title:'Dilution series',body:'The calibration used a 1:10 dilution.',share:false};
 const fixture=await labBookWorkspace(directory,{bookTitle:'Spectroscopy lab book',records:id=>[{...sampleRecords(id)[2],title:'Absorbance calibration',sections:[section],body:'Peak absorbance was measured at 595 nm.'}]}),record=fixture.records[0],notebook=fixture.book,app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const dialog=page.getByRole('dialog'),files=new WebsiteFileStore(fixture.workspace),proof=process.env.OBSERVANDA_VISIBILITY_PROOF;
 async function capture(view,name){if(proof){await mkdir(proof,{recursive:true});await view.screenshot({path:path.join(proof,name+'.png')});}}
 const save=async()=>{await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();};
 const edit=async name=>{await page.locator('[data-record-publication] [data-value-field="'+name+'"]').click();await expect(dialog).toBeVisible();};
 const bookSetting=async(website,pdf)=>{
  await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/projects/'+fixture.project.id);
  await page.locator('.project-notebook').filter({hasText:notebook.title}).getByRole('button',{name:'Lab book settings',exact:true}).click();
  await dialog.locator('[name="publication"]').setChecked(website);await dialog.locator('[name="pdfPublication"]').setChecked(pdf);
  await capture(page,'lab-book-visibility');await dialog.getByRole('button',{name:'Save lab book',exact:true}).click();await expect(dialog).not.toBeVisible();
 };
 const entrySetting=async(name,value)=>{await edit(name);await dialog.locator('[data-record-value]').selectOption(String(value));await save();};
 const openSection=async()=>{await page.locator('[data-action="writing-edit"][data-section="'+section.id+'"]').click();await expect(dialog).toBeVisible();};
 try{
  await page.goto(app.url);await bookSetting(true,true);
  const entryURL=app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/records/'+record.id;
  await page.goto(entryURL+'/read');await page.getByRole('button',{name:'Edit record',exact:true}).click();
  // The parts control is a labelled row of its own, not a stray Edit button.
  await expect(page.locator('[data-record-publication] dl > div').filter({has:page.locator('[data-value-field="publication"]')}).locator('dt')).toHaveText('Entry parts');
  await edit('publication');await dialog.getByRole('checkbox',{name:'PDF · Summary / context',exact:true}).uncheck();
  await expect(dialog.locator('[data-writing-status]')).toHaveText('Recovery checkpoint saved.');
  await expect(dialog).not.toContainText('Lab book saved.');
  for(const target of ['Website','PDF']){
   const heading=await dialog.getByRole('columnheader',{name:target,exact:true}).boundingBox();
   const control=dialog.getByRole('checkbox',{name:target+' · Summary / context',exact:true}),box=await control.boundingBox(),hit=await control.locator('..').boundingBox();
   expect(Math.abs(heading.x+heading.width/2-box.x-box.width/2)).toBeLessThan(2);expect(hit.width).toBeGreaterThanOrEqual(40);expect(hit.height).toBeGreaterThanOrEqual(40);
  }
  await capture(page,'entry-parts-visibility');await save();
  await entrySetting('sharePdf',true);await entrySetting('share',true);
  await expect(page.locator('[data-record-publication]')).toContainText('Available for publication');await capture(page,'entry-visibility');
  await openSection();await dialog.locator('[data-writing-share-pdf]').check();await expect(dialog.locator('[data-writing-share]')).not.toBeChecked();await capture(page,'section-visibility');await save();
  const find=async target=>files.getSource((await files.sourceForRecord({workspaceId:fixture.book.workspaceId,recordId:record.id,target})).id,{target});
  const pdf=await files.pdfSource((await find('pdf')).id),website=await find('website');expect(pdf.parts.body).toBeNull();expect(pdf.parts.sections[0].id).toBe(section.id);
  expect(website.html).toContain('Peak absorbance was measured at 595 nm.');expect(website.html).not.toContain('The calibration used a 1:10 dilution.');
  // Begin with a pre-existing saved placement; every change to its permissions
  // below is made through the normal record or lab-book controls.
  const site=await files.create({name:'Laboratory results',html:'<!doctype html><html><head><title>Results</title></head><body><main><h1>Laboratory results</h1><p>Authored introduction.</p></main></body></html>'});
  await files.insertSource(site.site.id,{expectedRevision:site.site.revision,path:site.path,sourceId:website.id,sourceRevision:website.revision});
  const editor=await page.context().newPage();await editor.setViewportSize({width:1600,height:1000});
  await editor.goto(app.origin+'/#/websites/'+site.site.id+'/editor');
  const placement=editor.frameLocator('#website-files-canvas').locator('[data-observanda-source="'+website.id+'"]');
  await expect(placement).toContainText('Peak absorbance was measured at 595 nm.');await expect(placement).not.toContainText(section.body);
  await openSection();await dialog.locator('[data-writing-share]').check();await dialog.locator('[data-writing-share-pdf]').uncheck();await save();
  await editor.bringToFront();await expect(placement).toContainText(section.body,{timeout:20000});await capture(editor,'placed-entry-updated');
  await entrySetting('share',false);await expect(placement).toHaveText('',{timeout:20000});
  await entrySetting('share',true);await expect(placement).toContainText(section.body,{timeout:20000});
  await bookSetting(false,true);await expect(placement).toHaveText('',{timeout:20000});
  await page.goto(entryURL);await expect(page.locator('[data-record-publication]')).toContainText('Withheld by lab book');
  await bookSetting(true,true);await expect(placement).toContainText(section.body,{timeout:20000});
  const updatedPdf=await files.pdfSource((await find('pdf')).id);expect(updatedPdf.parts.body).toBeNull();expect(updatedPdf.parts.sections).toHaveLength(0);
  await expect(editor.frameLocator('#website-files-canvas').getByText('Authored introduction.',{exact:true})).toBeVisible();await editor.close();
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});}
});

test('new entry authors choose both outputs for writing, media and entry parts before the first save',async({page})=>{
 test.setTimeout(150000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-new-entry-privacy-'));
 const fixture=await labBookWorkspace(directory),notebook=fixture.book;
 // The lab book allows PDF publication of its records.
 const lab=(await notebook.storage.outline()).metadata.notebooks[0];await new LabBookSettings(fixture.project.storage).save(notebook.storage,{id:randomUUID(),etag:(await notebook.storage.outline()).etag,book:{id:notebook.id,projectId:fixture.project.id,title:lab.title,configuration:lab.configuration??{profiles:[],sections:[]},sharePdf:true}});
 const app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/books/'+notebook.id+'/notebooks/'+notebook.id);
  await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create free-form note',exact:true}).click();
  // The new record is written on the record page: each choice is made in its own dialog and written into the draft.
  const recordId=await newRecordOpened(page);await setNewRecordTitle(page,'New visibility decisions');
  const panel=page.locator('.record-editing [data-record-publication]'),edit=async name=>{await panel.locator('[data-value-field="'+name+'"]').click();const dialog=page.locator('dialog.record-writing[open]');await expect(dialog).toBeVisible();return dialog;};
  for(const name of ['share','sharePdf']){const choice=await edit(name);await expect(choice.locator('[data-record-value]')).toHaveValue('false');await choice.locator('[data-record-value]').selectOption('true');await saveRecordValue(choice);}
  const parts=await edit('publication');await parts.getByRole('checkbox',{name:'PDF · Summary / context',exact:true}).uncheck();await saveRecordValue(parts);
  await page.getByRole('button',{name:'Add writing section',exact:true}).click();
  const section=page.locator('dialog.record-writing[open]');await expect(section.locator('.ProseMirror')).toBeVisible();await section.getByLabel('Section heading',{exact:true}).fill('Calibration detail');await section.locator('[data-writing-share]').uncheck();await section.locator('[data-writing-share-pdf]').check();await saveRecordValue(section);
  await (await revealInEditor(page,page.locator('main [data-upload="record-attachment"]'),'Evidence and results')).setInputFiles(path.resolve('src/preview-assets/image.png'));
  const media=page.locator('main [data-record-media]');await expect(media).toHaveCount(1,{timeout:20000});await media.locator('[data-value-field^="media:"]').click();
  const details=page.getByRole('dialog',{name:'Edit media details',exact:true});await details.locator('[data-media-detail="sharePdf"]').check();await expect(details.locator('[data-media-detail="share"]')).not.toBeChecked();await saveRecordValue(details);
  await saveNewRecord(page);await expect(page.locator('.record-editing h1')).toHaveText('New visibility decisions',{timeout:20000});
  const saved=(await fixture.book.storage.read()).book.entries.find(item=>item.id===recordId);
  expect(saved).toMatchObject({share:true,sharePdf:true,publication:{pdf:{body:false},website:{body:true}}});
  expect(saved.sections.at(-1)).toMatchObject({title:'Calibration detail',share:false,sharePdf:true});expect(saved.attachments.at(-1)).toMatchObject({share:false,sharePdf:true});
  await page.reload();await expect(page.locator('.record-editing [data-record-publication]')).toContainText('Available for publication');
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});}
});
