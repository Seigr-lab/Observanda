import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {liveCreationFixture,creationCommand} from './fixtures/live-creation.js';
import {startLiveHost} from '../src/collaboration/live-host.js';
import {LiveClient} from '../src/collaboration/live-client.js';
import {LiveConnections} from '../src/collaboration/live-connections.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {AppError} from '../src/errors.js';
import {ConfigurationCommands} from '../src/configuration-commands.js';

async function setup(t){
 const f=await liveCreationFixture(t),host=await startLiveHost(f.author.workspace,f.author.deviceStore,{stores:f.authorStores,host:'127.0.0.1',advertise:'https://127.0.0.1',port:0});t.after(()=>host.close());
 const card=await host.card(f.grant.id),client=new LiveClient(f.member.deviceStore,card);t.after(()=>client.close());
 const options=await client.call('creation',{notebookId:f.author.book.id});return {...f,host,card,client,options};
}
test('shared creation retains the host template, exact values and audit; concurrent retries create once and never replace later work',async t=>{
 const f=await setup(t),command=creationCommand(f.options),[a,b]=await Promise.all([f.client.call('create',command),f.client.call('create',command)]);
 assert.deepEqual(a,b);assert.equal(a.removed,false);const recordId=a.record.id;
 let read=await f.client.call('read',{recordId});assert.equal(read.record.share,false);assert.equal(read.record.status,'draft');assert.equal(read.record.type,'note');assert.equal(read.record.template.id,f.templateId);assert.deepEqual(read.record.template.values,command.values);assert.equal(read.revision,a.record.revision);
 await f.client.call('fields',{recordId,id:randomUUID(),changes:[{field:'title',before:command.title,value:'Continued work'}]});
 assert.deepEqual(await f.client.call('create',command),a);read=await f.client.call('read',{recordId});assert.equal(read.record.title,'Continued work');
 const activity=await f.client.call('activity',{recordId});assert.equal(activity.items.filter(i=>i.operation==='create').length,1);assert.equal(activity.items.find(i=>i.operation==='create').principalId,f.principalId);
 await assert.rejects(f.client.call('create',{...command,title:'Different request'}),{code:'CONFLICT'});
 const base=f.options.choices.find(c=>c.id==='experiment'),native=await f.client.call('create',creationCommand(f.options,{id:randomUUID(),source:{kind:base.kind,id:base.id,revision:base.revision},values:{}}));
 const nativeRecord=(await f.client.call('read',{recordId:native.record.id})).record;assert.equal(nativeRecord.type,'experiment');assert.deepEqual(nativeRecord.sections.map(s=>s.title),base.sections);assert.equal(new Set(nativeRecord.sections.map(s=>s.id)).size,base.sections.length);
 {const record=(await f.author.book.storage.read()).book.entries.find(e=>e.id===native.record.id);await new ResearchRecords(f.author.book.storage,{}).remove({workspaceId:f.author.book.workspaceId,recordId:record.id,expectedRevision:recordRevision(record)});}
 // A previously successful request cannot be used to follow a record out of the shared lab book.
 await assert.rejects(f.client.call('read',{recordId:native.record.id}),{code:'COLLABORATION_DENIED'});
 await new ResearchRecords(f.author.book.storage,{}).remove({workspaceId:f.author.book.workspaceId,recordId,expectedRevision:read.revision});
 assert.equal((await f.client.call('create',command)).removed,true);assert.ok(!(await f.client.call('list')).records.some(r=>r.id===recordId));
});

test('creation rejects foreign books, stale templates, invalid values and injected fields; receipts and audits roll back with records',async t=>{
 const f=await setup(t),command=creationCommand(f.options),initial=(await f.client.call('list')).records.length;
 await assert.rejects(f.client.call('creation',{notebookId:f.hidden.id}),{code:'COLLABORATION_DENIED'});
 await assert.rejects(f.client.call('create',{...command,notebookId:f.hidden.id}),{code:'COLLABORATION_DENIED'});
 for(const change of [{share:true},{title:' '},{occurredOn:'2026-02-30'},{values:{}},{values:{...command.values,counter:9007199254740992}},{values:{...command.values,unknown:'x'}},{source:{...command.source,revision:'0'.repeat(64)}}])await assert.rejects(f.client.call('create',{...command,...change}));
 for(const target of ['/live/creations/','/live/activity/']){
  const write=f.author.book.storage.writeMetadata;f.author.book.storage.writeMetadata=async function(file,value){if(file.includes(target))throw Error('Synthetic failure');return write.call(this,file,value);};
  try{await assert.rejects(f.client.call('create',command));}finally{f.author.book.storage.writeMetadata=write;}
  assert.equal((await f.client.call('list')).records.length,initial);
 }
 await f.configure(configuration=>{configuration.sections[0].description='Updated procedure';});
 await assert.rejects(f.client.call('create',command),{code:'RECORD_CHANGED'});
 const fresh=creationCommand(await f.client.call('creation',{notebookId:command.notebookId}));await f.client.call('create',fresh);
 await f.configure(configuration=>{configuration.sections[0].enabled=false;});
 assert.ok(!(await f.client.call('creation',{notebookId:command.notebookId})).choices.some(c=>c.id===f.templateId));
 assert.equal((await f.client.call('create',fresh)).removed,false);
 const {generation,...grant}=f.grant;void generation;
 await f.sa.access.saveLocal(await f.a.identity.public(),{...grant,workspaceId:f.workspaceId,expectedRevision:1,role:'reader'});
 await assert.rejects(f.client.call('create',fresh),{code:'COLLABORATION_DENIED'});await assert.rejects(f.client.call('creation',{notebookId:command.notebookId}),{code:'COLLABORATION_DENIED'});
});

