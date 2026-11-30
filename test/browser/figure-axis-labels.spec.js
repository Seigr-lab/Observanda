import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {createFigure} from '../../src/web/figure-model.js';
import {startServer} from '../../src/server.js';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';

test('small measurement differences have distinct visible axes in the reader and exported page',async({page},info)=>{
 test.setTimeout(120000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-precise-axis-')),plot=createFigure();
 plot.title='Small timing differences';plot.x.label='Local interval ratio';plot.y.label='Returned interval ratio';plot.x.min=plot.y.min=1;plot.x.max=plot.y.max=1.000000004;
 plot.series[0].points=[{x:1,y:1,error:null},{x:1.000000002,y:1.000000001,error:1e-10},{x:1.000000004,y:1.000000004,error:null}];
 const f=await labBookWorkspace(directory,{records:id=>{const [seed]=sampleRecords(id);Object.assign(seed,{figures:[plot],sections:[],attachments:[],relations:[],share:true});return [seed];}}),record=f.records[0],app=await startServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences')}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const check=async root=>{
  for(const axis of ['value','coordinate']){
   const labels=await root.locator('.figure-'+axis+'-tick').evaluateAll(nodes=>nodes.map(node=>({text:[...node.querySelectorAll('tspan')].map(s=>s.textContent).join(''),bounds:node.getBoundingClientRect().toJSON(),frame:node.ownerSVGElement.getBoundingClientRect().toJSON()})));
   expect(labels.length).toBeGreaterThanOrEqual(2);expect(new Set(labels.map(l=>l.text)).size).toBe(labels.length);
   for(const label of labels){expect(label.text).not.toContain('…');expect(label.bounds.left).toBeGreaterThanOrEqual(label.frame.left-1);expect(label.bounds.right).toBeLessThanOrEqual(label.frame.right+1);}
  }
 };
 try{
  await page.goto(app.url);await page.evaluate(({project,book,id})=>location.hash='#/owners/'+project+'/books/'+book+'/records/'+id+'/read',{project:f.project.id,book:f.book.id,id:record.id});
  const reader=page.locator('.record-reader');await expect(reader.locator('.figure-value-tick').first()).toBeVisible();await check(reader);
  await reader.locator('svg').first().screenshot({path:info.outputPath('precise-axis-reader.png')});
  await page.setViewportSize({width:800,height:600});await check(reader);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const stored=(await f.book.storage.read()).book,copy=await convertPublicationRecord({},stored,stored.entries.find(e=>e.figures.some(f=>f.id===plot.id))),html=copy.html;
  // Read the generated SVG as a browser, independently of the app's renderer.
  const output=await page.context().newPage();await output.setContent(String(html),{waitUntil:'domcontentloaded'});
  const figure=output.locator('#record-figure-'+plot.id),source=await figure.locator('img').getAttribute('src'),svg=copy.assets.find(asset=>asset.path===source)?.bytes;
  expect(svg).toBeDefined();await output.setContent(String(svg));await check(output.locator('svg'));await output.close();
  expect((await f.book.storage.read()).book.entries[0].figures).toEqual([plot]);expect(errors).toEqual([]);
 }finally{await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
