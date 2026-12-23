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

// Product cards as a site is often built: each card is a button with a drawn placeholder picture
// that opens a pop-up window with the product's details and its own Close button.
const placeholder=name=>'<svg class="picture" role="img" aria-label="'+name+': picture to come" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect x="1" y="1" width="398" height="498" fill="#ebe8df"/><text x="200" y="258" text-anchor="middle">PICTURE TO COME</text></svg>';
const card=(id,name)=>'<li><button type="button" class="product-card" popovertarget="'+id+'">'+placeholder(name)+'<span class="product-name">'+name+'</span></button></li>';
const popup=(id,name)=>'<div class="product-popup" id="'+id+'" popover="">'+placeholder(name)+'<div><h3>'+name+'</h3><p>The one that bites.</p><button type="button" class="product-close" popovertarget="'+id+'" popovertargetaction="hide">Close</button></div></div>';
const html='<!doctype html><html lang="en"><head><title>Instruments</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Instruments</h1><section class="lineup"><h2>Effects</h2><ul class="products">'+card('kraaka','Kråka')+card('kua','Kua')+'</ul></section>'+popup('kraaka','Kråka')+popup('kua','Kua')+'</main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:60rem;margin:auto;padding:24px}.products{display:grid;grid-template-columns:repeat(2,1fr);gap:1rem;list-style:none;padding:0}.product-card{display:block;inline-size:100%;padding:0;border:1px solid #888;background:#fff;text-align:start}.product-card .picture,.product-card img{display:block;inline-size:100%;aspect-ratio:4 / 5;object-fit:cover}.product-popup{inline-size:40rem;padding:1.5rem}';

