import {test,expect} from '@playwright/test';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {figureValueFixture,labBookRoute} from '../record-figure-values-fixture.js';
import {testServer} from '../device-fixture.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {RecordValues} from '../../src/record-values.js';
import {ResearchRecords} from '../../src/research.js';
import {researchReference} from '../../src/web/research-reference.js';
import {revealInEditor} from './record-editor-helper.js';
async function revision(f,id=f.record.id){return f.workspace.catalogue(async store=>{const row=await store.member(await store.snapshot(),id),history=store.historyIndex(row.id);return (await history.display((await history.lookup(await history.head(),'version',row.revision)).item)).revision;});}
async function linkedRecord(f,ref,id){const record={...structuredClone(f.record),id:randomUUID(),title:'Reference reader source',body:'Open the retained observation.',sections:[],figures:[],attachments:[],contributors:[],results:{version:1,statements:[]},relations:[{id,type:'Related to',label:'Exact observation',target:ref}]};await new ResearchRecords(f.workspace,{}).save({workspaceId:f.book.id,changes:[{id:record.id,expectedRevision:null,record}]},{receipt:true});return record;}
test('exact references page large records and figures, compare fixed revisions and survive deletion',async({page},info)=>{
 test.setTimeout(180000);const f=await figureValueFixture({large:true}),ref=await f.materials.pinRecord(f.record.id,await revision(f)),linkId=randomUUID(),values=new RecordValues(f.workspace),source=await linkedRecord(f,{...ref,selector:{version:1,kind:'section',id:f.record.sections[70].id}},linkId);
 const titleTarget={workspaceId:f.book.id,recordId:f.record.id,field:'title'},title=await values.read(titleTarget);await values.save({...titleTarget,expectedRevision:title.revision,value:{value:'Current reference comparison'}});
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(f.directory,'preferences.json')}),read=ResearchCatalogue.prototype.record,errors=[],requests=[],pages=[];ResearchCatalogue.prototype.record=()=>{throw Error('Reference UI reconstructed a complete record');};
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.url().includes('/api/'))requests.push(labBookRoute(new URL(request.url()).pathname));});page.on('response',async response=>{if(['/api/research/materials/record','/api/projects/material-reference/record'].includes(labBookRoute(new URL(response.url()).pathname))){try{const result=await response.json();pages.push(result.value??result);}catch{}}});
 try{
  await page.goto(app.url);await page.goto(app.origin+'/'+f.addressOf(source.id)+'/read');await page.locator('[data-action="record-link-open"][data-id="'+linkId+'"]').click();const dialog=page.locator('#dialog');await expect(dialog.getByRole('heading',{level:2,name:f.record.title,exact:true})).toBeVisible();await expect(dialog.locator('#record-section-'+f.record.sections[70].id)).toBeFocused();
  const nav=dialog.getByRole('navigation',{name:'Retained record content',exact:true});await expect(nav).toContainText('71–73 of 73');await nav.getByRole('button',{name:'Previous items',exact:true}).click();await expect(nav).toContainText('67–70 of 73');
  await nav.getByLabel('Go to item',{exact:true}).fill('1');await nav.getByRole('button',{name:'Go',exact:true}).click();await expect(nav).toContainText('1–4 of 73');await expect(dialog.locator('#record-section-'+f.record.sections[70].id)).toHaveCount(0);
  await dialog.getByRole('button',{name:'Compare with saved record',exact:true}).click();await expect(dialog.locator('[data-retained-current]')).toContainText('Current reference comparison');
  const next=await values.read(titleTarget);await values.save({...titleTarget,expectedRevision:next.revision,value:{value:'Concurrent comparison edit'}});await nav.getByRole('combobox',{name:'Navigate',exact:true}).selectOption('figures');await nav.getByLabel('Go to item',{exact:true}).fill('9');await nav.getByRole('button',{name:'Go',exact:true}).click();await expect(nav).toContainText('9–9 of 9');await expect(dialog.locator('[data-retained-current]')).toContainText('Current reference comparison');
  const clips=await dialog.locator('clipPath').evaluateAll(nodes=>nodes.map(n=>n.id));expect(clips.length).toBeGreaterThan(1);expect(new Set(clips).size).toBe(clips.length);const ids=await dialog.locator('[id^="record-"]').evaluateAll(nodes=>nodes.map(n=>n.id));expect(new Set(ids).size).toBe(ids.length);
  await dialog.getByRole('button',{name:'Refresh comparison',exact:true}).click();await expect(dialog.locator('[data-retained-current]')).toContainText('Concurrent comparison edit');
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>document.documentElement.style.fontSize='200%');expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  expect(await dialog.locator('.record-history-content').evaluate(node=>{const bounds=node.getBoundingClientRect();return [...node.querySelectorAll('.record-section-navigation input,.record-section-navigation select,.record-section-navigation button')].every(control=>{const r=control.getBoundingClientRect();return r.left>=bounds.left&&r.right<=bounds.left+node.clientWidth+1;});})).toBe(true);
  await page.screenshot({path:info.outputPath('retained-reference-narrow.png')});const visibleFigure=dialog.locator('[data-retained-previous] figure').last();await visibleFigure.evaluate(node=>{node.tabIndex=-1;node.focus();node.scrollIntoView({block:'start'});});await expect(visibleFigure).toBeFocused();await expect(dialog.getByRole('button',{name:'Close',exact:true})).toBeInViewport();await page.screenshot({path:info.outputPath('retained-reference-narrow-figure.png')});
  await new ResearchRecords(f.workspace,{}).remove({workspaceId:f.book.id,recordId:f.record.id,expectedRevision:await revision(f)});await dialog.getByRole('button',{name:'Refresh comparison',exact:true}).click();await expect(dialog).toContainText('The record has been removed. Its retained version remains readable.');
  await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(dialog).not.toBeVisible();expect(pages.filter(p=>p.previous).length).toBeGreaterThan(0);expect(pages.filter(p=>p.previous).every(p=>p.previous.sections.values.length<=4&&p.previous.record.figures.length<=4)).toBe(true);expect(requests).not.toContain('/api/research/materials/read');expect(requests).not.toContain('/api/research/materials/current-record');expect(errors).toEqual([]);
 }finally{ResearchCatalogue.prototype.record=read;await app.close();await f.close();}
});

