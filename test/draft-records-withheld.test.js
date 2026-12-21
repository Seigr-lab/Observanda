import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {runFixture} from './run-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {PublicationConversion} from '../src/publication-conversion.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {publicationAvailability} from '../src/web/record-publication-controls.js';
import {sourceRecordAllowed} from '../src/web/source-publication-permissions.js';
import {STATUSES} from '../src/web/record-types.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

test('only a draft, or a record that does not say its progress, is refused',()=>{
 for(const status of STATUSES)for(const [target,field] of [['website','share'],['pdf','sharePdf']]){
  assert.equal(sourceRecordAllowed({[field]:true,status},null,target),status!=='draft',status+' '+target);
  assert.equal(sourceRecordAllowed({[field]:false,status},null,target),false);
 }
 assert.equal(sourceRecordAllowed({share:true},null),false);
});

test('a record shows that its choice waits while it is a draft',()=>{
 const shown=status=>publicationAvailability({share:true,sharePdf:false,status},null,String,{compact:true});
 assert.match(shown('draft'),/Website: Included, but withheld while the record is a draft/);
 assert.match(shown('draft'),/PDF: Private/);
 assert.match(shown('in progress'),/Website: Available for publication/);
});

test('an included draft reaches websites and PDFs only when it is no longer a draft, and leaves them again',async t=>{
 const {book,parent,runs}=runFixture(2,0);Object.assign(parent,{status:'draft',share:false});for(const item of book.notebooks)item.sharePdf=true;
 for(const run of runs)Object.assign(run,{status:'completed',share:true});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-draft-records-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const command=(name,data)=>executeResearchRequest(f.workspace,'/api/research/records/'+name,data,{publicationConversion:conversion});
 const set=async(recordId,field,value)=>{const identity={workspaceId:book.id,recordId},base=await command('values/read',{...identity,field});await command('values/save',{...identity,field,expectedRevision:base.revision,value:{value}});};
 const notebook=book.notebooks.find(item=>item.id===parent.notebookId);
 const source=(recordId,target='website')=>store.scope(()=>store.source(websiteSourceId({workspaceId:book.id,recordId,projectId:notebook.projectId,notebookId:notebook.id,target})));
 const visible=async(recordId,target)=>(await source(recordId,target))?.visible===true;

 // Including a draft keeps the choice and publishes nothing.
 await set(parent.id,'share',true);await set(parent.id,'sharePdf',true);
 assert.deepEqual([await visible(parent.id),await visible(parent.id,'pdf')],[false,false]);
 assert.equal((await command('values/read',{workspaceId:book.id,recordId:parent.id,field:'share'})).value.value,true);

 // Finishing it is enough: the choices made before now take effect.
 await set(parent.id,'status','completed');
 assert.deepEqual([await visible(parent.id),await visible(parent.id,'pdf')],[true,true]);
 const site=await store.create({name:'Field notes'}),placed=await store.insertSource(site.site.id,{expectedRevision:site.site.revision,sourceId:(await source(parent.id)).id});
 const published=async()=>[...(await store.export(site.site.id)).files].filter(([name])=>/\.(html|xml|json)$/.test(name)).map(([,content])=>String(content)).join('\n');
 assert.ok(placed.html.includes(parent.title));assert.ok((await published()).includes(runs[0].title));

 // A run that goes back to draft leaves the page that lists it; its experiment stays.
 await set(runs[0].id,'status','draft');
 let output=await published();assert.ok(output.includes(parent.title));assert.ok(!output.includes(runs[0].title));assert.ok(output.includes(runs[1].title));

 // The record itself going back to draft withdraws its copies from the page, the site and PDFs.
 await set(parent.id,'status','draft');
 assert.deepEqual([await visible(parent.id),await visible(parent.id,'pdf')],[false,false]);
 output=await published();assert.ok(!output.includes(parent.title));assert.ok(!output.includes(runs[1].title));

 // In progress is a choice to show the work as it goes: the page has it again.
 await set(parent.id,'status','in progress');
 assert.equal(await visible(parent.id),true);assert.ok((await published()).includes(parent.title));
});
