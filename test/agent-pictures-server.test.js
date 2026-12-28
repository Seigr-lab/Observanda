import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {agentServerFixture,result} from './agent-server-fixture.js';
import {AgentKeyStore} from '../src/security/agent-keys.js';

const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="12" fill="teal"/></svg>');

test('agents add pictures from a folder on this computer to a record, private unless asked, within their key',{timeout:600000},async t=>{
 const f=await agentServerFixture(t,'observanda-agent-pictures-'),store=new AgentKeyStore(f.device.file+'.agents');
 const workspaceId=(await result(await f.owner('/api/workspace/read/start',{}))).metadata.id;
 const create=async(scope,access='write')=>(await store.create({name:'Agent '+randomUUID().slice(0,8),workspaceId,scope,access})).key;
 const project=await f.createProject('Apiary notes'),book=await f.createBook(project.projectId,'Spring inspections'),other=await f.createBook(project.projectId,'Honey harvest');
 const place={projectId:project.projectId,labBookId:book.labBookId},prefix='/api/projects/'+project.projectId+'/lab-books/'+book.labBookId;
 const key=await create({kind:'workspace'}),readOnly=await create({kind:'workspace'},'read'),elsewhere=await create({kind:'lab-book',projectId:project.projectId,labBookId:other.labBookId});
 // The pictures live in a folder outside the workspace.
 const source=path.join(f.directory,'field-photos');await mkdir(path.join(source,'2024'),{recursive:true});
 await writeFile(path.join(source,'2024','hive-3.svg'),svg);await writeFile(path.join(source,'frame.svg'),svg);await writeFile(path.join(source,'notes.txt'),'Calm colony.\n');await writeFile(path.join(f.directory,'outside.svg'),svg);
 const record=await result(await f.agent('/api/v1/agent/records/create',{key,data:{...place,record:{type:'observation',title:'Hive 3 inspection'}}}));
 const first=await result(await f.agent('/api/v1/agent/records/get',{key,data:{...place,recordId:record.id}}));
 const picture=(data,options={})=>f.agent('/api/v1/agent/records/pictures',{key,...options,data:{...place,recordId:record.id,...data}});
 // A picture that takes long to prepare is continued with its mediaId until it is completed.
 const added=async data=>{
  let reply=await result(await picture(data));
  for(let i=0;reply.state==='preparing'&&i<20;i++){const {source:_,path:__,...rest}=data;reply=await result(await picture({...rest,mediaId:reply.mediaId}));}
  assert.equal(reply.state,'completed');return reply;
 };
 // The published description documents the operation with an example body.
 const description=await result(await f.agent('/api/v1/openapi.json')),published=description.paths['/api/v1/agent/records/pictures'].post;
 assert.equal(published.requestBody.content['application/json'].example.path,'2024/hive-3.jpg');assert.match(published.description,/Needs a key with read and write access/);
 // Write access and scope come first.
 assert.equal((await result(await picture({expectedRevision:first.revision,source,path:'frame.svg'},{key:readOnly}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await picture({expectedRevision:first.revision,source,path:'frame.svg'},{key:elsewhere}),403)).code,'AGENT_KEY_SCOPE');
 // Only a picture inside the chosen folder, outside the workspace, from the record's current revision.
 for(const name of ['../outside.svg','notes.txt','/frame.svg','2024\\hive-3.svg'])assert.equal((await result(await picture({expectedRevision:first.revision,source,path:name}),422)).code,'INVALID',name);
 assert.equal((await result(await picture({expectedRevision:first.revision,path:'frame.svg'}),422)).code,'INVALID');
 assert.equal((await result(await picture({expectedRevision:first.revision,source,path:'frame.svg',mediaId:randomUUID()}),422)).code,'INVALID');
 // The lab book's own folder is inside the workspace: refused before any file is read.
 const bookFolder=(await result(await f.owner(prefix+'/storage/details',{}))).path;
 assert.equal((await result(await picture({expectedRevision:first.revision,source:bookFolder,path:'inside.svg'}),422)).code,'INTAKE_INVALID');
 assert.equal((await result(await picture({expectedRevision:'0'.repeat(64),source,path:'frame.svg'}),409)).code,'RECORD_CHANGED');
 // Nothing was added by a refused request.
 const bookWorkspace=(await result(await f.owner(prefix+'/workspace/read/start',{}))).metadata.id;
 const attachments=async()=>(await result(await f.owner(prefix+'/workspace/read/selection',{workspaceId:bookWorkspace,ids:[record.id]}))).book.entries.find(entry=>entry.id===record.id).attachments;
 assert.deepEqual(await attachments(),[]);
 // A picture with its caption and alternative text stays private by default.
 const hive=await added({expectedRevision:first.revision,source,path:'2024/hive-3.svg',caption:'Hive 3 after the spring inspection',alternativeText:'A teal circle standing for the hive'});
 assert.equal(hive.id,record.id);assert.equal(hive.title,'Hive 3 inspection');assert.match(hive.mediaId,/^[a-f0-9-]{36}$/);assert.notEqual(hive.revision,first.revision);
 assert.deepEqual(await attachments(),[{id:hive.mediaId,kind:'image',caption:'Hive 3 after the spring inspection',alt:'A teal circle standing for the hive',transcript:'',share:false,sharePdf:false}]);
 assert.equal((await result(await f.agent('/api/v1/agent/records/get',{key,data:{...place,recordId:record.id}}))).revision,hive.revision);
 // The earlier revision is stale now.
 assert.equal((await result(await picture({expectedRevision:first.revision,source,path:'frame.svg'}),409)).code,'RECORD_CHANGED');
 // Websites may show a picture only when the agent asks for it; PDFs only when asked too.
 const frame=await added({expectedRevision:hive.revision,source,path:'frame.svg',website:true});
 const saved=await attachments();assert.deepEqual(saved.map(item=>item.id),[hive.mediaId,frame.mediaId]);
 assert.deepEqual(saved[1],{id:frame.mediaId,kind:'image',caption:'',alt:'',transcript:'',share:true,sharePdf:false});
 // records/get lists the record's pictures with their texts and sharing, never file paths.
 const listed=(await result(await f.agent('/api/v1/agent/records/get',{key,data:{...place,recordId:record.id}}))).attachments;
 assert.deepEqual(listed,[{mediaId:hive.mediaId,kind:'image',caption:'Hive 3 after the spring inspection',alternativeText:'A teal circle standing for the hive',website:false,pdf:false},{mediaId:frame.mediaId,kind:'image',caption:'',alternativeText:'',website:true,pdf:false}]);
 // Continuing a completed picture again changes nothing and keeps its place.
 const again=await result(await picture({expectedRevision:frame.revision,mediaId:frame.mediaId,website:true}));
 assert.equal(again.state,'completed');assert.deepEqual((await attachments()).map(item=>item.id),[hive.mediaId,frame.mediaId]);
 // The owner sees the change under the key's name.
 const changes=(await result(await f.owner('/api/security/agent-keys/activity',{}))).activity;
 assert.deepEqual([changes[0].operation,changes[0].title,changes[0].recordId],['files/attach','Hive 3 inspection',record.id]);
 // A wrong or outdated picture is taken off the record, as Remove media does in the app.
 const remove=(data,options={})=>f.agent('/api/v1/agent/records/pictures/remove',{key,...options,data:{...place,recordId:record.id,...data}});
 const removal=description.paths['/api/v1/agent/records/pictures/remove'].post;
 assert.match(removal.description,/MEDIA_IN_USE/);assert.equal(removal.requestBody.content['application/json'].example.mediaId,'{mediaId}');
 assert.equal((await result(await remove({expectedRevision:frame.revision,mediaId:frame.mediaId},{key:readOnly}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await remove({expectedRevision:frame.revision,mediaId:frame.mediaId},{key:elsewhere}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await remove({expectedRevision:hive.revision,mediaId:frame.mediaId}),409)).code,'RECORD_CHANGED');
 assert.equal((await result(await remove({expectedRevision:frame.revision,mediaId:randomUUID()}),404)).code,'NOT_FOUND');
 const removed=await result(await remove({expectedRevision:frame.revision,mediaId:frame.mediaId}));
 assert.deepEqual([removed.id,removed.title,removed.mediaId],[record.id,'Hive 3 inspection',frame.mediaId]);assert.notEqual(removed.revision,frame.revision);
 assert.deepEqual((await attachments()).map(item=>item.id),[hive.mediaId]);
 const read=await result(await f.agent('/api/v1/agent/records/get',{key,data:{...place,recordId:record.id}}));
 assert.equal(read.revision,removed.revision);assert.deepEqual(read.attachments.map(item=>item.mediaId),[hive.mediaId]);
 // The owner sees the removal under the key's name.
 const after=(await result(await f.owner('/api/security/agent-keys/activity',{}))).activity;
 assert.deepEqual([after[0].operation,after[0].title,after[0].recordId],['records/pictures/remove','Hive 3 inspection',record.id]);
 // A picture placed in the text stays until its line is taken out of the text.
 const placed=await result(await f.agent('/api/v1/agent/records/update',{key,data:{...place,recordId:record.id,expectedRevision:removed.revision,changes:{text:'Calm colony.\n\n![A teal circle standing for the hive](figure:'+hive.mediaId+')'}}}));
 assert.equal((await result(await remove({expectedRevision:placed.revision,mediaId:hive.mediaId}),422)).code,'MEDIA_IN_USE');
 assert.deepEqual((await attachments()).map(item=>item.id),[hive.mediaId]);
 const unplaced=await result(await f.agent('/api/v1/agent/records/update',{key,data:{...place,recordId:record.id,expectedRevision:placed.revision,changes:{text:'Calm colony.'}}}));
 await result(await remove({expectedRevision:unplaced.revision,mediaId:hive.mediaId}));
 assert.deepEqual(await attachments(),[]);
});