test('closing a pending reference cannot replace a later editor',async({page})=>{
 const f=await figureValueFixture(),ref=await f.materials.pinRecord(f.record.id,await revision(f)),id=randomUUID(),source=await linkedRecord(f,ref,id);
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(f.directory,'preferences.json')}),errors=[];page.on('pageerror',e=>errors.push(e.message));let release,finish,intercept;const held=new Promise(r=>release=r),done=new Promise(r=>finish=r),pending=new Promise(r=>intercept=r);
 await page.context().route('**/api/projects/material-reference/record',async route=>{try{const response=await route.fetch();intercept();await held;await route.fulfill({response});}catch{}finally{finish();}});
 try{await page.goto(app.url);await page.goto(app.origin+'/'+f.addressOf(source.id)+'/read');await page.locator('[data-action="record-link-open"][data-id="'+id+'"]').click();await pending;const dialog=page.locator('#dialog');await expect(dialog).toContainText('Loading the selected part');await dialog.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('button',{name:'Edit record',exact:true}).click();await (await revealInEditor(page,page.getByRole('button',{name:'Add contributor',exact:true}),'Record details')).click();release();await done;const editor=page.getByRole('dialog',{name:/^(Add|Edit) contributor$/});await expect(editor.getByLabel('Name',{exact:true})).toHaveValue('');await editor.getByRole('button',{name:'Close',exact:true}).click();expect(errors).toEqual([]);}finally{release();try{await page.unrouteAll({behavior:'wait'});}finally{await app.close();await f.close();}}
});

