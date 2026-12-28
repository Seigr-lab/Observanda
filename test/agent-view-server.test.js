import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {agentServerFixture,result} from './agent-server-fixture.js';
import {AgentKeyStore} from '../src/security/agent-keys.js';
import {installViewCapture} from '../src/view-capture-service.js';
import {viewCaptureBridge} from '../src/view-capture-bridge.js';
import {AppError} from '../src/errors.js';

// The smallest valid PNG: one pixel.
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
async function keys(f){
 const store=new AgentKeyStore(f.device.file+'.agents'),workspaceId=(await result(await f.owner('/api/workspace/read/start',{}))).metadata.id;
 return {workspaceId,create:async(scope,access='write')=>(await store.create({name:'Agent '+randomUUID().slice(0,8),workspaceId,scope,access})).key};
}

test('agents see pages through the desktop app, only within their key\'s scope, and a capture window only reads',{timeout:600000},async t=>{
 const f=await agentServerFixture(t,'observanda-agent-view-'),{create}=await keys(f);
 const project=await f.createProject('Bench work'),book=await f.createBook(project.projectId,'Coil log'),other=await f.createBook(project.projectId,'Other log');
 const workspaceKey=await create({kind:'workspace'}),bookKey=await create({kind:'lab-book',projectId:project.projectId,labBookId:book.labBookId},'read');
 const place={projectId:project.projectId,labBookId:book.labBookId};
 const record=await result(await f.agent('/api/v1/agent/records/create',{key:workspaceKey,data:{...place,record:{type:'experiment',title:'Coil test',text:'Wound **40** turns.'}}}));
 const view=(key,data)=>f.agent('/api/v1/agent/view',{key,data});
 const recordTarget={kind:'record',...place,recordId:record.id};
 // Agents find the operation, and that it answers with a picture.
 const description=await result(await f.agent('/api/v1/openapi.json'));
 const operation=description.paths['/api/v1/agent/view'].post;
 assert.ok(operation.responses[200].content['image/png']);assert.deepEqual(operation.requestBody.content['application/json'].schema.properties.target.properties.kind.enum,['record','screen','website-page','pdf']);
 // Without the desktop app (here the service runs alone) the answer is a clear refusal, never a wait.
 assert.equal((await result(await view(workspaceKey,{target:recordTarget}),422)).code,'VIEW_DESKTOP');
 // Each kind of target takes exactly its own fields, and sizes stay within bounds.
 for(const data of [{},{target:{kind:'record',...place}},{target:{...recordTarget,websiteId:randomUUID()}},{target:{kind:'map'}},{target:recordTarget,width:100},{target:recordTarget,height:99999},{target:recordTarget,colorScheme:'sepia'},{target:{kind:'pdf',documentId:randomUUID(),revision:'x'}},{target:{kind:'website-page',websiteId:randomUUID(),path:'notes.txt'}},
  // A screen takes exactly the ids it needs, and only sections without secrets; clip is for records and screens.
  {target:{kind:'screen'}},{target:{kind:'screen',screen:'project'}},{target:{kind:'screen',screen:'tools',projectId:project.projectId}},{target:{kind:'screen',screen:'lab-book',projectId:project.projectId}},{target:{kind:'screen',screen:'preferences',section:'agents'}},{target:{kind:'screen',screen:'preferences'}},{target:{kind:'screen',screen:'storage'}},{target:{kind:'website-page',websiteId:randomUUID(),path:'index.html'},clip:'main'},{target:recordTarget,clip:'frame'}])
  assert.equal((await result(await view(workspaceKey,data),422)).code,'INVALID',JSON.stringify(data));
 // A key sees only what it reaches: its own lab book, and websites and PDFs with workspace keys.
 assert.equal((await result(await view(bookKey,{target:{...recordTarget,labBookId:other.labBookId}}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await view(bookKey,{target:{kind:'website-page',websiteId:randomUUID(),path:'index.html'}}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await view(bookKey,{target:{kind:'pdf',documentId:randomUUID(),revision:'a'.repeat(64)}}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await view(bookKey,{target:{...recordTarget,recordId:randomUUID()}}),404)).code,'NOT_FOUND');
 // App screens show the whole workspace: only a workspace key sees them.
 assert.equal((await result(await view(bookKey,{target:{kind:'screen',screen:'lab-book',...place}}),403)).code,'AGENT_KEY_SCOPE');
 assert.equal((await result(await view(bookKey,{target:{kind:'screen',screen:'tools'},clip:'main'}),403)).code,'AGENT_KEY_SCOPE');

 // A stand-in for the desktop app: it opens the launch as the capture window does and tries what a page could ask.
 const requests=[];let probe=async()=>{};
 const uninstall=installViewCapture(async input=>{requests.push(input);await probe(input);return PNG;});t.after(uninstall);
 const claim=async token=>{const response=await fetch(f.app.origin+'/api/session',{method:'POST',headers:{Origin:f.app.origin,'Content-Type':'application/json'},body:JSON.stringify({token})});return {status:response.status,session:response.headers.get('x-observanda-session')?.split(';')[0]??null};};
 const as=(session,route,data)=>fetch(f.app.origin+route,{method:data===undefined?'GET':'POST',headers:{'X-Observanda-Session':session,'X-Observanda-Workspace':f.contextId,...(data===undefined?{}:{Origin:f.app.origin,'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 let captureSession=null;
 probe=async input=>{
  const opened=await claim(input.launch);assert.equal(opened.status,200);captureSession=opened.session;
  // The launch is one-use and its session is not the owner's.
  assert.equal((await claim(input.launch)).status,401);assert.notEqual(captureSession,f.session);
  const bookPrefix='/api/projects/'+project.projectId+'/lab-books/'+book.labBookId,start=await result(await as(captureSession,bookPrefix+'/workspace/read/start',{}));
  // The page's own reads work: the app's start-up and the key's lab book.
  await result(await as(captureSession,'/api/access/status'));
  await result(await as(captureSession,bookPrefix+'/workspace/read/selection',{workspaceId:start.metadata.id,ids:[record.id]}));
  // Nothing else: another lab book, any change, downloads, locking, the owner's preferences.
  assert.equal((await result(await as(captureSession,'/api/projects/'+project.projectId+'/lab-books/'+other.labBookId+'/workspace/read/start',{}),403)).code,'AGENT_KEY_SCOPE');
  assert.equal((await result(await as(captureSession,bookPrefix+'/research/records/save',{workspaceId:start.metadata.id,changes:[],receipt:true}),403)).code,'AGENT_KEY_SCOPE');
  for(const [route,data] of [['/api/session/download',{url:'/api/storage'}],['/api/access/lock',{}],['/api/language',{language:'en'}],['/api/preferences',undefined],['/api/website-files/list',{limit:5}]])
   assert.equal((await result(await as(captureSession,route,data),403)).code,'AGENT_KEY_SCOPE',route);
  // Meanwhile agents keep working through the owner's own session.
  const current=await result(await f.agent('/api/v1/agent/records/get',{key:workspaceKey,data:{...place,recordId:record.id}}));
  await result(await f.agent('/api/v1/agent/records/update',{key:workspaceKey,data:{...place,recordId:record.id,expectedRevision:current.revision,changes:{status:'completed'}}}));
 };
 const response=await view(bookKey,{target:recordTarget,width:1280});
 assert.equal(response.status,200,await response.clone().text());assert.equal(response.headers.get('content-type'),'image/png');
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),PNG);
 const asked=requests.at(-1);
 assert.deepEqual({...asked,launch:undefined},{version:1,width:1280,height:900,fullPage:false,kind:'record',launch:undefined,route:'#/owners/'+project.projectId+'/books/'+book.labBookId+'/records/'+record.id+'/read',clip:'main'});
 assert.match(asked.launch,/^[a-f0-9]{64}$/);
 // The capture session ends with the picture, and its launch cannot open another.
 assert.equal((await result(await as(captureSession,'/api/access/status'),401)).code,'AUTH');
 assert.equal((await claim(asked.launch)).status,401);
 // A workspace key's picture of a record shows the whole window.
 probe=async()=>{};
 assert.equal((await view(workspaceKey,{target:recordTarget})).status,200);assert.equal(requests.at(-1).clip,'window');assert.equal(requests.at(-1).width,1440);
 // Any key may narrow a picture to the page's main area; a narrower key never widens it.
 assert.equal((await view(workspaceKey,{target:recordTarget,clip:'main'})).status,200);assert.equal(requests.at(-1).clip,'main');
 assert.equal((await view(bookKey,{target:recordTarget,clip:'window'})).status,200);assert.equal(requests.at(-1).clip,'main');
 // A screen opens at the app's own address for it.
 const screen=async(target,clip)=>{const response=await view(workspaceKey,{target:{kind:'screen',...target},...(clip?{clip}:{})});assert.equal(response.status,200,await response.clone().text());const {launch,...asked}=requests.at(-1);assert.match(launch,/^[a-f0-9]{64}$/);return asked;};
 assert.deepEqual(await screen({screen:'lab-book',...place}),{version:1,width:1440,height:900,fullPage:false,kind:'screen',route:'#/owners/'+project.projectId+'/books/'+book.labBookId+'/notebooks/'+book.labBookId,clip:'window'});
 assert.equal((await screen({screen:'project',projectId:project.projectId},'main')).route,'#/owners/'+project.projectId+'/projects/'+project.projectId);assert.equal(requests.at(-1).clip,'main');
 for(const [target,route] of [[{screen:'dashboard'},'#/workspace'],[{screen:'all-records'},'#/records'],[{screen:'projects'},'#/projects'],[{screen:'tools'},'#/tools'],[{screen:'publishing'},'#/publishing'],[{screen:'pdf-editor'},'#/modules/pdf-editor'],[{screen:'inventory'},'#/modules/resources/scope/workspace/resource'],[{screen:'sample-analysis'},'#/laboratory/samples'],[{screen:'calendar'},'#/modules/planning/scope/workspace/agenda'],[{screen:'preferences',section:'interface'},'#/preferences/interface'],[{screen:'preferences',section:'templates'},'#/preferences/templates']])
  assert.equal((await screen(target)).route,route);
 // A lab book or project that is not there is not found, and nothing is drawn.
 const drawn=requests.length;
 assert.equal((await result(await view(workspaceKey,{target:{kind:'screen',screen:'lab-book',projectId:project.projectId,labBookId:randomUUID()}}),404)).code,'NOT_FOUND');
 assert.equal((await result(await view(workspaceKey,{target:{kind:'screen',screen:'website-editor',websiteId:randomUUID()}}),404)).code,'NOT_FOUND');
 assert.equal(requests.length,drawn);

 // A website page is drawn from the editor's preview (draft) or the published files of its current revision.
 const app=(command,data)=>f.agent('/api/v1/agent/app/'+command,{key:workspaceKey,data});
 const site=(await result(await app('website-files/create',{name:'Bench site',html:'<!doctype html><html lang="en"><head><title>Bench</title></head><body><main><h1>Bench</h1></main></body></html>'}))).site;
 const draft=(await result(await app('website-files/page/create',{siteId:site.id,expectedRevision:site.revision,path:'notes.html',title:'Notes',language:'en',inclusion:'private'}))).site;
 // Preview files share the app's address and are never handed out to be run as a script or worker.
 const previewFile=destination=>fetch(f.app.origin+'/api/website-files/preview/'+site.id+'/'+draft.revision+'/index.html',{headers:{'X-Observanda-Session':f.session,'X-Observanda-Workspace':f.contextId,'Sec-Fetch-Dest':destination}});
 assert.equal((await previewFile('iframe')).status,200);
 for(const destination of ['script','worker','serviceworker'])assert.equal((await result(await previewFile(destination),422)).code,'INVALID',destination);
 probe=async input=>{
  const opened=await claim(input.launch);captureSession=opened.session;
  const page=await as(captureSession,input.path);assert.equal(page.status,200);assert.match(await page.text(),/<h1>Bench<\/h1>|Notes/);
  // The website editor lists a page's recovery copies as it opens: a read; saving one is a change.
  assert.deepEqual((await result(await as(captureSession,'/api/website-files/recovery/page',{siteId:site.id,path:'index.html',limit:8}))).items,[]);
  assert.equal((await result(await as(captureSession,'/api/website-files/recovery/discard',{siteId:site.id,path:'index.html',id:randomUUID(),revision:'a'.repeat(64)}),403)).code,'AGENT_KEY_SCOPE');
  assert.equal((await result(await as(captureSession,'/api/website-files/save',{siteId:site.id,expectedRevision:draft.revision,path:'index.html',html:'<!doctype html><html><head><title>X</title></head><body></body></html>',css:''}),403)).code,'AGENT_KEY_SCOPE');
 };
 assert.equal((await view(workspaceKey,{target:{kind:'website-page',websiteId:site.id,path:'index.html'},fullPage:true})).status,200);
 assert.equal(requests.at(-1).path,'/api/website-files/preview/'+site.id+'/'+draft.revision+'/index.html');assert.equal(requests.at(-1).fullPage,true);
 assert.equal((await view(workspaceKey,{target:{kind:'website-page',websiteId:site.id,path:'index.html',edition:'published'}})).status,200);
 assert.equal(requests.at(-1).path,'/api/website-files/edition/'+site.id+'/'+draft.revision+'/index.html');
 probe=async()=>{};
 assert.equal((await screen({screen:'website-editor',websiteId:site.id})).route,'#/websites/'+site.id+'/editor');
 probe=async()=>{};
 // A page that is not part of the published site, or no page at all, is not found.
 assert.equal((await result(await view(workspaceKey,{target:{kind:'website-page',websiteId:site.id,path:'notes.html',edition:'published'}}),404)).code,'NOT_FOUND');
 assert.equal((await result(await view(workspaceKey,{target:{kind:'website-page',websiteId:site.id,path:'missing.html'}}),404)).code,'NOT_FOUND');
 // A desktop refusal reaches the agent as it is.
 uninstall();const busy=installViewCapture(async()=>{throw new AppError('VIEW_BUSY');});t.after(busy);
 assert.equal((await result(await view(workspaceKey,{target:recordTarget}),409)).code,'VIEW_BUSY');
});

test('the service asks the desktop for one picture at a time and accepts only a PNG',async()=>{
 const channel=new EventEmitter(),sent=[];channel.connected=true;channel.send=message=>sent.push(message);
 const budget={reserve:()=>({release(){},uncertainExit(){}})};
 const bridge=viewCaptureBridge(channel,{timeoutMs:200,budget}),input={version:1,kind:'pdf'};
 const answer=(value)=>channel.emit('message',{type:'view-result',id:sent.at(-1).id,...value});
 let picture=bridge.capture(input);assert.equal(sent.at(-1).type,'view-capture');assert.deepEqual(sent.at(-1).input,input);
 await assert.rejects(bridge.capture(input),{code:'VIEW_BUSY'});
 answer({png:PNG.toString('base64')});assert.deepEqual(await picture,PNG);
 picture=bridge.capture(input);answer({png:Buffer.from('not a picture').toString('base64')});await assert.rejects(picture,{code:'VIEW_FAILED'});
 picture=bridge.capture(input);answer({error:'VIEW_PAGE'});await assert.rejects(picture,{code:'VIEW_PAGE'});
 picture=bridge.capture(input);answer({error:'SOMETHING_ELSE'});await assert.rejects(picture,{code:'VIEW_FAILED'});
 // No answer in time: the desktop is told to stop.
 picture=bridge.capture(input);const id=sent.at(-1).id;await assert.rejects(picture,{code:'VIEW_TIMEOUT'});assert.deepEqual(sent.at(-1),{type:'view-cancel',id});
 channel.connected=false;await assert.rejects(bridge.capture(input),{code:'VIEW_DESKTOP'});
 channel.connected=true;bridge.close();await assert.rejects(bridge.capture(input),{code:'VIEW_DESKTOP'});
});
