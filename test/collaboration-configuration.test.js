import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {collaborationFixture} from './fixtures/collaboration.js';
import {Workspace} from '../src/storage.js';
import {ChangeReview} from '../src/collaboration/change-review.js';
import {sharingCommand} from '../src/collaboration/commands.js';
import {ExchangeParts} from '../src/collaboration/exchange-parts.js';
import {packageSelection} from '../src/collaboration/research-package.js';
import {validateSelection} from '../src/collaboration/selection.js';
import {readWorking} from '../src/collaboration/working-copy.js';
import {verifyPackageConfigurations,configurationPartName} from '../src/collaboration/configuration-transfer.js';
import {ConfigurationDocuments} from '../src/configuration-documents.js';
import {RecordValueTree} from '../src/record-value-tree.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {digest,serialize} from '../src/storage-format.js';

const schema=()=>({profiles:[],sections:[{id:randomUUID(),profileId:null,key:'observations',label:'Observations',description:'Shared schema',enabled:true,fields:[{key:'choice',label:'Choice',type:'select',unit:'',required:true,choices:Array.from({length:97},(_,i)=>'option-'+String(i).padStart(3,'0'))}]}]});
async function configure(workspace,value){
 return workspace.withLock(()=>workspace.catalogue(async store=>{
  const head=await store.head(),snapshot=await store.snapshot(head),metadata=structuredClone(snapshot.metadata),book=metadata.notebooks[0],owner={workspaceId:metadata.id,projectId:book.projectId,notebookId:book.id,slot:'configuration'};
  book.configuration=typeof value==='function'?await value(new ConfigurationDocuments(store),owner,book.configuration):structuredClone(value);
  await store.validateMetadata(snapshot,metadata);await store.commitChanges(head,snapshot,metadata,[]);return book.configuration;
 }));
}
async function choices(workspace,reference,sectionId,query){return workspace.catalogue(async store=>{
 const reader=await new ConfigurationDocuments(store).open(reference.owner,reference);
 return (await reader.window({collection:'choices',sectionId,fieldKey:'choice',query,limit:32})).rows.map(row=>row.value);
 });}

// A configuration reference names the store and lab book that hold it: the owner's selection names the owner's
// workspace, and the member's lab book names its own store and the member's project.
const owned=(reference,owner)=>({...reference,owner:{...reference.owner,...owner}});

