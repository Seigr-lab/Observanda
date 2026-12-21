import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {revealInEditor} from './record-editor-helper.js';

test('an included draft says that it is withheld until its progress changes',async({page},info)=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-draft-availability-'));
 const f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].status='draft';return list;}}),record=f.records[0];
 const app=await testServer({root:f.root??directory,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id);
  await expect(page.locator('.record-editing h1')).toHaveText(record.title);
  const availability=page.locator('[data-record-publication]').first(),withheld='Included, but withheld while the record is a draft';
  await revealInEditor(page,availability);await expect(availability).toContainText(withheld);
  await availability.screenshot({path:info.outputPath('draft.png')});
  const edit=page.locator('[data-action="record-value-edit"][data-value-field="status"]').first();await revealInEditor(page,edit);await edit.click();
  const dialog=page.getByRole('dialog');await dialog.locator('[data-record-value]').selectOption('completed');await dialog.getByRole('button',{name:'Save',exact:false}).first().click();
  await expect(dialog).toBeHidden();await revealInEditor(page,availability);
  await expect(availability).not.toContainText(withheld);await expect(availability).toContainText('Available for publication');
  await availability.screenshot({path:info.outputPath('finished.png')});
 }finally{await app.close();await f.close?.();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
