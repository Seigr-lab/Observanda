import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';
import {Workspace} from '../src/storage.js';
import {ResearchExchange} from '../src/collaboration/research-exchange.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {selectedMetadata,sharedMetadata,validateSelection} from '../src/collaboration/selection.js';
import {ChangeReview} from '../src/collaboration/change-review.js';
import {readWorking} from '../src/collaboration/working-copy.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {contentBuffer} from '../src/file-content.js';
import {copyPlan,copyWorkspace} from '../src/locations.js';
import {writeExchange,exchangeDeclaration} from '../src/collaboration/exchange-stream.js';
import {ExchangeParts} from '../src/collaboration/exchange-parts.js';
import {LabBookDirectory} from '../src/lab-book-directory.js';
import {diskCapacity} from '../src/disk-capacity.js';
import {MediaStore} from '../src/media.js';
import {MediaImports} from '../src/media-imports.js';
import {workspaceJobs} from '../src/workspace-jobs.js';
import {WorkspaceFonts} from '../src/workspace-fonts.js';
import {setTimeout as delay} from 'node:timers/promises';
import {blankAnalysisMethod,blankAnalysisSource} from '../src/web/analysis-model.js';
import {defaultDatasetResourcePolicy} from '../src/web/dataset-resource-policy.js';
import {withStagingAuthority} from '../src/staging-reservations.js';
import {testServer} from './device-fixture.js';
import {collaborationFixture as fixture} from './fixtures/collaboration.js';

// The owner shares the lab book "Field journal"; "Unrelated private book" stays private. The member copies shared lab
// books into a project of their own workspace and returns changes from there.
const read=async store=>(await store.read()).book;
const edit=async(store,id,title)=>{const book=await read(store),record=book.entries.find(r=>r.id===id);await new ResearchRecords(store,{}).save({workspaceId:book.id,changes:[{id,expectedRevision:recordRevision(record),record:{...record,title}}]});};
const offer=async f=>{const prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact});return {prepared,incoming:await f.sb.receive(await f.sa.outgoing(prepared.id))};};
const returnChanges=async f=>{const changes=await f.sb.prepareChanges({grantId:f.grant.id});return f.sa.receive(await f.sb.outgoing(changes.id));};
const updateGrant=async(f,changes)=>f.sa.access.saveLocal(await f.a.identity.public(),{workspaceId:f.workspaceId,expectedRevision:(await f.sa.access.load()).revision,id:f.grant.id,organizationId:f.org.id,scopes:f.grant.scopes,recipient:f.grant.recipient,role:'editor',active:true,...changes});

test('incoming research packages preserve free disk space and discard rejected staging',async t=>{
 const f=await fixture(t),prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),bytes=await Array.fromAsync(await f.sa.outgoing(prepared.id));
 const probe=t.mock.method(diskCapacity,'probe',async()=>({id:'synthetic-full-volume',available:BigInt(256*1024*1024-1)}));
 try{await assert.rejects(f.sb.receive(bytes),{code:'STORAGE_FULL'});}finally{probe.mock.restore();}
 assert.deepEqual(await f.member.workspace.listMetadata('.observanda/collaboration/staging'),[]);
 assert.deepEqual(await readdir(path.join(f.member.workspace.root,'.observanda/collaboration/staging')).catch(error=>{if(error.code==='ENOENT')return [];throw error;}),[]);
 const accepted=await f.sb.receive(bytes);assert.equal(accepted.notebooks.length,1);
});

test('an incoming stream yields the workspace writer and fences handoff until cancellation cleanup',async t=>{
 const f=await fixture(t),prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),bytes=await Array.fromAsync(await f.sa.outgoing(prepared.id)),controller=new AbortController();
 let arrived,resume;const first=new Promise(resolve=>{arrived=resolve;}),pause=new Promise(resolve=>{resume=resolve;}),original=ExchangeParts.prototype.receive;
 const mock=t.mock.method(ExchangeParts.prototype,'receive',async function(...args){const result=await original.apply(this,args);if(this.workspace===f.member.workspace&&this.count===1){arrived();await pause;}return result;});
 const pending=f.sb.receive(bytes,{signal:controller.signal}),rejected=assert.rejects(pending,{name:'AbortError'});await first;
 try{
  await f.member.workspace.withLock(()=>f.member.workspace.writeMetadata('.observanda/staging-test.json','{"available":true}'));
  assert.equal(await f.member.workspace.readMetadata('.observanda/staging-test.json',100),'{"available":true}');
  let copied=false;await assert.rejects(f.member.workspace.withStorageHandoff(()=>{copied=true;}),{code:'LOCKED'});assert.equal(copied,false);
 }finally{controller.abort();resume();mock.mock.restore();}await rejected;
 await withStagingAuthority(f.member.workspace,async authority=>assert.equal((await authority.status()).active,0));
 await f.member.workspace.withStorageHandoff(()=>{});assert.deepEqual(await f.member.workspace.listMetadata('.observanda/collaboration/staging'),[]);
});

