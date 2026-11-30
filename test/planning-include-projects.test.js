import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {workDirectory} from '../scripts/work-directory.js';
import {labBookWorkspace} from './lab-book-fixture.js';
import {ProjectApplication,projectRequest} from '../src/project-application.js';
import {ProjectModuleCommands} from '../src/project-module-commands.js';
import {defaultPanelConfig} from '../src/web/dashboard-model.js';
import {planningProjects} from '../src/web/modules/planning-projects.js';
import {scopePath} from '../src/web/modules/scope.js';

const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const task=(title,dueOn)=>({projectId:null,title,description:'',status:'todo',priority:'normal',dueOn,assignees:[],checklist:[],dependencies:[],links:[]});
// Each store's items are saved with that store's own module commands, as its own planning page saves them.
async function commands(storage){
 const workspaceId=(await storage.outline()).metadata.id,owner=new ProjectModuleCommands(storage,workspaceId);await owner.initialize();
 return (action,payload)=>owner.execute({workspaceId,commandId:randomUUID(),action,payload});
}

test('Include projects reads the items of every project that can be opened and names the locked ones',{timeout:240000},async t=>{
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'observanda-planning-projects-'));let f,app;
 t.after(async()=>{try{await app?.close();await f?.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 f=await labBookWorkspace(directory,{projectTitle:'Studio project',records:()=>[]});
 const password='Locked project password 123!',locked=await f.addProject('Locked project',{password,tools:['planning']});
 const save=async(storage,type,data)=>(await commands(storage))(type+'.save',{id:randomUUID(),expectedRevision:null,data});
 await save(f.workspace,'task',task('Workspace task','2026-10-10'));
 await save(f.project.storage,'task',task('Project task','2026-10-12'));
 const calendarId=randomUUID();await (await commands(f.project.storage))('calendar.save',{id:calendarId,expectedRevision:null,data:{projectId:null,name:'Studio',color:'#3958ba',archived:false}});
 await save(f.project.storage,'event',{calendarId,title:'Project session',startsAt:'2026-10-14',endsAt:'2026-10-15',allDay:true,timeZone:'UTC',location:'',notes:'',status:'confirmed'});
 await save(locked.storage,'task',task('Locked task','2026-10-16'));
 app=new ProjectApplication(f.workspace,{deviceStore:f.deviceStore});const client={};
 await app.unlock(client,f.project.id,{});
 await app.run(client,projectRequest('/api/projects/'+f.project.id+'/lab-books/'+f.book.id+'/access/unlock','POST'),{password:''});
 const projectNamespace=(await f.project.storage.outline()).metadata.id,options={scopeMode:'all',includeWorkspace:false,notebookMode:'all'};
 const modules=projectRequest('/api/projects/dashboard-collection/modules','POST'),calendar=projectRequest('/api/projects/dashboard-collection/calendar','POST');
 const base={workspaceId:f.metadata.id,area:'planning',type:'task',config:defaultPanelConfig(),options,mode:'page',key:null,cursor:null,limit:25,offset:0,keys:null};
 const tasks=await app.run(client,modules,{...base,partial:true});
 assert.deepEqual(tasks.items.map(item=>item.title),['Project task'],'The workspace keeps its own items on its own list');
 assert.equal(tasks.items[0].data.owner,'Studio project');
 assert.deepEqual([tasks.items[0].action.name,tasks.items[0].action.data.workspaceId,tasks.items[0].action.data.projectId],['module-open-owned',projectNamespace,f.project.id]);
 // The code is the one the project's access reports: locked, or a password this device has not been given.
 const lockedCodes=['ACCESS_LOCKED','DEVICE_UNKNOWN'];
 assert.deepEqual(tasks.unavailable.map(owner=>[owner.projectId,owner.projectTitle]),[[locked.id,'Locked project']]);assert.ok(lockedCodes.includes(tasks.unavailable[0].code));assert.equal(tasks.unavailableTotal,1);
 // Dashboard cards keep asking for the locked project to be unlocked; only Include projects lists it.
 await assert.rejects(app.run(client,modules,base),error=>lockedCodes.includes(error.code)&&error.projectId===locked.id);
 await assert.rejects(app.run(client,modules,{...base,partial:'yes'}),{code:'INVALID'});
 const schedule=await app.run(client,calendar,{workspaceId:f.metadata.id,config:defaultPanelConfig(),options,from:'2026-10-01',to:'2026-11-01',timeZone:'UTC',mode:'agenda',limit:25,key:null,cursor:null,offset:0,search:'',partial:true});
 assert.ok(schedule.events.some(event=>event.title==='Project session'&&event.owner.projectId===f.project.id&&event.owner.projectTitle==='Studio project'));
 assert.ok(schedule.events.some(event=>event.title==='Project task'));assert.ok(!schedule.events.some(event=>['Workspace task','Locked task'].includes(event.title)));
 assert.deepEqual(schedule.unavailable.map(owner=>owner.projectId),[locked.id]);
 await app.unlock(client,locked.id,{password});
 const opened=await app.run(client,modules,{...base,partial:true});
 assert.deepEqual(opened.items.map(item=>item.title).sort(),['Locked task','Project task']);assert.deepEqual(opened.unavailable,[]);
 await assert.rejects(app.run(client,modules,{...base,partial:true,cursor:tasks.cursor}),{code:'RECORD_QUERY_CURSOR'},'A page turn after unlocking starts the list again');
});

test('the planning page shows Include projects at the workspace and pages project items that open in their project',async()=>{
 const workspaceId=randomUUID(),projectId=randomUUID(),namespace=randomUUID(),ids=[randomUUID(),randomUUID()],calls=[];let draws=0;
 const owner={workspaceId:namespace,projectId,labBookId:null,projectTitle:'Studio <project>',notebookTitle:''};
 const item=(id,title)=>({key:namespace+'/'+id,title,owner,data:{owner:owner.projectTitle,status:'todo',dueOn:'2026-10-12'},action:{name:'module-open-owned',data:{moduleId:'planning',modulePath:scopePath(null,'task/'+id),workspaceId:namespace,projectId,labBookId:''}}});
 const pages={first:{workspaceId,collection:true,items:[item(ids[0],'Project task')],total:2,offset:0,cursor:'first',nextCursor:'second',previousCursor:null,unavailable:[{workspaceId:randomUUID(),projectId:randomUUID(),labBookId:null,projectTitle:'Locked project',code:'ACCESS_LOCKED'}],unavailableTotal:3},
  second:{workspaceId,collection:true,items:[item(ids[1],'Second task')],total:2,offset:1,cursor:'second',nextCursor:null,previousCursor:'first',unavailable:[],unavailableTotal:0}};
 const state={book:{id:workspaceId,title:'Workspace',projects:[]},storage:{contextId:'session'},projectOwner:null};
 const api=async(route,command)=>{calls.push([route,command]);return command.cursor==='second'?pages.second:pages.first;};
 const projects=planningProjects({state,api,esc,render:()=>{draws++;}}),settle=()=>new Promise(resolve=>setTimeout(resolve,0));
 assert.match(projects.control(),/data-planning-projects/);assert.match(projects.control(),/Include projects/);
 assert.equal(projects.section('task',{search:'',status:''}),'','Nothing is read until Include projects is chosen');
 assert.equal(projects.input({hasAttribute:name=>name==='data-planning-projects',checked:true}),true);
 assert.match(projects.section('task',{search:'',status:''}),/Loading items from projects/);await settle();
 const [route,command]=calls[0];assert.equal(route,'/api/projects/dashboard-collection/modules');
 assert.deepEqual([command.partial,command.options.scopeMode,command.options.includeWorkspace,command.type,command.limit,command.mode],[true,'all',false,'task',25,'page']);
 const html=projects.section('task',{search:'',status:''});assert.ok(draws>0);
 assert.match(html,/Studio &lt;project&gt;/);assert.doesNotMatch(html,/<project>/);
 assert.match(html,new RegExp('data-action="module-open-owned" data-workspace-id="'+namespace+'" data-project-id="'+projectId+'" data-lab-book-id="" data-module-id="planning" data-module-path="scope/workspace/task/'+ids[0]+'"'));
 assert.match(html,/Not included until unlocked: Locked project, and 2 more/);assert.match(html,/1–1 of 2 from projects/);
 assert.equal(projects.action('planning-projects-next'),true);projects.section('task',{search:'',status:''});await settle();
 assert.equal(calls.at(-1)[1].cursor,'second');assert.match(projects.section('task',{search:'',status:''}),/Second task/);
 projects.section('booking',{search:'',status:''});await settle();assert.deepEqual([calls.at(-1)[1].type,calls.at(-1)[1].cursor],['booking',null],'Another list starts at its first page');
 projects.section('schedule',{from:'2026-10-01',to:'2026-11-01',timeZone:'UTC'});await settle();
 assert.equal(calls.at(-1)[0],'/api/projects/dashboard-collection/calendar');assert.deepEqual([calls.at(-1)[1].partial,calls.at(-1)[1].from,calls.at(-1)[1].mode],[true,'2026-10-01','agenda']);
 state.projectOwner={projectId};assert.equal(projects.control(),'','A project page shows its own items only');assert.equal(projects.section('task',{search:'',status:''}),'');
});
