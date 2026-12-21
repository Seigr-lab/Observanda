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

// Two product cards with drawn placeholders: the first gets a new picture, the second reuses it
// from the website's own pictures, and the same picture becomes the section's background.
const placeholder=name=>'<svg class="picture" role="img" aria-label="'+name+': picture to come" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect x="1" y="1" width="398" height="498" fill="#ebe8df"/></svg>';
const card=name=>'<li class="product-card">'+placeholder(name)+'<span class="product-name">'+name+'</span></li>';
const html='<!doctype html><html lang="en"><head><title>Instruments</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Instruments</h1><section class="lineup"><h2>Effects</h2><ul class="products">'+card('Kråka')+card('Kua')+'</ul></section></main></body></html>';
const css='body{margin:0}.products{display:grid;grid-template-columns:repeat(2,1fr);gap:1rem;list-style:none;padding:0}.product-card .picture,.product-card img{display:block;inline-size:100%;aspect-ratio:4 / 5}';

test('a picture already in the website is chosen by seeing it, for a part and for a background',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-picture-library-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Picture library'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Instruments',files:new Map([['index.html',html],['style.css',css]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')errors.push('failed '+r.failure()?.errorText+' '+r.url());});page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),tools=page.locator('[data-website-element-tools]'),cards=canvas.locator('.product-card');
  await expect(cards.first()).toBeVisible();
  // The first card gets a new picture, added from this computer in the same dialog, and the website is saved with it.
  const chooser=page.getByRole('dialog',{name:'Pictures in this website'});
  await cards.first().locator('svg').click();await page.getByRole('tab',{name:'Content',exact:true}).click();
  await tools.getByRole('button',{name:'Choose a picture',exact:true}).click();await expect(chooser.getByText('This website has no pictures yet.',{exact:false})).toBeVisible();
  await chooser.getByLabel('Add from this computer',{exact:true}).setInputFiles('src/preview-assets/image.png');await expect(chooser).toBeHidden();
  await expect(cards.first().locator('img.picture')).toHaveCount(1);
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const picture=(await cards.first().locator('img').getAttribute('src'));expect(picture).toMatch(/^pictures\/[a-f0-9-]+\.png$/);
  // The second card reuses it: the website's pictures are shown with the pages that use them, each
  // picture once even when it is saved in several sizes, and it keeps all its sizes.
  await cards.nth(1).locator('svg').click();await page.getByRole('tab',{name:'Content',exact:true}).click();
  await tools.getByRole('button',{name:'Choose a picture',exact:true}).click();
  await expect(chooser).toBeVisible();
  await expect(chooser.getByRole('status')).toHaveText('1–1 of 1');
  const choice=chooser.getByRole('radio',{name:'Picture 1, used on Instruments'});await expect(chooser.getByRole('button',{name:'Use this picture'})).toBeDisabled();
  await page.screenshot({path:test.info().outputPath('picture-chooser.png')});
  await choice.check();await chooser.getByRole('button',{name:'Use this picture'}).click();await expect(chooser).toBeHidden();
  await expect(cards.nth(1).locator('img.picture')).toHaveAttribute('src',picture);await expect(cards.nth(1).locator('img')).toHaveAttribute('srcset',await cards.first().locator('img').getAttribute('srcset'));await expect(cards.nth(1).locator('svg')).toHaveCount(0);
  // Cancelling changes nothing.
  await tools.getByRole('button',{name:'Replace picture',exact:true}).click();await chooser.getByRole('button',{name:'Cancel'}).click();await expect(chooser).toBeHidden();
  // The same picture becomes the section's background from the Style tab.
  await canvas.getByRole('heading',{name:'Effects'}).click();await page.locator('[data-layer-trail] button').last().click();await page.getByRole('tab',{name:'Style',exact:true}).click();
  const style=page.locator('[data-website-visual-inspector]');
  await style.getByText('Background picture and effects',{exact:true}).click();
  await style.getByRole('button',{name:'Choose a picture',exact:true}).click();
  await chooser.getByRole('radio').first().check();await chooser.getByRole('button',{name:'Use this picture'}).click();
  await expect.poll(()=>canvas.locator('section.lineup').evaluate(node=>getComputedStyle(node).backgroundImage)).toContain(picture);
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  // Image, from the Add panel, is chosen in the same dialog and stands in the page like the other pictures.
  await canvas.getByRole('heading',{name:'Effects'}).click();await page.locator('.element-card[data-block="image"]').click();
  await chooser.getByRole('radio').first().check();await chooser.getByRole('button',{name:'Use this picture'}).click();
  const added=canvas.locator('figure.website-picture');await expect(added.locator('img')).toHaveAttribute('src',picture);
  await expect(tools.getByRole('button',{name:'Replace picture',exact:true})).toBeVisible();
  await added.locator('figcaption').click();await page.keyboard.press('End');await page.keyboard.type(' New.');await expect(added.locator('figcaption')).toHaveText('Write a caption here. New.');
  await added.locator('img').click();await expect(tools.getByRole('button',{name:'Replace picture',exact:true})).toHaveCount(1);
  // A gallery takes pictures the website already has, several at a time.
  await page.locator('.element-card[data-block="gallery"]').click();const gallery=page.locator('[data-website-gallery-settings]');
  await gallery.getByRole('button',{name:'Add pictures',exact:true}).click();await chooser.getByRole('checkbox').first().check();await chooser.getByRole('button',{name:'Use these pictures'}).click();
  await expect(gallery.getByRole('heading',{name:'Pictures (1)',exact:true})).toBeVisible();await expect(canvas.locator('.site-gallery a[data-gallery-image]')).toHaveAttribute('href',picture);
  await expect.poll(()=>gallery.locator('img').first().evaluate(node=>node.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({path:test.info().outputPath('image-and-gallery.png')});
  await page.getByRole('button',{name:'Undo',exact:true}).click();await page.getByRole('button',{name:'Undo',exact:true}).click();await page.getByRole('button',{name:'Undo',exact:true}).click();await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(added).toHaveCount(0);
  // Both cards hold the picture, in src and in srcset.
  const saved=await store.open(id);expect(saved.html.match(new RegExp(picture.replace('.','[.]'),'g'))).toHaveLength(4);expect(saved.css).toContain(picture);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
