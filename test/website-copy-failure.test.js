// A record whose website or PDF copy cannot be made is left out of websites and PDFs
// instead of keeping its copy fenced: the other records keep their copies, every list
// of the lab book can still be saved, the author is told, and the next save tries again.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {runFixture} from './run-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {PublicationConversion} from '../src/publication-conversion.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {saveWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

test('a copy that cannot be made is withdrawn, never left blocking its lab book',{timeout:300000},async t=>{
 const {book,parent}=runFixture(3,0),notebook=book.notebooks.find(item=>item.id===parent.notebookId);
 notebook.share=false;notebook.sharePdf=false;
 for(const record of book.entries){record.share=true;record.sharePdf=true;}
 const records=book.entries.filter(record=>record.notebookId===notebook.id),[broken,...others]=records;
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-copy-failure-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 // The one record's copy fails to convert, as a defect in turning a record into a page would.
 const composition=PublicationConversion.prototype.composition;let failing=true;
 PublicationConversion.prototype.composition=function(storage,state){
  if(failing&&state.provenance.recordId===broken.id)return Promise.reject(new TypeError('conversion defect'));
  return composition.call(this,storage,state);
 };
 t.after(async()=>{PublicationConversion.prototype.composition=composition;await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const copy=(record,target)=>store.sourceForRecord({workspaceId:book.id,recordId:record.id,target});
 const pending=()=>store.scope(async()=>(await store.pendingSources()).size);

 // The permission is saved; the author learns that this record's copies could not be made.
 await assert.rejects(conversion.mutateNotebook(f.workspace,notebook.id,()=>f.workspace.update(current=>{
  const item=current.notebooks.find(entry=>entry.id===notebook.id);item.share=true;item.sharePdf=true;return current;
 })),{code:'WEBSITE_COPY_FAILED'});
 // No copy stays fenced: the failed record is left out, and the others are copied, so the
 // permission was saved.
 assert.equal(await pending(),0);
 for(const target of ['website','pdf']){
  const failed=await copy(broken,target);
  assert.equal(failed.visible,false,target);assert.equal(failed.provenance.copyFailed,true,target);
  for(const record of others)assert.equal((await copy(record,target)).visible,true,record.title+' '+target);
 }

 // A list of the lab book's records can be saved, and shows the records that have copies.
 const site=await store.create({name:'Records',language:'en'});
 const saved=await saveWebsiteFeed(store,site.site.id,{expectedRevision:site.site.revision,path:'index.html',heading:'Records',pageSize:100});
 for(const record of others)assert.ok(saved.html.includes((await copy(record,'website')).id),record.title);
 assert.ok(!saved.html.includes((await copy(broken,'website')).id));

 // A save in the app is answered once the record is stored; the copy is tried after that,
 // and its failure is reported to the save's activity, where the author sees it.
 const reported=[];
 const answered=await conversion.mutate(f.workspace,{route:'/api/research/records/media',data:{workspaceId:book.id,recordId:broken.id}},async()=>({saved:true}),{background:true,failAfterAnswer:error=>reported.push(error)});
 assert.deepEqual(answered,{saved:true});
 await conversion.settled();
 assert.deepEqual(reported.map(error=>error.code),['WEBSITE_COPY_FAILED']);
 assert.equal(await pending(),0);assert.equal((await copy(broken,'website')).visible,false);

 // Once the copy can be made, the record's next save makes it.
 failing=false;
 await conversion.mutateRecord(f.workspace,{workspaceId:book.id,notebookId:notebook.id,recordId:broken.id},async()=>undefined);
 assert.equal(await pending(),0);
 for(const target of ['website','pdf']){
  const made=await copy(broken,target);
  assert.equal(made.visible,true,target);assert.equal(made.provenance.copyFailed,undefined,target);
 }
});

// Text that looks like a local path blocks the copy on every save until it is changed, so the
// author is told that, and which record, instead of being told to save again.
test('a copy blocked by private-looking text names the record to change, never the text',{timeout:300000},async t=>{
 const {book,parent}=runFixture(2,0),notebook=book.notebooks.find(item=>item.id===parent.notebookId);
 notebook.share=false;notebook.sharePdf=false;
 for(const record of book.entries){record.share=true;record.sharePdf=true;}
 const [blocked,other]=book.entries.filter(record=>record.notebookId===notebook.id),privatePath=String.raw`E:\private\capture-notes.bin`;
 blocked.outcome=privatePath;
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-copy-private-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const copy=(record,target)=>store.sourceForRecord({workspaceId:book.id,recordId:record.id,target});
 await assert.rejects(conversion.mutateNotebook(f.workspace,notebook.id,()=>f.workspace.update(current=>{
  const item=current.notebooks.find(entry=>entry.id===notebook.id);item.share=true;item.sharePdf=true;return current;
 })),error=>{
  assert.equal(error.code,'WEBSITE_COPY_PRIVATE');assert.match(error.message,/private information/);
  assert.equal(error.details[0].recordId,blocked.id);assert.ok(!JSON.stringify(error).includes(privatePath));
  return true;
 });
 for(const target of ['website','pdf']){
  assert.equal((await copy(blocked,target)).visible,false,target);assert.equal((await copy(other,target)).visible,true,target);
 }
});

// A save that is answered in the request (an agent's or another lab book command's) states what was
// stored: when the drive stops answering while the copies are written after the commit, the save is
// still answered as saved, and the copies are made again once the answer is given.
test('a save committed before its copies fail to be written is answered as saved and its copies are made again',{timeout:300000},async t=>{
 const {book,parent}=runFixture(2,0),notebook=book.notebooks.find(item=>item.id===parent.notebookId);
 notebook.share=false;notebook.sharePdf=false;
 for(const record of book.entries){record.share=true;record.sharePdf=true;}
 const [record]=book.entries.filter(item=>item.notebookId===notebook.id);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-copy-interrupted-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 const {AppError}=await import('../src/errors.js');
 const originals={capture:PublicationConversion.prototype.capture,captureLive:PublicationConversion.prototype.captureLive};let interruptions=0;
 for(const [name,method] of Object.entries(originals))PublicationConversion.prototype[name]=function(...args){
  if(interruptions>0){interruptions--;return Promise.reject(new AppError('STORAGE_INTERRUPTED'));}
  return method.apply(this,args);
 };
 t.after(async()=>{Object.assign(PublicationConversion.prototype,originals);await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const copy=target=>store.sourceForRecord({workspaceId:book.id,recordId:record.id,target});
 const pending=()=>store.scope(async()=>(await store.pendingSources()).size);
 await conversion.mutateNotebook(f.workspace,notebook.id,()=>f.workspace.update(current=>{
  const item=current.notebooks.find(entry=>entry.id===notebook.id);item.share=true;item.sharePdf=true;return current;
 }));
 assert.equal((await copy('website')).visible,true);interruptions=1;

 const reported=[];let stored=false;
 const answered=await conversion.mutate(f.workspace,{route:'/api/research/records/media',data:{workspaceId:book.id,recordId:record.id}},async()=>{await f.workspace.update(current=>{current.entries.find(item=>item.id===record.id).title='Changed while the drive stalls';return current;});stored=true;return {saved:true};},{failAfterAnswer:error=>reported.push(error)});
 assert.equal(stored,true);assert.deepEqual(answered,{saved:true},'the answer matches what was stored');
 assert.equal(interruptions,0,'the interruption happened after the commit');
 await conversion.settled();
 assert.deepEqual(reported,[]);assert.equal(await pending(),0,'the held copies were made again');
 for(const target of ['website','pdf'])assert.equal((await copy(target)).visible,true,target);
 assert.equal((await copy('website')).title,'Changed while the drive stalls','the copy holds the saved change');

 // A failure before the commit is still the answer.
 await assert.rejects(conversion.mutate(f.workspace,{route:'/api/research/records/media',data:{workspaceId:book.id,recordId:record.id}},async()=>{throw new AppError('CONFLICT');}),{code:'CONFLICT'});
 assert.equal(await pending(),0);
});
