import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';

// Two records can read alike (an agent may create the same record twice). Each record's page shows its ID and
// when it was created and last changed, so the person can tell them apart, and search finds a record by its ID.
test('a record shows its ID with when it was created and last changed, and is found by its ID',async({page,context})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-identity-')),f=await labBookWorkspace(directory);
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 try{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:app.origin});
  const stored=(await f.book.storage.read()).book.entries,record=stored.find(entry=>entry.title==='Watching a seed unfold'),other=stored.find(entry=>entry.id!==record.id);
  await page.goto(app.url);
  await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id+'/read');
  const reader=page.locator('.record-reader');await expect(reader.getByRole('heading',{level:1,name:record.title,exact:true})).toBeVisible({timeout:60000});
  const identity=reader.locator('.record-document-head .record-identity');
  await expect(identity).toContainText('Created');await expect(identity).toContainText('Last changed');await expect(identity.locator('code')).toHaveText(record.id);
  await expect(identity.locator('time').first()).toHaveAttribute('datetime',record.createdAt);await expect(identity.locator('time').nth(1)).toHaveAttribute('datetime',record.updatedAt);
  // The time is written out for the reader, in the app's language.
  await expect(identity.locator('time').first()).toHaveText(new Date(record.createdAt).toLocaleString('en',{dateStyle:'medium',timeStyle:'short'}));
  await identity.getByRole('button',{name:'Copy ID',exact:true}).click();
  await expect(page.getByText('Record ID copied.',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(record.id);
  // Find anything takes the whole ID, or its first eight characters, and finds only that record.
  const dialog=page.getByRole('dialog',{name:'Find anything',exact:true}),field=dialog.getByRole('combobox',{name:'Find anything',exact:true}),options=dialog.getByRole('option');
  for(const search of [record.id,record.id.slice(0,8)]){
   await page.keyboard.press('Control+k');await expect(field).toBeFocused();await field.fill(search);
   await expect(options.filter({hasText:record.title})).toHaveCount(1);await expect(options.filter({hasText:other.title})).toHaveCount(0);
   await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
  }
  expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
