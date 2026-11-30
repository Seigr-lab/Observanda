import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {LabBookSettings} from '../../src/lab-book-settings.js';
import {createFigure} from '../../src/web/figure-model.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {testServer} from '../device-fixture.js';

test('a lab-book figure can be withdrawn or restored independently in an existing website and PDF composition',async({page})=>{
 test.setTimeout(150000);page.setDefaultTimeout(18000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-figure-privacy-'));
 const plot=title=>{const figure=createFigure();figure.title=title;figure.series[0].points=[{x:0,y:14,error:null},{x:1,y:17,error:null}];return figure;};
 const withheld=plot('Incubation variance'),sibling=plot('Public baseline');
 const embedded=alternative=>({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Retained context'}]},{type:'book_figure',attrs:{version:1,id:randomUUID(),figureId:withheld.id,alternative}}]});
 const fixture=await labBookWorkspace(directory,{records:id=>[{...sampleRecords(id)[2],figures:[withheld,sibling],body:embedded('Internal variance scale'),sections:[{id:randomUUID(),title:'Method',body:embedded('Secret method label'),share:true,sharePdf:true}],share:false,sharePdf:false}]}),record=fixture.records[0];
 // The lab book allows PDF publication of its records.
 const notebook=(await fixture.book.storage.outline()).metadata.notebooks[0];await new LabBookSettings(fixture.project.storage).save(fixture.book.storage,{id:randomUUID(),etag:(await fixture.book.storage.outline()).etag,book:{id:fixture.book.id,projectId:fixture.project.id,title:notebook.title,configuration:notebook.configuration??{profiles:[],sections:[]},sharePdf:true}});
 const app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
 const store=new WebsiteFileStore(fixture.workspace),dialog=page.getByRole('dialog');
 const save=async()=>{await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();};
 const choose=async(target,checked)=>{
  await page.locator('[data-value-field="figure-sharing:'+withheld.id+'"]').first().click();
  await expect(dialog.getByRole('group',{name:'Visibility of Incubation variance'})).toBeVisible();
  await dialog.locator('[data-figure-sharing="'+target+'"]').setChecked(checked);await save();
 };
 const source=target=>store.sourceForRecord({workspaceId:fixture.book.workspaceId,recordId:record.id,target});
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/records/'+record.id+'/read');await page.getByRole('button',{name:'Edit record',exact:true}).click();
  for(const field of ['share','sharePdf']){
   await page.locator('[data-record-publication] [data-value-field="'+field+'"]').click();
   await dialog.locator('[data-record-value]').selectOption('true');await save();
  }
  const website=await source('website'),pdf=await source('pdf'),created=await store.create({name:'Lab results'});
  const placed=await store.insertSource(created.site.id,{sourceId:website.id,sourceRevision:website.revision,expectedRevision:created.site.revision});
  expect(placed.html).toContain(withheld.title);
  const pdfParts=async()=>(await store.pdfSource(pdf.id)).parts,privateTerms=new RegExp([withheld.id,withheld.title,'Internal variance scale','Secret method label'].join('|'));
  await choose('website',false);
  await expect(store.checkRevision(created.site.id,placed.site.revision)).rejects.toMatchObject({code:'CONFLICT'});
  let current=await store.open(created.site.id);expect(current.html).not.toMatch(privateTerms);expect(current.html).toContain(sibling.title);
  const releasedAssets=new Set((await store.getSource(website.id)).assets.map(file=>file.path));expect(releasedAssets.size).toBeGreaterThan(0);
  const published=await store.export(created.site.id,{expectedRevision:current.site.revision});
  expect([...published.files.keys()].filter(file=>file.startsWith('assets/')).sort()).toEqual([...releasedAssets].sort());
  expect((await pdfParts()).figures.map(f=>f.id)).toContain(withheld.id);
  await choose('pdf',false);let parts=await pdfParts();expect(JSON.stringify(parts)).not.toMatch(privateTerms);expect(parts.figures.map(f=>f.id)).toEqual([sibling.id]);
  await choose('website',true);current=await store.open(created.site.id);expect(current.html).toContain(withheld.title);expect(current.html).toContain(sibling.title);expect(JSON.stringify(await pdfParts())).not.toMatch(privateTerms);
  await choose('pdf',true);parts=await pdfParts();expect(parts.figures.map(f=>f.id)).toEqual([withheld.id,sibling.id]);expect(JSON.stringify(parts.body)).toContain(withheld.id);
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});}
});