test('revoking a grant during an incoming return prevents publication and removes its abandoned stage',async t=>{
 const f=await fixture(t),{incoming}=await offer(f);await f.copy(incoming.id);
 const prepared=await f.sb.prepareChanges({grantId:f.grant.id}),bytes=await Array.fromAsync(await f.sb.outgoing(prepared.id));
 let arrived,resume,stagedId;const first=new Promise(resolve=>{arrived=resolve;}),pause=new Promise(resolve=>{resume=resolve;}),original=ExchangeParts.prototype.receive;
 const mock=t.mock.method(ExchangeParts.prototype,'receive',async function(...args){const result=await original.apply(this,args);if(this.workspace===f.author.workspace&&this.count===1){stagedId=this.id;arrived();await pause;}return result;});
 const pending=f.sa.receive(bytes),rejected=assert.rejects(pending,{code:'COLLABORATION_DENIED'});await first;
 try{await updateGrant(f,{active:false});}finally{resume();mock.mock.restore();}
 await rejected;assert.equal(await f.author.workspace.readMetadata('.observanda/collaboration/staging/'+stagedId+'/head.json',8192),null);assert.deepEqual(await f.author.workspace.listMetadata('.observanda/collaboration/staging/'+stagedId),[]);
 await withStagingAuthority(f.author.workspace,async authority=>assert.equal((await authority.status()).active,0));
});

for(const timed of [false,true])test('a browser bearer expiring during receive cannot publish without the wait header ('+(timed?'timer':'writer check')+')',{timeout:120000},async t=>{
 const f=await fixture(t),prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),bytes=Buffer.concat(await Array.fromAsync(await f.sa.outgoing(prepared.id))),app=await testServer({root:f.member.workspace.root,deviceStore:f.member.deviceStore,port:0,headless:true,preferencesFile:path.join(f.directory,'receive-preferences.json')});
 let now=Date.now(),resume,arrived,stageId,receiveSignal;const deadlines=[],originalTimeout=globalThis.setTimeout,timers=t.mock.method(globalThis,'setTimeout',function(callback,duration,...args){if(duration>7*60*60*1000)deadlines.push(callback);return originalTimeout(callback,duration,...args);}),clock=t.mock.method(Date,'now',()=>now),pause=new Promise(resolve=>{resume=resolve;}),first=new Promise(resolve=>{arrived=resolve;}),original=ExchangeParts.prototype.receive,receive=ResearchExchange.prototype.receive;
 const observe=t.mock.method(ResearchExchange.prototype,'receive',function(source,options){receiveSignal=options.signal;return receive.call(this,source,options);});
 const mock=t.mock.method(ExchangeParts.prototype,'receive',async function(...args){const result=await original.apply(this,args);if(this.workspace.root===f.member.workspace.root&&this.count===1){stageId=this.id;arrived();await pause;}return result;});
 try{
  const session=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});assert.equal(session.status,200);const token=(await session.json()).session;
  const pending=fetch(app.origin+'/api/sharing/receive',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/octet-stream','X-Observanda-Session':token},body:bytes});await Promise.race([first,pending.then(response=>{if(!stageId)throw Error('Upload ended before staging: '+response.status);})]);now+=8*60*60*1000;
  if(timed){assert.ok(deadlines.length);deadlines.at(-1)();assert.equal(receiveSignal.aborted,true);assert.equal(receiveSignal.reason.code,'AUTH');}else assert.equal(receiveSignal.aborted,false);
  resume();const response=await pending;assert.equal(response.status,401);assert.equal((await response.json()).code,'AUTH');
  assert.equal(await f.member.workspace.readMetadata('.observanda/collaboration/staging/'+stageId+'/head.json',8192),null);assert.deepEqual(await f.member.workspace.listMetadata('.observanda/collaboration/staging/'+stageId),[]);await withStagingAuthority(f.member.workspace,async authority=>assert.equal((await authority.status()).active,0));
 }finally{resume();mock.mock.restore();observe.mock.restore();timers.mock.restore();clock.mock.restore();await app.close();}
});

