import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../../src/storage.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {contentBuffer} from '../../src/file-content.js';
import {safeError} from '../../src/errors.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {mountFilesEditor} from './mount-files-editor.js';

// The author sets the website's logo from any page: Website logo in the sidebar asks which picture,
// how tall and where pages show it. The editor shows it beside the website's name at once, and every
// page publishes it there; the mark in the editor is never saved into the page.
test.use({screenshot:'off',trace:'off',video:'off'});
test('the website logo is chosen in its own setting and shows beside the website name on every page',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(12000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'website-logo-'));await mkdir(path.join(directory,'.observanda'));
 const workspace=new Workspace(directory,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 workspace.catalogue=workspace.openCatalogue=()=>{throw Error('The website logo opened research storage');};
 const header=home=>'<header><a class="wordmark" href="'+home+'">Field station</a><nav><a href="'+home+'">Home</a></nav></header>';
 const doc=(title,home)=>'<html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body>'+header(home)+'<main><h1>'+title+'</h1></main></body></html>';
 const png=await readFile(new URL('../../src/preview-assets/image.png',import.meta.url));
 let origin,defaultSiteId;
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,origin),json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
  const body=async()=>{const chunks=[];for await(const part of req)chunks.push(part);return JSON.parse(Buffer.concat(chunks).toString()||'{}');};
  try{if(!await websiteFilesHttp(req,res,{workspace,url,body,json,check:async()=>{},title:'Field station',preparation:async()=>({state:'ready',defaultSiteId})})){res.statusCode=404;res.end();}}
  catch(error){if(!res.headersSent){res.statusCode=422;json(safeError(error));}else res.destroy();}
 });
 try{
  const id=defaultSiteId=randomUUID();
  await store.importFiles(id,{name:'Field station',files:new Map([['style.css','header{display:flex;gap:1rem;align-items:center}'],['index.html',doc('Home','index.html')],['about.html',doc('About','index.html')],['pictures/mark.png',png]])});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
  await page.setViewportSize({width:1366,height:720});await mountFilesEditor(page,{httpOrigin:origin});
  const canvas=page.frameLocator('#website-files-canvas');await expect(canvas.getByRole('heading',{name:'Home'})).toBeVisible();
  // Website logo is a setting of its own in the sidebar, beside Menu and Site appearance.
  await page.getByRole('button',{name:'Website logo',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Website logo'});
  await expect(dialog).toContainText('No website logo is chosen yet.');
  await dialog.getByRole('button',{name:'Choose the website logo'}).click();
  const chooser=page.getByRole('dialog',{name:'Pictures in this website'});
  await chooser.getByRole('radio').first().check();await chooser.getByRole('button',{name:'Use this picture'}).click();
  // The chosen picture is previewed small, never at its own size.
  const thumb=dialog.locator('.website-logo-thumb');await expect(thumb).toBeVisible();
  expect((await thumb.boundingBox()).height).toBeLessThanOrEqual(80);
  await dialog.getByLabel('Image description (alt text)').fill('Field station mark');
  await expect(dialog.getByLabel('Where pages show it')).toHaveValue('name');
  await dialog.getByLabel('Height in pixels').fill('40');
  expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  await dialog.getByRole('button',{name:'Save website logo'}).click();await expect(dialog).toBeHidden();
  // The editor shows it beside the website's name, at the chosen height.
  const shown=canvas.locator('header a.wordmark .site-logos img');
  await expect(shown).toHaveAttribute('alt','Field station mark');
  // Measured in the page itself: the editor may show the page scaled to fit.
  await expect.poll(()=>shown.evaluate(image=>Math.round(image.getBoundingClientRect().height))).toBe(40);
  // It is kept with the home page, never in the page as the editor shows it, and every page publishes it.
  const home=await store.open(id);expect(home.html).toContain('data-logo-height="40"');expect(home.html).not.toContain('data-observanda-editor');
  const files=(await store.export(id)).files;
  for(const name of ['index.html','about.html']){
   const html=(await contentBuffer(files.get(name))).toString('utf8');
   expect(html).toContain('<a class="wordmark" href="index.html"><span class="site-logos" data-observanda-logos="auto"><img src="pictures/mark.png" alt="Field station mark" style="height:40px;');
  }
  // The home page's settings show the website logo and lead to the same setting.
  await page.setViewportSize({width:1904,height:960});
  await page.getByRole('button',{name:'Website logo',exact:true}).click();
  await expect(dialog.locator('.website-logo-thumb')).toHaveCount(1);await expect(dialog.getByLabel('Height in pixels')).toHaveValue('40');
  await dialog.getByRole('button',{name:'Cancel'}).click();
  // With Website pages open the page is shown for reference, with its logo; the home page's settings
  // show the website logo and lead to the same setting instead of keeping a second copy.
  await page.getByRole('button',{name:'Website pages',exact:true}).click();
  await expect(canvas.locator('header a.wordmark .site-logos img')).toBeVisible();
  const settings=page.locator('.website-page-logos');await expect(settings.getByRole('heading',{name:'Website logo'})).toBeVisible();
  await expect(settings.locator('.website-logo-thumb')).toHaveCount(1);
  await settings.getByRole('button',{name:'Change the website logo'}).click();await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'Cancel'}).click();
 }finally{server.close();await closeIdleMutationFiles();await rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:100});}
});