// The tree guard makes accidental whole-configuration hydration fail directly.
test('offline configuration references survive shared copies, changes and owner editions without schema hydration', {timeout:240000},async t=>{
 const f=await collaborationFixture(t),value=schema(),store=f.author.book.storage,labBookId=f.author.book.id,sectionId=value.sections[0].id;
 const original=await configure(store,(documents,owner)=>documents.retainInline(owner,value));
 const protectedRoots=new Set([original.root]),read=RecordValueTree.prototype.read;
 RecordValueTree.prototype.read=async function(revision,...args){assert.ok(!protectedRoots.has(revision),'whole configuration hydration');return read.call(this,revision,...args);};
 t.after(()=>{RecordValueTree.prototype.read=read;});
 const offer=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),parts=new ExchangeParts(f.author.workspace,offer.id);await parts.open();
 const selection=await packageSelection(parts);assert.equal(selection.version,3);assert.deepEqual(selection.metadata.notebooks[0].configuration,owned(original,{workspaceId:f.workspaceId}));
 assert.deepEqual(validateSelection(structuredClone(selection)),selection);assert.ok(!Object.hasOwn(selection.metadata.projects[0],'labBookTemplate'));
 const entries=await Array.fromAsync(parts.items()),nodes=entries.filter(item=>configurationPartName(item.name));assert.ok(nodes.length>1);assert.ok(nodes.every(item=>item.size<=65536));
 // The copy installs the nodes before publishing its exact lab book settings.
 const first=await f.sb.receive(await f.sa.outgoing(offer.id)),copy=(await f.copy(first.id))[labBookId],local=owned(original,{projectId:f.member.project.id});
 assert.deepEqual((await copy.outline()).metadata.notebooks[0].configuration,local);protectedRoots.add(local.root);
 assert.deepEqual(await choices(copy,local,sectionId,'option-096'),['option-096']);
 // An owner edition with no record changes still installs the new schema.
 const next=await configure(store,async(documents,owner,reference)=>documents.applySelected(await documents.open(owner,reference),[{type:'replace',collection:'choices',sectionId,fieldKey:'choice',key:'option-096',value:'retained-later-choice'}]));protectedRoots.add(next.root);
 const second=await f.sa.prepareOffer({grantId:f.grant.id,contact:f.contact}),received=await f.sb.receive(await f.sa.outgoing(second.id)),reviewer=new ChangeReview(f.sb),review=await reviewer.review(received.id);
 assert.equal(review.rows.length,0);assert.equal(review.structure.books.length,1);
 const identity={workspaceId:f.member.metadata.id,reviewId:review.id,notebookId:labBookId},query={...identity,operation:'window',collection:'choices',sectionId,fieldKey:'choice',offset:80,limit:20};
 const configuration=data=>sharingCommand(f.member.workspace,f.member.deviceStore,'configuration',data,f.memberStores);
 const writes=t.mock.method(Workspace.prototype,'writeMetadata',async()=>assert.fail('configuration review must not write metadata'));
 try{
  for(const [version,last] of [['base','option-096'],['incoming','retained-later-choice']]){
   const opened=await configuration({...identity,version,operation:'open'});assert.equal(opened.header.counts.choices,97);
   const late=await configuration({...query,version});assert.equal(late.total,97);assert.equal(late.offset,80);assert.equal(late.next,null);assert.deepEqual(late.rows.map(row=>row.value),[...value.sections[0].fields[0].choices.slice(80,96),last]);
   const field=await configuration({...identity,version,operation:'item',collection:'fields',sectionId,key:'choice'});assert.equal(field.item.counts.choices,97);assert.ok(!Object.hasOwn(field.item.value,'choices'));
  }
  await assert.rejects(configuration({...query,version:'current'}),{code:'INVALID'});
  await assert.rejects(configuration({...query,version:'incoming',notebookId:f.hidden.id}),{code:'COLLABORATION_SCOPE'});
  await assert.rejects(configuration({...query,version:'base',notebookId:f.hidden.id}),{code:'COLLABORATION_SCOPE'});
  await assert.rejects(configuration({...query,version:'incoming',reviewId:randomUUID()}),{code:'COLLABORATION_PACKAGE'});
  await assert.rejects(configuration({...query,version:'incoming',workspaceId:randomUUID()}),{code:'WORKSPACE_CHANGED'});
  await assert.rejects(configuration({...query,version:'incoming',root:original.root}),{code:'INVALID'});
  await assert.rejects(configuration({...query,version:'incoming',limit:21}),{code:'INVALID'});
 }finally{writes.mock.restore();}
 await reviewer.apply({reviewId:review.id,choices:[]});
 const updated=owned(next,{projectId:f.member.project.id});assert.deepEqual((await copy.outline()).metadata.notebooks[0].configuration,updated);protectedRoots.add(updated.root);
 assert.deepEqual(await choices(copy,updated,sectionId,'retained-later'),['retained-later-choice']);assert.deepEqual(await choices(copy,local,sectionId,'option-096'),['option-096']);
 assert.equal((await readWorking(copy)).selection.id,second.id);
 const record=await copy.catalogue(async catalogue=>{const row=await catalogue.member(await catalogue.snapshot(),f.author.records[0].id);return catalogue.record(row.id,row.revision);});
 await new ResearchRecords(copy,{}).save({workspaceId:f.author.book.workspaceId,changes:[{id:record.id,expectedRevision:recordRevision(record),record:{...record,title:'Configuration-aware shared edit'}}]});
 const outgoing=await f.sb.prepareChanges({grantId:f.grant.id}),returned=await f.sa.receive(await f.sb.outgoing(outgoing.id)),ownerReview=new ChangeReview(f.sa),changes=await ownerReview.review(returned.id);assert.equal(changes.rows.length,1);
 await ownerReview.apply({reviewId:changes.id,choices:changes.rows.map(row=>({id:row.id,choice:'incoming'}))});assert.equal(await store.catalogue(async catalogue=>{const row=await catalogue.member(await catalogue.snapshot(),record.id);return (await catalogue.record(row.id,row.revision)).title;}),'Configuration-aware shared edit');
 // Neither a signature nor the right node namespace permits an unrelated graph.
 const foreign=structuredClone(selection.metadata);foreign.notebooks[0].configuration.owner.notebookId=randomUUID();await assert.rejects(verifyPackageConfigurations(parts,foreign),{code:'COLLABORATION_PACKAGE'});
 const target=nodes[0],missing={workspace:parts.workspace,items:()=>parts.items(),descriptor:(kind,name)=>name===target.name?null:parts.descriptor(kind,name),value:(...args)=>parts.value(...args)};
 await assert.rejects(verifyPackageConfigurations(missing,selection.metadata),{code:'COLLABORATION_PACKAGE'});
 const damaged={...missing,descriptor:(...args)=>parts.descriptor(...args),value:async(kind,name)=>name===target.name?{type:'inline',value:'Changed bytes'}:parts.value(kind,name)};
 await assert.rejects(verifyPackageConfigurations(damaged,selection.metadata),{code:'COLLABORATION_PACKAGE'});
 const unrelated={type:'inline',value:'Outside selected roots'},name='.observanda/configuration-blocks/value/'+digest(serialize(unrelated))+'.json';
 const extra={workspace:parts.workspace,descriptor:(...args)=>parts.descriptor(...args),value:(...args)=>parts.value(...args),async *items(){yield* parts.items();yield {kind:'metadata',name,size:JSON.stringify(unrelated).length,sha256:digest(JSON.stringify(unrelated)),index:parts.count};}};
 await assert.rejects(verifyPackageConfigurations(extra,selection.metadata),{code:'COLLABORATION_PACKAGE'});
});
