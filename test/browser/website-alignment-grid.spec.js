import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';

// The alignment grid is an editing aid: it lies over the canvas at the chosen spacing, follows the page
// as it scrolls, lets clicks through to the page, and never reaches the saved site or its preview.
test('the editor shows an alignment grid over the page that is never saved into the site',async({page})=>{
 test.setTimeout(120000);
 await page.setViewportSize({width:1366,height:900});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-alignment-grid-'));
 let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Field station'));
  const html='<!doctype html><html lang="en"><head><title>Field station</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Field station</h1><p id="note">Observations from the meadow.</p><div id="tall"></div></main></body></html>';
  const store=new WebsiteFileStore(fixture.workspace),created=await store.create({name:'Field station',html,css:'body{margin:0;background:#fff}#tall{height:3000px}'});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),layer=page.locator('[data-viewport-grid-layer]');
  await expect(canvas.locator('#note')).toBeVisible();
  await expect(layer).toBeHidden();
  // The grid is chosen in the screen size menu, next to the width and zoom, and says it is never published.
  const menu=page.locator('[data-website-site-menu="size"]');await menu.locator('summary').click();
  const grid=page.getByRole('combobox',{name:'Grid',exact:true});
  await expect(grid).toHaveValue('0');await expect(grid.locator('xpath=..')).toHaveAttribute('title','Shown only while editing; never part of the website.');
  await grid.selectOption('24');await menu.locator('summary').click();
  await expect(layer).toBeVisible();
  const box=await page.locator('#website-files-canvas').boundingBox(),scale=box.width/1440;
  const size=await layer.evaluate(node=>node.style.backgroundSize);
  expect(parseFloat(size)).toBeCloseTo(24*scale,3);
  // The grid covers the canvas and lets clicks through: the paragraph under it is selected.
  const covered=await layer.boundingBox();expect(Math.abs(covered.x-box.x)).toBeLessThan(1);expect(Math.abs(covered.width-box.width)).toBeLessThan(1);
  const note=await canvas.locator('#note').boundingBox();await page.mouse.click(note.x+note.width/2,note.y+note.height/2);
  await expect(page.locator('[data-layer-trail] [aria-current]')).toHaveText('Observations from the meadow.');
  await page.screenshot({path:test.info().outputPath('grid.png')});
  // Scrolling the page moves the grid with it.
  await canvas.locator('body').evaluate(()=>window.scrollTo(0,100));
  await expect.poll(()=>layer.evaluate(node=>parseFloat(node.style.backgroundPosition.split(' ')[1]))).toBeCloseTo(-(100*scale)%(24*scale),3);
  // Turning it off removes it.
  await menu.locator('summary').click();await grid.selectOption('0');await menu.locator('summary').click();await expect(layer).toBeHidden();
  await menu.locator('summary').click();await grid.selectOption('16');await menu.locator('summary').click();await expect(layer).toBeVisible();
  // The saved site holds no trace of it, and the saved-site preview offers no grid.
  await canvas.locator('#note').click();await page.keyboard.press('End');await page.keyboard.type(' Dry weather.');
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(created.site.id);expect(saved.html).toContain('Observations from the meadow. Dry weather.');
  for(const content of [saved.html,saved.css])expect(content).not.toMatch(/grid-layer|website-files-grid|linear-gradient/);
  await page.getByRole('button',{name:'Preview saved website',exact:true}).click();
  await expect(page.frameLocator('#website-files-preview').locator('#note')).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Grid',exact:true})).toHaveCount(0);
  await expect(page.locator('[data-viewport-grid-layer]:visible')).toHaveCount(0);
 }finally{await app?.close();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
