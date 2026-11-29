import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {RecordWriting} from '../../src/record-writing.js';

test('publication permissions are saved with the lab book and its writing sections',async({page},info)=>{
 test.setTimeout(120000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-publication-controls-')),f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].sections=[{id:randomUUID(),title:'Internal method',body:'Retained internal observation.'}];return list;}}),record=f.records[0],notebook=f.book,app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id+'/read');
  await page.getByRole('button',{name:'Edit record',exact:true}).click();
  await page.locator('.record-editing [data-action="writing-edit"][data-section="'+record.sections[0].id+'"]').click();
  const dialog=page.getByRole('dialog',{name:'Edit writing section',exact:true}),permission=dialog.getByRole('checkbox',{name:'Allow this section on websites',exact:true});
  await expect(permission).toBeChecked();await permission.uncheck();
  await expect(dialog.locator('[data-writing-status]')).toHaveText('Recovery checkpoint saved.');
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  const target={workspaceId:f.book.workspaceId,recordId:record.id,sectionId:record.sections[0].id};
  expect((await new RecordWriting(f.book.storage).read(target)).value.share).toBe(false);
  await page.reload();await expect(page.locator('.record-editing')).toBeVisible();
  await page.locator('.record-editing [data-action="writing-edit"][data-section="'+record.sections[0].id+'"]').click();await expect(permission).not.toBeChecked();
  await page.screenshot({path:info.outputPath('section-publication-permission.png')});await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.goto(app.origin+'/#/owners/'+f.project.id+'/projects/'+f.project.id);
  await page.locator('.project-notebook').filter({hasText:notebook.title}).getByRole('button',{name:'Lab book settings',exact:true}).click();
  const settings=page.locator('#notebook-config-form');await settings.getByRole('checkbox',{name:'Allow web publishing from this lab book',exact:true}).uncheck();
  await settings.getByRole('button',{name:'Save lab book',exact:true}).click();await expect(settings).not.toBeVisible();
  expect((await f.book.storage.outline()).metadata.notebooks.find(n=>n.id===notebook.id).share).toBe(false);
  await page.reload();await page.locator('.project-notebook').filter({hasText:notebook.title}).getByRole('button',{name:'Lab book settings',exact:true}).click();
  await expect(settings.getByRole('checkbox',{name:'Allow web publishing from this lab book',exact:true})).not.toBeChecked();expect(errors).toEqual([]);
 }finally{await page.close();await app.close();await f.close();if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('observanda-publication-controls-'))throw Error('Unexpected disposable path');await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
