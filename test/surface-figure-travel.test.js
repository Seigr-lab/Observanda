import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {labBookWorkspace,backupLabBook,rekeyLabBook} from './lab-book-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {collaborationFixture} from './fixtures/collaboration.js';
import {surfaceFixture,surfaceJSON} from './surface-figure-fixture.js';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {Reviews} from '../src/reviews.js';
import {reviewHash} from '../src/security/review-exchange.js';
import {RecordValues} from '../src/record-values.js';
import {RetainedFigureDocuments} from '../src/retained-figure-document.js';
import {retainSurfaceFigure} from '../src/surface-figure-document.js';
import {unpackSurface} from '../src/web/surface-figure-model.js';
import {startLiveHost} from '../src/collaboration/live-host.js';
import {LiveClient} from '../src/collaboration/live-client.js';
// A 3D surface figure leaves its lab book only whole: in reviews, backups, copies with a
// fresh key and shared work, every given value, hole and reading arrives as it was.
const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'run','work');
const collect=async chunks=>{const parts=[];for await(const part of chunks)parts.push(Buffer.from(part));return Buffer.concat(parts);};
const json=async({chunks})=>JSON.parse((await collect(chunks)).toString());
const source=bytes=>(async function*(){for(let at=0;at<bytes.length;at+=8192)yield bytes.subarray(at,at+8192);})();
async function place(storage,workspaceId,recordId,figure=surfaceFixture()){
 const saved=await retainSurfaceFigure(new RetainedFigureDocuments(storage,{write:operation=>storage.withLock(operation)}),figure),values=new RecordValues(storage),target={workspaceId,recordId,field:'figure:'+figure.id},base=await values.read(target);
 await values.save({...target,expectedRevision:base.revision,value:{value:saved}});return {figure,saved,target};
}
async function intact(storage,{figure,saved,target}){
 const stored=(await new RecordValues(storage).read(target)).value.value;assert.deepEqual(stored,saved);
 const reader=await new RetainedFigureDocuments(storage,{readOnly:true}).open(stored);assert.deepEqual(await reader.verify(),saved.document.counts);assert.deepEqual(await surfaceJSON(reader),figure);
}

test('backups and copies with a fresh key keep a 3D figure whole',{timeout:240000},async t=>{
 await mkdir(work,{recursive:true});const directory=await mkdtemp(path.join(work,'surface-backup-'));let lab;
 t.after(async()=>{await lab?.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 lab=await labBookWorkspace(directory);const placed=await place(lab.book.storage,lab.book.workspaceId,lab.records[0].id);
 await intact(await backupLabBook(lab.book.storage,lab.project,'backup'),placed);
 await intact(await rekeyLabBook(lab,lab.book.storage,{name:'Fresh key'}),placed);
});

test('a reviewer receives a 3D figure whole, reads it in their language and can take its values out',{timeout:240000},async t=>{
 await mkdir(work,{recursive:true});const directory=await mkdtemp(path.join(work,'surface-review-'));let lab,peer;
 t.after(async()=>{await lab?.close();if(peer)await clearVault(peer.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 lab=await labBookWorkspace(path.join(directory,'author'));peer=await encryptedFixture(path.join(directory,'reviewer'),createNotebook('Reviewer'));
 const {figure,target}=await place(lab.book.storage,lab.book.workspaceId,lab.records[0].id),otherId=(await peer.workspace.outline()).metadata.id;
 const author=new Reviews(lab.book.storage,lab.deviceStore,{contacts:lab.workspace}),reviewer=new Reviews(peer.workspace,peer.deviceStore);
 const A=(operation,data={},options={})=>author.run(operation,{workspaceId:lab.book.workspaceId,...data},options),B=(operation,data={},options={})=>reviewer.run(operation,{workspaceId:otherId,...data},options);
 const ac=(await A('identity')).contact,bc=(await B('identity')).contact;await A('contact',{name:'Reviewer',contact:bc,verified:true});await B('contact',{name:'Author',contact:ac,verified:true});
 const plan=await A('plan',{scope:{kind:'record',id:target.recordId}}),id=randomUUID(),records=plan.records.map(({id,revision})=>({id,revision}));await A('create',{id,recipient:reviewHash(bc),message:'Please look at the surface.',records});
 assert.deepEqual(await B('receive',{},{stream:source(await A('download',{id},{download:({chunks})=>collect(chunks)}))}),{id});
 const selected={id,recordId:target.recordId,recordRevision:records.find(row=>row.id===target.recordId).revision,figureId:figure.id},open=await B('figure',selected);
 assert.equal(open.surface,true);assert.equal(open.header.surfaces.length,2);
 const {surface}=await B('figure',{...selected,operation:'surface',selection:{id:figure.surfaces[1].id}});assert.deepEqual(unpackSurface(open.header.surfaces[1],surface).heights,figure.surfaces[1].heights);
 const still=await B('figure',{...selected,operation:'surface-still',selection:{},language:'nb'});assert.match(still.svg,/^<svg/);assert.equal(still.revision,selected.recordRevision);
 assert.deepEqual(await B('figure-export',{...selected,format:'json'},{download:json}),figure);
 await B('untrust',{fingerprint:reviewHash(ac)});await assert.rejects(B('figure',selected));
});

test('shared work shows a colleague a 3D figure live, and an offered copy keeps it whole',{timeout:240000},async t=>{
 const f=await collaborationFixture(t),recordId=f.author.records[0].id,placed=await place(f.author.book.storage,f.author.book.workspaceId,recordId),{figure}=placed;
 const host=await startLiveHost(f.author.workspace,f.author.deviceStore,{stores:f.authorStores,host:'127.0.0.1',port:0,advertise:'https://127.0.0.1'});t.after(()=>host.close());
 const peer=new LiveClient(f.member.deviceStore,await host.card(f.grant.id));t.after(()=>peer.close());
 const {revision}=await peer.call('read',{recordId}),selected={recordId,figureId:figure.id,revision},open=await peer.call('figure',{...selected,operation:'header'});assert.equal(open.surface,true);assert.equal(open.header.title,figure.title);
 const {surface}=await peer.call('figure',{...selected,operation:'surface',selection:{id:figure.surfaces[0].id}});assert.deepEqual(unpackSurface(open.header.surfaces[0],surface).heights,figure.surfaces[0].heights);
 assert.match((await peer.call('figure',{...selected,operation:'surface-still',selection:{},language:'ca'})).svg,/^<svg/);
 assert.deepEqual(JSON.parse((await collect(await peer.call('figure-export',{...selected,format:'json'},{stream:true}))).toString()),figure);
 await assert.rejects(peer.call('figure',{...selected,figureId:randomUUID(),operation:'header'}),{code:'COLLABORATION_DENIED'});
 const offer=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),incoming=await f.sb.receive(await f.sa.outgoing(offer.id)),copy=(await f.copy(incoming.id))[f.author.book.id];await intact(copy,placed);
});
