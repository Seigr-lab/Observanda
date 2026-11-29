import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {labBookWorkspace} from './lab-book-fixture.js';
import {LabBookDirectory} from '../src/lab-book-directory.js';

// The shared fixture builds what the app builds: nothing inside the workspace's own
// content, the project in the registry, the lab book in the project's directory, and the
// records in the lab book's own store.
test('the shared lab book fixture holds its records only in the lab book store',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-lab-book-fixture-'));let f;
 t.after(async()=>{try{await f?.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 f=await labBookWorkspace(directory);
 const root=(await f.workspace.read()).book;
 assert.deepEqual([root.projects.length,root.notebooks.length,root.entries.length],[0,0,0]);
 assert.equal((await f.registry.locate(f.project.id)).projectId,f.project.id);
 const listed=await new LabBookDirectory(f.registry).read(f.book.workspaceId);
 assert.deepEqual([listed.projectId,listed.labBookId],[f.project.id,f.book.id]);
 const stored=(await f.book.storage.read()).book;
 assert.deepEqual(stored.entries.map(record=>record.title).sort(),f.records.map(record=>record.title).sort());
 assert.equal(stored.entries.length,3);
 assert.ok(stored.entries.every(record=>record.notebookId===f.book.id));
 const second=await f.addLabBook(f.project,'Second journal');
 assert.equal((await second.storage.read()).book.entries.length,0);
});