test('encrypted creation outbox survives a lost host response, restart and local response loss without duplicates',async t=>{
 const f=await setup(t);let manager=new LiveConnections(f.member.workspace,f.member.deviceStore);t.after(()=>manager.close());
 const {id:connectionId}=await manager.command('connect',{card:f.card,verifiedFingerprint:f.card.identity.id}),command=creationCommand(f.options),client=await manager.client(connectionId),call=client.call.bind(client);
 client.call=async(...args)=>{await call(...args);throw new AppError('LIVE_UNAVAILABLE');};
 await assert.rejects(manager.command('create-record',{connectionId,command}),{code:'LIVE_UNAVAILABLE'});
 assert.deepEqual((await manager.command('creation-pending',{connectionId})).pending.command,command);
 await assert.rejects(manager.command('creation-acknowledge',{connectionId,id:command.id}),{code:'CONFLICT'});
 await manager.close();manager=new LiveConnections(f.member.workspace,f.member.deviceStore);
 const receipt=await manager.command('create-record',{connectionId,command});assert.ok(receipt.result.record.id);
 await manager.close();manager=new LiveConnections(f.member.workspace,f.member.deviceStore);
 assert.deepEqual((await manager.command('creation-pending',{connectionId})).pending,receipt);
 assert.deepEqual(await manager.command('create-record',{connectionId,command}),receipt);
 await assert.rejects(manager.command('create-record',{connectionId,command:{...command,id:randomUUID()}}),{code:'CONFLICT'});
 assert.equal((await f.client.call('list')).records.filter(r=>r.title===command.title).length,1);
 await manager.command('creation-acknowledge',{connectionId,id:command.id});assert.equal((await manager.command('creation-pending',{connectionId})).pending,null);
 const bad={...command,id:randomUUID(),values:{}};const rejected=await manager.command('create-record',{connectionId,command:bad});assert.equal(rejected.rejected.code,'INVALID');
 await manager.command('creation-acknowledge',{connectionId,id:bad.id});
});


test('shared configuration pages retain exact authorized source pins for late fields and choices',async t=>{
 const f=await setup(t),notebook={id:f.author.book.id,projectId:f.author.project.id},commands=new ConfigurationCommands(f.author.book.storage),owner={workspaceId:f.author.book.workspaceId,projectId:notebook.projectId,notebookId:notebook.id,slot:'configuration'};
 const opened=await commands.open({...owner,saved:true}),changed=await commands.change({...owner,configurationPin:opened.configurationPin,draftId:null,expectedRevision:null,commandId:randomUUID(),operations:Array.from({length:28},(_,i)=>({type:'append',collection:'fields',sectionId:f.templateId,value:{key:'field-'+i,label:'Field '+i,type:'select',unit:'',required:false,choices:Array.from({length:97},(_,j)=>'Choice '+j)}}))});
 await commands.save({...owner,configurationPin:opened.configurationPin,draftId:changed.draft.id,expectedRevision:changed.draft.revision,commandId:randomUUID()});
 const options=await f.client.call('creation',{notebookId:notebook.id,offset:0,limit:1});assert.equal(options.choices.length,1);assert.equal(options.next,1);assert.equal(Object.hasOwn(options.choices[0],'fields'),false);
 const command=creationCommand(options),fields=await f.client.call('creationFields',{notebookId:notebook.id,source:command.source,offset:32,limit:1});assert.equal(fields.fields[0].key,'field-27');assert.equal(fields.total,33);assert.equal(fields.fields[0].choiceCount,97);assert.equal(Object.hasOwn(fields.fields[0],'choices'),false);
 const choices=await f.client.call('creationChoices',{notebookId:notebook.id,source:command.source,fieldKey:'field-27',offset:96,limit:1});assert.deepEqual(choices.items,['Choice 96']);assert.deepEqual(choices.source,command.source);
 await assert.rejects(f.client.call('creationFields',{notebookId:f.hidden.id,source:command.source}),{code:'COLLABORATION_DENIED'});
 await assert.rejects(f.client.call('creationChoices',{notebookId:notebook.id,source:{...command.source,configurationPin:{...command.source.configurationPin,notebookId:randomUUID()}},fieldKey:'field-27'}),{code:'RECORD_CHANGED'});
 const created=await f.client.call('create',{...command,values:{...command.values,'field-27':'Choice 96'}}),read=await f.client.call('read',{recordId:created.record.id});assert.equal(read.record.template.values['field-27'],'Choice 96');assert.equal(read.record.template.fields.length,33);
});
