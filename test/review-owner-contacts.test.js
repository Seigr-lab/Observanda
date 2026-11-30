import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import {randomUUID} from 'node:crypto';
import {labBookWorkspace} from './lab-book-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';import {clearVault} from '../src/encryption.js';
import {Reviews} from '../src/reviews.js';import {reviewHash} from '../src/security/review-exchange.js';
import {recordRevision,ResearchRecords} from '../src/research.js';
import {sampleNotebook} from '../src/sample.js';import {AppError} from '../src/errors.js';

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
 // The workspace keeps no copy: opening it there reads the lab book's packet.
 assert.equal(await f.workspace.readMetadata('.observanda/reviews/'+id+'.json',1800000),null);
 assert.equal((await W('read',{id})).packet.response.value.decisions[0].comment,'Clear evidence.');
});

// The workspace holds no records, so its Collaboration page sends a lab book's records from that lab book and lists the
// lab books' reviews together with its own, newest first.
test('the workspace requests review of a lab book and lists lab book reviews with its own',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-review-workspace-listing-')),f=await labBookWorkspace(path.join(directory,'author')),b=await encryptedFixture(path.join(directory,'reviewer'),sampleNotebook());
 t.after(async()=>{await f.close();clearVault(b.vault);await rm(directory,{recursive:true,force:true});});
 const forward=async(namespaceId,consume)=>{assert.equal(namespaceId,f.book.workspaceId);return consume(f.book.storage);};
 const workspace=new Reviews(f.workspace,f.deviceStore,{forward}),labBook=new Reviews(f.book.storage,f.deviceStore,{contacts:f.workspace}),reviewer=new Reviews(b.workspace,b.deviceStore);
 const other=(await b.workspace.read()).book,W=(operation,data={})=>workspace.run(operation,{workspaceId:f.metadata.id,...data}),L=(operation,data={})=>labBook.run(operation,{workspaceId:f.book.workspaceId,...data}),R=(operation,data={})=>reviewer.run(operation,{workspaceId:other.id,...data});
 const ac=(await W('identity')).contact,bc=(await R('identity')).contact;
 await W('contact',{name:'Reviewer',contact:bc,verified:true});await R('contact',{name:'Author',contact:ac,verified:true});
 const index=async()=>JSON.parse(await f.workspace.readMetadata('.observanda/reviews/index.json',2000000));
 // A lab book scope chosen in the workspace names the lab book's own store; the workspace itself has no lab book.
 const scope={kind:'notebook',id:f.book.id,namespaceId:f.book.workspaceId};
 await assert.rejects(W('plan',{scope:{kind:'notebook',id:f.book.id}}));await assert.rejects(W('plan',{scope:{...scope,namespaceId:f.metadata.id}}));
 const plan=await W('plan',{scope});assert.deepEqual(plan.scope,scope);assert.deepEqual(plan.records.map(r=>r.id).sort(),f.records.map(r=>r.id).sort());
 const records=plan.records.map(({id,revision})=>({id,revision})),send=async()=>{const id=randomUUID();await W('create',{id,recipient:reviewHash(bc),message:'Check this lab book.',scope,records});return id;};
 const incoming=async()=>{const id=randomUUID(),r=other.entries[0];assert.equal((await W('import',await R('create',{id,recipient:reviewHash(ac),message:'Please look.',records:[{id:r.id,revision:recordRevision(r)}]}))).id,id);return id;};
 const L1=await send();
 // The request, its packet and summary stay in the lab book; the workspace keeps the route and the listing order.
 assert.deepEqual(JSON.parse(await f.book.storage.readMetadata('.observanda/reviews/index.json',2000000)),{contacts:[],ids:[L1]});
 assert.deepEqual((await index()).routed,[{id:L1,after:0}]);assert.deepEqual((await index()).ids,[]);
 assert.deepEqual(JSON.parse(await f.workspace.readMetadata('.observanda/reviews/routes/'+L1+'.json',4096)),{namespaceId:f.book.workspaceId});
 assert.equal((await L('read',{id:L1})).packet.request.value.workspaceId,f.book.workspaceId);
 const first=(await W('list')).items[0];assert.equal(first.id,L1);assert.equal(first.contact,'Reviewer');assert.equal(first.workspaceId,f.book.workspaceId);assert.ok(first.records.every(r=>r.current===true));
 // Opening and sending it again from the workspace reach the lab book.
 assert.equal((await W('read',{id:L1})).packet.request.value.id,L1);
 assert.equal((await R('import',await W('export',{id:L1}))).id,L1);
 const I1=await incoming(),L2=await send(),I2=await incoming(),I3=await incoming(),L3=await send();
 assert.deepEqual((await index()).routed,[{id:L1,after:0},{id:L2,after:1},{id:L3,after:3}]);
 const page=await W('list');assert.equal(page.total,6);assert.deepEqual(page.items.map(i=>i.id),[L3,I3,I2,L2,I1]);assert.ok(page.nextCursor);assert.equal(page.previousCursor,null);
 const next=await W('list',{cursor:page.nextCursor});assert.deepEqual(next.items.map(i=>i.id),[L1]);assert.equal(next.offset,5);assert.ok(next.previousCursor);assert.equal(next.nextCursor,null);
 // Replaying a request or its response changes neither the order nor the cursor.
 await W('create',{id:L3,recipient:reviewHash(bc),message:'Check this lab book.',scope,records});
 const decisions=records.map(r=>({...r,decision:'reviewed',comment:'Clear evidence.'})),{file}=await R('respond',{id:L1,decisions});
 assert.equal((await W('import',{file})).id,L1);assert.equal((await W('import',{file})).replayed,true);
 assert.deepEqual((await index()).routed,[{id:L1,after:0},{id:L2,after:1},{id:L3,after:3}]);
 const after=await W('list',{cursor:page.nextCursor});assert.equal(after.items[0].decisions[0].comment,'Clear evidence.');
 // Record status is read in the lab book.
 const stored=(await f.book.storage.read()).book.entries.find(e=>e.id===records[0].id);
 await new ResearchRecords(f.book.storage,{}).save({workspaceId:f.book.workspaceId,changes:[{id:stored.id,expectedRevision:recordRevision(stored),record:{...stored,title:'Later revision'}}]});
 assert.equal((await W('list',{cursor:page.nextCursor})).items[0].records.find(r=>r.id===stored.id).current,false);
 // A lab book that cannot be opened now keeps its place in the list.
 const locked=new Reviews(f.workspace,f.deviceStore,{forward:async()=>{throw new AppError('ACCESS_LOCKED');}});
 const unavailable=await locked.run('list',{workspaceId:f.metadata.id});assert.deepEqual(unavailable.items.map(i=>[i.id,!!i.unavailable]),[[L3,true],[I3,false],[I2,false],[L2,true],[I1,false]]);
});
