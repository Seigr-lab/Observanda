import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {largeLabBookFixture} from '../large-catalogue-fixture.js';
import {setRecordTitle} from './record-editing-helper.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {startServer} from '../../src/server.js';
test('a catalogue above the complete-document budget opens, reads, edits and reloads through bounded app routes',async({page})=>{
 test.setTimeout(240000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-large-app-')),read=ResearchCatalogue.prototype.read;
 let f,app;const errors=[],fullPages=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(new URL(request.url()).pathname.endsWith('/workspace/read/page'))fullPages.push(request.url());});
 try{
  // A lab book above the complete-document budget.
  f=await largeLabBookFixture(directory,{count:80,size:40000});
  ResearchCatalogue.prototype.read=()=>{throw Error('App attempted a complete research document');};
  app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.goto(app.url);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
  const selected=f.records.at(-1);
  await page.evaluate(id=>location.hash=id,'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+selected.id+'/read');
  await expect(page.getByRole('heading',{name:selected.title,exact:true})).toBeVisible();
  await setRecordTitle(page,'Edited in a large catalogue');
  await page.reload();await expect(page.getByRole('heading',{name:'Edited in a large catalogue',exact:true})).toBeVisible();
  expect(fullPages).toEqual([]);expect(errors).toEqual([]);
  const source=await f.book.storage.catalogue(store=>store.recordSelection([selected.id]));
  expect(source.recordScope.total).toBe(80);expect(source.book.entries[0].body).toBe(selected.body);
  // The project holding the large lab book stays editable (renaming it renames its folder, so it comes last).
  await page.evaluate(id=>location.hash='#/owners/'+id+'/projects/'+id,f.project.id);
  await page.locator('main').getByRole('button',{name:'Settings',exact:true}).click();
  const dialog=page.locator('#dialog');await dialog.getByLabel('Name',{exact:true}).fill('Large project continued');
  await dialog.getByRole('button',{name:'Save project',exact:true}).click();
  await expect(dialog).not.toBeVisible();await expect(page.locator('main h1')).toHaveText('Large project continued');expect(fullPages).toEqual([]);expect(errors).toEqual([]);
 }finally{ResearchCatalogue.prototype.read=read;await app?.close();if(f)await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
});
