import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {LabBookRegistry} from '../../src/lab-book-registry.js';

// A project with two lab books in their own stores: "Field journal" with three records and an empty "Inventory".
async function setup(page){
 const dir=await mkdtemp(path.join(os.tmpdir(),'observanda-lab-book-deletion-'));
 const f=await labBookWorkspace(dir),inventory=await f.addLabBook(f.project,'Inventory'),registry=new LabBookRegistry(f.project.storage);
 const app=await startServer({root:f.root,port:0,preferencesFile:path.join(dir,'preferences.json'),deviceStore:f.deviceStore});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const books=async()=>(await registry.list()).items.map(item=>item.labBookId).sort();
 const open=async book=>{
  await page.locator('#workspace-navigation [data-action=open-project][data-id="'+f.project.id+'"]').click();await expect(page.locator('main h1')).toHaveText(f.project.title);
  await page.locator('#workspace-navigation [data-action=filter-notebook][data-id="'+book.id+'"]').click();await expect(page.locator('main h1')).toHaveText(book.title,{timeout:15000});
 };
 await page.goto(app.url);await expect(page.locator('main h1')).toBeVisible();
 return {dir,f,inventory,app,errors,books,open,async close(){await app.close();await f.close();await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});}};
}
const click=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();

test('empty lab books can be deleted without losing drafts on cancel or disturbing the project',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(10000);
 const s=await setup(page),{f,inventory}=s,dialog=page.locator('#dialog'),main=page.locator('main');
 try{
  await s.open(inventory);
  // The window title follows the page heading.
  await expect(page).toHaveTitle('Inventory · Observanda');
  await page.evaluate(()=>{document.querySelectorAll('.tree-project').forEach(n=>n.open=true);window.keptProjects=[...document.querySelectorAll('.tree-project')];});
  await click(main,'Lab book settings');
  await dialog.getByLabel('Lab book name',{exact:true}).fill('Unsaved name');
  await click(dialog,'Delete lab book');
  await expect(dialog).toContainText('This lab book is empty.');
  // The confirmation names the lab book in its question.
  await expect(dialog).toContainText('Delete Inventory from');
  await click(dialog,'Cancel');
  await expect(dialog.getByLabel('Lab book name',{exact:true})).toHaveValue('Unsaved name');
  expect(await s.books()).toEqual([f.book.id,inventory.id].sort());
  await dialog.getByLabel('Lab book name',{exact:true}).fill('Inventory');
  await page.screenshot({path:path.join(s.dir,'settings-desktop.png')});
  await click(dialog,'Delete lab book');
  await page.screenshot({path:path.join(s.dir,'delete-empty-desktop.png')});
  await click(dialog,'Delete lab book');await expect(dialog).not.toBeVisible({timeout:60000});
  await expect(main.locator('h1')).toHaveText(f.project.title);
  await expect.poll(s.books,{timeout:60000}).toEqual([f.book.id]);
  await expect(page.locator('#workspace-navigation [data-action=filter-notebook][data-id="'+inventory.id+'"]')).toHaveCount(0);
  expect(await page.evaluate(()=>keptProjects.every(n=>n.isConnected&&n.open))).toBe(true);
  await page.reload();await expect(main.locator('h1')).toHaveText(f.project.title,{timeout:15000});
  await expect(main.locator('[data-lab-book-directory]')).not.toContainText('Inventory');await expect(main.locator('[data-lab-book-directory]')).toContainText(f.book.title);
  // A new lab book that is not saved yet has nothing to delete.
  await click(main,'New lab book');await expect(dialog.getByRole('button',{name:'Delete lab book',exact:true})).toHaveCount(0);
  await click(dialog,'Cancel');
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('populated lab books require an explicit records decision and can be deleted in a narrow window',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(10000);
 const s=await setup(page),{f,inventory}=s,dialog=page.locator('#dialog'),main=page.locator('main');
 try{
  await s.open(f.book);
  await click(main,'Lab book settings');await click(dialog,'Delete lab book');
  await expect(dialog).toContainText('Delete '+f.book.title+' from');
  const disposition=dialog.getByLabel('What should happen to its records?',{exact:true});
  await expect(disposition).toHaveValue('');
  // A lab book is its own store: its records go with it, so there is nowhere to move them.
  await expect(disposition.locator('option[value="move"]')).toHaveCount(0);
  await click(dialog,'Delete lab book');await expect(dialog).toBeVisible();
  expect(await s.books()).toEqual([f.book.id,inventory.id].sort());
  await click(dialog,'Cancel');await click(dialog,'Cancel');await expect(dialog).not.toBeVisible();
  await page.setViewportSize({width:800,height:600});
  await click(main,'Lab book settings');
  await expect(dialog.getByRole('button',{name:'Delete lab book',exact:true})).toBeVisible();
  expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
  await page.screenshot({path:path.join(s.dir,'settings-mobile.png')});
  await click(dialog,'Delete lab book');
  await dialog.getByLabel('What should happen to its records?',{exact:true}).selectOption('delete');
  await expect(dialog).toContainText('all its records');
  expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
  await page.screenshot({path:path.join(s.dir,'delete-records-mobile.png')});
  await click(dialog,'Delete lab book');await expect(dialog).not.toBeVisible({timeout:60000});
  await expect(main.locator('h1')).toHaveText(f.project.title);
  await expect.poll(s.books,{timeout:60000}).toEqual([inventory.id]);
  await page.reload();await expect(main.locator('h1')).toHaveText(f.project.title,{timeout:15000});
  await expect(main.locator('[data-lab-book-directory]')).not.toContainText(f.book.title);await expect(main.locator('[data-lab-book-directory]')).toContainText('Inventory');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});
