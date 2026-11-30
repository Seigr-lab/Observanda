import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {createFigure} from '../../src/web/figure-model.js';
import {createComposition} from '../../src/web/figure-composition.js';
import {startServer} from '../../src/server.js';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';
import {routeRecordCopy} from './record-copy-page.js';

// The workspace folder is named workspace; a matching title means opening it changes nothing.
const fixtureOptions={workspaceTitle:'workspace',records:fixtureRecords};
function fixtureRecords(id){
 const record=sampleRecords(id)[0],plot=createFigure();
 plot.title='Close measurements';plot.x.label='Elapsed ratio';plot.y.label='Response ratio';plot.x.min=plot.y.min=1;plot.x.max=plot.y.max=1.000000004;
 plot.series[0].points=[{x:1,y:1,error:null},{x:1.000000002,y:1.000000002,error:1e-10},{x:1.000000004,y:1.000000004,error:null}];
 const panels=createComposition([plot,plot]);panels.title='Linked response comparison';panels.layout.linkX=panels.layout.linkY=true;
 record.figures=[plot,panels];record.sections=[];record.attachments=[];record.relations=[];record.share=true;return [record];
}
const noOverflow=page=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
async function inspect(page,root,{image=false,keyboard=false}={}){
 const displays=root.locator('.figure-reading-view');await expect(displays).toHaveCount(2);
 for(const [i,display] of (await displays.all()).entries()){
  const toggle=display.getByRole('checkbox',{name:'Enlarge figure',exact:true}),viewport=display.getByRole('region');
  if(keyboard){await toggle.focus();await page.keyboard.press('Space');}else await toggle.check();
  await expect(toggle).toBeChecked();await expect(display.locator('.figure-reading-hint')).toBeVisible();
  await expect.poll(()=>viewport.evaluate(el=>el.scrollWidth>el.clientWidth+100)).toBe(true);await noOverflow(page);
  if(image&&i===0){await expect.poll(()=>viewport.locator('img').evaluate(el=>el.complete&&el.naturalWidth===840&&el.getBoundingClientRect().width>=840)).toBe(true);}
  else{
   // A website copy also carries hidden drawings for other languages; measure the one shown.
   const fonts=await viewport.locator('.figure-value-tick,.figure-coordinate-tick').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>parseFloat(getComputedStyle(node).fontSize)*node.ownerSVGElement.getBoundingClientRect().width/node.ownerSVGElement.viewBox.baseVal.width));
   expect(fonts.length).toBeGreaterThan(3);expect(Math.min(...fonts)).toBeGreaterThanOrEqual(10);
  }
  await test.step('Pan figure '+i+' using the keyboard',async()=>{await viewport.focus();await page.keyboard.press('ArrowRight');await expect.poll(()=>viewport.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);});
  await test.step('Return figure '+i+' to fitted size',async()=>{if(keyboard){await toggle.focus();await page.keyboard.press('Space');}else await toggle.uncheck();await expect(toggle).not.toBeChecked();await expect(display.locator('.figure-reading-hint')).not.toBeVisible();});
  await expect.poll(()=>viewport.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await noOverflow(page);
 }
}

test('record and lab-book readers enlarge precise figures without entering editing or writing records',async({page},info)=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-figure-reading-')),f=await labBookWorkspace(directory,fixtureOptions),record=f.records[0],before=await f.book.storage.read(),app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences')}),errors=[],writes=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(new URL(request.url()).pathname.endsWith('/research/records/save'))writes.push(request.url());});
 try{
  await page.setViewportSize({width:800,height:600});await page.goto(app.url);await page.evaluate(({project,book,id})=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id+'/read',{project:f.project.id,book:f.book.id,id:record.id});
  const reader=page.locator('.record-reader');await expect(reader.locator('.figure-reading-view')).toHaveCount(2);await inspect(page,reader);
  const toggle=reader.getByRole('checkbox',{name:'Enlarge figure',exact:true}).first();await toggle.check();await toggle.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('precise-figure-reading-narrow.png')});
  await page.emulateMedia({media:'print'});await expect(toggle).not.toBeVisible();await noOverflow(page);await page.emulateMedia({media:'screen'});
  await page.evaluate(({project,book})=>location.hash='#/owners/'+project+'/books/'+book+'/notebooks/'+book+'/read',{project:f.project.id,book:f.book.id});const records=page.locator('[data-reading-record]');await expect(records).toHaveCount(1);await inspect(page,records);
  await expect(page.locator('[contenteditable=true]')).toHaveCount(0);expect((await f.book.storage.read()).etag).toBe(before.etag);expect(writes).toEqual([]);expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('scientific figures on a website copy can be inspected at native size with JavaScript disabled',async({browser},info)=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-figure-copy-')),f=await labBookWorkspace(directory,fixtureOptions),record=(await f.book.storage.read()).book.entries.find(e=>e.id===f.records[0].id),copy=await convertPublicationRecord(f.book.storage,(await f.book.storage.read()).book,record);await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}}),page=await context.newPage();
 try{
  await page.goto(await routeRecordCopy(page.context(),'https://figure-reading.test',copy));await inspect(page,page.locator('.record-page'),{image:true,keyboard:true});
  const plot=page.locator('#record-figure-'+record.figures[0].id);await plot.getByRole('checkbox',{name:'Enlarge figure',exact:true}).focus();await page.keyboard.press('Space');await page.screenshot({path:info.outputPath('exported-figure-native-size.png')});
 }finally{await context.close().catch(()=>{});}
});

test('historical comparisons keep each figure revision bound to its own clipping geometry',async({page})=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-figure-history-')),f=await labBookWorkspace(directory,fixtureOptions),record=f.records[0];
 const saved=await f.book.storage.read();saved.book.entries[0].figures[0].style={fontSize:24};await f.book.storage.save(saved.book,saved.etag);
 const before=await f.book.storage.read(),app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences')});
 try{
  await page.goto(app.url);await page.evaluate(({project,book,id})=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id+'/read',{project:f.project.id,book:f.book.id,id:record.id});await expect(page.locator('.record-reader .figure-reading-view')).toHaveCount(2);
  await page.getByRole('button',{name:'History',exact:true}).click();const dialog=page.locator('#dialog');await dialog.getByRole('button',{name:'Review version',exact:true}).click();
  await dialog.getByText('Compare with current saved version',{exact:true}).click();
  const clips=await dialog.locator('.figure-series-graphic').evaluateAll(nodes=>nodes.map(node=>{
   const id=node.getAttribute('clip-path').match(/^url\(#(.+)\)$/)?.[1],target=id&&document.getElementById(id);
   return {local:target?.ownerSVGElement===node.ownerSVGElement,unique:[...document.querySelectorAll('clipPath')].filter(el=>el.id===id).length};
  }));
  expect(clips.length).toBeGreaterThanOrEqual(3);for(const clip of clips){expect(clip.local).toBe(true);expect(clip.unique).toBe(1);}
  // Each revision keeps its own figure style: the saved revision draws ticks at 24 px, the earlier one at 12 px.
  const revisions=dialog.locator('article.record-revision');await expect(revisions.locator('.figure-reading-view .figure-value-tick').first()).toBeVisible();
  const sizes=await revisions.evaluateAll(nodes=>nodes.map(node=>node.querySelector('.figure-reading-view .figure-value-tick')?.getAttribute('font-size')));
  expect(sizes).toContain('12');expect(sizes).toContain('24');
  expect((await f.book.storage.read()).etag).toBe(before.etag);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
