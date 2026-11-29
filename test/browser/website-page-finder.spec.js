import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {websitePageFinder} from './website-page-helper.js';

// A large site as lab book publishing makes one: a few pages of its own and hundreds of
// entry pages in one folder per lab book, titled "Entry · Lab book · Project".
const page=(title,h1)=>'<!doctype html><html lang="en"><head><title>'+title+'</title></head><body><main><h1>'+h1+'</h1></main></body></html>';
const books=[['historical','Historical investigations'],['seigrasm','Assembler'],['hyphos','Hyphos']];
function files(){
 const map=new Map([['index.html',page('Home','Home')],['studio.html',page('Studio','Studio')],['about.html',page('About us','About us')],['contact.html',page('Contact','Contact')]]);
 for(const [folder,book] of books)for(let n=0;n<200;n++){const name='Entry '+String(n).padStart(3,'0')+(n===42?' RP1 converter timing':'');map.set('records/'+folder+'/entry-'+n+'.html',page(name+' · '+book+' · Field lab',name));}
 return map;
}

test('a page is found among hundreds by typing, in groups sorted by name, with the keyboard',async({page:browser})=>{
 const page=browser;test.setTimeout(150000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-page-finder-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Page finder'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Field lab',files:files()});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const finder=websitePageFinder(page),toggle=finder.getByRole('button',{name:/^Page:/}),canvas=page.frameLocator('#website-files-canvas');
  await expect(canvas.locator('h1')).toHaveText('Home');
  await expect(toggle).toHaveText('Page: Home');await expect(finder).toHaveAttribute('data-current','index.html');
  // The search opens with its field ready; the site's own pages come first, then one group per lab book, each sorted by name.
  await toggle.click();const panel=finder.getByRole('dialog',{name:'Find a page'}),search=panel.getByRole('searchbox',{name:'Find a page'});
  await expect(search).toBeFocused();
  await expect(panel.locator('.website-page-finder-group h3')).toHaveText(['Website pages 4','Assembler · Field lab 200']);
  await expect(panel.locator('.website-page-finder-group').first().locator('button>span')).toHaveText(['About us','Contact','Home','Studio']);
  await expect(panel.locator('[aria-current=page]')).toHaveText(/Home/);
  // Hundreds of matches are not all drawn at once: the list says how to narrow it.
  await expect(panel.getByText('Showing 100 of 604 pages. Type more to narrow the list.',{exact:true})).toBeVisible();
  await page.screenshot({path:test.info().outputPath('finder-open.png')});
  // Words in any order, in titles or file names, without accents mattering.
  await search.fill('timing rp1');
  await expect(panel.locator('[data-page-finder-open]')).toHaveCount(3);
  await expect(panel.locator('.website-page-finder-group h3')).toHaveText(['Assembler · Field lab 1','Historical investigations · Field lab 1','Hyphos · Field lab 1']);
  await search.fill('hyphos/entry-42');await expect(panel.locator('[data-page-finder-open]')).toHaveCount(1);
  await search.fill('Ábout');await expect(panel.locator('[data-page-finder-open]')).toHaveText(/About us/);
  await search.fill('no such page');await expect(panel.getByText('No page matches.',{exact:true})).toBeVisible();
  // The keyboard: the arrows move through the results, Enter opens, Escape closes and returns to the button.
  await search.fill('rp1 historical');await page.keyboard.press('ArrowDown');
  await expect(panel.locator('[data-page-finder-open]').first()).toBeFocused();await page.keyboard.press('Enter');
  await expect(canvas.locator('h1')).toHaveText('Entry 042 RP1 converter timing');
  await expect(finder).toHaveAttribute('data-current','records/historical/entry-42.html');await expect(toggle).toHaveText('Page: Entry 042 RP1 converter timing');
  await toggle.click();await expect(search).toHaveValue('rp1 historical');await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);await expect(toggle).toBeFocused();
  // Enter in the search opens the first result; a click elsewhere closes the search.
  await toggle.click();await search.fill('studio');await page.keyboard.press('Enter');await expect(canvas.locator('h1')).toHaveText('Studio');
  await toggle.click();await expect(panel).toBeVisible();await page.locator('.website-sidebar').click({position:{x:20,y:20}});await expect(panel).toHaveCount(0);
  // In a smaller window the search keeps inside the window.
  await page.setViewportSize({width:1366,height:720});await toggle.click();
  expect(await panel.evaluate(node=>{const box=node.getBoundingClientRect();return box.right<=innerWidth&&box.bottom<=innerHeight;})).toBe(true);
  await page.screenshot({path:test.info().outputPath('finder-1366.png')});
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
