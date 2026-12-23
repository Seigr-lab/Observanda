import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../../src/storage.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {safeError} from '../../src/errors.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {mountFilesEditor} from './mount-files-editor.js';

// Site tools is one list in the editor's sidebar. Whatever is open, every entry can be reached and opens in
// its own section, beside the page and without covering it.
test.use({screenshot:'off',trace:'off',video:'off'});

async function withEditor(page,work,{slow=null}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'website-site-tools-'));await mkdir(path.join(directory,'.observanda'));
 const workspace=new Workspace(directory,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 workspace.catalogue=workspace.openCatalogue=()=>{throw Error('Site tools opened research storage');};
 const doc=title=>'<html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><header><a href="index.html">Field station</a></header><main><h1>'+title+'</h1><p>Hive weights.</p><section><figure><audio controls preload="none"></audio><figcaption>Hive hum</figcaption></figure></section></main></body></html>';
 const png=await readFile(new URL('../../src/preview-assets/image.png',import.meta.url));
 let origin,defaultSiteId;
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,origin),json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
  const body=async()=>{const chunks=[];for await(const part of req)chunks.push(part);return JSON.parse(Buffer.concat(chunks).toString()||'{}');};
  if(slow&&url.pathname.endsWith(slow))await new Promise(resolve=>setTimeout(resolve,1000));
  try{if(!await websiteFilesHttp(req,res,{workspace,url,body,json,check:async()=>{},title:'Field station',preparation:async()=>({state:'ready',defaultSiteId})})){res.statusCode=404;res.end();}}
  catch(error){if(!res.headersSent){res.statusCode=422;json(safeError(error));}else res.destroy();}
 });
 try{
  defaultSiteId=randomUUID();
  await store.importFiles(defaultSiteId,{name:'Field station',files:new Map([['style.css','body{margin:0}'],['index.html',doc('Home')],['about.html',doc('About')],['pictures/mark.png',png]])});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
  await page.setViewportSize({width:1366,height:720});await mountFilesEditor(page,{httpOrigin:origin});
  await expect(page.frameLocator('#website-files-canvas').getByRole('heading',{name:'Home'})).toBeVisible();
  await work({store,id:defaultSiteId});
 }finally{server.close();await closeIdleMutationFiles();await rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:100});}
}
const tools=page=>page.locator('.website-sidebar-panel');
const entry=(page,name)=>tools(page).getByRole('button',{name,exact:true});

test('settings open in their own Site tools section, and another entry closes them, asking first about unapplied changes',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(12000);
 await withEditor(page,async()=>{
  await entry(page,'Site appearance').click();
  const appearance=page.getByRole('dialog',{name:'Site appearance'});await expect(appearance).toBeVisible();
  // It sits in its own section, the list stays in view and usable, and the page beside it is not covered.
  await expect(tools(page).locator('[data-sidebar-section="appearance"]').getByRole('dialog',{name:'Site appearance'})).toBeVisible();
  await expect(entry(page,'Site appearance')).toHaveAttribute('aria-expanded','true');
  expect(await page.locator('.website-sidebar').evaluate(node=>!!node.closest('[inert]'))).toBe(false);
  const sheet=await appearance.boundingBox(),frame=await page.locator('#website-files-canvas').boundingBox();
  expect(sheet.x+sheet.width).toBeLessThanOrEqual(frame.x+1);
  // The setting fits the sidebar's width: nothing scrolls sideways.
  const sideways=()=>page.locator('.website-sidebar').evaluate(node=>node.scrollWidth-node.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(1);expect(sheet.x).toBeGreaterThanOrEqual(0);
  // A change not yet applied is discarded only when the author says so.
  await appearance.getByRole('combobox',{name:'Palette',exact:true}).selectOption('night');
  await entry(page,'Website pages').click();
  const ask=page.getByRole('dialog',{name:'Discard your unsaved website changes?'});await expect(ask).toBeVisible();
  await ask.getByRole('button',{name:'Cancel'}).click();await expect(appearance).toBeVisible();await expect(page.locator('.website-file-pages')).toHaveCount(0);
  await entry(page,'Website pages').click();await ask.getByRole('button',{name:'Discard'}).click();
  await expect(appearance).toHaveCount(0);await expect(page.locator('.website-file-pages')).toBeVisible();
  // From a docked tool, a setting opens in its section; another setting replaces it; its own entry closes it.
  await entry(page,'Themes').click();const themes=page.getByRole('dialog',{name:'Themes'});await expect(themes).toBeVisible();
  await entry(page,'Style library').click();await expect(themes).toHaveCount(0);
  const styles=page.getByRole('dialog',{name:'Style library'});await expect(styles).toBeVisible();expect(await sideways()).toBeLessThanOrEqual(1);await expect(tools(page).locator('[data-sidebar-section="styles"]').getByRole('dialog',{name:'Style library'})).toBeVisible();
  await entry(page,'Style library').click();await expect(styles).toHaveCount(0);await expect(entry(page,'Style library')).toHaveAttribute('aria-expanded','false');
  // Escape closes a setting, and the page can be worked on again.
  await entry(page,'Website logo').click();const logo=page.getByRole('dialog',{name:'Website logo'});await expect(logo).toBeVisible();
  expect(await page.locator('#website-files-canvas').evaluate(node=>!!node.closest('[inert]'))).toBe(true);
  await page.keyboard.press('Escape');await expect(logo).toHaveCount(0);
  await expect.poll(()=>page.locator('#website-files-canvas').evaluate(node=>!!node.closest('[inert]'))).toBe(false);
 });
});

