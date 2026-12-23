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

const page=(title,body)=>'<!doctype html><html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main>'+body+'</main></body></html>';
const home=page('Home','<h1>Field station</h1><p>Read about our prices below.</p><section class="prices"><h2>Prices</h2><p>Day visit: free.</p></section>');
const about=page('About','<h1>About</h1><p>Who we are.</p>');

test('links go to pages, parts of a page, other websites and email addresses, chosen without typing addresses',async({page:editor})=>{
 test.setTimeout(150000);editor.setDefaultTimeout(15000);await editor.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-links-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Links'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Station',files:new Map([['index.html',home],['about.html',about],['style.css','main{padding:1rem}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];editor.on('pageerror',e=>errors.push(e.message));
  await editor.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=editor.frameLocator('#website-files-canvas'),tools=editor.locator('[data-website-element-tools]'),content=()=>editor.getByRole('tab',{name:'Content',exact:true}).click();
  await expect(canvas.getByRole('heading',{name:'Prices',exact:true})).toBeVisible();
  // The prices section gets a link name, so links can go straight to it.
  await canvas.getByRole('heading',{name:'Prices',exact:true}).click();await editor.locator('[data-layer-trail] button').last().click();await content();
  const name=tools.getByLabel('Link name',{exact:true});await name.fill('2 prices');await name.press('Tab');
  await expect(name).toHaveJSProperty('validationMessage','Start with a letter and use only letters, digits, - and _.');
  await name.fill('prices');await name.press('Tab');await expect(canvas.locator('section.prices')).toHaveAttribute('id','prices');
  await expect(tools.getByText('Links go to it with #prices.',{exact:true})).toBeVisible();
  // Selected words link to that part of the page, chosen from a list.
  await canvas.getByText('Read about our prices below.',{exact:true}).click();await editor.keyboard.press('End');await editor.keyboard.press('Shift+Home');await editor.keyboard.press('Control+k');
  const dialog=editor.locator('dialog.website-rich-link-dialog');await expect(dialog).toBeVisible();
  await dialog.getByLabel('Goes to',{exact:true}).selectOption({label:'A part of this page'});await dialog.getByLabel('Part of the page',{exact:true}).selectOption({label:'Prices'});
  await dialog.getByRole('button',{name:'Apply link'}).click();
  await expect(canvas.locator('a[href="#prices"]')).toHaveCount(1);
  await editor.screenshot({path:test.info().outputPath('link-to-part.png')});
  // A button goes to another page of the website, in a new tab.
  const card=editor.locator('.element-card[data-block="actionLink"]');if(!await card.isVisible())await editor.locator('.website-sidebar').getByRole('button',{name:'Elements',exact:true}).click();
  await card.click();const button=editor.locator('dialog[open]');
  await button.getByLabel('Button text',{exact:true}).fill('About us');await button.getByLabel('Goes to',{exact:true}).selectOption({label:'A page of this website'});
  await button.getByLabel('Page',{exact:true}).selectOption({label:'About'});await button.getByLabel('Open in a new tab').check();
  await editor.screenshot({path:test.info().outputPath('button-link.png')});
  await button.getByRole('button',{name:'Apply button',exact:true}).click();
  const aboutLink=canvas.getByRole('link',{name:'About us',exact:true});await expect(aboutLink).toHaveAttribute('href','about.html');await expect(aboutLink).toHaveAttribute('target','_blank');
  // The same choice is offered for a chosen link: a wrong address is refused, a right one applied.
  await aboutLink.click();await content();
  const goes=tools.getByLabel('Goes to',{exact:true}).first();await goes.selectOption({label:'Another website'});
  const web=tools.getByLabel('Web address',{exact:true}).first();await web.fill('not an address');await tools.getByRole('button',{name:'Apply link',exact:true}).first().click();
  await expect(web).toHaveJSProperty('validationMessage','Type a full web address, starting with https://');await expect(aboutLink).toHaveAttribute('href','about.html');
  await web.fill('https://example.org/station');await tools.getByRole('button',{name:'Apply link',exact:true}).first().click();
  await expect(canvas.getByRole('link',{name:'About us',exact:true})).toHaveAttribute('href','https://example.org/station');
  // Renaming the part keeps the links to it working.
  await canvas.getByRole('heading',{name:'Prices',exact:true}).click();await editor.locator('[data-layer-trail] button').last().click();await content();
  await tools.getByLabel('Link name',{exact:true}).fill('visiting-prices');await tools.getByLabel('Link name',{exact:true}).press('Tab');
  await expect(canvas.locator('a[href="#visiting-prices"]')).toHaveCount(1);
  await editor.getByRole('button',{name:'Save website',exact:true}).click();await expect(editor.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=(await store.open(id)).html;
  expect(saved).toContain('<section class="prices" id="visiting-prices">');expect(saved).toContain('href="#visiting-prices"');expect(saved).toMatch(/href="https:\/\/example\.org\/station"[^>]*target="_blank"/);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
