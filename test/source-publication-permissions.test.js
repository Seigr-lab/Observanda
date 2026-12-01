import {websiteRecordCopy,storedRecordCopy,saveForWebsites} from './fixtures/website-record-copy.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {selectionBook} from './publication-selection-fixture.js';
import {labBookDraft,backupLabBook,rekeyLabBook} from './lab-book-fixture.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import {clearVault} from '../src/encryption.js';
import {RecordWriting} from '../src/record-writing.js';
import {defaultEditionRecord} from '../src/web/publication-selection.js';
import {websiteRecordShare} from '../src/web/website-selection.js';
import {recordRevision} from '../src/research.js';
import {workspaceFile,atomicWrite} from '../src/storage.js';
import {MediaStore} from '../src/media.js';
import {serialize} from '../src/storage-format.js';
import {catalogueFormat,catalogueRequiresSourcePublicationControls,configurationCatalogueFeatures,requireSourcePublicationControls,requireWebsiteSourceSelections} from '../src/catalogue-format.js';
import {rekeyCatalogue,verifyCatalogueArchive} from '../src/research-catalogue.js';
import {backupCatalogue,CATALOGUE_ARCHIVE} from '../src/postgres.js';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {TestDeviceStore} from './device-fixture.js';

async function fixture(t){
 // The records are kept in a lab book: `workspace` is the lab book's store and `vault` its key.
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-source-permissions-')),lab=await labBookDraft(directory);
 t.after(async()=>{await lab.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const data=selectionBook(2,{book:lab.content});
 // Keep this test focused on the source permissions, without a deliberate link
 // to the withheld section (that belongs to publication reference validation).
 data.other.body='Another allowed observation.';data.record.sections[1].body='An initially allowed procedure.';
 const f=await lab.keep(data.book);
 return {...f,...data,directory}; // `book` is the lab book's stored content: its id is the store's own.
}

test('website and edition choices cannot authorize source-private records or writing sections',()=>{
 const {record,secret}=selectionBook();
 const selection={includeProjects:[],defaultShare:true,records:[{id:secret.id,share:true,attachments:[]}]};
 assert.equal(websiteRecordShare(selection,secret),false);
 record.sections[1].share=false;
 const choice=defaultEditionRecord(record,recordRevision(record));
 assert.deepEqual(choice.sections,[record.sections[0].id]);
 assert.equal(defaultEditionRecord(secret,recordRevision(secret)).include,false);
});

test('section permission saves with its source revision and bounds the website copy, rendering and portable reopening',async t=>{
 const f=await fixture(t),writing=new RecordWriting(f.workspace),target={workspaceId:f.book.id,recordId:f.record.id,sectionId:f.record.sections[1].id};
 const before=await writing.read(target);
 await writing.save({...target,expectedRevision:before.revision,value:{...before.value,share:false}});
 assert.deepEqual((await writing.read(target)).value,{...before.value,share:false});
 const saved=await f.workspace.read(),record=saved.book.entries.find(r=>r.id===f.record.id),output=(await websiteRecordCopy(f.workspace,record)).text;
 assert.ok(!output.includes('WITHHELD_SECTION_TITLE'));
 assert.ok(!output.includes(target.sectionId));assert.ok(output.includes('Public steps for the method.'));
 const destination=(await backupLabBook(f.workspace,f.project)).root;
 const restored=new LabBookStorage(destination,f.labBook.id,f.vault),copied=await new RecordWriting(restored).read({...target,workspaceId:(await restored.outline()).metadata.id}); // A copy is its own lab book store.
 assert.deepEqual(copied.value,{...before.value,share:false});
 assert.deepEqual(await f.workspace.read(),saved);
});

test('a private lab book excludes its records even when a website selects its project',async t=>{
 const f=await fixture(t),saved=await f.workspace.read(),notebook=saved.book.notebooks.find(n=>n.id===f.record.notebookId);
 notebook.share=false;await f.workspace.save(saved.book,saved.etag);
 assert.equal(await websiteRecordCopy(f.workspace,(await f.workspace.read()).book.entries.find(r=>r.id===f.record.id)),null);
});


test('a website copy survives text edits while withdrawn sharing reaches it',async t=>{
 const f=await fixture(t),before=await f.workspace.read(),record=before.book.entries.find(row=>row.id===f.record.id);
 const copy=await websiteRecordCopy(f.workspace,record);assert.ok(copy.html.includes(record.sections[1].title));
 const save=async change=>{const current=await f.workspace.read(),entry=current.book.entries.find(row=>row.id===record.id);change(entry);await saveForWebsites(f.workspace,entry,()=>f.workspace.save(current.book,current.etag));};
 await save(entry=>{entry.body='An ordinary later text edit.';});
 assert.equal(await storedRecordCopy(f.workspace,record),copy.html);
 await save(entry=>{entry.sections[1].share=false;});
 assert.ok(!(await storedRecordCopy(f.workspace,record)).includes(record.sections[1].title));
 await save(entry=>{entry.share=false;});
 assert.equal(await storedRecordCopy(f.workspace,record),null);
});

test('withdrawing attachment permission removes the attachment from the website copy',async t=>{
 const f=await fixture(t),media=new MediaStore(f.workspace),asset=await media.import(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="3"/></svg>'),'image');
 const before=await f.workspace.read();before.book.entries[0].attachments=[{id:asset.id,kind:'image',caption:'Selected evidence',alt:'Circle',transcript:'',share:true}];await f.workspace.save(before.book,before.etag);
 const record=(await f.workspace.read()).book.entries[0];assert.ok((await websiteRecordCopy(f.workspace,record)).text.includes('Selected evidence'));
 const saved=await f.workspace.read();saved.book.entries[0].attachments[0].share=false;
 await saveForWebsites(f.workspace,saved.book.entries[0],()=>f.workspace.save(saved.book,saved.etag));
 assert.ok(!(await storedRecordCopy(f.workspace,record)).includes('Selected evidence'));
});

test('paged website source admission rolls back atomically and survives portable copies, archived reopening and fresh-key recovery',{timeout:180000},async t=>{
 const f=await fixture(t),format=workspace=>workspace.catalogue(store=>catalogueFormat(store.db)),before=await format(f.workspace),failure=Error('Rollback source-choice admission');
 await assert.rejects(f.workspace.withLock(()=>f.workspace.catalogue(async store=>{await requireWebsiteSourceSelections(store.db);throw failure;})),error=>error===failure);
 assert.equal(await format(f.workspace),before);
 await f.workspace.withLock(()=>f.workspace.catalogue(async store=>{await requireSourcePublicationControls(store.db);await requireWebsiteSourceSelections(store.db);}));
 const generation=await format(f.workspace),expected=await f.workspace.read(),descriptorText=await f.workspace.readFile(await workspaceFile(f.workspace.root),'utf8'),descriptor=JSON.parse(descriptorText);
 async function check(workspace){
  const current=await format(workspace);assert.equal(current,generation);assert.equal(catalogueRequiresSourcePublicationControls(current),true);assert.equal(configurationCatalogueFeatures(current).sourceSelections,true);
  assert.deepEqual(await workspace.read(),expected);await verifyCatalogueArchive(workspace,descriptor);
 }
 await check(new LabBookStorage(f.workspace.root,f.labBook.id,f.vault));
 const copied=(await backupLabBook(f.workspace,f.project)).root;await check(new LabBookStorage(copied,f.labBook.id,f.vault));
 async function archive(name){
  // A lab book opens only inside a project of a workspace: its archive is placed in its own project.
  const root=path.join(f.project.root,name,path.basename(f.workspace.root));await mkdir(path.join(root,'.observanda'),{recursive:true});
  for(const file of [path.basename(await workspaceFile(f.workspace.root)),'.observanda/access.json'])await copyFile(path.join(f.workspace.root,file),path.join(root,file));
  const db=await f.workspace.openCatalogue();try{await backupCatalogue(f.workspace.root,root,{connection:db});}finally{await db.close();}
  const header=JSON.parse((await readFile(path.join(root,CATALOGUE_ARCHIVE),'utf8')).split('\n')[0]);assert.equal(header.catalogueVersion,generation);
  return new LabBookStorage(root,f.labBook.id,f.vault);
 }
 await check(await archive('Archived source choices'));
 // A re-keyed copy goes to another open workspace: a database role holds one key per workspace.
 async function rekey(source,name){await check(await rekeyLabBook(f,source,{name}));}
 await rekey(f.workspace,'Recovered live source choices');await rekey(await archive('Source choices for recovery'),'Recovered archived source choices');
});
