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

// Five pictures of different shapes, as real photographs have, each with a caption.
const shapes=[[1200,800,'#2f6f4f'],[800,1200,'#7a4b2a'],[1000,1000,'#3b5b8c'],[1600,900,'#8c3b5b'],[900,1200,'#5b8c3b']];
const picture=([width,height,colour])=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><rect width="100%" height="100%" fill="'+colour+'"/><circle cx="50%" cy="50%" r="18%" fill="#fff" opacity=".5"/></svg>';
const figure=(n)=>'<figure><a data-gallery-image href="pictures/p'+n+'.svg"><img src="pictures/p'+n+'.svg" alt="Habitat '+(n+1)+'" width="'+shapes[n][0]+'" height="'+shapes[n][1]+'"></a><figcaption>Habitat '+(n+1)+'</figcaption></figure>';
const html='<!doctype html><html lang="en"><head><title>Reserve</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Insect Reserve</h1><section><h2>Habitats</h2><div class="site-gallery gallery-columns-3" data-image-gallery>'+shapes.map((_,n)=>figure(n)).join('')+'</div></section></main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:70rem;margin:auto;padding:24px}';

test('a gallery takes a modern look from a ready-made style and adjustments, without code',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-gallery-look-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Gallery look'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Reserve',files:new Map([['index.html',html],['style.css',css],...shapes.map((shape,n)=>['pictures/p'+n+'.svg',picture(shape)])])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const files=page.locator('[data-website-files-app]'),canvas=page.frameLocator('#website-files-canvas'),gallery=canvas.locator('[data-image-gallery]');
  await expect(gallery.locator('img')).toHaveCount(5);
  await files.getByRole('button',{name:'Image gallery',exact:true}).first().click();
  // The page's gallery opens in its Edit section, where its look is chosen.
  const tool=page.locator('[data-website-gallery-settings]'),style=tool.getByLabel('Style',{exact:true});
  // A gallery made before these choices keeps the classic grid and shows it as its style.
  await expect(style).toHaveValue('classic');
  // The canvas redraws the page after each change; a picture is shown once it has loaded again.
  const shot=async name=>{await gallery.scrollIntoViewIfNeeded();await expect.poll(()=>gallery.evaluate(node=>[...node.querySelectorAll('img')].every(img=>img.complete&&img.naturalWidth>0)),{timeout:15000}).toBe(true);await page.waitForTimeout(800);await page.screenshot({path:test.info().outputPath(name+'.png')});};
  const look=()=>gallery.evaluate(node=>{const view=node.ownerDocument.defaultView,box=view.getComputedStyle(node),first=node.querySelector('figure'),image=node.querySelector('img'),caption=node.querySelector('figcaption');
   return {display:box.display,columns:box.columnCount,flow:box.gridAutoFlow,overflow:box.overflowX,span:view.getComputedStyle(first).gridColumnStart,ratio:view.getComputedStyle(image).aspectRatio,radius:view.getComputedStyle(image).borderTopLeftRadius,caption:view.getComputedStyle(caption).position,scrolls:node.scrollWidth>node.clientWidth+1};});
  // Masonry: pictures keep their shape and stack in three columns.
  await style.selectOption({label:'Masonry wall'});
  await expect(gallery).toHaveClass(/gallery-layout-masonry/);
  await expect.poll(async()=>(await look()).columns).toBe('3');
  await shot('masonry');
  // Featured first: the first picture takes a double tile; tiles are square, captions over the picture.
  await style.selectOption({label:'Featured first'});
  await expect.poll(async()=>(await look()).span).toBe('span 2');expect((await look()).ratio).toBe('1 / 1');expect((await look()).caption).toBe('absolute');
  await shot('featured');
  // Film strip: one row that scrolls sideways.
  await style.selectOption({label:'Film strip'});
  await expect.poll(async()=>(await look()).flow).toBe('column');
  await shot('strip');
  // Soft cards, then one adjustment: the style becomes the author's own.
  await style.selectOption({label:'Soft cards'});
  await expect.poll(async()=>(await look()).radius).toBe('20px');
  await tool.getByText('Adjust the look',{exact:true}).click();
  await tool.getByLabel('When a visitor points at a picture',{exact:true}).selectOption({label:'Grey turns to colour'});
  await expect(style).toHaveValue('');await expect(style.locator('option:checked')).toHaveText('Your own style');
  await expect(tool.locator(':scope>details')).toHaveAttribute('open','');
  await expect.poll(()=>gallery.locator('img').first().evaluate(img=>img.ownerDocument.defaultView.getComputedStyle(img).filter)).toBe('grayscale(1)');
  await shot('cards-colour');
  // The look is saved with the page, and its rules go into the site's stylesheet once.
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(files.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(id);
  expect(saved.html).toMatch(/class="site-gallery gallery-columns-3 gallery-shape-landscape gallery-gap-large gallery-corners-round gallery-hover-colour"/);
  expect(saved.css.split('.site-gallery.gallery-layout-masonry{display:block').length).toBe(2);
  // The sidebar holds the controls in a smaller window too.
  await page.setViewportSize({width:1366,height:720});
  expect(await page.locator('.website-sidebar').evaluate(node=>{const right=node.getBoundingClientRect().right;return [...node.querySelectorAll('*')].filter(child=>child.getClientRects().length&&child.getBoundingClientRect().right>right+1).length;})).toBe(0);
  await page.screenshot({path:test.info().outputPath('controls-1366.png')});
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
