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

// A page whose first section holds a heading and several paragraphs, as a typical
// introduction does, followed by a long section with a link to another page.
const html='<!doctype html><html lang="en"><head><title>Reserve</title><link rel="stylesheet" href="style.css"></head><body><header><a href="index.html">Site.</a></header><main>'+
 '<section class="intro"><p class="kicker">02 / Nature</p><h1>Insect Reserve</h1><p class="lead">A small living ecosystem in the forest.</p><p>It began with beekeeping, and the hives are one part of it.</p><p>It is not a sealed-off reserve. It stays part of the forest.</p><p>The reserve lies in Nordic boreal forest, mostly spruce, in hilly terrain.</p></section>'+
 '<section class="habitats"><h2>Habitats</h2><p>Stone, wood and plants. <a href="habitats.html">More about habitats</a></p>'+'<p>A habitat of stone and dead wood.</p>'.repeat(30)+'</section></main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:70rem;margin:auto;padding:24px}.intro p{max-width:34rem}section{padding:2rem 0}';

test('an element dropped beside the text of a section becomes a column there, and the page stays readable while its tool is open',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-element-drop-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Element drop'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Reserve',files:new Map([['index.html',html],['style.css',css],['habitats.html','<!doctype html><html><head><title>Habitats</title></head><body><h1>Habitats page</h1></body></html>']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.text().startsWith('DROPDBG')||m.type()==='error')console.log(m.text());});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const files=page.locator('[data-website-files-app]'),canvas=page.frameLocator('#website-files-canvas'),intro=canvas.locator('section.intro');
  await expect(intro.locator('p').nth(2)).toBeVisible();
  const card=key=>page.locator('.element-card[data-block="'+key+'"]');
  // Dropped in the empty space to the right of the introduction's text, the gallery
  // becomes a column beside that text, inside the same section.
  const box=await intro.boundingBox(),text=await intro.locator('p').nth(2).boundingBox();
  await card('gallery').dragTo(intro,{targetPosition:{x:box.width-40,y:text.y-box.y+text.height/2}});
  const columns=intro.locator(':scope>.website-columns');
  await expect(columns.locator(':scope>div')).toHaveCount(2);
  await expect(columns.locator(':scope>div').first().locator('h1')).toHaveText('Insect Reserve');
  await expect(columns.locator(':scope>div').first().locator('p')).toHaveCount(5);
  await expect(columns.locator(':scope>div').nth(1).locator('[data-image-gallery]')).toHaveCount(1);
  await expect(canvas.locator('section.habitats [data-image-gallery]')).toHaveCount(0);
  await page.screenshot({path:test.info().outputPath('gallery-beside-text.png')});
  // The new gallery opens in its Edit section, ready for pictures.
  await expect(page.locator('[data-website-gallery-settings]').getByRole('heading',{name:'Pictures (0)',exact:true})).toBeVisible();
  // A site tool opens beside the page: its headings keep the sidebar's scale,
  // and the page can still be scrolled and read, without following its links.
  await page.locator('.website-sidebar').getByRole('button',{name:'Website pages',exact:true}).click();await page.getByRole('button',{name:'Save and continue',exact:true}).click();
  const tool=files.locator('.website-sidebar-section.website-files-dock .panel').first();await expect(tool).toBeVisible();
  const sizes=await page.evaluate(()=>{const label=document.querySelector('.website-sidebar-label'),heading=document.querySelector('.website-sidebar-section.website-files-dock .panel h2,.website-sidebar-section.website-files-dock .panel h3');return [getComputedStyle(label).fontSize,getComputedStyle(heading).fontSize];});
  expect(sizes[1]).toBe(sizes[0]);
  expect(await page.locator('#website-files-canvas').evaluate(frame=>frame.inert)).toBe(false);
  const frameBox=await page.locator('#website-files-canvas').boundingBox();await page.mouse.move(frameBox.x+frameBox.width/2,frameBox.y+frameBox.height/2);
  await page.mouse.wheel(0,500);
  await expect.poll(()=>canvas.locator('html').evaluate(root=>root.ownerDocument.scrollingElement.scrollTop)).toBeGreaterThan(0);
  await canvas.locator('section.habitats a').click();await page.waitForTimeout(500);
  await expect(canvas.getByText('Habitats page',{exact:true})).toHaveCount(0);
  await page.screenshot({path:test.info().outputPath('tool-open.png')});
  // Back on the page, a paragraph dropped on the lower half of a paragraph goes right after it.
  await files.getByRole('button',{name:'Back to the page',exact:true}).first().click();
  const lead=intro.locator('p.lead'),leadBox=await lead.boundingBox();
  await card('paragraph').dragTo(lead,{targetPosition:{x:20,y:leadBox.height-3}});
  await expect(lead.locator('xpath=following-sibling::*[1]')).toHaveText('Write your text here.');
  await files.getByRole('button',{name:'Save website',exact:true}).click();await expect(files.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(id);
  expect(saved.html).toMatch(/<section class="intro"><div class="website-columns"><div><p class="kicker">/);
  expect(saved.html).toMatch(/data-image-gallery/);
  expect(saved.css).toContain('.website-columns{display:grid');
  // In smaller desktop windows the editor keeps to the window, and the columns still show side by side or stack.
  for(const [width,height] of [[1366,720],[800,600]]){
   await page.setViewportSize({width,height});await canvas.locator('section.intro').scrollIntoViewIfNeeded();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   const sidebar=await page.locator('.website-sidebar').evaluate(node=>{const box=node.getBoundingClientRect();return {width:Math.round(box.width),wider:[...node.querySelectorAll('*')].filter(child=>child.getClientRects().length&&child.getBoundingClientRect().right>box.right+1).map(child=>child.localName+'.'+child.className+' '+Math.round(child.getBoundingClientRect().right)).slice(0,5)};});
   expect(sidebar.wider,'sidebar at '+width+' is '+sidebar.width+' wide').toEqual([]);
   await page.screenshot({path:test.info().outputPath('columns-'+width+'.png')});
  }
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
