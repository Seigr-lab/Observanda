import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {ResearchRecords,recordRevision} from '../../src/research.js';
import {RecordValues} from '../../src/record-values.js';
import {ResearchCatalogue} from '../../src/research-catalogue.js';
import {testServer} from '../device-fixture.js';

test('linked readers distinguish the displayed revision from an earlier retained reference',async({page})=>{
 test.setTimeout(90000);page.setDefaultTimeout(10000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-reader-revisions-')),f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);list[0].sections=Array.from({length:67},(_,i)=>({id:randomUUID(),title:'Original section '+i,body:'Retained observation '.repeat(100)}));return list;}}),record=f.records[0],stored=(await f.book.storage.read()).book.entries,revision=recordRevision(stored.find(entry=>entry.id===record.id)),second=stored.find(entry=>entry.id===f.records[1].id);
 await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:second.id,expectedRevision:recordRevision(second),record:{...second,relations:[{id:randomUUID(),type:'supports',target:{workspaceId:f.book.workspaceId,kind:'record',id:record.id,revision},label:record.title}]}}]});
 const app=await testServer({root:f.root,deviceStore:f.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),original=ResearchCatalogue.prototype.record,errors=[];
 ResearchCatalogue.prototype.record=()=>{throw Error('Linked revision inspection reconstructed an original');};page.on('pageerror',e=>errors.push(e.message));
 const linked=page.locator('[data-activity-results]');
 try{
  await page.goto(app.url);await page.goto(app.origin+'/#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+record.id+'/read');await page.getByRole('button',{name:'Show linked records',exact:true}).click();await expect(linked).toContainText('Retained revision '+revision.slice(0,10));await expect(linked).not.toContainText('different from current');
  const values=new RecordValues(f.book.storage),target={workspaceId:f.book.workspaceId,recordId:record.id,field:'title'},base=await values.read(target);await values.save({...target,expectedRevision:base.revision,value:{value:'Amended observation'}});
  await page.getByRole('link',{name:'Observanda — refresh saved workspace',exact:true}).click();await expect(page.locator('.record-reader h1')).toHaveText('Amended observation');await page.getByRole('button',{name:'Show linked records',exact:true}).click();await expect(linked).toContainText('Retained revision '+revision.slice(0,10)+' (different from current)');
  await linked.getByRole('link',{name:second.title,exact:true}).click();await expect(page.locator('.record-reader h1')).toHaveText(second.title);await expect(page.locator('.research-link-list')).toContainText('Retained revision '+revision.slice(0,10));expect(errors).toEqual([]);
 }finally{ResearchCatalogue.prototype.record=original;await app.close();await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
