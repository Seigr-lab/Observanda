import {test,expect} from '@playwright/test';
import {EventEmitter} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../../src/storage.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {componentOperation} from '../../src/website-component-storage.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {mountFilesEditor} from './mount-files-editor.js';

test('a site header region appears on every page, survives page edits and can be turned off for one page',async({page})=>{
 test.setTimeout(45000);page.setDefaultTimeout(8000);
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-site-regions-'));
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),id=randomUUID();
 workspace.openCatalogue=workspace.catalogue=()=>{throw Error('Site regions opened research storage');};
 try{
  await mkdir(path.join(root,'.observanda'));
  const doc=(title,body)=>'<html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="'+(title==='Notes'?'../':'')+'style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';
  let state=await store.importFiles(id,{name:'Apiary log',files:new Map([['style.css','body{font:18px sans-serif}'],['index.html',doc('Hives','<section><p>Apiary log banner</p></section><p id="note">Spring inspection</p>')],['notes/one.html',doc('Notes','<p>Queen seen</p>')]])});
  // The banner exists only in the reusable library, as an author would leave it after detaching.
  state=await componentOperation(store,'create',id,{expectedRevision:state.site.revision,blockPath:'0/1',name:'Banner'});
  await componentOperation(store,'detach',id,{expectedRevision:state.site.revision,instance:state.html.match(/data-website-instance="([^"]+)"/)[1]});
  await page.exposeFunction('filesAPI',async(route,data)=>{
   let value;await websiteFilesHttp({method:'POST',headers:{}},new EventEmitter(),{workspace,url:new URL(route,'https://website.test'),body:async()=>data??{},json:r=>{value=r;},check:async()=>{},title:'Apiary log',preparation:async()=>({state:'ready',defaultSiteId:id})});return value;
  });
  await page.setViewportSize({width:1360,height:850});await mountFilesEditor(page);
  const canvas=page.frameLocator('#website-files-canvas'),panel=page.locator('.website-files-regions');
  await expect(canvas.getByRole('heading',{name:'Hives'})).toBeVisible();

  await page.getByRole('button',{name:'Header, footer and sidebar',exact:true}).click();
  const whole=panel.locator('section',{has:page.getByRole('heading',{name:'Whole website'})}),header=whole.locator('[data-region-slot="header"]');
  await header.getByRole('combobox',{name:'Component',exact:true}).selectOption({label:'Banner'});
  await header.getByRole('button',{name:'Apply to the whole website'}).click();
  await expect(panel.getByRole('status')).toHaveText('Header, footer and sidebar updated.');
  await expect(panel.getByText('Shown on this page: Header: Banner')).toBeVisible();
  for(const file of ['index.html','notes/one.html'])expect((await store.open(id,{path:file})).html).toMatch(/<body><header data-website-region="header"><section data-website-instance="[^"]+"><p>Apiary log banner<\/p><\/section><\/header>/);

  await page.getByRole('button',{name:'Back to the page',exact:true}).click();
  await expect(canvas.locator('header[data-website-region="header"]')).toContainText('Apiary log banner');
  await canvas.locator('#note').click();await page.keyboard.press('End');await page.keyboard.type(', two frames of brood');
  await page.getByRole('button',{name:'Save website',exact:true}).click();
  await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=(await store.open(id)).html;
  expect(saved).toContain('two frames of brood');expect(saved).toMatch(/data-website-region="header"/);

  await page.getByRole('button',{name:'Header, footer and sidebar',exact:true}).click();
  const here=panel.locator('section',{has:page.getByRole('heading',{name:'This page (index.html)'})});
  await here.locator('[data-region-slot="header"]').getByRole('combobox',{name:'Header',exact:true}).selectOption({label:'None'});
  await here.locator('[data-region-slot="header"]').getByRole('button',{name:'Apply',exact:true}).click();
  await expect(panel.getByText('Header on the page index.html: None')).toBeVisible();
  await expect(panel.getByText('No regions on this page',{exact:false})).toBeVisible();
  expect((await store.open(id)).html).not.toContain('data-website-region');
  expect((await store.open(id,{path:'notes/one.html'})).html).toContain('data-website-region="header"');

  await panel.getByRole('button',{name:'Follow the whole website'}).click();
  await expect(panel.getByText('Every page follows the whole website.')).toBeVisible();
  expect((await store.open(id)).html).toContain('data-website-region="header"');
  // Choosing a page panel in Site tools closes the tool as its own close does, and opens that panel.
  await page.locator('.website-sidebar-panel').getByRole('button',{name:'Elements',exact:true}).click();
  await expect(panel).toHaveCount(0);await expect(page.locator('.element-library').first()).toBeVisible();
  await expect(page.locator('[data-website-files-status]')).not.toContainText('is not a function');
 }finally{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('a page\'s own footer becomes the website footer in two steps, after a review of the pages it changes',async({page})=>{
 test.setTimeout(45000);page.setDefaultTimeout(8000);
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-site-footer-'));
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),id=randomUUID();
 workspace.openCatalogue=workspace.catalogue=()=>{throw Error('Site regions opened research storage');};
 try{
  await mkdir(path.join(root,'.observanda'));
  const doc=(title,base,footer)=>'<html lang="en"><head><title>'+title+'</title><link rel="stylesheet" href="'+base+'style.css"></head><body><main><h1>'+title+'</h1></main>'+footer+'</body></html>';
  const own=base=>'<footer><span>© 2026 Apiary log</span><a href="'+base+'index.html">Home</a></footer>';
  await store.importFiles(id,{name:'Apiary log',files:new Map([['style.css','body > footer{display:flex;justify-content:space-between}'],['index.html',doc('Hives','',own(''))],['notes/one.html',doc('Notes','../',own('../'))],['notes/two.html',doc('More notes','../','<footer>Older footer</footer>')]])});
  await page.exposeFunction('filesAPI',async(route,data)=>{
   let value;await websiteFilesHttp({method:'POST',headers:{}},new EventEmitter(),{workspace,url:new URL(route,'https://website.test'),body:async()=>data??{},json:r=>{value=r;},check:async()=>{},title:'Apiary log',preparation:async()=>({state:'ready',defaultSiteId:id})});return value;
  });
  await page.setViewportSize({width:1360,height:850});await mountFilesEditor(page);
  const canvas=page.frameLocator('#website-files-canvas'),panel=page.locator('.website-files-regions');
  await expect(canvas.getByRole('heading',{name:'Hives'})).toBeVisible();

  // Step one: the tool offers the page's own footer; the review says what changes before anything does.
  await page.getByRole('button',{name:'Header, footer and sidebar',exact:true}).click();
  await expect(panel.getByText('This page has its own footer.',{exact:false})).toBeVisible();
  await panel.getByRole('button',{name:'Use this footer on every page',exact:true}).click();
  const review=panel.locator('.website-region-review');
  await expect(review.getByRole('heading',{name:'Use this footer on every page'})).toBeFocused();
  await expect(review).toContainText('Pages that will show it: 3');
  await expect(review).toContainText('Pages whose own one is removed: 3');
  await expect(review).toContainText('Of those, pages whose own one differs from this page\'s: 1');
  await review.getByText('Pages whose own one differs',{exact:true}).click();
  await expect(review.getByText('notes/two.html',{exact:true})).toBeVisible();
  expect((await store.open(id)).html).not.toContain('data-website-region');

  // Step two: confirm.
  await review.getByRole('button',{name:'Use on every page',exact:true}).click();
  await expect(panel.getByRole('status')).toContainText('Every page that follows the website now shows this one.');
  await expect(panel.getByText('Shown on this page: Footer: Website footer')).toBeVisible();
  await expect(panel.locator('.website-region-own')).toHaveCount(0);
  for(const [file,base] of [['index.html',''],['notes/one.html','../'],['notes/two.html','../']]){
   const html=(await store.open(id,{path:file})).html;
   expect(html).not.toMatch(/<footer>/);
   expect(html).toMatch(new RegExp('<footer data-website-region="footer"><div style="display: contents" data-website-instance="[^"]+"><span>© 2026 Apiary log</span><a href="'+base.replaceAll('.','\\.')+'index\\.html">Home</a></div></footer>'));
  }
  // The footer keeps the layout the stylesheet gives the page footer: its items sit side by side.
  await page.getByRole('button',{name:'Back to the page',exact:true}).click();
  const footer=canvas.locator('footer[data-website-region="footer"]');
  await expect(footer).toContainText('© 2026 Apiary log');
  const credit=footer.locator('p.observanda-credit');
  const [left,right,line]=await Promise.all([footer.locator('span').boundingBox(),footer.getByRole('link',{name:'Home',exact:true}).boundingBox(),credit.boundingBox()]);
  expect(Math.abs(left.y-right.y)).toBeLessThan(2);expect(right.x).toBeGreaterThan(left.x+left.width);
  // The page ends, as when published, with Powered by Observanda in the same row; it is shown, never saved.
  await expect(credit).toHaveText('Powered by Observanda');await expect(credit).toHaveAttribute('contenteditable','false');
  expect(Math.abs(line.y-left.y)).toBeLessThan(2);expect(line.x).toBeGreaterThan(right.x+right.width);
  expect((await store.open(id,{path:'index.html'})).html).not.toContain('Powered by Observanda');

  // Selected on the page, the shared footer says it is shared and opens for editing on every page.
  await footer.locator('span').click();
  await page.getByRole('tab',{name:'Content',exact:true}).click();
  await expect(page.getByText('This part is the website\'s shared header, footer or sidebar.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Edit it everywhere',exact:true}).click();
  const main=page.locator('dialog.component-main-editor');
  await expect(main.getByRole('textbox',{name:'Component name'})).toHaveValue('Website footer');

  // There, without code, the footer gets a button with its own pop-up window, and the window a text visitors copy.
  const parts=main.frameLocator('iframe[data-main-canvas]');
  await parts.getByRole('link',{name:'Home',exact:true}).click();
  await main.getByRole('button',{name:'Button with a pop-up window',exact:true}).click();
  await expect(parts.getByRole('button',{name:'Read more',exact:true})).toBeVisible();
  await parts.getByRole('button',{name:'Open pop-up window',exact:true}).click();
  await expect(parts.getByRole('dialog',{name:'More about this'})).toBeVisible();
  await main.getByRole('button',{name:'Copy text',exact:true}).click();
  // The text to copy is a field of its own; the new part sits in the window, before its Close button.
  await main.locator('.website-content-field').filter({hasText:'Text to copy'}).getByRole('textbox').fill('bc1qj8lfhnuwdmnjaxfw6jd3p70ugjz4n4tg7ewzzw');
  await expect(parts.locator('.site-popup .public-copy + button.site-popup-close')).toHaveCount(1);
  await expect(parts.locator('.site-popup .copy-value')).toHaveText('bc1qj8lfhnuwdmnjaxfw6jd3p70ugjz4n4tg7ewzzw');
  await main.getByRole('button',{name:'Review component changes',exact:true}).click();
  await expect(main.getByText('Pages 3',{exact:false})).toBeVisible();
  await main.getByRole('button',{name:'Update all instances',exact:true}).click();
  await expect(main).toHaveCount(0);
  // Every page shows the button, its window and the text, named for its own place, with the copy script and their look.
  for(const [file,base] of [['index.html',''],['notes/one.html','../'],['notes/two.html','../']]){
   const html=(await store.open(id,{path:file})).html,instance=html.match(/data-website-instance="([^"]+)"/)[1];
   expect(html).toContain('<button type="button" class="website-button" popovertarget="wc-'+instance+'-popup">Read more</button>');
   expect(html).toMatch(new RegExp('<div class="site-popup" id="wc-'+instance+'-popup" popover="" role="dialog" aria-labelledby="wc-'+instance+'-popup-title">'));
   expect(html).toContain('<code class="copy-value">bc1qj8lfhnuwdmnjaxfw6jd3p70ugjz4n4tg7ewzzw</code>');
   expect(html).toContain('<script defer src="'+base+'public-popups.js"></script>');
   expect(html).toMatch(new RegExp('<link rel="stylesheet" href="'+base.replaceAll('.','\\.')+'component-style-[0-9a-f]{64}\\.css"'));
  }
  const sheet=(await store.open(id)).html.match(/component-style-([0-9a-f]{64})\.css/)[0];
  const {contentBuffer}=await import('../../src/file-content.js');
  const styles=(await contentBuffer((await store.file(id,sheet,{editor:true})).content)).toString('utf8');
  expect(styles).toContain('.site-popup{');expect(styles).toContain('.public-copy{');
 }finally{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
