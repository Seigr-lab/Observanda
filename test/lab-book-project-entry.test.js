// A lab book stores a copy of its project's entry, made when it was created or
// moved. Opened through its project, it reports the project's current entry, so
// settings saved later (the modules it uses, its title) reach its lab books.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {agentServerFixture,result} from './agent-server-fixture.js';
import {sampleRecords} from './lab-book-fixture.js';

test('a lab book reports its project\'s current settings and keeps saving records',{timeout:300000},async t=>{
 const f=await agentServerFixture(t),project=await f.createProject('Field project'),book=await f.createBook(project.projectId,'Observations');
 const base='/api/projects/'+project.projectId,own=base+'/lab-books/'+book.labBookId;
 const start=await result(await f.owner(base+'/workspace/read/start',{}));
 await result(await f.owner(base+'/settings/save',{id:randomUUID(),etag:start.etag,project:{...start.metadata.projects[0],description:'Changed later',tools:['resources','spreadsheet']}}));
 const read=async()=>(await result(await f.owner(own+'/workspace/read/start',{}))).metadata;
 const before=await read();
 assert.deepEqual(before.projects[0].tools,['resources','spreadsheet']);assert.equal(before.projects[0].description,'Changed later');
 assert.equal(Object.hasOwn(before.projects[0],'labBookTemplate'),false);
 const record={...sampleRecords()[0],id:randomUUID(),notebookId:book.labBookId,title:'Hive inspection'};
 await result(await f.owner(own+'/research/records/save',{workspaceId:before.id,changes:[{id:record.id,expectedRevision:null,record}]}));
 const after=await read();
 assert.deepEqual(after.projects[0],before.projects[0]);assert.equal(after.notebooks[0].id,book.labBookId);
});
