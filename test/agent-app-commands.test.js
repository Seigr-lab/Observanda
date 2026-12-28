import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AGENT_APP_PREFIX,agentAppCommand,agentAppInScope} from '../src/agent-app-commands.js';

const projectId=randomUUID(),labBookId=randomUUID(),otherBook=randomUUID();
const keys={
 workspace:{scope:{kind:'workspace'}},
 project:{scope:{kind:'project',projectId}},
 book:{scope:{kind:'lab-book',projectId,labBookId}}
};
const reach=(route,method='POST')=>{
 const command=agentAppCommand(method,AGENT_APP_PREFIX+route);assert.ok(command,route);
 return Object.fromEntries(Object.entries(keys).map(([name,key])=>[name,agentAppInScope(key,command)]));
};
const book='projects/'+projectId+'/lab-books/'+labBookId+'/';

test('a key for one lab book reaches only that book\'s own records and files',()=>{
 for(const route of ['research/records/values/read','research/records/values/save','workspace/read/start','research/records/media','media-imports/job'])
  assert.deepEqual(reach(book+route),{workspace:true,project:true,book:true},route);
 // Another book of the same project belongs to the project key, not the book key.
 assert.deepEqual(reach('projects/'+projectId+'/lab-books/'+otherBook+'/research/records/values/read'),{workspace:true,project:true,book:false});
 // The lab book's own settings, storage and renaming are not its records.
 for(const route of ['storage/rename','settings/save','storage/export'])assert.equal(reach(book+route).book,false,route);
});

test('commands that name another project or lab book need a workspace key',()=>{
 for(const route of [book+'research/records/transfer/start',book+'storage/move',book+'workspace-owners',book+'workspace-owner-records',book+'research/records/runs/comparison',
  'projects/'+projectId+'/directory/reparent','projects/'+projectId+'/storage/move','projects/'+projectId+'/workspace-owners'])
  assert.deepEqual(reach(route),{workspace:true,project:false,book:false},route);
});

test('credentials stay out of reach of every key',()=>{
 for(const route of [book+'access/unlock','projects/'+projectId+'/access/password','projects/move/target/unlock','security/agent-keys/list','github-connection/start','preferences/save'])
  assert.equal(agentAppCommand('POST',AGENT_APP_PREFIX+route),null,route);
});