test('cards that open pop-up windows are chosen, given pictures, told what to open and edited without code',async({page,browser})=>{
 test.setTimeout(150000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-popups-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app,reader;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Pop-up windows'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Instruments',files:new Map([['index.html',html],['style.css',css]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[],canvasLoads=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',request=>{if(request.url().includes('?canvas=1'))canvasLoads.push(request.url());});
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),tools=page.locator('[data-website-element-tools]');
  const kraaka=canvas.locator('.product-card').first(),popupOpen=name=>canvas.locator('#'+name).evaluate(node=>node.matches(':popover-open'));
  await expect(kraaka).toBeVisible();
  // The buttons shown beside the chosen part, used where they can be reached: nothing lies over them.
  const bar=name=>canvas.locator('html').evaluate((root,name)=>{const doc=root.ownerDocument,host=[...doc.querySelectorAll('[data-observanda-editor]')].find(node=>node.shadowRoot);const button=[...host.shadowRoot.querySelectorAll('.actions button')].find(node=>node.textContent===name&&!node.hidden);if(!button)return false;const box=button.getBoundingClientRect();if(doc.elementFromPoint(box.left+box.width/2,box.top+box.height/2)!==host)return false;button.click();return true;},name);
  // Clicking a card chooses it; its pop-up window does not open while the page is edited.
  await kraaka.click();expect(await popupOpen('kraaka')).toBe(false);
  await page.getByRole('tab',{name:'Content',exact:true}).click();
  await expect(tools.getByRole('heading',{name:'Pictures in this part',exact:true})).toBeVisible();
  await expect(tools.getByText('Drawn placeholder',{exact:true})).toBeVisible();
  // What the card does when clicked is shown and can be changed.
  const click=tools.getByLabel('When “Kråka” is clicked',{exact:true});
  await expect(click).toHaveValue('open:kraaka');await expect(click.locator('option')).toContainText(['Go to an address','Open the pop-up window “Kråka”','Open the pop-up window “Kua”','Nothing']);
  await page.screenshot({path:test.info().outputPath('card-chosen.png')});
  // The placeholder is replaced by a picture that keeps its place and look; the picture is then described.
  // The card's picture is what was clicked: it is the chosen part, and it is replaced from the page.
  await expect(page.locator('[data-layer-trail] [aria-current="location"]')).toHaveText('Kråka: picture to come');
  const chooser=page.getByRole('dialog',{name:'Pictures in this website'});expect(await bar('Replace picture')).toBe(true);
  await chooser.getByLabel('Add from this computer',{exact:true}).setInputFiles('src/preview-assets/image.png');
  await expect(kraaka.locator('img.picture')).toHaveCount(1);await expect(kraaka.locator('svg')).toHaveCount(0);
  await expect.poll(()=>kraaka.locator('img').evaluate(img=>getComputedStyle(img).aspectRatio)).toBe('4 / 5');
  await tools.getByLabel('Image description (alt text)',{exact:true}).fill('Kråka pedal');await expect(kraaka.locator('img')).toHaveAttribute('alt','Kråka pedal');
  // The card's pop-up window shows the same picture: it got it too, with the same description.
  await expect(canvas.locator('#kraaka img')).toHaveCount(1);await expect(canvas.locator('#kraaka svg')).toHaveCount(0);await expect(canvas.locator('#kraaka img')).toHaveAttribute('alt','Kråka pedal');
  // The card's pop-up window opens from the bar beside the card, in the page to be edited, and closes again.
  await kraaka.hover();expect(await bar('Open pop-up window')).toBe(true);
  await expect(page.locator('[data-layer-trail] [aria-current="location"]')).toHaveText('Kråka');
  await expect.poll(()=>popupOpen('kraaka')).toBe(true);
  const window=canvas.locator('#kraaka');await expect(window.getByRole('heading',{name:'Kråka',exact:true})).toBeVisible();
  await page.screenshot({path:test.info().outputPath('popup-editing.png')});
  // A text in the window is chosen and typed into with one click, as on the page; its marks are above the window.
  await window.getByText('The one that bites.',{exact:true}).click();await page.keyboard.press('End');await page.keyboard.type('!');
  await expect(window.locator('p')).toHaveText('The one that bites.!');await page.keyboard.press('Backspace');
  await expect(page.locator('[data-layer-trail] [aria-current="location"]')).toHaveText('The one that bites.');
  // So is its picture; keys pressed with a picture chosen change no text.
  await window.locator('img').click();await page.keyboard.type('x');await expect(window.locator('p')).toHaveText('The one that bites.');expect(await canvas.locator('body').innerText()).not.toMatch(/x/i);
  expect(await bar('Replace picture')).toBe(true);await expect(chooser).toBeVisible();await chooser.getByRole('button',{name:'Cancel',exact:true}).click();expect(await popupOpen('kraaka')).toBe(true);
  await window.getByText('The one that bites.',{exact:true}).click();
  await page.getByRole('tab',{name:'Content',exact:true}).click();const field=page.locator('.website-content-fields').getByLabel('Paragraph',{exact:true});await expect(field).toHaveValue('The one that bites.');await field.fill('The one that bites hardest.');
  await expect(window.getByText('The one that bites hardest.',{exact:true})).toBeVisible();
  // Its Close button is chosen, not used, while editing.
  await window.getByRole('button',{name:'Close',exact:true}).click();expect(await popupOpen('kraaka')).toBe(true);
  await page.getByRole('tab',{name:'Content',exact:true}).click();
  // An undo step keeps the window open.
  await page.getByRole('button',{name:'Undo',exact:true}).click();await expect(window.getByText('The one that bites.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Redo',exact:true}).click();await expect(window.getByText('The one that bites hardest.',{exact:true})).toBeVisible();
  await window.getByText('The one that bites hardest.',{exact:true}).click();expect(await bar('Close pop-up window')).toBe(true);
  await expect.poll(()=>popupOpen('kraaka')).toBe(false);
  // Ctrl+click on the card opens its window, as it opens a linked page; Ctrl+click on its Close closes it.
  await kraaka.click({modifiers:['Control']});await expect.poll(()=>popupOpen('kraaka')).toBe(true);
  await window.getByRole('button',{name:'Close',exact:true}).click({modifiers:['Control']});await expect.poll(()=>popupOpen('kraaka')).toBe(false);
  // Kua's card is made to open a new pop-up window instead.
  await canvas.locator('.product-card').nth(1).click();await page.getByRole('tab',{name:'Content',exact:true}).click();
  await tools.getByRole('button',{name:'Open a new pop-up window',exact:true}).click();
  await expect.poll(()=>canvas.locator('.site-popup').evaluate(node=>node.matches(':popover-open'))).toBe(true);
  const newId=await canvas.locator('.site-popup').getAttribute('id');await expect(canvas.locator('.product-card').nth(1)).toHaveAttribute('popovertarget',newId);
  await tools.locator('.website-element-popup').filter({hasText:'More about this'}).getByRole('button',{name:'Close pop-up window',exact:true}).click();
  // None of these changes loaded the page into the canvas again: they were made in the page shown there.
  expect(canvasLoads).toHaveLength(1);
  // The Add panel offers a button with its own pop-up window.
  const card=page.locator('.element-card[data-block="popupButton"]');if(!await card.isVisible())await page.locator('.website-sidebar').getByRole('button',{name:'Elements',exact:true}).click();
  await card.click();await expect(canvas.locator('button.website-button')).toHaveText('Read more');
  await expect(canvas.locator('.site-popup')).toHaveCount(2);expect(canvasLoads).toHaveLength(1);
  // A new pop-up window is announced as a dialog named by its heading.
  const fresh=canvas.locator('.site-popup').last();await expect(fresh).toHaveAttribute('role','dialog');
  expect(await fresh.evaluate(node=>node.ownerDocument.getElementById(node.getAttribute('aria-labelledby'))?.textContent)).toBe('More about this');
  // The Add panel offers a text visitors copy with one click, such as an address.
  const copyCard=page.locator('.element-card[data-block="copyText"]');if(!await copyCard.isVisible())await page.locator('.website-sidebar').getByRole('button',{name:'Elements',exact:true}).click();
  await copyCard.click();await expect(canvas.locator('.public-copy .copy-value')).toHaveText('Text to copy');
  await expect(canvas.locator('.public-copy button.copy-button')).toHaveText('Copy');expect(canvasLoads).toHaveLength(1);
  // The chosen part is duplicated and deleted from its properties, as from Layers.
  await canvas.getByRole('button',{name:'Read more',exact:true}).click();await page.getByRole('tab',{name:'Content',exact:true}).click();
  await tools.getByRole('button',{name:'Duplicate this part',exact:true}).click();await expect(canvas.getByRole('button',{name:'Read more',exact:true})).toHaveCount(2);
  await tools.getByRole('button',{name:'Delete this part',exact:true}).click();await expect(canvas.getByRole('button',{name:'Read more',exact:true})).toHaveCount(1);
  expect(canvasLoads).toHaveLength(1);
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  // Preview is a toggle: in preview the same button, in the same place, takes the author back to editing.
  await page.getByRole('button',{name:'Preview saved website',exact:true}).click();
  const back=page.getByRole('button',{name:'Back to editing the page',exact:true});await expect(back).toHaveAttribute('aria-pressed','true');await expect(page.getByRole('button',{name:'Back to the page',exact:true})).toHaveCount(0);
  await back.click();await expect(page.getByRole('button',{name:'Preview saved website',exact:true})).toBeVisible();
  const saved=await store.open(id);
  const kraakaCard=/<button type="button" class="product-card" popovertarget="kraaka">(<img [^>]*>)/.exec(saved.html)[1];expect(kraakaCard).toContain('class="picture"');expect(kraakaCard).toContain('alt="Kråka pedal"');expect(saved.html).not.toContain('style=""');
  expect(saved.html).toContain('The one that bites hardest.');expect(saved.html).toContain('popovertarget="'+newId+'"');expect(saved.css).toContain('.site-popup{');
  expect(saved.html).toContain('<code class="copy-value">Text to copy</code>');expect(saved.html).toMatch(/<script defer src="public-popups\.js"><\/script><\/head>/);expect(saved.css).toContain('.public-copy{');
  // Published, a card opens its pop-up window and its Close button closes it.
  const exported=await store.export(id),files=new Map();for(const [name,file] of exported.files)files.set(name,file);
  reader=await browser.newPage();
  await reader.route('https://site.test/**',async route=>{const name=new URL(route.request().url()).pathname.slice(1)||'index.html',file=files.get(name);if(!file)return route.fulfill({status:404});const {contentBuffer}=await import('../../src/file-content.js');await route.fulfill({body:await contentBuffer(file),contentType:name.endsWith('.css')?'text/css':name.endsWith('.html')?'text/html':name.endsWith('.js')?'text/javascript':'image/png'});});
  await reader.goto('https://site.test/index.html');
  await reader.locator('.product-card').first().click();const opened=reader.locator('#kraaka');await expect(opened).toBeVisible();
  await expect(opened.getByText('The one that bites hardest.',{exact:true})).toBeVisible();
  await opened.getByRole('button',{name:'Close',exact:true}).click();await expect(opened).toBeHidden();
  // Its Copy button copies the text and says so, in the page's language.
  await reader.locator('.public-copy button.copy-button').click();
  await expect(reader.locator('.public-copy [role=status]')).toHaveText(/^(Copied to clipboard\.|Automatic copying is unavailable\. Select and copy the text above\.)$/);
  expect(errors).toEqual([]);
 }finally{await reader?.close();await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