test('encrypted shared lab books open with independent keys and retain editable records without unrelated content',async t=>{
 const f=await fixture(t),{prepared,incoming}=await offer(f),labBookId=f.author.book.id;
 assert.equal(incoming.notebooks.length,1);assert.equal(incoming.role,'editor');
 const again=await f.sb.receive(await f.sa.outgoing(prepared.id));assert.equal(again.id,incoming.id);assert.equal(again.replayed,true);
 assert.deepEqual(await f.member.workspace.listMetadata('.observanda/collaboration/staging'),[incoming.id]);assert.deepEqual(await readdir(path.join(f.member.workspace.root,'.observanda/collaboration/staging')),[incoming.id]);
 // The member's copy is a lab book in the member's own project with the owner's lab book and record identities.
 const copy=(await f.copy(incoming.id))[labBookId],shared=await read(copy);
 assert.equal(shared.id,f.author.book.workspaceId);assert.equal(shared.notebooks.length,1);assert.equal(shared.notebooks[0].id,labBookId);assert.equal(shared.projects[0].id,f.member.project.id);
 assert.deepEqual(shared.entries.map(r=>r.id).sort(),f.author.records.map(r=>r.id).sort());
 assert.ok(!JSON.stringify(shared).includes('Unrelated private'));assert.notEqual(copy.vault.id,f.author.book.key.id);
 await assert.rejects(new Workspace(f.author.book.storage.root,copy.vault).outline(),{code:'ENCRYPTION_DAMAGED'});
 assert.equal((await f.sb.route(f.grant.id)).projectId,f.member.project.id);assert.equal((await readWorking(copy)).selection.id,prepared.id);
 const record=shared.entries.find(r=>r.id===f.author.records[0].id);await edit(copy,record.id,'Collaborator observation');
 const review=await returnChanges(f);assert.equal(review.kind,'changes');
 assert.equal((await read(f.author.book.storage)).entries.find(r=>r.id===record.id).title,record.title);
 const reviewer=new ChangeReview(f.sa),proposal=await reviewer.review(review.id);assert.equal(proposal.rows.length,1);assert.equal(proposal.rows[0].conflict,false);assert.equal(proposal.rows[0].namespaceId,f.author.book.workspaceId);
 await edit(f.author.book.storage,record.id,'Owner concurrent observation');
 await assert.rejects(reviewer.apply({reviewId:proposal.id,choices:[{id:record.id,choice:'incoming'}]}),{code:'RECORD_CHANGED'});
 const conflict=await reviewer.review(review.id);assert.equal(conflict.rows[0].conflict,true);assert.equal((await reviewer.record(conflict.id,record.id,'incoming')).title,'Collaborator observation');assert.equal((await reviewer.record(conflict.id,record.id,'current')).title,'Owner concurrent observation');
 const command={reviewId:conflict.id,choices:[{id:record.id,choice:'incoming'}]},receipt=await reviewer.apply(command);assert.deepEqual(receipt.accepted,[record.id]);assert.equal((await reviewer.apply(command)).replayed,true);
 assert.equal((await read(f.author.book.storage)).entries.find(r=>r.id===record.id).title,'Collaborator observation');assert.deepEqual((await read(f.hidden.storage)).entries.map(r=>r.title),['Unrelated private note']);
});

test('the shared selection is canonical and revoked grants reject both downloads and returned research',async t=>{
 const f=await fixture(t),book=(await f.author.book.storage.outline()).metadata,metadata=sharedMetadata(f.author.metadata,[selectedMetadata(book,[f.author.book.id])]),prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact});
 const p=new ExchangeParts(f.author.workspace,prepared.id);await p.open();const selection=validateSelection(await p.value('description','selection'));
 assert.deepEqual(selection.metadata,metadata);assert.deepEqual(selection.books.map(({labBookId,namespaceId})=>({labBookId,namespaceId})),[{labBookId:f.author.book.id,namespaceId:f.author.book.workspaceId}]);
 await updateGrant(f,{active:false});
 await assert.rejects(f.sa.outgoing(prepared.id),{code:'COLLABORATION_DENIED'});
});

