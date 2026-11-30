import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {LabBookSettings} from '../../src/lab-book-settings.js';
import {startServer} from '../../src/server.js';
import {PdfDocuments} from '../../src/pdf-documents.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {MediaStore} from '../../src/media.js';
import {PublicationConversion} from '../../src/publication-conversion.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {installPdfRenderer} from '../../src/pdf-render-service.js';
import {measurePdfPreflight} from '../../src/pdf-preflight.js';
import {navigate} from './preferences-helper.js';

test('PDF author selects private research, reviews updates, preserves local editions and checks printable layout',async({page,browser})=>{
 test.setTimeout(120000);const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-pdf-sources-'));const part={id:randomUUID(),title:'Selected observation',body:'Original exact value 9007199254740993.'};part.sharePdf=true;
 const f=await labBookWorkspace(directory,{workspaceTitle:'workspace',records:id=>{const list=sampleRecords(id);Object.assign(list[0],{share:false,sharePdf:false,sections:[part]});return list;}}),original=f.records[0];
 const notebook=(await f.book.storage.outline()).metadata.notebooks[0];await new LabBookSettings(f.project.storage).save(f.book.storage,{id:randomUUID(),etag:(await f.book.storage.outline()).etag,book:{id:f.book.id,projectId:f.project.id,title:notebook.title,configuration:notebook.configuration??{profiles:[],sections:[]},sharePdf:true}});
 const app=await startServer({root:f.root,port:0,headless:true,deviceStore:f.deviceStore}),workspaceId=f.metadata.id,d=new PdfDocuments(f.workspace,workspaceId,{publicationFiles:new WebsiteFileStore(f.workspace)}),errors=[];
 const uninstall=installPdfRenderer(async input=>{const view=await browser.newPage();try{await view.emulateMedia({media:'print'});await view.setContent(input.html);const preflight=await view.evaluate(measurePdfPreflight);return {preflight,bytes:input.preflightOnly||preflight.status==='fatal'?null:await view.pdf({preferCSSPageSize:true,printBackground:true})};}finally{await view.close();}});page.on('pageerror',e=>errors.push(e.message));
 // Records reach the PDF research picker once their PDF grant is saved through publication conversion.
 const files=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store:files}),records=new ResearchRecords(f.book.storage,new MediaStore(f.book.storage));
 const editSource=async apply=>{const record=await f.book.storage.catalogue(async store=>{const row=await store.member(await store.snapshot(),original.id);return store.record(row.id,row.revision);}),expectedRevision=recordRevision(record);apply(record);const data={workspaceId:f.book.workspaceId,changes:[{id:record.id,expectedRevision,record}]};await conversion.mutate(f.book.storage,{route:'/api/research/records/save',data},()=>records.save(data));};
 try{
  await editSource(record=>{record.sharePdf=true;});
  await page.goto(app.url);await navigate(page,'PDF editor');const ui=page.locator('[data-pdf-editor]');await ui.getByRole('button',{name:'New document',exact:true}).click();await expect(page).toHaveURL(/#\/modules\/pdf-editor\/[a-f0-9-]{36}$/);const id=new URL(page.url()).hash.split('/').at(-1);
  await ui.getByRole('button',{name:'Add research',exact:true}).click();await ui.getByLabel('Search record titles').fill(original.title);const found=ui.locator('.pdf-source-list').getByRole('button',{name:original.title,exact:true});await expect(async()=>{await ui.getByRole('button',{name:'Search',exact:true}).click();await expect(found).toBeVisible({timeout:1000});}).toPass({timeout:30000});await found.click();await ui.getByRole('button',{name:part.title,exact:true}).click();await expect(ui.locator('.pdf-source-preview')).toContainText('9007199254740993');await ui.getByRole('button',{name:'Insert selected content',exact:true}).click();await expect(ui.getByLabel('Section title',{exact:true})).toHaveValue(part.title);await expect(ui.getByRole('textbox',{name:'Content',exact:true})).toHaveText(part.body);
  const items=await d.read('sections',{id}),sectionId=items.items.at(-1).id,edition=(await d.read('open',{id})).revision;await ui.getByRole('textbox',{name:'Content',exact:true}).fill('Local report wording');await expect(ui.locator('[data-pdf-status]')).toHaveText('Saved');
  await editSource(record=>{record.sections[0].body='New source wording';});
  await ui.getByRole('button',{name:'Review source update',exact:true}).click();await expect(ui.locator('.pdf-source-diff')).toContainText('Local report wording');await expect(ui.locator('.pdf-source-diff')).toContainText('New source wording');await ui.getByRole('button',{name:'Keep document unchanged',exact:true}).click();await expect(ui.getByRole('textbox',{name:'Content',exact:true})).toHaveText('Local report wording');
  await ui.getByRole('button',{name:'Review source update',exact:true}).click();await ui.getByRole('button',{name:'Accept source update',exact:true}).click();await expect(ui.getByRole('textbox',{name:'Content',exact:true})).toHaveText('New source wording');expect((await d.read('section',{id,sectionId,revision:edition})).section.content).toBe(part.body);
  await ui.getByRole('button',{name:'Check PDF layout',exact:true}).click();await expect(ui.locator('[data-pdf-preflight]')).toContainText('No layout problems were detected.');
  await page.reload();await ui.getByRole('navigation',{name:'Sections'}).getByRole('button',{name:part.title,exact:true}).click();await expect(ui.getByRole('textbox',{name:'Content',exact:true})).toHaveText('New source wording');expect(errors).toEqual([]);
 }finally{await app.close();uninstall();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
