import {test,expect} from '@playwright/test';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {LabBookSettings} from '../../src/lab-book-settings.js';
import {startServer} from '../../src/server.js';
import {PdfDocuments} from '../../src/pdf-documents.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {PublicationConversion} from '../../src/publication-conversion.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {MediaStore} from '../../src/media.js';
import {installPdfRenderer} from '../../src/pdf-render-service.js';
import {measurePdfPreflight} from '../../src/pdf-preflight.js';
import {navigate} from './preferences-helper.js';
async function signalPrivacyChange(page){
 await page.evaluate(async()=>{const {contextId}=await(await fetch('/api/storage')).json(),channel=new BroadcastChannel('observanda-website-files');channel.postMessage({type:'visibility',contextId});channel.close();});
}
const paragraph=text=>({type:'paragraph',content:[{type:'text',text}]});

test('PDF author places one granted table and section privacy updates it without exporting surrounding prose',async({page,browser})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 const parent=path.resolve(os.tmpdir()),directory=await mkdtemp(path.join(parent,'observanda-pdf-table-ui-'));
 const tables=Array.from({length:22},(_,i)=>({type:'book_table',attrs:{version:1,id:randomUUID(),title:i===21?'Selected <exact> table':'Unselected table '+i,headers:['Observation','Exact value'],rows:[['Trial <one>',i===21?'9007199254740993':'PRIVATE CELL '+i],['Trial two','0001.2300']]}})),chosen=tables[21],part={id:randomUUID(),title:'Observation with separate tables',body:{type:'doc',content:[paragraph('PRIVATE surrounding research MUST NOT EXPORT'),...tables,paragraph('PRIVATE following discussion MUST NOT EXPORT')]}};part.sharePdf=true;
 const f=await labBookWorkspace(directory,{workspaceTitle:'workspace',records:id=>{const [seed]=sampleRecords(id);return [{...seed,share:false,sharePdf:false,sections:[part]}];}}),original=f.records[0],workspaceId=f.metadata.id,files=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store:files}),documents=new PdfDocuments(f.workspace,workspaceId,{publicationFiles:files}),records=new ResearchRecords(f.book.storage,new MediaStore(f.book.storage)),rendered=[],errors=[],commands=[];
 const notebook=(await f.book.storage.outline()).metadata.notebooks[0];await new LabBookSettings(f.project.storage).save(f.book.storage,{id:randomUUID(),etag:(await f.book.storage.outline()).etag,book:{id:f.book.id,projectId:f.project.id,title:notebook.title,configuration:notebook.configuration??{profiles:[],sections:[]},sharePdf:true}});
 const currentRecord=()=>f.book.storage.catalogue(async store=>{const row=await store.member(await store.snapshot(),original.id);return store.record(row.id,row.revision);});
 const editSource=async apply=>{const record=await currentRecord(),expectedRevision=recordRevision(record);apply(record);const data={workspaceId:f.book.workspaceId,changes:[{id:record.id,expectedRevision,record}]};await conversion.mutate(f.book.storage,{route:'/api/research/records/save',data},()=>records.save(data));};
 await editSource(record=>{record.sharePdf=true;});
 const removeRenderer=installPdfRenderer(async input=>{const view=await browser.newPage();try{
  await view.route('**/*',route=>route.abort());await view.setContent(input.html);await view.evaluate(()=>document.fonts.ready);rendered.push({html:input.html,text:await view.locator('body').innerText()});const preflight=await view.evaluate(measurePdfPreflight),bytes=await view.pdf({preferCSSPageSize:true,printBackground:true});
  return {bytes,preflight,sha256:createHash('sha256').update(bytes).digest('hex'),renderer:{engine:'chromium',electron:'test',chromium:browser.version(),recipeVersion:1}};
 }finally{await view.close();}});
 const app=await startServer({root:f.root,port:0,headless:true,deviceStore:f.deviceStore});page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.url().endsWith('/api/pdf/source-retain'))commands.push(request.postDataJSON());});
 try{
  await page.goto(app.url);await navigate(page,'PDF editor');const ui=page.locator('[data-pdf-editor]');await ui.getByRole('button',{name:'New document',exact:true}).click();await expect(page).toHaveURL(/#\/modules\/pdf-editor\/[a-f0-9-]{36}$/);const id=new URL(page.url()).hash.split('/').at(-1),saved=ui.locator('[data-pdf-status]');
  await ui.getByRole('button',{name:'Add research',exact:true}).click();await ui.getByLabel('Search record titles').fill(original.title);await ui.getByRole('button',{name:'Search',exact:true}).click();await ui.locator('.pdf-source-list').getByRole('button',{name:original.title,exact:true}).click();await ui.getByRole('button',{name:part.title,exact:true}).click();
  const choices=ui.locator('[data-pdf-source-tables]');await expect(choices.locator('[data-command="research-table"]')).toHaveCount(20);await choices.getByRole('button',{name:'More',exact:true}).click();await expect(choices.locator('[data-command="research-table"]')).toHaveCount(2);await choices.getByRole('button',{name:chosen.attrs.title,exact:true}).click();
  await expect(ui.locator('.pdf-source-preview')).toContainText('9007199254740993');await expect(ui.locator('.pdf-source-preview')).not.toContainText('PRIVATE');
  // An intervening research save cannot substitute a later table for the chosen pin.
  await editSource(record=>{record.sections[0].body.content.find(node=>node.type==='book_table'&&node.attrs.id===chosen.attrs.id).attrs.rows[0][1]='9007199254740995';});
  await ui.getByRole('button',{name:'Insert selected content',exact:true}).click();await expect(ui.getByLabel('Section title',{exact:true})).toHaveValue(chosen.attrs.title);
  const sectionId=(await documents.read('sections',{id})).items.at(-1).id,edition=(await documents.read('open',{id})).revision,retained=(await documents.read('section',{id,sectionId})).section;
  expect(retained.content).toEqual({type:'doc',content:[chosen]});expect(retained.research.blockId).toBe(chosen.attrs.id);expect(retained.research.figures).toEqual([]);expect(commands[0].source).toMatchObject({blockId:chosen.attrs.id,snapshotId:retained.research.snapshotId,itemId:part.id});expect(JSON.stringify(retained)).not.toContain('PRIVATE');
  const firstDownload=page.waitForEvent('download',{timeout:45000});await ui.getByRole('button',{name:'Download PDF',exact:true}).click();expect((await readFile(await (await firstDownload).path())).subarray(0,5).toString()).toBe('%PDF-');await ui.getByRole('button',{name:'Close exports',exact:true}).click();expect(rendered[0].text).toContain('9007199254740993');
  await ui.getByLabel('Section title',{exact:true}).fill('Locally chosen heading');await expect(saved).toHaveText('Saved');
  // Research prose edits alone leave the copied table untouched. An explicit
  // privacy change reconverts the permitted composition at its existing place.
  await editSource(record=>{record.sections.push({id:randomUUID(),title:'Extra result',body:'Another PDF-approved result',share:false,sharePdf:true});});
  await signalPrivacyChange(page);await expect(ui.getByRole('textbox',{name:'Content',exact:true})).toContainText('9007199254740995');
  const updated=(await documents.read('section',{id,sectionId})).section;expect(updated.content.content).toHaveLength(1);expect(updated.content.content[0].attrs.rows[0][1]).toBe('9007199254740995');expect(updated.research.blockId).toBe(chosen.attrs.id);expect(updated.research.snapshotId).not.toBe(retained.research.snapshotId);
  const nextDownload=page.waitForEvent('download',{timeout:45000});await ui.getByRole('button',{name:'Download PDF',exact:true}).click();const bytes=await readFile(await (await nextDownload).path());expect(bytes.subarray(0,5).toString()).toBe('%PDF-');expect(rendered.at(-1).text).toContain('9007199254740995');
  for(const output of rendered)for(const forbidden of ['PRIVATE',workspaceId,f.book.workspaceId,original.id,retained.research.recordRevision,retained.research.snapshotId])expect(output.html).not.toContain(forbidden);
  const text=await page.evaluate(async data=>{const library=await import('/vendor/pdfjs/pdf.js');library.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.js';const task=library.getDocument({data:Uint8Array.from(data),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,useWasm:false,useWorkerFetch:false}),pdf=await task.promise,parts=[];try{for(let index=1;index<=pdf.numPages;index++){const page=await pdf.getPage(index);parts.push((await page.getTextContent()).items.map(item=>item.str??'').join(' '));page.cleanup();}return parts.join(' ');}finally{await task.destroy();}},[...bytes]);expect(text).toContain('9007199254740995');expect(text).toContain('0001.2300');expect(text).not.toContain('PRIVATE');
  await editSource(record=>{record.sections[0].sharePdf=false;});await signalPrivacyChange(page);await expect(ui.getByRole('navigation',{name:'Sections',exact:true}).getByRole('button',{name:'Locally chosen heading',exact:true})).toHaveCount(0);expect((await documents.read('section',{id,sectionId,revision:edition})).section.content).toBe('');expect(errors).toEqual([]);
 }finally{await app.close();removeRenderer();await f.close();if(path.dirname(directory)!==parent||!path.basename(directory).startsWith('observanda-pdf-table-ui-'))throw Error('Unexpected test directory');await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