test('successive owner editions update the same lab books, preserve local edits and reject older files',async t=>{
 const f=await fixture(t),{prepared:first,incoming}=await offer(f),copy=(await f.copy(incoming.id))[f.author.book.id],reviewer=new ChangeReview(f.sb),recordId=f.author.records[0].id;
 await edit(copy,recordId,'Local observation still in progress');await edit(f.author.book.storage,recordId,'Owner independent observation');
 const second=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),arrived=await f.sb.receive(await f.sa.outgoing(second.id)),review=await reviewer.review(arrived.id);assert.equal(review.kind,'offer');assert.equal(review.rows[0].conflict,true);
 const command={reviewId:review.id,choices:[{id:recordId,choice:'current'}]},receipt=await reviewer.apply(command);assert.deepEqual(receipt.kept,[recordId]);assert.equal((await reviewer.apply(command)).replayed,true);
 assert.equal((await read(copy)).entries.find(r=>r.id===recordId).title,'Local observation still in progress');assert.equal((await f.sb.route(f.grant.id)).selection.id,second.id);assert.equal((await readWorking(copy)).selection.id,second.id);
 assert.deepEqual((await reviewer.review(arrived.id)).receipt,receipt);
 const old=await f.sb.receive(await f.sa.outgoing(first.id));await assert.rejects(reviewer.review(old.id),{code:'STALE'});
 const received=await returnChanges(f),ownerReview=new ChangeReview(f.sa),proposal=await ownerReview.review(received.id);assert.equal(proposal.rows.length,1);assert.equal(proposal.rows[0].conflict,false);await ownerReview.apply({reviewId:proposal.id,choices:[{id:recordId,choice:'incoming'}]});
 const third=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),latest=await f.sb.receive(await f.sa.outgoing(third.id)),ack=await reviewer.review(latest.id);assert.equal(ack.rows[0].conflict,false);await reviewer.apply({reviewId:ack.id,choices:ack.rows.map(r=>({id:r.id,choice:'incoming'}))});
 // A further unchanged edition must still advance the base kept in the lab book.
 const fourth=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),unchanged=await f.sb.receive(await f.sa.outgoing(fourth.id)),empty=await reviewer.review(unchanged.id);assert.equal(empty.rows.length,0);await reviewer.apply({reviewId:empty.id,choices:[]});
 assert.equal((await f.sb.route(f.grant.id)).selection.id,fourth.id);assert.equal((await readWorking(copy)).selection.id,fourth.id);const base=new ExchangeParts(copy,fourth.id);assert.equal((await base.open()).direction,'base');
});

test('scope updates add lab books to the copy project and leave removed lab books with the member',async t=>{
 const f=await fixture(t),{incoming}=await offer(f),copy=(await f.copy(incoming.id))[f.author.book.id],reviewer=new ChangeReview(f.sb);
 await updateGrant(f,{scopes:[f.author.book,f.hidden].map(b=>({kind:'notebook',id:b.workspaceId}))});
 const second=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),addition=await f.sb.receive(await f.sa.outgoing(second.id)),addReview=await reviewer.review(addition.id);
 assert.equal(addReview.rows.length,1);assert.equal(addReview.rows[0].kind,'added');assert.equal(addReview.rows[0].namespaceId,f.hidden.workspaceId);assert.equal(addReview.structure.books.length,1);
 await reviewer.apply({reviewId:addReview.id,choices:[{id:addReview.rows[0].id,choice:'incoming'}]});
 const added=(await new LabBookDirectory(f.member.registry).entries()).find(e=>e.namespaceId===f.hidden.workspaceId);assert.equal(added.projectId,f.member.project.id);
 assert.deepEqual((await read(await f.memberStores.open(added.namespaceId))).entries.map(r=>r.title),['Unrelated private note']);assert.equal((await f.sb.route(f.grant.id)).books.length,2);
 await updateGrant(f,{scopes:[{kind:'notebook',id:f.hidden.workspaceId}]});
 const third=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),removal=await f.sb.receive(await f.sa.outgoing(third.id)),removeReview=await reviewer.review(removal.id);
 assert.equal(removeReview.rows.length,0);assert.ok(removeReview.structure.books.some(b=>b.before?.id===f.author.book.id&&b.after===null));
 await reviewer.apply({reviewId:removeReview.id,choices:[]});
 assert.equal((await read(copy)).entries.length,f.author.records.length);assert.deepEqual((await f.sb.route(f.grant.id)).books.map(b=>b.namespaceId),[f.hidden.workspaceId]);
 const ownerReview=await new ChangeReview(f.sa).review((await returnChanges(f)).id);assert.equal(ownerReview.rows.length,0);
});

