import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import {randomUUID} from 'node:crypto';
import {labBookWorkspace} from './lab-book-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';import {clearVault} from '../src/encryption.js';
import {Reviews} from '../src/reviews.js';import {reviewHash} from '../src/security/review-exchange.js';
import {recordRevision} from '../src/research.js';

// Verified contacts belong to the person, so a lab book trusts the workspace's contacts; a review stays with the
// record in its lab book, and a response imported in the workspace reaches that lab book.
test('lab book reviews use the workspace contacts and receive responses imported in the workspace',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-review-owner-contacts-')),f=await labBookWorkspace(path.join(directory,'author')),b=await encryptedFixture(path.join(directory,'reviewer'),createNotebook('Reviewer'));
 t.after(async()=>{await f.close();clearVault(b.vault);await rm(directory,{recursive:true,force:true});});
 const forward=async(namespaceId,consume)=>{assert.equal(namespaceId,f.book.workspaceId);return consume(f.book.storage);};
 const workspace=new Reviews(f.workspace,f.deviceStore,{forward}),labBook=new Reviews(f.book.storage,f.deviceStore,{contacts:f.workspace}),reviewer=new Reviews(b.workspace,b.deviceStore);
 const bid=(await b.workspace.outline()).metadata.id,W=(operation,data={})=>workspace.run(operation,{workspaceId:f.metadata.id,...data}),L=(operation,data={})=>labBook.run(operation,{workspaceId:f.book.workspaceId,...data}),R=(operation,data={})=>reviewer.run(operation,{workspaceId:bid,...data});
 const ac=(await W('identity')).contact,bc=(await R('identity')).contact;
 await W('contact',{name:'Reviewer',contact:bc,verified:true});await R('contact',{name:'Author',contact:ac,verified:true});
 // The lab book trusts the contact verified in the workspace and keeps no copy of it.
 assert.deepEqual((await L('list')).contacts.map(c=>c.name),['Reviewer']);
 // A contact added from the lab book is saved in the workspace.
 await L('untrust',{fingerprint:reviewHash(bc)});assert.equal((await W('list')).contacts[0].active,false);
 await L('contact',{name:'Reviewer again',contact:bc,verified:true});assert.deepEqual((await W('list')).contacts.map(c=>[c.name,c.active]),[['Reviewer again',true]]);
 const stored=(await f.book.storage.read()).book.entries.find(e=>e.id===f.records[0].id),id=randomUUID();
 const request=await L('create',{id,recipient:reviewHash(bc),message:'Check this observation.',records:[{id:stored.id,revision:recordRevision(stored)}]});
 // The lab book's own index lists its review only.
 assert.deepEqual(JSON.parse(await f.book.storage.readMetadata('.observanda/reviews/index.json',2000000)),{contacts:[],ids:[id]});
 assert.equal((await R('import',request)).id,id);const {file}=await R('respond',{id,decisions:[{id:stored.id,revision:recordRevision(stored),decision:'reviewed',comment:'Clear evidence.'}]});
 // The workspace holds no such request; the response goes on to the lab book that sent it.
 assert.equal((await W('import',{file})).id,id);
 assert.equal((await L('read',{id})).packet.response.value.decisions[0].comment,'Clear evidence.');
 await assert.rejects(W('read',{id}));
});
