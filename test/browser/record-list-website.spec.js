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
import {WebsiteFileStore} from '../../src/website-file-store.js';

const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});

// A release placed on a website shows its tracklist among its details: each shared recording's
// title with its type and length, and the total length.
test('a release placed on a website shows its tracklist where its Tracks field sits',async({page},testInfo)=>{
 test.setTimeout(240000);page.setDefaultTimeout(20000);
 const parent=await realpath(os.tmpdir()),directory=await mkdtemp(path.join(parent,'observanda-record-list-website-'));
 const release={id:randomUUID(),profileId:null,key:'release',label:'Label release',description:'',enabled:true,fields:[field('artist','Artist','text'),field('tracks','Tracks','records',{recordType:'recording'})]};
 const recording={id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[field('length','Length','text',{format:'duration'})]};
 const fixture=await labBookWorkspace(directory,{bookTitle:'Label releases',configuration:{profiles:[],sections:[release,recording]},records:id=>{
  const [first,second,third]=sampleRecords(id);
  return [{...first,type:'note',title:'Girth',body:'A four-track release.',template:{...templateFrom(release),values:{artist:'Tombwave'}}},{...second,type:'note',title:'Opening',template:{...templateFrom(recording),values:{length:'4:00'}}},{...third,share:true,type:'note',title:'Closing',template:{...templateFrom(recording),values:{length:'5:12'}}}];
 }});
 const {storage,workspaceId}=fixture.book,[girth,opening,closing]=fixture.records,reference=record=>({workspaceId,kind:'record',id:record.id});
 const saved=(await storage.read()).book.entries.find(entry=>entry.id===girth.id);
 await new ResearchRecords(storage,new MediaStore(storage)).save({workspaceId,changes:[{id:saved.id,expectedRevision:recordRevision(saved),record:{...saved,template:{...saved.template,values:{...saved.template.values,tracks:[reference(opening),reference(closing)]}}}}]});
 const app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')});
 const files=new WebsiteFileStore(fixture.workspace),dialog=page.getByRole('dialog'),errors=[];
 page.on('pageerror',failure=>errors.push(failure.message));
 try{
  await page.setViewportSize({width:1904,height:960});
  // The lab book allows websites; its shared records get their website copies.
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/projects/'+fixture.project.id);
  await page.locator('.project-notebook').filter({hasText:'Label releases'}).getByRole('button',{name:'Lab book settings',exact:true}).click();
  await dialog.locator('[name="publication"]').setChecked(true);await dialog.getByRole('button',{name:'Save lab book',exact:true}).click();await expect(dialog).not.toBeVisible();
  const copy=async()=>files.sourceForRecord({workspaceId,recordId:girth.id,target:'website'});
  await expect.poll(async()=>(await copy())?.visible??false,{timeout:60000}).toBe(true);
  const source=await copy(),site=await files.create({name:'Label',html:'<!doctype html><html><head><title>Label</title></head><body><main><h1>Releases</h1></main></body></html>'});
  await files.insertSource(site.site.id,{expectedRevision:site.site.revision,path:site.path,sourceId:source.id,sourceRevision:source.revision});
  await page.goto(app.origin+'/#/websites/'+site.site.id+'/editor');
  const placement=page.frameLocator('#website-files-canvas').locator('[data-observanda-source="'+source.id+'"]'),rows=placement.locator('.record-field-list > li');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveText('Opening Recording · 4:00');await expect(rows.nth(1)).toHaveText('Closing Recording · 5:12');
  await expect(placement.locator('.record-field-list-total')).toHaveText('Total length: 9:12');
  await rows.nth(0).scrollIntoViewIfNeeded();
  await testInfo.attach('list-website-1904',{body:await page.screenshot(),contentType:'image/png'});
  await page.setViewportSize({width:1366,height:720});await rows.nth(0).scrollIntoViewIfNeeded();
  await testInfo.attach('list-website-1366',{body:await page.screenshot(),contentType:'image/png'});
  expect(errors).toEqual([]);
 }finally{await app.close();await fixture.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
