import {test,expect} from '@playwright/test';
import {websitePreparationFinished} from './website-preparation-helper.js';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {MediaStore} from '../../src/media.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {ResearchRecords} from '../../src/research.js';
import {RecordWriting} from '../../src/record-writing.js';
import {recordRevision} from '../../src/research.js';
import {proseText} from '../../src/web/prose-model.js';
import {openEvidence} from './record-editor-helper.js';

test('project research routes preserve independent writing across reload and workspace navigation',async({page})=>{
 test.setTimeout(180000);page.setDefaultTimeout(10000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-project-ui-'));let app,db,f;const requests=[];
 try{
  f=await labBookWorkspace(directory,{workspaceTitle:'Workspace preferences identity'});
  const create=async(name,relations=[])=>{const project=await f.addProject(name),book=await f.addLabBook(project,name,{records:id=>{const list=sampleRecords(id);list[0].title=name+' observation';list[0].body=name+' original';list[0].relations=relations;return list;}});return {id:project.id,book,storage:book.storage,record:book.records[0]};};
  const b=await create('Project B'),materialsB=new ResearchMaterials(b.storage),foreignBytes=Buffer.from('Retained independent observation\n2,3,5\n');
  const uploadB=await materialsB.startImport({recordId:b.record.id,name:'independent.csv',size:foreignBytes.length});await materialsB.appendImport(uploadB.id,0,[foreignBytes]);
  const artifactB=await materialsB.finishImport(uploadB.id),analysisB=await materialsB.analysis({recordId:b.record.id,title:'Independent retained analysis',inputs:[artifactB],outputs:[],tool:'Observations',version:'1',parameters:''});
  const image=await readFile(new URL('../../src/preview-assets/image.png',import.meta.url)),media=await new MediaStore(b.storage).import(image,'image');
  const originalB=(await b.storage.read()).book.entries.find(record=>record.id===b.record.id),retainedB={...originalB,attachments:[{id:media.id,kind:'image',alt:'Independent apparatus',caption:'Project apparatus',transcript:'',share:true}],results:{version:1,statements:[{id:randomUUID(),kind:'conclusion',title:'Independent conclusion',text:'Follow the exact evidence',basis:'retained',source:analysisB,limitations:'Recorded observations'}]}};
  await new ResearchRecords(b.storage,new MediaStore(b.storage)).save({workspaceId:b.book.workspaceId,changes:[{id:retainedB.id,expectedRevision:recordRevision(originalB),record:retainedB}]},{receipt:true});b.record=(await b.storage.read()).book.entries.find(record=>record.id===retainedB.id);
  const destination={workspaceId:b.book.workspaceId,kind:'record',id:b.record.id},a=await create('Project A',[
   {id:randomUUID(),type:'Builds on',label:'Project B current',target:destination},
   {id:randomUUID(),type:'Builds on',label:'Project B retained',target:{...destination,revision:recordRevision(b.record)}}
  ]),errors=[],writes=[];
  app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')});
  page.on('response',response=>{if(response.url().includes('/api/'))requests.push([response.status(),new URL(response.url()).pathname]);});
  page.on('pageerror',error=>errors.push(error.message));page.on('request',req=>{if(req.method()==='POST'&&/writing\/save/.test(req.url()))writes.push(new URL(req.url()).pathname);});
  await page.goto(app.url);await expect(page.getByRole('button',{name:'Preferences',exact:true})).toBeVisible();
  await websitePreparationFinished(page);
  db=await f.workspace.openCatalogue();await db.run('BEGIN');await db.lock();
  const url=project=>app.origin+'/#/owners/'+project.id+'/books/'+project.book.id+'/records/'+project.record.id+'/read';
  await page.goto(url(a));await expect(page.locator('#main h1')).toHaveText('Project A observation');
  // Writing is an authoring control: open the record for editing first.
  await page.getByRole('button',{name:'Edit record',exact:true}).click();await page.locator('[data-action="writing-edit"]').first().click();const dialog=page.locator('dialog[open]');
  await dialog.locator('.ProseMirror').fill('Only Project A receives this writing.');await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  await expect(page.locator('#main')).toContainText('Only Project A receives this writing.');
  expect(writes).toEqual(['/api/projects/'+a.id+'/lab-books/'+a.book.id+'/research/records/writing/save']);
  await openEvidence(page);
  await dialog.getByRole('button',{name:'Import original file',exact:true}).click();
  const original=Buffer.from('Time,Value\n0,1\n1,2\n');
  await dialog.getByLabel('Original file',{exact:true}).setInputFiles({name:'project-observation.csv',mimeType:'text/csv',buffer:original});
  await dialog.getByRole('button',{name:'Import original',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Evidence & analysis',exact:true})).toBeVisible({timeout:20000});
  const item=dialog.locator('.material-list li').filter({hasText:'project-observation.csv'});await expect(item).toBeVisible();
  const originalLink=item.getByRole('link');await expect(originalLink).toHaveAttribute('href',new RegExp('^/api/projects/'+a.id+'/lab-books/'+a.book.id+'/research/materials/original/'));
  const downloading=page.waitForEvent('download',{timeout:15000});await originalLink.click();const download=await downloading;expect(await readFile(await download.path())).toEqual(original);
  expect(requests.some(([status,route])=>status===200&&route==='/api/projects/'+a.id+'/lab-books/'+a.book.id+'/research/materials/chunks')).toBe(true);
  expect(requests.some(([,route])=>route.startsWith('/api/research/materials/'))).toBe(false);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();

  await page.goto(url(b));await expect(page.locator('#main h1')).toHaveText('Project B observation');await expect(page.locator('#main')).toContainText('Project B original');
  const assertImage=async host=>{const picture=host.locator('img[alt="Independent apparatus"]').first();await expect(picture).toHaveAttribute('src','/api/projects/'+b.id+'/lab-books/'+b.book.id+'/media/'+media.id+'/thumbnail-320');await expect.poll(()=>picture.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);};
  await assertImage(page.locator('#main'));await page.locator('[data-action="record-edit"]').click();await assertImage(page.locator('#main'));await page.locator('[data-action="record-read"]').click();
  await page.getByRole('button',{name:'History',exact:true}).click();await dialog.locator('[data-action="record-history-select"]').first().click();await assertImage(dialog);await dialog.getByRole('button',{name:'Close',exact:true}).click();

  await page.getByRole('button',{name:'Preferences',exact:true}).click();await expect(page.getByLabel('Workspace name',{exact:true})).toHaveValue(path.basename(f.workspace.root));expect(new URL(page.url()).hash).toBe('#/preferences/general');
  await page.goBack();await expect(page.locator('#main h1')).toHaveText('Project B observation');
  await page.goto(url(a));await expect(page.locator('#main')).toContainText('Only Project A receives this writing.');
  await page.getByRole('button',{name:'Project B current',exact:true}).click();await expect(page.locator('#main h1')).toHaveText('Project B observation');
  expect(new URL(page.url()).hash).toContain('/owners/'+b.id+'/');
  await page.goto(url(a));await page.getByRole('button',{name:'Project B retained',exact:true}).click();
  await expect(page.locator('.retained-record-reader')).toContainText('Project B original');await assertImage(page.locator('.retained-record-reader'));
  const analysisLink=page.locator('.retained-record-reader [data-action="material-reference"]').filter({hasText:analysisB.id});
  await expect(analysisLink).toHaveAttribute('data-ref',new RegExp(b.book.workspaceId));await analysisLink.click();
  await expect(dialog.getByRole('heading',{name:'Independent retained analysis',exact:true})).toBeVisible();
  await dialog.locator('[data-action="material-reference"][data-ref*="'+artifactB.id+'"]').click();
  await expect(dialog.getByRole('button',{name:'Download original',exact:true})).toBeVisible();
  const foreignDownload=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download original',exact:true}).click();
  expect(await readFile(await(await foreignDownload).path())).toEqual(foreignBytes);
  expect(new URL(page.url()).hash).toContain('/owners/'+a.id+'/');
  expect(await materialsB.read(analysisB)).toEqual(await materialsB.read({...analysisB,workspaceId:b.book.workspaceId}));
  expect(requests.some(([status,route])=>status===200&&route==='/api/projects/material-reference/read')).toBe(true);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.locator('#main h1')).toHaveText('Project A observation');expect(new URL(page.url()).hash).toContain('/owners/'+a.id+'/');
  const lock=await page.evaluate(async id=>{
   const storage=await fetch('/api/storage').then(r=>r.json());return (await fetch('/api/projects/'+id+'/access/lock',{method:'POST',headers:{'Content-Type':'application/json','X-Observanda-Workspace':storage.contextId},body:'{}'})).status;
  },b.id);expect(lock).toBe(200);
  await page.getByRole('button',{name:'Project B current',exact:true}).click();const unlock=page.locator('#project-unlock-form');await expect(unlock).toBeVisible();
  await unlock.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.locator('#main h1')).toHaveText('Project A observation');
  await page.getByRole('button',{name:'Project B current',exact:true}).click();await unlock.getByRole('button',{name:'Unlock',exact:true}).click();await expect(page.locator('#main h1')).toHaveText('Project B observation');
  await page.goto(url(a));await expect(page.locator('#main h1')).toHaveText('Project A observation');
  await page.screenshot({path:test.info().outputPath('project-record.png'),fullPage:true});
  const read=p=>new RecordWriting(p.storage).read({workspaceId:p.book.workspaceId,recordId:p.record.id,sectionId:null});
  expect(proseText((await read(a)).value.body)).toContain('Only Project A receives this writing.');expect((await read(b)).value.body).toBe('Project B original');expect((await f.workspace.outline()).metadata.title).toBe(path.basename(f.workspace.root));expect(requests.filter(([,route])=>route.startsWith('/api/media/'))).toEqual([]);expect(requests.filter(([status,route])=>route.includes('/media/')&&status>=400)).toEqual([]);expect(errors).toEqual([]);
 }catch(error){console.log(JSON.stringify({url:page.url(),requests,visible:await page.locator('body').innerText()}));throw error;}finally{await page.close();await db?.close();await app?.close();await f?.close();assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-project-ui-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