test('team changes and removed members revoke outstanding returns; unrelated organizations cannot use a grant',async t=>{
 const f=await fixture(t),teamId=randomUUID();await f.a.command('team.save',{organizationId:f.org.id,id:teamId,name:'Field team',members:[f.principalId]},(await f.state()).revision);
 await updateGrant(f,{recipient:{kind:'team',id:teamId}});
 const prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact});
 await f.a.command('team.save',{organizationId:f.org.id,id:teamId,name:'Field team',members:[]},(await f.state()).revision);await assert.rejects(f.sa.outgoing(prepared.id),{code:'COLLABORATION_DENIED'});
 await f.a.command('team.save',{organizationId:f.org.id,id:teamId,name:'Field team',members:[f.principalId]},(await f.state()).revision);
 const incoming=await f.sb.receive(await f.sa.outgoing(prepared.id));await f.copy(incoming.id);
 const returned=await f.sb.prepareChanges({grantId:f.grant.id}),bytes=await Array.fromAsync(await f.sb.outgoing(returned.id));
 await f.a.command('member.change',{organizationId:f.org.id,principalId:f.principalId,role:'member',active:false},(await f.state()).revision);
 const receive=ExchangeParts.prototype.receive;let staged=0;
 ExchangeParts.prototype.receive=function(...args){staged++;return receive.apply(this,args);};
 try{await assert.rejects(f.sa.receive(bytes),{code:'COLLABORATION_DENIED'});assert.equal(staged,0,'Revoked senders must be rejected before staging any entry');}finally{ExchangeParts.prototype.receive=receive;}
 const outsider=await encryptedFixture(path.join(f.directory,'outsider'),createNotebook('Outsider workspace'));f.author.keys.push(outsider.vault);const other=new ResearchExchange(outsider.workspace,outsider.deviceStore),identity=await other.identity.signer.public();await f.a.organizations.create({workspaceId:f.workspaceId,name:'Other organization',administratorName:'Other owner',identity,expectedRevision:(await f.state()).revision});
 await assert.rejects(f.sa.prepareOffer({grantId:f.grant.id,contact:await other.contact()}),{code:'COLLABORATION_DENIED'});
});

test('reader grants cannot prepare returned edits and each shared lab book keeps the exact shared base',async t=>{
 const f=await fixture(t);await updateGrant(f,{role:'reader'});
 const {prepared,incoming}=await offer(f),copy=(await f.copy(incoming.id))[f.author.book.id];
 await assert.rejects(f.sb.prepareChanges({grantId:f.grant.id}),{code:'COLLABORATION_DENIED'});
 const working=await readWorking(copy),base=new ExchangeParts(copy,prepared.id);assert.equal(working.selection.id,prepared.id);assert.equal(working.selection.grant.role,'reader');
 assert.equal((await base.open()).direction,'base');assert.deepEqual(await base.value('description','selection'),working.selection);
 assert.ok((await Array.fromAsync(base.items())).filter(item=>item.kind==='record').every(item=>f.author.records.some(r=>r.id===item.name)));
});

test('a signed collaborator file cannot replace access files or introduce records outside the offered lab books',async t=>{
 const f=await fixture(t),prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),source=new ExchangeParts(f.author.workspace,prepared.id);await source.open();
 const selection=await source.value('description','selection'),id=randomUUID(),changed={...selection,kind:'changes',id,baseId:selection.id};
 async function* entries(extra){for await(const item of source.entries())yield item.kind==='description'?{kind:'description',name:'selection',content:JSON.stringify(changed)}:item;yield extra;}
 const encoded=async extra=>writeExchange(f.sb.identity,selection.owner,entries(extra),{id,declaration:await exchangeDeclaration(entries(extra),changed)});
 await assert.rejects(f.sa.receive(await encoded({kind:'original',name:'.observanda/access.json',content:'not allowed'})),{code:'COLLABORATION_PACKAGE'});
 const foreign={...(await read(f.hidden.storage)).entries[0],id:randomUUID()},before=await read(f.author.book.storage),hidden=await read(f.hidden.storage),received=await f.sa.receive(await encoded({kind:'record',name:foreign.id,content:JSON.stringify(foreign)}));
 await assert.rejects(new ChangeReview(f.sa).review(received.id),{code:'COLLABORATION_PACKAGE'});assert.deepEqual(await read(f.author.book.storage),before);assert.deepEqual(await read(f.hidden.storage),hidden);
});

