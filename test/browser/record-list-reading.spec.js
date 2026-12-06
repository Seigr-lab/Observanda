import {test,expect} from '@playwright/test';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {templateFrom} from '../../src/web/notebook-schema.js';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {MediaStore} from '../../src/media.js';

const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});

// A release's tracks read as a numbered list of linked titles with their lengths and the total, on
// the release's page and when the lab book is read as a book; a listed recording names the release.
test('a list of records reads as linked titles with lengths and a total',async({page},testInfo)=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);
 const parent=await realpath(os.tmpdir()),directory=await mkdtemp(path.join(parent,'observanda-record-list-reading-'));
 const release={id:randomUUID(),profileId:null,key:'release',label:'Label release',description:'',enabled:true,fields:[field('artist','Artist','text'),field('tracks','Tracks','records',{recordType:'recording'})]};
 const recording={id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[field('length','Length','text',{format:'duration'})]};
 const fixture=await labBookWorkspace(directory,{configuration:{profiles:[],sections:[release,recording]},records:id=>{
  const [first,second,third]=sampleRecords(id);
  return [{...first,type:'note',title:'Girth',template:{...templateFrom(release),values:{artist:'Tombwave'}}},{...second,type:'note',title:'Opening',template:{...templateFrom(recording),values:{length:'4:00'}}},{...third,type:'note',title:'Closing',template:{...templateFrom(recording),values:{length:'5:12'}}}];
 }});
 // The release lists its tracks once the workspace, and so the listed records' workspace, exists.
 const {storage,workspaceId}=fixture.book,[stored,listedOpening,listedClosing]=fixture.records,reference=record=>({workspaceId,kind:'record',id:record.id});
 const saved=(await storage.read()).book.entries.find(entry=>entry.id===stored.id);
 await new ResearchRecords(storage,new MediaStore(storage)).save({workspaceId,changes:[{id:saved.id,expectedRevision:recordRevision(saved),record:{...saved,template:{...saved.template,values:{...saved.template.values,tracks:[reference(listedClosing),reference(listedOpening)]}}}}]});
 const app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')});
 const [girth,opening]=fixture.records,errors=[];
 page.on('pageerror',failure=>errors.push(failure.message));
 let reads=0;page.on('request',request=>{if(request.url().includes('lists/entries'))reads++;});
 try{
  await page.setViewportSize({width:1904,height:960});
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/records/'+girth.id);
  await page.getByRole('button',{name:'Read record',exact:true}).click();
  const reader=page.locator('main .record-reader'),tracks=reader.locator('.record-list-reading > li');
  await expect(tracks).toHaveCount(2);
  await expect(tracks.nth(0)).toHaveText('Closing — Recording · 5:12');await expect(tracks.nth(1)).toHaveText('Opening — Recording · 4:00');
  await expect(reader.locator('.record-list-total')).toHaveText('2 records · Total length 9:12');
  // The titles are read again only when the record changes, never on every redraw.
  await page.waitForTimeout(1000);const settled=reads;expect(settled).toBeGreaterThan(0);await page.waitForTimeout(1500);expect(reads).toBe(settled);
  await tracks.nth(0).scrollIntoViewIfNeeded();
  await testInfo.attach('list-reading-1904',{body:await page.screenshot(),contentType:'image/png'});
  await page.setViewportSize({width:1366,height:720});await tracks.nth(0).scrollIntoViewIfNeeded();
  await testInfo.attach('list-reading-1366',{body:await page.screenshot(),contentType:'image/png'});
  // A listed title opens its record, which names the release among the records linked to it.
  await tracks.nth(1).getByRole('link',{name:'Opening',exact:true}).click();
  await expect(page.locator('main .record-reader h1')).toHaveText('Opening');
  await page.getByRole('button',{name:'Show linked records',exact:true}).click();
  await expect(page.locator('main [data-action=record-read-linked]',{hasText:'Girth'})).toBeVisible();
  // Read as a book, the release's card lists the same titles.
  await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/notebooks/'+fixture.book.id+'/read');
  const card=page.locator('[data-reading-record="'+girth.id+'"]');
  await expect(card.locator('.record-list-reading > li')).toHaveCount(2);await expect(card.locator('.record-list-reading > li').nth(1)).toHaveText('Opening — Recording · 4:00');
  await expect(card.locator('.record-list-total')).toHaveText('2 records · Total length 9:12');
  expect(errors).toEqual([]);
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