test('retained reading follows exact and current links without leaving Read mode and pages its own anchors',async({page})=>{
 test.setTimeout(180000);const f=await figureValueFixture(),records=new ResearchRecords(f.workspace,{}),errors=[];let app;
 try{
  const following={...structuredClone(f.record),id:randomUUID(),title:'Following observation',body:'Following retained text',sections:[],figures:[],attachments:[],contributors:[],relations:[],results:{version:1,statements:[]}};
  await records.save({workspaceId:f.book.id,changes:[{id:following.id,expectedRevision:null,record:following}]},{receipt:true});
  const followingRevision=await revision(f,following.id),followingRef=await f.materials.pinRecord(following.id,followingRevision),followingTarget={workspaceId:f.book.id,kind:'record',id:following.id};
  await records.save({workspaceId:f.book.id,changes:[{id:following.id,expectedRevision:followingRevision,record:{...following,body:'Following current text'}}]},{receipt:true});
  const target={...f.record,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Later section',marks:[{type:'link',attrs:{href:'#record-section-'+f.record.sections[70].id,title:'Later section',target:'_self',nofollow:false}}]},{type:'text',text:' | '},{type:'text',text:'First section',marks:[{type:'link',attrs:{href:'#record-section-'+f.record.sections[0].id,title:'First section',target:'_self',nofollow:false}}]}]}]},relations:[
   {id:randomUUID(),type:'Related to',label:'Following exact revision',target:{...followingTarget,revision:followingRef.revision}},
   {id:randomUUID(),type:'Related to',label:'Following current record',target:followingTarget}
  ]};
  await records.save({workspaceId:f.book.id,changes:[{id:target.id,expectedRevision:await revision(f),record:target}]},{receipt:true});
  const ref=await f.materials.pinRecord(target.id,await revision(f)),linkId=randomUUID(),source=await linkedRecord(f,ref,linkId);
  await records.save({workspaceId:f.book.id,changes:[{id:target.id,expectedRevision:ref.revision,record:{...target,sections:[...target.sections.slice(0,68),target.sections[70],...target.sections.slice(68).filter(section=>section.id!==target.sections[70].id)]}}]},{receipt:true});
  app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(f.directory,'preferences.json')});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(app.url);await page.goto(app.origin+'/'+f.addressOf(source.id)+'/read');const sourceUrl=page.url(),dialog=page.locator('#dialog'),retained=dialog.locator('[data-retained-previous]');
  const open=async()=>{await page.locator('[data-action="record-link-open"][data-id="'+linkId+'"]').click();await expect(dialog.getByRole('heading',{level:2,name:target.title,exact:true})).toBeVisible();};
  await open();await retained.getByRole('link',{name:'Later section',exact:true}).click();await expect(retained.locator('#record-section-'+f.record.sections[70].id)).toBeFocused();expect(page.url()).toBe(sourceUrl);
  await retained.getByRole('link',{name:'First section',exact:true}).click();await expect(retained.locator('#record-section-'+f.record.sections[0].id)).toBeFocused();
  await dialog.getByRole('button',{name:'Compare with saved record',exact:true}).click();const current=dialog.locator('[data-retained-current]');await current.getByRole('link',{name:'First section',exact:true}).click();await expect(current.locator('#retained-current-record-section-'+f.record.sections[0].id)).toBeFocused();
  await current.getByRole('link',{name:'Later section',exact:true}).click();await expect(current.locator('#retained-current-record-section-'+f.record.sections[70].id)).toBeFocused();await expect(retained.locator('#record-section-'+f.record.sections[0].id)).toHaveCount(1);expect(page.url()).toBe(sourceUrl);
  await expect(retained.getByRole('link',{name:'Following exact revision',exact:true})).toHaveAttribute('href',researchReference({...followingTarget,revision:followingRef.revision}));
  await retained.getByRole('link',{name:'Following exact revision',exact:true}).click();await expect(dialog.getByRole('heading',{level:2,name:following.title,exact:true})).toBeVisible();await expect(dialog).toContainText('Following retained text');await expect(dialog).not.toContainText('Following current text');expect(page.url()).toBe(sourceUrl);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(dialog).not.toBeVisible();await expect(page.locator('main h1')).toHaveText(source.title);
  await open();await retained.getByRole('link',{name:'Following current record',exact:true}).click();await expect(dialog).not.toBeVisible();await expect(page.locator('main h1')).toHaveText(following.title);await expect(page.locator('.record-reader')).toContainText('Following current text');expect(new URL(page.url()).hash).toBe(f.addressOf(following.id)+'/read');
  await page.goBack();await expect(page.locator('main h1')).toHaveText(source.title);expect(errors).toEqual([]);
 }finally{await app?.close();await f.close();}
});