test('returned evidence preserves exact bytes and dataset values and is independently reviewable before acceptance',async t=>{
 const f=await fixture(t),materials=new ResearchMaterials(f.author.book.storage),recordId=f.author.records[0].id,bytes=Buffer.from('counter,reading\n9007199254740993,0.000000000000003\n9007199254740994,0.000000000000007\n');
 const upload=async(owner,recordId,name,bytes)=>{const session=await owner.startImport({recordId,name,size:bytes.length,provenance:'Synthetic instrument capture'});await owner.appendImport(session.id,0,[bytes]);return owner.finishImport(session.id);};
 const artifact=await upload(materials,recordId,'capture.csv',bytes),column=(name,representation)=>({name,representation,radix:10,unit:'',missing:[],time:{kind:'none',reference:'',resolution:'',uncertainty:''}}),dataset=await materials.dataset({recordId,title:'Exact observations',artifact,columns:[column('counter','integer'),column('reading','decimal')]});
 const aggregated=await materials.dataset({recordId,title:'Retained grouped readings',aggregation:{version:1,source:dataset,keys:[0],values:[{column:1,operation:'median',name:'Median'}],missing:'skip',note:''}});
 const source=blankAnalysisSource({...dataset,workspaceId:(await materials.workspace.outline()).metadata.id});source.columns.value=0;
 const comparisonCommand={recordId,title:'Exact retained comparison',tool:'Synthetic comparison',version:'1',method:{...blankAnalysisMethod(),unavailable:'No external implementation in this synthetic fixture.',uncertainty:'Not measured.',limitations:'Synthetic qualification only.'},comparison:{version:3,resourcePolicy:defaultDatasetResourcePolicy(),sources:[source],ordering:'source',expected:null}},comparison=await materials.comparisons.save(comparisonCommand);
 const offer=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),incoming=await f.sb.receive(await f.sa.outgoing(offer.id)),ws=(await f.copy(incoming.id))[f.author.book.id],copied=new ResearchMaterials(ws);
 assert.deepEqual(await contentBuffer((await copied.artifact(artifact)).content),bytes);assert.deepEqual(await Array.fromAsync(copied.iterateDataset(dataset)),await Array.fromAsync(materials.iterateDataset(dataset)));
 const selected={ref:aggregated,selector:{kind:'cell',page:0,row:1,column:1}};
 assert.deepEqual((await copied.measurements.inspect(selected)).aggregation,(await materials.measurements.inspect(selected)).aggregation);
 for(const view of ['groups','distribution','transitions','all'])assert.deepEqual(await copied.comparisons.page({ref:comparison,view}),await materials.comparisons.page({ref:comparison,view}));
 const revised=await copied.comparisons.save({...comparisonCommand,id:comparison.id,expectedRevision:comparison.revision,title:'Reviewed comparison'});
 const newBytes=Buffer.from('Returned observations\n'),added=await upload(copied,recordId,'returned.txt',newBytes),returned=await returnChanges(f),reviewer=new ChangeReview(f.sa),review=await reviewer.review(returned.id);
 assert.equal(review.rows.length,1);assert.equal(review.rows[0].conflict,false);assert.equal(review.rows[0].baseRevision,review.rows[0].incomingRevision,'Evidence-only edits must still appear for review');
 const shown=await reviewer.materials(review.id,recordId,'incoming');assert.ok(shown.some(m=>m.id===added.id&&m.name==='returned.txt'&&m.size===newBytes.length));
 assert.deepEqual(await contentBuffer((await reviewer.file(review.id,recordId,'incoming','artifact',added.id)).content),newBytes);
 await assert.rejects(reviewer.file(review.id,f.author.records[2].id,'incoming','artifact',added.id),{code:'COLLABORATION_PACKAGE'});
 await reviewer.apply({reviewId:review.id,choices:[{id:recordId,choice:'incoming'}]});assert.deepEqual(await contentBuffer((await materials.artifact(added)).content),newBytes);
 for(const ref of [comparison,revised]){
  assert.deepEqual(await materials.comparisons.page({ref,view:'distribution'}),await copied.comparisons.page({ref,view:'distribution'}));
  const doc=await materials.read(ref);await materials.comparisons.verify({recordId:doc.recordId,title:doc.title,...doc.content},doc.content.summary);
 }
});

