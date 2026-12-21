import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {contentBuffer} from '../../src/file-content.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';

const type=name=>({html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png'})[name.split('.').at(-1)]??'application/octet-stream';
// A drawing as drawing programs save it: a small size of its own, editor data, a comment and a script.
const emblem='<?xml version="1.0" encoding="UTF-8"?>\n<!-- Made in a drawing program -->\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:tool="https://tool.example/ns" tool:version="1" width="24" height="12" onload="window.ran=1"><script>window.ran=1</script><tool:view zoom="2"/><style>.ink{fill:#247a4b}</style><path class="ink" d="M0 0H24V12H0Z" onclick="window.ran=1"/><image href="https://tool.example/track.png" width="1" height="1"/></svg>';
const html='<!doctype html><html lang="en"><head><title>Pedals</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style.css"></head><body><main><header class="intro"><h1>Pedals</h1><div class="mark"><img alt="Mark" src="mark.svg"></div></header><section id="lineup"><div class="card"><img class="photo" alt="Pedal" src="mark.svg"><p>Kråka</p></div></section><p>Words.</p></main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:60rem;margin:auto;padding:24px}img{max-width:100%;height:auto}.mark{text-align:center}#lineup .card img{display:block;width:200px;height:200px;object-fit:cover}';
const mark='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200"><rect width="400" height="200" fill="#456"/></svg>';

test('a picture is resized by its corners or in its properties, and an SVG scales with the screen',async({page,browser})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-size-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app,reader;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Picture sizes'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Pedals',files:new Map([['index.html',html],['style.css',css],['mark.svg',mark]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),size=page.locator('[data-picture-size]'),amount=size.getByRole('spinbutton',{name:'Width',exact:true});
  const picture=canvas.locator('.mark img'),photo=canvas.locator('.card img'),box=item=>item.evaluate(node=>{const r=node.getBoundingClientRect(),p=node.parentElement.getBoundingClientRect();return {w:r.width,h:r.height,share:r.width/p.width*100,left:r.left-p.left,right:p.right-r.right};});
  const corner=async(name,by)=>{
   const handle=canvas.locator('.corner.'+name);await expect(handle).toBeVisible();const at=await handle.boundingBox(),x=at.x+at.width/2,y=at.y+at.height/2;
   await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=6;i++)await page.mouse.move(x+by*i/6,y);return async()=>{await page.mouse.up();};
  };
  await expect(picture).toBeVisible();await expect(canvas.locator('.corner:visible')).toHaveCount(0);

  // A chosen picture has its size first in its properties, and a handle on every corner.
  // Whatever was edited before it, and in whichever tab, a picture shows its size at once and no settings that only words have.
  await canvas.getByText('Words.',{exact:true}).click();await page.getByRole('tab',{name:'Style',exact:true}).click();await expect(page.getByLabel('Text colour',{exact:true})).toBeVisible();
  await picture.click();await page.getByRole('tab',{name:'Style',exact:true}).click();await expect(page.getByLabel('Text colour',{exact:true})).toBeHidden();
  await canvas.getByText('Words.',{exact:true}).click();await picture.click();await expect(size).toBeVisible();
  expect(await page.locator('.website-files-inspection').evaluate(node=>node.scrollWidth-node.clientWidth)).toBe(0);await expect(canvas.locator('.corner:visible')).toHaveCount(4);
  expect(await page.locator('#inspector-panel-content > :visible').first().evaluate(node=>node.matches('[data-picture-size]'))).toBe(true);
  await page.screenshot({path:test.info().outputPath('chosen.png')});
  const first=await box(picture);expect(Number(await amount.inputValue())).toBe(Math.round(first.share));
  // A corner is dragged outward: the picture grows around its middle, keeps its proportions, and the size shows beside the pointer.
  const release=await corner('se',90);await expect(canvas.locator('.tip:visible')).toContainText('%');
  await page.screenshot({path:test.info().outputPath('dragging.png')});await release();
  const grown=await box(picture);expect(grown.w).toBeGreaterThan(first.w*1.2);expect(grown.w/grown.h).toBeCloseTo(2,1);expect(Math.abs(grown.left-grown.right)).toBeLessThan(2);
  await expect.poll(async()=>Number(await amount.inputValue())).toBe(Math.round(grown.share));expect(await picture.getAttribute('style')).toBeNull();
  // One undo step takes it back; Escape leaves a drag without changing anything.
  await page.getByRole('button',{name:'Undo',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).w)).toBe(Math.round(first.w));
  await page.getByRole('button',{name:'Redo',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).w)).toBe(Math.round(grown.w));
  await picture.click();const left=await corner('nw',40);await page.keyboard.press('Escape');await left();expect(Math.round((await box(picture)).w)).toBe(Math.round(grown.w));

  // The same size is set with a button, typed, or slid; its place too.
  await size.getByRole('button',{name:'Medium',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).share)).toBe(50);await expect(size.getByRole('button',{name:'Medium',exact:true})).toHaveAttribute('aria-pressed','true');
  await amount.fill('30');await amount.press('Enter');await expect.poll(async()=>Math.round((await box(picture)).share)).toBe(30);
  await size.getByRole('slider',{name:'Width',exact:true}).focus();await page.keyboard.press('ArrowRight');await expect.poll(async()=>Math.round((await box(picture)).share)).toBe(31);
  await expect(size.getByRole('button',{name:'Centre',exact:true})).toHaveAttribute('aria-pressed','true');
  await size.getByRole('button',{name:'Right',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).right)).toBe(0);
  await size.getByRole('button',{name:'Use the original size',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).w)).toBe(Math.round(first.w));await expect(size.getByRole('button',{name:'Use the original size',exact:true})).toBeDisabled();

  // An SVG is added like any picture; it takes the old one's place and width, without its script.
  await canvas.getByRole('button',{name:'Replace picture',exact:true}).click();
  await page.getByRole('dialog',{name:'Pictures in this website'}).getByLabel('Add from this computer',{exact:true}).setInputFiles({name:'emblem.svg',mimeType:'image/svg+xml',buffer:Buffer.from(emblem)});
  await expect(picture).toHaveAttribute('src',/^data:image\/svg/);expect(Math.round((await box(picture)).w)).toBe(Math.round(first.w));
  await size.getByRole('button',{name:'Large',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).share)).toBe(75);

  // A picture the website itself crops and sizes with a stronger rule follows its handles too, in its own shape.
  await photo.click();const before=await box(photo);const done=await corner('se',-60);await done();
  const after=await box(photo);expect(after.w).toBeLessThan(before.w-30);expect(after.w/after.h).toBeCloseTo(1,1);

  // A smaller size for phones leaves the other screens as they are.
  await picture.click();await page.locator('.website-size-control > summary').click();await page.locator('[data-website-file-viewport]').selectOption('phone');await page.keyboard.press('Escape');
  await expect(size.getByText(/^This size is for this screen width only/)).toBeVisible();await size.getByRole('button',{name:'Full width',exact:true}).click();await expect.poll(async()=>Math.round((await box(picture)).share)).toBe(100);
 
  await page.screenshot({path:test.info().outputPath('properties.png')});await page.locator('.website-size-control > summary').click();await page.locator('[data-website-file-viewport]').selectOption('desktop');await page.keyboard.press('Escape');await expect.poll(async()=>Math.round((await box(picture)).share)).toBe(75);

  // Visitors see a picture as it stands on the page; its author chooses whether it opens at full size.
  await photo.click();const opens=page.getByRole('checkbox',{name:'Visitors can click it to see it at full size',exact:true});await expect(opens).not.toBeChecked();
  await picture.click();await expect(opens).not.toBeChecked();await opens.check();await expect(picture).toHaveAttribute('data-picture-opens','on');
  await page.getByRole('button',{name:'Undo',exact:true}).click();await expect(picture).not.toHaveAttribute('data-picture-opens');
  await page.getByRole('button',{name:'Redo',exact:true}).click();await expect(picture).toHaveAttribute('data-picture-opens','on');await picture.click();await expect(opens).toBeChecked();
  await opens.scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('opens.png')});

  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  await expect(picture).toBeVisible();expect(Math.round((await box(picture)).share)).toBe(75);
  const saved=await store.open(id);expect(saved.html).toMatch(/pictures\/[a-f0-9-]{36}\.svg/);expect(saved.html).not.toMatch(/style=|ow-size-check|corner/);
  const exported=await store.export(id),files=new Map(exported.files),drawing=[...files].find(([name])=>/^pictures\/.*\.svg$/.test(name));
  const text=(await contentBuffer(drawing[1])).toString();expect(text).toContain('viewBox="0 0 24 12"');expect(text).toContain('.ink{fill:#247a4b}');expect(text).not.toMatch(/script|onload|onclick|https:\/\/tool|<!--/);
  // Published, it takes its share of every screen, from a wide window to a phone.
  reader=await browser.newPage({viewport:{width:1600,height:900}});
  await reader.route('https://site.test/**',async route=>{const name=new URL(route.request().url()).pathname.slice(1)||'index.html',file=files.get(name);if(!file)return route.fulfill({status:404});await route.fulfill({body:await contentBuffer(file),contentType:type(name)});});
  await reader.goto('https://site.test/index.html');const shown=reader.locator('.mark img');
  await expect.poll(()=>shown.evaluate(node=>node.naturalWidth)).toBeGreaterThan(1000);
  // The chosen picture opens at full size, without its description as a caption; the other one does nothing.
  await expect(reader.locator('img[data-picture-viewer]')).toHaveCount(1);await shown.click();
  const viewer=reader.getByRole('dialog',{name:'Picture at full size'});await expect(viewer).toBeVisible();await expect(viewer.locator('.public-gallery-caption')).toBeHidden();
  await reader.keyboard.press('Escape');await expect(viewer).toBeHidden();
  const wide=await box(shown);expect(Math.round(wide.share)).toBe(75);await reader.setViewportSize({width:390,height:800});
  const phone=await box(shown);expect(Math.round(phone.share)).toBe(100);expect(phone.w).toBeLessThan(wide.w);expect(phone.w/phone.h).toBeCloseTo(2,1);
  // A small picture stays large enough to see on a phone.
  const small=await box(reader.locator('.card img'));expect(Math.round(small.w)).toBe(Math.min(160,Math.floor(after.w)));expect(small.w/small.h).toBeCloseTo(1,1);
  expect(errors).toEqual([]);
 }finally{await reader?.close();await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
