import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {agentServerFixture,result} from './agent-server-fixture.js';
import {AgentKeyStore} from '../src/security/agent-keys.js';

test('agents log 3D surface figures with exact values, add to them, and never leave half a figure',{timeout:600000},async t=>{
 const f=await agentServerFixture(t),store=new AgentKeyStore(f.device.file+'.agents'),workspaceId=(await result(await f.owner('/api/workspace/read/start',{}))).metadata.id;
 const create=async access=>(await store.create({name:'Agent '+access,workspaceId,scope:{kind:'workspace'},access})).key,key=await create('write'),reader=await create('read');
 const project=await f.createProject('Weather'),book=await f.createBook(project.projectId,'Pond notes'),place={projectId:project.projectId,labBookId:book.labBookId};
 const call=async(name,data,status=200,as=key)=>result(await f.agent('/api/v1/agent/'+name,{key:as,data:{...place,...data}}),status);
 const description=await result(await f.agent('/api/v1/openapi.json'));assert.ok(description.paths['/api/v1/agent/records/surfaces']);assert.ok(description.paths['/api/v1/agent/records/surfaces/get']);
 const record=await call('records/create',{record:{type:'note',title:'Warmth of the pond'}}),recordId=record.id;
 assert.deepEqual((await call('records/get',{recordId})).figures,[]);
 const axes={x:{label:'Distance',unit:'m',values:[0,2.5,10]},y:{label:'Depth',unit:'m',values:[0,1]},z:{label:'Warmth',unit:'°C'}};
 const morning={name:'Morning',basis:'measured',...axes,heights:[[14.1,11,1/3],[15,null,-0.25]]};

 // Refusals name the field and the reason, and nothing is saved.
 const base={recordId,expectedRevision:record.revision};
 assert.equal((await call('records/surfaces',{...base,surfaces:[morning]},422)).details[0].field,'input.title');
 assert.equal((await call('records/surfaces',{...base,title:'Pond',surfaces:[{...morning,heights:[[1,2,'3'],[1,2,3]]}]},422)).details[0].field,'input.surfaces[0].heights[0][2]');
 const uneven=await call('records/surfaces',{...base,title:'Pond',surfaces:[morning,{...morning,heights:[[1,2],[1,2]]}]},422);assert.equal(uneven.details[0].field,'input.surfaces[1]');assert.match(uneven.details[0].reason,/Morning/);
 assert.equal((await call('records/surfaces',{...base,title:'Pond',surfaces:[{...morning,x:{...axes.x,measured:[3]}}]},422)).details[0].field,'input.surfaces[0].x.measured');
 assert.equal((await call('records/surfaces',{...base,title:'Pond',surfaces:[morning]},403,reader)).code,'AGENT_KEY_SCOPE');
 assert.equal((await call('records/get',{recordId})).revision,record.revision);

 // A new figure: exact values, an open place that stays open.
 const made=await call('records/surfaces',{...base,title:'Pond',description:'Warmest at the surface.',surfaces:[morning]});
 assert.notEqual(made.revision,record.revision);assert.deepEqual(made.surfaces.map(({name,columns,rows})=>({name,columns,rows})),[{name:'Morning',columns:3,rows:2}]);
 const first=await call('records/surfaces/get',{recordId,figureId:made.figureId,surfaceId:made.surfaces[0].id},200,reader);
 assert.equal(first.title,'Pond');assert.deepEqual(first.surface.heights,morning.heights);assert.deepEqual(first.surface.x.values,axes.x.values);assert.equal(first.surface.basis,'measured');
 assert.equal((await call('records/surfaces',{...base,title:'Pond',surfaces:[morning]},409)).code,'RECORD_CHANGED');

 // More surfaces, one with colour, readings and measured places, then shown together.
 const evening={id:randomUUID(),name:'Evening',basis:'calculated',form:'sheet',x:{...axes.x,measured:[0,10],ticks:null},y:{...axes.y,measured:null,ticks:[{at:0,text:'Top'}],period:null},z:{...axes.z,min:0,max:20,scale:'linear'},heights:[[16,12,8],[17,13,9]],
  color:{label:'Oxygen',unit:'mg/L',min:null,max:null,cyclic:false,values:[[9,8,7],[6,null,4]]},points:[{x:1,y:.5,z:14,text:'By hand'}],between:'Straight lines.'};
 const both=await call('records/surfaces',{recordId,expectedRevision:made.revision,figureId:made.figureId,surfaces:[evening],view:{arrangement:'overlay',opacity:.7}});
 assert.deepEqual(both.surfaces.map(item=>item.name),['Morning','Evening']);
 assert.deepEqual((await call('records/surfaces/get',{recordId,figureId:made.figureId,surfaceId:evening.id})).surface,evening);
 const listed=await call('records/get',{recordId});assert.deepEqual(listed.figures,[{figureId:made.figureId,title:'Pond',kind:'surface',surfaces:both.surfaces}]);
 const opened=await result(await f.agent('/api/v1/agent/app/projects/'+place.projectId+'/lab-books/'+place.labBookId+'/workspace/read/start',{key,data:{}})),bookId=opened.metadata.id;
 const app=(path,data)=>f.owner('/api/projects/'+place.projectId+'/lab-books/'+place.labBookId+'/'+path,data),header=async()=>(await result(await app('research/materials/retained-figure',{workspaceId:bookId,recordId,figureId:made.figureId,operation:'header'}))).header;
 assert.deepEqual((await header()).view.shown,both.surfaces.map(item=>item.id));assert.equal((await header()).view.arrangement,'overlay');

 // A surface is replaced whole; the rest and the texts stay.
 const replaced=await call('records/surfaces',{recordId,expectedRevision:both.revision,figureId:made.figureId,surfaces:[{...morning,id:evening.id,name:'Night',heights:[[9,8,7],[6,5,4]]}]});
 const night=(await call('records/surfaces/get',{recordId,figureId:made.figureId,surfaceId:evening.id})).surface;assert.equal(night.color,null);assert.deepEqual(night.points,[]);assert.deepEqual(night.heights,[[9,8,7],[6,5,4]]);
 assert.equal((await header()).description,'Warmest at the surface.');assert.deepEqual((await call('records/surfaces/get',{recordId,figureId:made.figureId,surfaceId:made.surfaces[0].id})).surface,first.surface);
 const renamed=await call('records/surfaces',{recordId,expectedRevision:replaced.revision,figureId:made.figureId,title:'Pond by day and night'});assert.equal((await header()).title,'Pond by day and night');

 // No draft is left behind, and the figure can be placed in the text and the owner sees who did it.
 const drafts=await result(await app('research/drafts/list',{workspaceId:bookId}));assert.deepEqual(drafts.drafts??drafts.items,[]);
 assert.equal((await call('records/surfaces',{recordId,expectedRevision:renamed.revision,figureId:randomUUID(),surfaces:[morning]},404)).code,'NOT_FOUND');
 const activity=(await result(await f.owner('/api/security/agent-keys/activity',{}))).activity.filter(entry=>entry.operation==='records/surfaces');assert.equal(activity.length,4);assert.equal(activity[0].recordId,recordId);
});