test('linked historical methods require their lab book grant and remain exact after deletion',async t=>{
 const f=await fixture(t),store=f.author.book.storage,book=await read(store),run=book.entries.find(r=>r.id===f.author.records[0].id),method=(await read(f.hidden.storage)).entries[0],revision=recordRevision(method);
 await new ResearchRecords(store,{}).save({workspaceId:book.id,changes:[{id:run.id,expectedRevision:recordRevision(run),record:{...run,relations:[{id:randomUUID(),type:'Method',role:'uses-method',label:method.title,target:{workspaceId:f.hidden.workspaceId,kind:'record',id:method.id,revision}}]}}]});
 await assert.rejects(f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),{code:'COLLABORATION_DEPENDENCY'});
 await updateGrant(f,{scopes:[f.author.book,f.hidden].map(b=>({kind:'notebook',id:b.workspaceId}))});
 await new ResearchRecords(f.hidden.storage,{}).remove({workspaceId:f.hidden.workspaceId,recordId:method.id,expectedRevision:revision});
 const {prepared,incoming}=await offer(f),parts=new ExchangeParts(f.author.workspace,prepared.id);await parts.open();
 assert.deepEqual((await parts.value('description','selection')).books.find(b=>b.labBookId===f.hidden.id).refs,[{kind:'record',id:method.id,revision}]);
 const books=await f.copy(incoming.id),linked=books[f.hidden.id];
 assert.deepEqual(await new ResearchMaterials(linked).read({kind:'record',id:method.id,revision}),method);assert.ok(!(await read(linked)).entries.some(r=>r.id===method.id));
 assert.equal((await read(books[f.author.book.id])).entries.find(r=>r.id===run.id).relations[0].target.workspaceId,f.hidden.workspaceId);
});

test('converted media and permitted custom fonts travel with their selected record',async t=>{
 const f=await fixture(t),ws=f.author.book.storage,media=new MediaStore(ws),imports=new MediaImports(ws),jobs=workspaceJobs(ws),bytes=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="12" fill="teal"/></svg>');
 const upload=await imports.start({name:'inspection.svg',size:bytes.length,kind:'image'});await imports.receive(upload.id,[bytes]);await jobs.queue.enqueue({id:upload.id,type:'media.prepare',scope:f.author.book.workspaceId,input:{importId:upload.id,size:bytes.length}});jobs.worker.start();
 try{let done;for(let i=0;i<400;i++){done=await jobs.queue.read(upload.id);if(['completed','failed','cancelled'].includes(done.state))break;await delay(25);}assert.equal(done.state,'completed');}finally{await jobs.worker.stop();}
 const fonts=new WorkspaceFonts(ws),fontBytes=await readFile(new URL('../src/fonts/dm-sans.ttf',import.meta.url)),font=await fonts.import(fontBytes),original=(await read(ws)).entries.find(r=>r.id===f.author.records[0].id),record={...original,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Illustrated field inspection',marks:[{type:'font_family',attrs:{font:font.id}}]}]}]},attachments:[{id:upload.id,kind:'image',caption:'Inspection figure',alt:'Teal circle',share:false,transcript:''}]};
 await new ResearchRecords(ws,media).save({workspaceId:f.author.book.workspaceId,changes:[{id:record.id,expectedRevision:recordRevision(original),record}]});
 await assert.rejects(f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),{code:'FONT_EMBED'});await fonts.update(font.id,{embed:true,hidden:false});
 const offer=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),received=await f.sb.receive(await f.sa.outgoing(offer.id)),copy=(await f.copy(received.id))[f.author.book.id];assert.deepEqual(await contentBuffer((await new MediaImports(copy).original(upload.id)).content),bytes);assert.deepEqual((await new MediaStore(copy).get(upload.id)).bytes,(await media.get(upload.id)).bytes);assert.deepEqual((await new WorkspaceFonts(copy).get(font.id)).bytes,fontBytes);
 const prior=(await copy.read()).book.entries.find(r=>r.id===record.id);await new ResearchRecords(copy,new MediaStore(copy)).save({workspaceId:f.author.book.workspaceId,changes:[{id:prior.id,expectedRevision:recordRevision(prior),record:{...prior,title:'Reviewed illustrated observation'}}]});
 const returned=await returnChanges(f),reviewer=new ChangeReview(f.sa),review=await reviewer.review(returned.id);assert.equal((await reviewer.fonts(review.id,record.id,'incoming'))[0].id,font.id);assert.deepEqual((await reviewer.file(review.id,record.id,'incoming','font',font.id)).content,fontBytes);await assert.rejects(reviewer.file(review.id,record.id,'incoming','font','custom-'+'0'.repeat(64)),{code:'NOT_FOUND'});
 assert.deepEqual(await contentBuffer((await reviewer.file(review.id,record.id,'incoming','media',upload.id)).content),(await media.get(upload.id)).bytes);
});

