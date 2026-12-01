import {test} from 'node:test';
import {RECORD_SECTION_WINDOW} from '../src/web/record-header-windows.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords,backupLabBook} from './lab-book-fixture.js';
import {figureValueFixture} from './record-figure-values-fixture.js';
import {clearVault} from '../src/encryption.js';
import {RetainedRecordDocuments} from '../src/retained-record-documents.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {RecordValues} from '../src/record-values.js';
import {RecordSectionCommands} from '../src/record-section-commands.js';
import {RecordContent} from '../src/record-content.js';
import {RecordValueTree} from '../src/record-value-tree.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {catalogueFormat} from '../src/catalogue-format.js';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {TestDeviceStore} from './device-fixture.js';
import {admitParts} from '../src/collaboration/research-package.js';

const file=ref=>'.observanda/materials/records/'+ref.id+'/'+ref.revision+'.json';
// One record kept in a lab book: `workspace` is the lab book's store and `vault` its key.
async function fixture(t){const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-retained-doc-')),lab=await labBookWorkspace(directory,{records:id=>sampleRecords(id).slice(0,1)});t.after(async()=>{try{await lab.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});const workspace=lab.book.storage,book=(await workspace.read()).book;return {...lab,workspace,vault:lab.book.key,labBook:lab.book,directory,book,record:book.entries[0],materials:new ResearchMaterials(workspace),reader:new RetainedRecordDocuments(workspace)};}
async function revision(workspace,id){return workspace.catalogue(async store=>{const row=await store.member(await store.snapshot(),id),index=store.historyIndex(id),found=await index.lookup(await index.head(),'version',row.revision);return (await index.display(found.item)).revision;});}
function noReconstruction(t){t.mock.method(ResearchCatalogue.prototype,'record',()=>{throw Error('Retaining a reference reconstructed a whole record');});const read=RecordValueTree.prototype.read;t.mock.method(RecordValueTree.prototype,'read',async function(ref){const result=await read.call(this,ref);if(result&&typeof result==='object'&&'notebookId'in result&&'sections'in result)throw Error('Reading a reference reconstructed its root');return result;});}

test('large references pin original blocks and read late sections, figures and fixed comparisons',async t=>{
 const f=await figureValueFixture({large:true});t.after(f.close);const canonical=await revision(f.workspace,f.record.id),reader=new RetainedRecordDocuments(f.workspace);noReconstruction(t);
 const ref=await f.materials.pinRecord(f.record.id,canonical),raw=await f.workspace.readMetadata(file(ref),4096);assert.ok(Buffer.byteLength(raw)<1024);assert.equal(JSON.parse(raw).format,'observanda-retained-record');assert.deepEqual(await f.materials.pinRecord(f.record.id,canonical),ref);await f.materials.checkReference(ref);
 let result=await reader.read({ref,offset:69,windows:{figures:8}});assert.equal(result.previous.sections.total,73);assert.equal(result.previous.sections.values[3].id,f.record.sections[72].id);assert.equal(result.previous.record.figures[0].id,f.record.figures[8].id);assert.equal(result.previous.collections.figures.total,9);
 const anchor='record-section-'+f.record.sections[72].id;result=await reader.read({ref,anchor});assert.ok(result.search.nextCursor);result=await reader.read({ref,anchor,cursor:result.search.nextCursor});assert.equal(result.found,72);assert.equal(result.previous.sections.values[0].id,f.record.sections[72].id);
 const values=new RecordValues(f.workspace),target={workspaceId:f.book.id,recordId:f.record.id,field:'title'},value=await values.read(target);await values.save({...target,expectedRevision:value.revision,value:{value:'Changed after retention'}});
 result=await reader.read({ref,compare:true});assert.equal(result.previous.header.title,f.record.title);assert.equal(result.current.header.title,'Changed after retention');const snapshot=result.currentSnapshotId;
 const next=await values.read(target);await values.save({...target,expectedRevision:next.revision,value:{value:'Later concurrent title'}});assert.equal((await reader.read({ref,compare:true,currentSnapshotId:snapshot})).current.header.title,'Changed after retention');assert.equal((await reader.read({ref,compare:true})).current.header.title,'Later concurrent title');
 await assert.rejects(f.materials.pinRecord(f.record.id,canonical),{code:'RECORD_CHANGED'});await assert.rejects(reader.read({ref:{...ref,workspaceId:randomUUID()}}),{code:'WORKSPACE_CHANGED'});
 await new ResearchRecords(f.workspace,{}).remove({workspaceId:f.book.id,recordId:f.record.id,expectedRevision:await revision(f.workspace,f.record.id)});result=await reader.read({ref,compare:true,offset:72});assert.equal(result.current,null);assert.equal(result.previous.sections.values[0].id,f.record.sections[72].id);await f.materials.checkReference(ref);
});

test('comparison can navigate beyond the retained length and late header collections',async t=>{
 const f=await fixture(t),ref=await f.materials.pinRecord(f.record.id,await revision(f.workspace,f.record.id)),sections=new RecordSectionCommands(f.workspace);noReconstruction(t);
 for(let i=0;i<7;i++){const base=await new RecordContent(f.workspace).read({workspaceId:f.book.id,recordId:f.record.id,pagedHeader:true});await sections.run({workspaceId:f.book.id,recordId:f.record.id,sectionId:randomUUID(),action:'insert',beforeId:null,expectedStructureRevision:base.structureRevision,value:{title:'New section '+i,body:'Later observation'}});}
 const result=await f.reader.read({ref,compare:true,offset:5});assert.equal(result.offset,5);assert.equal(result.current.sections.offset,5);assert.equal(result.current.sections.values[0].title,'New section 5');assert.equal(result.previous.sections.total,0);
});

test('comparison anchors search their own fixed revision after sections move',async t=>{
 const f=await figureValueFixture();t.after(f.close);const ref=await f.materials.pinRecord(f.record.id,await revision(f.workspace,f.record.id)),reader=new RetainedRecordDocuments(f.workspace),anchor='record-section-'+f.record.sections[70].id;
 const reordered={...f.record,sections:[...f.record.sections.slice(0,68),f.record.sections[70],...f.record.sections.slice(68).filter(section=>section.id!==f.record.sections[70].id)]};
 await new ResearchRecords(f.workspace,{}).save({workspaceId:f.book.id,changes:[{id:f.record.id,expectedRevision:ref.revision,record:reordered}]},{receipt:true});noReconstruction(t);
 const first=await reader.read({ref,compare:true,anchor,anchorCurrent:true});assert.ok(first.search.nextCursor);assert.ok(first.currentSnapshotId);
 const values=new RecordValues(f.workspace),target={workspaceId:f.book.id,recordId:f.record.id,field:'title'},before=await values.read(target);await values.save({...target,expectedRevision:before.revision,value:{value:'Changed while searching'}});
 const result=await reader.read({ref,compare:true,anchor,anchorCurrent:true,cursor:first.search.nextCursor,currentSnapshotId:first.currentSnapshotId});
 assert.equal(result.currentSnapshotId,first.currentSnapshotId);assert.equal(result.current.header.title,f.record.title);assert.equal(result.current.sections.offset,68);assert.equal(result.current.sections.values[0].id,f.record.sections[70].id);assert.equal(result.found,68);
 assert.equal(result.previous.sections.offset,0);assert.equal(result.previous.sections.values[0].id,f.record.sections[0].id);assert.equal(result.previous.record.id,ref.id);assert.ok(result.current.sections.values.length<=RECORD_SECTION_WINDOW);assert.ok(result.previous.sections.values.length<=4);
 await assert.rejects(reader.read({ref,compare:false,anchor,anchorCurrent:true}),{code:'INVALID'});
 await assert.rejects(reader.read({ref,compare:true,anchor,cursor:first.search.nextCursor}),{code:'WORKSPACE_READ_CURSOR'});
});

test('retained pointers roll back failed admission and survive fresh-key backup',async t=>{
 const f=await fixture(t),canonical=await revision(f.workspace,f.record.id),before=await f.workspace.catalogue(store=>catalogueFormat(store.db)),write=f.workspace.writeMetadata.bind(f.workspace);
 t.mock.method(f.workspace,'writeMetadata',async(...args)=>{await write(...args);throw Error('Injected pointer write failure');});await assert.rejects(f.materials.pinRecord(f.record.id,canonical),/Injected/);f.workspace.writeMetadata.mock.restore();assert.equal(await f.workspace.catalogue(store=>catalogueFormat(store.db)),before);assert.equal(await f.workspace.readMetadata(file({id:f.record.id,revision:canonical}),4096),null);
 const ref=await f.materials.pinRecord(f.record.id,canonical);assert.equal(await f.workspace.catalogue(store=>catalogueFormat(store.db)),Math.max(before,8));
 const access=await createWorkspaceAccess('','retained reference recovery',new TestDeviceStore({file:path.join(f.directory,'device.key')})),vault=takeCreatedVault(access);t.after(()=>clearVault(vault));const copied=(await backupLabBook(f.workspace,f.project)).root,restored=new LabBookStorage(copied,f.labBook.id,f.vault),materials=new ResearchMaterials(restored);await materials.verify();assert.equal((await new RetainedRecordDocuments(restored).read({ref})).previous.header.title,f.record.title);
 const original=await restored.readMetadata(file(ref),4096),pointer=JSON.parse(original);pointer.revision='a'.repeat(64);await restored.withLock(()=>restored.writeMetadata(file(ref),JSON.stringify(pointer)));await assert.rejects(materials.checkReference(ref),{code:'MATERIAL_MISSING'});
});

test('legacy reference outside history stays readable and portable record admission preserves a local pointer',async t=>{
 const f=await fixture(t),original=(await f.workspace.read()).book.entries[0],ref=await f.materials.pinRecord(f.record.id,recordRevision(original)),legacy={...structuredClone(original),title:'Old reference outside recorded history'},legacyRef={kind:'record',id:legacy.id,revision:recordRevision(legacy)},name=file(ref);
 await f.workspace.withLock(()=>f.workspace.writeMetadata(file(legacyRef),JSON.stringify(legacy)));const before=(await f.workspace.outline()).etag;noReconstruction(t);assert.equal((await f.reader.read({ref:legacyRef})).previous.header.title,legacy.title);await f.materials.checkReference(legacyRef);assert.equal((await f.workspace.outline()).etag,before);
 const part={kind:'metadata',name},parts=value=>({async *items(){yield part;},content(){return Buffer.from(JSON.stringify(value));}});await f.workspace.withLock(()=>admitParts(f.workspace,parts(original)));assert.equal(JSON.parse(await f.workspace.readMetadata(name,4096)).format,'observanda-retained-record');await assert.rejects(f.workspace.withLock(()=>admitParts(f.workspace,parts(legacy))),{code:'COLLABORATION_PACKAGE'});
});


test('opening an indexed revision pages its original blocks without retaining another material',async t=>{
 const f=await figureValueFixture({large:true});t.after(f.close);const ref={kind:'record',workspaceId:f.book.id,id:f.record.id,revision:await revision(f.workspace,f.record.id)},reader=new RetainedRecordDocuments(f.workspace);
 const before=(await f.workspace.outline()).etag;assert.equal(await f.workspace.readMetadata(file(ref),4096),null);noReconstruction(t);
 const result=await reader.read({ref,offset:69});assert.equal(result.previous.sections.values[3].id,f.record.sections[72].id);
 assert.equal(await f.workspace.readMetadata(file(ref),4096),null);assert.equal((await f.workspace.outline()).etag,before);
 await assert.rejects(reader.check(ref),{code:'MATERIAL_MISSING'});
 await assert.rejects(reader.read({ref:{...ref,revision:'0'.repeat(64)}}),{code:'MATERIAL_MISSING'});
 await assert.rejects(reader.read({ref:{...ref,workspaceId:randomUUID()}}),{code:'WORKSPACE_CHANGED'});
 await new ResearchRecords(f.workspace,{}).remove({workspaceId:f.book.id,recordId:f.record.id,expectedRevision:ref.revision});
 const deleted=await reader.read({ref,offset:72,compare:true});assert.equal(deleted.current,null);assert.equal(deleted.previous.sections.values[0].id,f.record.sections[72].id);
});
