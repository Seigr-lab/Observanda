import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {projectTreeFixture} from './project-tree-fixture.js';
import {ProjectApplication,projectRequest} from '../src/project-application.js';
import {LabBookDirectory} from '../src/lab-book-directory.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import {publicationSourceReader} from '../src/project-publication-sources.js';
import {PublicationConversion} from '../src/publication-conversion.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {discoverEligibleWebsiteSources} from '../src/website-library-discovery.js';
import {leftoverSourceUpdates,finishLeftoverSourceUpdates} from '../src/website-leftover-updates.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

test('copies left updating when Observanda stopped are finished the next time websites are prepared',{timeout:240000},async t=>{
 const f=await projectTreeFixture(t),store=new WebsiteFileStore(f.workspace),application=new ProjectApplication(f.workspace,{deviceStore:f.deviceStore}),client={};
 const namespace=f.registry.workspaceId,directory=new LabBookDirectory(f.registry),book=f.books[0];
 for(const each of f.books)await directory.register(each.projectId,each);
 const shared=randomUUID(),withheld=randomUUID();let owner;
 await new LabBookStorage(book.root,book.labBookId,book.key).update(model=>{
  const entry={...model.entries[0],id:shared,title:'Shared observation',share:true};
  model.entries=[entry,{...entry,id:withheld,title:'Withheld observation',share:false}];
  owner={workspaceId:model.id,projectId:book.projectId,notebookId:book.labBookId};
  return model;
 });
 const id=recordId=>websiteSourceId({...owner,recordId,target:'website'});
 const read=async use=>{const reader=await publicationSourceReader(application,client,{workspaceId:namespace,signal:t.signal});try{return await use(reader);}finally{await reader.close();}};
 try{
  for(const p of f.projects)await application.unlock(client,p.projectId,{});
  await application.run(client,projectRequest('/api/projects/'+book.projectId+'/lab-books/'+book.labBookId+'/access/unlock','POST'),{password:'Protected observations 456!'});
  await read(reader=>discoverEligibleWebsiteSources(store,reader,{signal:t.signal}));
  const before=await store.scope(()=>store.source(id(shared)));
  assert.equal(before.visible,true);

  // Observanda stopped while three copies were being made: an update of the shared record's copy,
  // a first copy of a record that is not shared (so only its lab book is known), and a first copy
  // of a record that no longer exists.
  const gone=randomUUID();
  await store.beginSourceUpdate({sourceId:id(shared),target:'website',provenance:{...owner,recordId:shared}});
  await store.beginSourceUpdate({sourceId:id(withheld),target:'website',provenance:{...owner,recordId:withheld},ifAbsent:true,resumeSeed:true});
  await store.beginSourceUpdate({sourceId:id(gone),target:'website',provenance:{...owner,recordId:gone},ifAbsent:true,resumeSeed:true});
  assert.equal((await store.scope(()=>store.pendingSources())).size,3);

  // Work this run of Observanda started is still running, so it is never taken for a leftover.
  assert.deepEqual(await leftoverSourceUpdates(store,{startedBefore:Date.parse('2000-01-01')}),[]);

  const progress=[];
  const result=await read(reader=>finishLeftoverSourceUpdates(store,new PublicationConversion(f.workspace,{store}),reader,{startedBefore:Date.now()+1000,signal:t.signal,onProgress:value=>progress.push(value)}));
  assert.equal(result.finished,3);
  assert.deepEqual(progress.at(-1),{completed:3,total:3});
  // Nothing waits any more: the shared record has its copy, the withheld one shows nowhere,
  // and the record that no longer exists left nothing behind.
  assert.equal((await store.scope(()=>store.pendingSources())).size,0);
  const after=await store.sourceStatus(id(shared));
  assert.equal(after.pending,null);assert.equal(after.source.visible,true);assert.equal(after.source.title,'Shared observation');
  const hidden=await store.sourceStatus(id(withheld));
  assert.equal(hidden.pending,null);assert.notEqual(hidden.source?.visible,true);
  assert.deepEqual(await store.sourceStatus(id(gone)),{source:null,pending:null});
 }finally{await application.close();await closeIdleMutationFiles();}
});