test('interrupted receives leave no staged plaintext; an interrupted apply resumes from each lab book and writes one receipt',async t=>{
 const f=await fixture(t),prepared=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),packet=await Array.fromAsync(await f.sa.outgoing(prepared.id));
 async function* interrupted(){yield* packet.slice(0,Math.floor(packet.length/2));throw new DOMException('Stopped','AbortError');}
 await assert.rejects(f.sb.receive(interrupted()),{name:'AbortError'});assert.deepEqual(await readdir(path.join(f.member.workspace.root,'.observanda/collaboration/staging')),[]);assert.deepEqual(await f.member.workspace.listMetadata('.observanda/collaboration/staging'),[]);
 const received=await f.sb.receive(packet),ws=(await f.copy(received.id))[f.author.book.id],service=new ResearchRecords(ws,{}),book=await read(ws),removed=book.entries[1],added={...book.entries[0],id:randomUUID(),title:'New collaborator record',share:true,sections:[],figures:[],attachments:[],relations:[]};
 await service.remove({workspaceId:book.id,recordId:removed.id,expectedRevision:recordRevision(removed)});await service.save({workspaceId:book.id,changes:[{id:added.id,expectedRevision:null,record:added}]});
 const incoming=await returnChanges(f),reviewer=new ChangeReview(f.sa),review=await reviewer.review(incoming.id),command={reviewId:review.id,choices:review.rows.map(r=>({id:r.id,choice:'incoming'}))};assert.deepEqual(review.rows.map(r=>r.kind).sort(),['added','removed']);
 // The lab book is written and marked first; the workspace receipt comes last. A failed receipt is completed by
 // applying again, which does not write the lab book twice.
 const write=f.author.workspace.writeMetadata.bind(f.author.workspace);f.author.workspace.writeMetadata=async(name,value)=>{if(name.startsWith('.observanda/collaboration/receipts/'))throw Error('Synthetic receipt failure');return write(name,value);};
 try{await assert.rejects(reviewer.apply(command),/Synthetic receipt failure/);}finally{f.author.workspace.writeMetadata=write;}
 const applied=await read(f.author.book.storage);assert.ok(applied.entries.some(r=>r.id===added.id));
 const receipt=await reviewer.apply(command);assert.equal(receipt.replayed,undefined);assert.deepEqual(await read(f.author.book.storage),applied);assert.equal((await reviewer.apply(command)).replayed,true);
 assert.equal(applied.entries.find(r=>r.id===added.id).share,false);assert.ok(!applied.entries.some(r=>r.id===removed.id));
 const staged=new ExchangeParts(f.author.workspace,incoming.id);await staged.open();const item=await staged.descriptor('description','selection'),file=staged.content(item).file,ciphertext=await readFile(file),damaged=Buffer.from(ciphertext);damaged[damaged.length-1]^=1;await writeFile(file,damaged);
 try{await assert.rejects(copyWorkspace(await copyPlan(f.author.workspace.root,path.join(f.directory,'damaged-backup'),{vault:f.author.vault}),{vault:f.author.vault}),{code:'ENCRYPTION_DAMAGED'});}finally{await writeFile(file,ciphertext);}
 const head=await staged.open(),forged=structuredClone(head);forged.attestation.value.manifestHash='0'.repeat(64);await f.author.workspace.withLock(()=>f.author.workspace.writeMetadata(staged.prefix+'/head.json',JSON.stringify(forged)));
 try{await assert.rejects(copyWorkspace(await copyPlan(f.author.workspace.root,path.join(f.directory,'forged-backup'),{vault:f.author.vault}),{vault:f.author.vault}),{code:'COLLABORATION_SIGNATURE'});}finally{await f.author.workspace.withLock(()=>f.author.workspace.writeMetadata(staged.prefix+'/head.json',JSON.stringify(head)));}
});
