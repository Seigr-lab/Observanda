import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {startServer} from '../../src/server.js';
import {websiteLibraryState,websiteWithRecords} from './website-preparation-helper.js';
import {navigate} from './preferences-helper.js';

// The Publishing menu entry opens a page of its own: every website and PDF document with
// where it is published, when and its state, and buttons that open the existing steps.
test('the Publishing page lists every website and PDF document and opens their publish steps',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(30000);await page.setViewportSize({width:1366,height:720});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-publishing-page-')),f=await labBookWorkspace(directory);
 const app=await startServer({root:f.root,port:0,headless:true,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
 try{
  await page.goto(app.url);await page.getByRole('button',{name:'Menu',exact:true}).waitFor({state:'visible'});
  await expect.poll(async()=>await websiteLibraryState(f.workspace),{timeout:60000}).toBe('ready');
  const book={id:f.book.workspaceId,notebooks:[{id:f.book.id,projectId:f.project.id}]};
  await websiteWithRecords(f.workspace,book,f.records.filter(entry=>entry.share));
  await navigate(page,'Publishing');const main=page.locator('main');
  await expect(page).toHaveURL(/#\/publishing$/);
  await expect(main.getByRole('heading',{level:1,name:'Publishing',exact:true})).toBeVisible();
  await expect(page.locator('#main-navigation').getByRole('button',{name:'Publishing',exact:true})).toHaveAttribute('aria-current','page');
  // The website's row says where it goes, when it was last published and its state.
  const row=main.locator('[data-publishing-site]').filter({hasText:'Field notes'});
  await expect(row).toContainText('Not chosen yet');await expect(row).toContainText('Never');await expect(row).toContainText('Not published');
  await expect(main.getByRole('heading',{name:'PDF documents',exact:true})).toBeVisible();
  await expect(main.getByText('No PDF documents yet.',{exact:true})).toBeVisible();
  await expect(main.getByRole('button',{name:'Open PDF editor',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  // Reloading keeps the page: its address is not the website editor's.
  await page.reload();await expect(main.getByRole('heading',{level:1,name:'Publishing',exact:true})).toBeVisible();await expect(page).toHaveURL(/#\/publishing$/);
  // Publish opens the website's reviewed publish steps, and Back returns to the page.
  await row.getByRole('button',{name:'Publish Field notes',exact:true}).click();
  await expect(page).toHaveURL(/\/websites\/[a-f0-9-]{36}\/publishing$/,{timeout:60000});
  await expect(page.locator('[data-website-files-app]')).toBeVisible();
  await page.goBack();await expect(main.getByRole('heading',{level:1,name:'Publishing',exact:true})).toBeVisible();
  // The sign-ins for GitHub and servers are one step away.
  await main.getByRole('button',{name:'GitHub and server sign-ins',exact:true}).click();
  await expect(page).toHaveURL(/#\/preferences\/integrations$/);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
