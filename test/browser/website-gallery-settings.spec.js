import {test,expect} from '@playwright/test';
import {mkdtemp,rm,mkdir,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {publishPanel} from './website-site-menu-helper.js';
import {PUBLIC_GALLERY_SCRIPT} from '../../src/publication-gallery.js';
import {galleryGridCSS} from '../../src/web/website-gallery-grid.js';
import {imageFrameCSS} from '../../src/web/website-image-frame.js';

// A gallery as the gallery tool makes one: pictures that open in the viewer, with the
// viewer's script, stylesheet and labels on the page.
const shapes=[[1200,800,'#2f6f4f'],[800,1200,'#7a4b2a'],[1000,1000,'#3b5b8c'],[1600,900,'#8c3b5b']];
const picture=([width,height,colour])=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><rect width="100%" height="100%" fill="'+colour+'"/></svg>';
const figure=n=>'<figure><a data-gallery-image aria-haspopup="dialog" href="pictures/p'+n+'.svg"><img src="pictures/p'+n+'.svg" alt="Habitat '+(n+1)+'" width="'+shapes[n][0]+'" height="'+shapes[n][1]+'"></a><figcaption>Habitat '+(n+1)+'</figcaption></figure>';
const labels=' data-viewer="Image gallery" data-previous="Previous image" data-next="Next image" data-close="Close gallery" data-download="Download image" data-position="Image {current} of {total}" data-zoom="Actual image size"';
const html='<!doctype html><html lang="en"><head><title>Reserve</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="public-gallery.css"><script src="public-gallery.js" defer></script></head><body><main><h1>Insect Reserve</h1><section class="habitats"><h2>Habitats</h2><div class="site-gallery gallery-columns-3" data-image-gallery'+labels+'>'+shapes.map((_,n)=>figure(n)).join('')+'</div></section></main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:70rem;margin:auto;padding:24px}';

test('Properties of a gallery sets its style, columns, picture size, click and viewer, and the published gallery follows',async({page,browser})=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-gallery-settings-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app,reader;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Gallery settings'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  // The viewer's own files travel with the site, as with a gallery the tool made.
  const viewerFiles=[['public-gallery.js',PUBLIC_GALLERY_SCRIPT],['public-gallery.css',galleryGridCSS+imageFrameCSS+await readFile('src/web/public-gallery.css','utf8')]];
  await store.importFiles(id,{name:'Reserve',files:new Map([['index.html',html],['style.css',css],...viewerFiles,...shapes.map((shape,n)=>['pictures/p'+n+'.svg',picture(shape)])])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),gallery=canvas.locator('[data-image-gallery]');
  await expect(gallery.locator('img')).toHaveCount(4);
  // Properties of the gallery's section shows the gallery's own settings first in the Content tab.
  await canvas.locator('section.habitats').hover();await canvas.getByRole('button',{name:'Properties',exact:true}).click();
  const settings=page.locator('#inspector-panel-content [data-website-gallery-settings]');
  await expect(settings).toBeVisible();await expect(settings.getByRole('heading',{name:'Gallery',exact:true})).toBeVisible();
  const setting=label=>settings.getByLabel(label,{exact:true});
  await expect(setting('Style')).toHaveValue('classic');await expect(setting('Columns')).toHaveValue('3');await expect(setting('Picture size')).toHaveValue('medium');
  await expect(setting('When a visitor clicks a picture')).toHaveValue('viewer');await expect(setting('The viewer shows the pictures')).toHaveValue('steps');
  await page.screenshot({path:test.info().outputPath('gallery-settings.png')});
  // A style and its parts.
  await setting('Style').selectOption({label:'Masonry wall'});await expect(gallery).toHaveClass(/gallery-layout-masonry/);
  await expect.poll(()=>gallery.evaluate(node=>node.ownerDocument.defaultView.getComputedStyle(node).columnCount)).toBe('3');
  // As many columns as fit, with large pictures: the columns follow the picture size, set under Sizes.
  await setting('Columns').selectOption({label:'As many as fit'});await settings.getByText('Sizes',{exact:true}).click();await setting('Picture size').selectOption({label:'Large'});
  await expect(gallery).toHaveClass(/gallery-columns-auto/);await expect(gallery).toHaveClass(/gallery-size-large/);await expect(setting('Style')).toHaveValue('');
  await expect.poll(()=>gallery.evaluate(node=>node.ownerDocument.defaultView.getComputedStyle(node).columnWidth)).toBe('352px');
  await setting('Corners').selectOption({label:'Very round'});await expect(gallery).toHaveClass(/gallery-corners-round/);
  // A click that does nothing: the pictures are no longer links, and the viewer choice waits.
  await settings.getByText('Clicking and the viewer',{exact:true}).click();
  await setting('When a visitor clicks a picture').selectOption({label:'Nothing happens'});
  await expect(gallery.locator('a[data-gallery-image][href]')).toHaveCount(0);await expect(setting('The viewer shows the pictures')).toBeDisabled();
  await expect(settings.getByText('Used when a click opens the viewer.',{exact:true})).toBeVisible();
  // Back to the viewer, as a slideshow: the links return with their own addresses.
  await setting('When a visitor clicks a picture').selectOption({label:'Open it in the viewer'});
  await expect(gallery.locator('a[data-gallery-image][href="pictures/p2.svg"]')).toHaveCount(1);
  await setting('The viewer shows the pictures').selectOption({label:'Slideshow that plays itself'});await expect(gallery).toHaveAttribute('data-gallery-viewer','slideshow');
  await page.screenshot({path:test.info().outputPath('gallery-settings-changed.png')});
  // The pictures are edited here too, in the page itself: the page is never reloaded.
  await canvas.locator('html').evaluate(root=>{root.ownerDocument.defaultView.sameCanvas=true;});
  const pictures=settings.locator('.website-gallery-picture');await expect(pictures).toHaveCount(4);
  await expect(settings.getByRole('heading',{name:'Pictures (4)',exact:true})).toBeVisible();
  await pictures.nth(0).getByLabel('Caption',{exact:true}).fill('Wildflowers');await expect(gallery.locator('figure').first().locator('figcaption')).toHaveText('Wildflowers');
  await pictures.nth(0).getByLabel('Image description (alt text)',{exact:true}).fill('Yellow and blue wildflowers');await expect(gallery.locator('img').first()).toHaveAttribute('alt','Yellow and blue wildflowers');
  await pictures.nth(0).getByText('Frame image',{exact:true}).click();await pictures.nth(0).getByLabel('Aspect ratio',{exact:true}).selectOption({label:'Square'});
  await expect(gallery.locator('img').first()).toHaveClass(/wi-ratio-square/);
  await pictures.nth(1).getByRole('button',{name:'Move up',exact:true}).click();await expect(gallery.locator('img').first()).toHaveAttribute('alt','Habitat 2');
  await expect(settings.locator('.website-gallery-picture').nth(0).getByLabel('Image description (alt text)',{exact:true})).toHaveValue('Habitat 2');
  await settings.locator('.website-gallery-picture').nth(3).getByRole('button',{name:'Remove',exact:true}).click();await expect(gallery.locator('figure')).toHaveCount(3);
  await expect(settings.getByRole('heading',{name:'Pictures (3)',exact:true})).toBeVisible();
  await settings.locator('[data-gallery-add]').click();await page.locator('[data-picture-chooser-file]').setInputFiles('src/preview-assets/image.png');
  await expect(gallery.locator('figure')).toHaveCount(4);await expect(settings.locator('.website-gallery-picture')).toHaveCount(4);
  await expect.poll(()=>gallery.locator('img').last().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  expect(await canvas.locator('html').evaluate(root=>root.ownerDocument.defaultView.sameCanvas===true)).toBe(true);
  await expect(page.locator('.website-gallery-editor')).toHaveCount(0);
  await page.screenshot({path:test.info().outputPath('gallery-pictures.png')});
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(id);
  expect(/class="(site-gallery[^"]*)"/.exec(saved.html)[1].split(' ').sort()).toEqual(['gallery-captions-hover','gallery-columns-auto','gallery-corners-round','gallery-gap-small','gallery-hover-zoom','gallery-layout-masonry','gallery-size-large','site-gallery']);
  expect(saved.html).toContain('data-gallery-viewer="slideshow"');expect(saved.html).toContain('data-play="Play slideshow"');
  // Published: the slideshow moves on by itself and pauses when asked.
  const out=path.join(directory,'published');await mkdir(out);
  await (await publishPanel(page)).getByRole('button',{name:'Publish to folder',exact:true}).click();await page.getByLabel('Destination folder',{exact:true}).fill(out);
  await page.getByRole('button',{name:'Review file changes'}).click();await page.locator('[data-website-file-folder-confirm]').check();await page.getByRole('button',{name:'Write reviewed files'}).click();
  await expect(page.getByText('Edition written and verified.',{exact:true})).toBeVisible();
  reader=await browser.newPage();await reader.clock.install();await reader.goto(pathToFileURL(path.join(out,'index.html')).href);
  await reader.locator('[data-image-gallery] img').first().click();const viewer=reader.getByRole('dialog');
  await expect(viewer).toContainText('Image 1 of 4');await expect(viewer.getByRole('button',{name:'Pause slideshow',exact:true})).toBeVisible();
  await reader.clock.runFor(5100);await expect(viewer).toContainText('Image 2 of 4');
  await viewer.getByRole('button',{name:'Pause slideshow',exact:true}).click();await reader.clock.runFor(10000);await expect(viewer).toContainText('Image 2 of 4');
  await expect(viewer.getByRole('button',{name:'Play slideshow',exact:true})).toBeVisible();
  // A new gallery from Add goes into the page and opens in its Edit section, ready for pictures;
  // the sidebar's Image gallery entry opens a page's gallery the same way.
  await page.getByRole('button',{name:'Back to the page',exact:true}).click();
  const card=page.locator('.element-card[data-block="gallery"]');if(!await card.isVisible())await page.locator('.website-sidebar').getByRole('button',{name:'Elements',exact:true}).click();
  await card.click();
  await expect(settings.getByRole('heading',{name:'Pictures (0)',exact:true})).toBeVisible();await expect(settings.locator('[data-gallery-add]')).toBeFocused();
  await expect(settings.getByText('This gallery has no pictures yet. Choose or drop pictures to add them.',{exact:true})).toBeVisible();
  await expect(page.locator('.website-gallery-editor')).toHaveCount(0);
  expect(errors).toEqual([]);
 }finally{await reader?.close();await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