test('a choice made while a tool is still loading is not lost: it waits, then opens',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(12000);
 await withEditor(page,async()=>{
  // Media lists the website's files; while it loads, Website pages is chosen.
  await entry(page,'Media library').click();await expect(page.locator('[data-website-files-status]')).toHaveText('Opening…');
  await entry(page,'Website pages').click();
  await expect(entry(page,'Website pages')).toHaveAttribute('aria-busy','true');
  await expect(page.locator('.website-file-pages')).toBeVisible();await expect(entry(page,'Website pages')).not.toHaveAttribute('aria-busy','true');
  await expect(entry(page,'Media library')).toHaveAttribute('aria-expanded','false');
 },{slow:'/media-files/list'});
});

test('Elements lists single elements first and opens again when the page editor returns',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(12000);
 await withEditor(page,async()=>{
  const library=page.getByRole('region',{name:'Page elements',exact:true});
  await expect(library).toBeVisible();
  await expect(library.locator('[data-element-group] h3')).toHaveText(['Text','Pictures and media','Layout','Buttons and files','Ready-made sections','From your lab books']);
  // Every page panel closed, then a site tool opened and closed: Elements is back.
  await entry(page,'Elements').click();await expect(library).toHaveCount(0);
  await entry(page,'Website pages').click();await expect(page.locator('.website-file-pages')).toBeVisible();
  // Properties stays beside an open tool and says why it is empty.
  await expect(page.locator('.website-files-inspection')).toContainText('While a site tool is open, the page is shown for reference only.');
  await entry(page,'Website pages').click();await expect(page.locator('.website-file-pages')).toHaveCount(0);
  await expect(library).toBeVisible();await expect(entry(page,'Elements')).toHaveAttribute('aria-expanded','true');
  // One entry for the website's media; galleries and recordings are added from Elements and edited where they are selected.
  await expect(entry(page,'Media library')).toHaveCount(1);
  // The entries in their named groups.
  const group=name=>tools(page).getByRole('group',{name,exact:true}).locator('.website-sidebar-toggle');
  await expect(group('This page')).toHaveText(['Elements','Layers','Lab book content']);
  await expect(group('Website')).toHaveText(['Website pages','Website menu','Website logo','Header, footer and sidebar','Media library']);
  await expect(group('Design')).toHaveText(['Site appearance','Themes','Style library','Export or import design']);
  await expect(group('History')).toHaveText(['Version history']);
  for(const name of ['Image gallery','Audio and video','Media'])await expect(entry(page,name)).toHaveCount(0);
 });
});

test('a recording on the page is changed from its own properties',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(12000);
 await withEditor(page,async()=>{
  await page.frameLocator('#website-files-canvas').locator('figure').click({position:{x:2,y:2}});
  await page.getByRole('button',{name:'Change recording or captions',exact:true}).click();
  await expect(page.getByLabel('Recording on this page')).toHaveValue('0');
  await expect(page.locator('[data-recording-form]')).toBeVisible();
 });
});
