import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {websiteFilesHttp} from '../src/website-files-http.js';
import {EventEmitter} from 'node:events';
import {Writable} from 'node:stream';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {githubFixture,sha} from './github-fixture.js';
import {defaultPublishing} from '../src/publishing.js';
import {ServerLogins} from '../src/server-logins.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';

import {applyCredit} from '../src/website-credit.js';
const fingerprint=text=>createHash('sha256').update(text).digest('hex').slice(0,12);
import {clearVault} from '../src/encryption.js';
import {websitePublicationMetadata} from '../src/website-publication-metadata.js';

test('website folder selection requires the same live grant when the native dialog returns',async()=>{
 const siteId=randomUUID(),workspace={catalogue:()=>assert.fail('Folder selection opened research')};
 let selected=false,active=true;
 const choose=async operation=>{
  let result;
  await websiteFilesHttp({method:'POST'},new EventEmitter(),{
   workspace,url:new URL('/api/website-files/folder/'+operation,'http://localhost'),
   body:async()=>({siteId,path:''}),check:async()=>{if(!active&&selected)throw Error('Grant expired');},
   folderPicker:{capabilities:()=>({mode:'native'}),choose:async({path,signal})=>{assert.equal(path,'');assert.equal(signal.aborted,false);selected=true;return {cancelled:true,folder:null};}},
   json:value=>{result=value;}
  });
  return result;
 };
 assert.deepEqual(await choose('chooser'),{mode:'native'});assert.equal(selected,false);
 assert.deepEqual(await choose('choose'),{cancelled:true,folder:null});
 selected=false;active=false;await assert.rejects(choose('choose'),/Grant expired/);
});

test('reviewed publication writes the saved HTML and CSS to a real folder without a catalogue, and refuses stale reviews',async()=>{
 const area=await mkdtemp(path.join(os.tmpdir(),'obs-site-publish-')),root=path.join(area,'workspace'),folder=path.join(area,'published');
 try{
  await mkdir(path.join(root,'.observanda'),{recursive:true});await mkdir(folder);await writeFile(path.join(folder,'unrelated.txt'),'preserve');
  const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
  for(const method of ['outline','catalogue','openCatalogue','withLock','readMetadata','writeMetadata'])workspace[method]=()=>assert.fail('Unexpected research database call: '+method);
  const store=new WebsiteFileStore(workspace),{site}=await store.create({name:'Laboratory'});
  const call=async(operation,data)=>{let result;const res=new EventEmitter();await websiteFilesHttp({method:'POST'},res,{url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,contextId:'test',body:async()=>data,check:async()=>{},json:value=>{result=value;}});return result;};
  assert.deepEqual(await call('version',{siteId:site.id}),{revision:site.revision});
  assert.deepEqual(await call('pdf-version',{}),{revision:null});
  const command={siteId:site.id,expectedRevision:site.revision,directory:folder};
  const plan=await call('folder/plan',command);assert.equal(plan.counts.added,3);
  await assert.rejects(call('folder/apply',{...command,id:plan.id,reviewed:false}),{code:'LOCAL_EXPORT_REVIEW'});
  const saved=await store.open(site.id),receipt=await call('folder/apply',{...command,id:plan.id,reviewed:true});assert.equal(receipt.state,'completed');
  // The published edition keeps its stylesheets in styles/, and the page links there with a fingerprint of the sheet's content;
  // the page ends with the Observanda credit.
  assert.equal(await readFile(path.join(folder,'index.html'),'utf8'),applyCredit(saved.html.replace('href="style.css"','href="styles/style.css?v='+fingerprint(saved.css)+'"')));assert.equal(await readFile(path.join(folder,'styles','style.css'),'utf8'),saved.css);
  const next=await call('save',{siteId:site.id,path:'index.html',html:saved.html.replace('Laboratory</h1>','Published edit</h1>'),css:'main{color:navy}',expectedRevision:site.revision});
  await assert.rejects(call('folder/plan',command),{code:'CONFLICT'});
  const updated={...command,expectedRevision:next.site.revision};const review=await call('folder/plan',updated);await call('folder/apply',{...updated,id:review.id,reviewed:true});
  assert.match(await readFile(path.join(folder,'index.html'),'utf8'),/Published edit/);assert.equal(await readFile(path.join(folder,'unrelated.txt'),'utf8'),'preserve');
 }finally{await closeIdleMutationFiles();await rm(area,{recursive:true,force:true});}
});

test('GitHub destination review, ownership and upload use the file revision with research offline',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'obs-site-review-'));await mkdir(path.join(root,'.observanda'));
 try{
  const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),remote=githubFixture();
  for(const method of ['catalogue','outline','openCatalogue','readMetadata','writeMetadata'])workspace[method]=()=>assert.fail('Research access: '+method);
  const initial=await new WebsiteFileStore(workspace).create({name:'Reviewed website'}),siteId=initial.site.id,expectedRevision=initial.site.revision;
  const publisherOptions={request:remote.request,connection:{summary:async()=>({connected:true}),token:async()=>'synthetic_session_secret_1234567890'}};
  const call=async(operation,options={})=>{let result;await websiteFilesHttp({method:'POST'},new EventEmitter(),{url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,publisherOptions,body:async()=>({siteId,expectedRevision,...options}),check:async()=>{},json:value=>{result=value;}});return result;};
  const config=defaultPublishing();Object.assign(config.github,{owner:'example',repository:'notebook',branch:'observanda-site',pages:true});
  assert.deepEqual(await call('publish-target'),{kind:'choose'});
  const saved=await call('destination/save',{config,etag:'new'});
  const selected=await call('publish-target');assert.equal(selected.kind,'remote');assert.equal(selected.destination.etag,saved.etag);
  const reviewed=await call('plan',{configEtag:saved.etag});
  const page=await call('plan/page',{configEtag:saved.etag,id:reviewed.id,kind:'added',offset:0});assert.ok(page.items.includes('index.html'));
  await assert.rejects(call('publish',{configEtag:saved.etag,destinationReviewed:true}),{code:'PUBLISH_STALE'});
  await assert.rejects(call('publish',{configEtag:saved.etag,destinationReview:reviewed.id,destinationReviewed:false}),{code:'PUBLISH_STALE'});
  const {receipt}=await call('publish',{configEtag:saved.etag,destinationReview:reviewed.id,destinationReviewed:true});assert.equal(receipt.status,'uploaded-awaiting-pages');
  assert.ok(remote.blobs.has(sha('blob',Buffer.from(applyCredit(initial.html.replace('href="style.css"','href="styles/style.css?v='+fingerprint(initial.css)+'"'))))));assert.ok(remote.blobs.has(sha('blob',Buffer.from(initial.css))));
 }finally{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true});}
});

test('reading publication details takes no writer and reads a change still waiting to be written',async()=>{
 const files=new Map([['.observanda/settings.json','old'],['.observanda/receipts.json','kept']]);let locks=0;
 const base={root:'unused',withLock:async operation=>{locks++;return operation();},readMetadata:async name=>files.get(name)??null,writeMetadata:async(name,value)=>{files.set(name,value);},removeMetadata:async name=>{files.delete(name);}};
 const view=websitePublicationMetadata(base);
 assert.equal(await view.readMetadata('.observanda/settings.json'),'old');
 // The redo record holds a change that is not yet in its files.
 files.set('.observanda/file-publication-transaction.json',JSON.stringify({version:1,rows:[['.observanda/settings.json','new'],['.observanda/transfer.json',null]]}));
 files.set('.observanda/transfer.json','stopped');
 assert.equal(await view.readMetadata('.observanda/settings.json'),'new');
 assert.equal(await view.readMetadata('.observanda/transfer.json'),null);
 assert.equal(await view.readMetadata('.observanda/receipts.json'),'kept');
 await assert.rejects(view.readMetadata('.observanda/settings.json',2),{code:'LIMIT'});
 assert.equal(locks,0,'Reading took the publication writer');
 // A change takes the writer and finishes the waiting one first.
 await view.writeMetadata('.observanda/receipts.json','changed');assert.equal(locks,1);
 assert.deepEqual([files.get('.observanda/settings.json'),files.has('.observanda/transfer.json'),files.get('.observanda/receipts.json'),files.has('.observanda/file-publication-transaction.json')],['new',false,'changed',false]);
 files.set('.observanda/file-publication-transaction.json','{"version":2}');
 await assert.rejects(view.readMetadata('.observanda/settings.json'),{code:'LOCAL_EXPORT_DAMAGED'});
});

test('while a publication holds its website\'s publishing details, they can be read, a change to them says the websites are busy, and websites stay editable',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'obs-site-busy-'));await mkdir(path.join(root,'.observanda'));
 let release;const held=new Promise(resolve=>{release=resolve;});let holding;
 try{
  const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),remote=githubFixture();
  const initial=await new WebsiteFileStore(workspace).create({name:'Busy website'}),siteId=initial.site.id;
  const publisherOptions={request:remote.request,connection:{summary:async()=>({connected:true}),token:async()=>'synthetic_session_secret_1234567890'}};
  const call=async(operation,options={})=>{let result;await websiteFilesHttp({method:'POST'},new EventEmitter(),{url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,publisherOptions,body:async()=>({siteId,...options}),check:async()=>{},json:value=>{result=value;}});return result;};
  const config=defaultPublishing();Object.assign(config.github,{owner:'example',repository:'notebook',branch:'observanda-site',pages:true});
  const saved=await call('destination/save',{config,etag:'new'});
  // A publication keeps this writer for its whole upload, as this does.
  let started;const entered=new Promise(resolve=>{started=resolve;});
  holding=new WebsiteFileStore(workspace).scope(async()=>{started();await held;},{publication:siteId});
  await entered;
  let began=Date.now();const destination=await call('destination');
  assert.equal(destination.configured,true);assert.equal(destination.etag,saved.etag);assert.ok(Date.now()-began<10000,'Reading the destination waited for the publication');
  began=Date.now();const edited=await new WebsiteFileStore(workspace).save(siteId,{expectedRevision:initial.site.revision,html:initial.html.replace('</main>','<p>Edited while publishing.</p></main>'),css:initial.css});
  assert.notEqual(edited.site.revision,initial.site.revision);assert.ok(Date.now()-began<10000,'Saving the website waited for the publication');
  await assert.rejects(call('destination/save',{config,etag:saved.etag}),{code:'WEBSITE_BUSY'});
  release();await holding;
  assert.equal((await call('destination/save',{config,etag:saved.etag})).configured,true);
 }finally{release();await holding?.catch(()=>{});await closeIdleMutationFiles();await rm(root,{recursive:true,force:true});}
});

test('a publication sends the release it started with while the website is edited, and keeps that release\'s files until it ends',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'obs-site-upload-'));await mkdir(path.join(root,'.observanda'));
 try{
  const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),remote=githubFixture(),store=new WebsiteFileStore(workspace),siteId=randomUUID();
  const png=name=>Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex'),Buffer.from(name)]);
  const page=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hives</title></head><body><main><h1>Hives</h1>'+body+'</main></body></html>';
  const imported=(await store.importFiles(siteId,{name:'Apiary',files:new Map([['index.html',page('<img alt="Hive" src="pictures/hive.png">')],['pictures/hive.png',png('hive')]])})).site;
  const expectedRevision=imported.revision,blob=(await store.export(siteId)).files.get('pictures/hive.png').descriptor.blob,stored=store.absolute(blob);
  const publisherOptions={request:remote.request,connection:{summary:async()=>({connected:true}),token:async()=>'synthetic_session_secret_1234567890'}};
  const call=async(operation,options={})=>{let result;await websiteFilesHttp({method:'POST'},new EventEmitter(),{url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,publisherOptions,body:async()=>({siteId,expectedRevision,...options}),check:async()=>{},json:value=>{result=value;}});return result;};
  const config=defaultPublishing();Object.assign(config.github,{owner:'example',repository:'notebook',branch:'observanda-site',pages:true});
  const saved=await call('destination/save',{config,etag:'new'}),reviewed=await call('plan',{configEtag:saved.etag});
  // The upload stops at its first file while the website is changed from elsewhere, as another request would.
  let reached,resume;const uploading=new Promise(resolve=>{reached=resolve;}),resumed=new Promise(resolve=>{resume=resolve;});
  remote.setHook(async(request,phase)=>{if(phase==='before'&&request.method==='POST'&&request.route.endsWith('/git/blobs')){reached();await resumed;}});
  const publishing=call('publish',{configEtag:saved.etag,destinationReview:reviewed.id,destinationReviewed:true});publishing.catch(()=>{});
  await uploading;
  const began=Date.now(),opened=await store.open(siteId,{path:'index.html'});
  const edited=await store.save(siteId,{expectedRevision,html:opened.html.replace('<h1>Hives</h1>','<h1>Hives, edited</h1>'),css:opened.css});
  assert.ok(Date.now()-began<10000,'Saving the website waited for the publication');
  // A cleanup removes the picture's stored file: it stays until the upload ends.
  await store.scope(()=>store.remove(blob),{write:true});await stat(stored);
  resume();const {receipt}=await publishing;
  assert.equal(receipt.status,'uploaded-awaiting-pages');assert.ok(edited,'The website was not edited during the upload');
  const sent=[...remote.blobs.values()].map(bytes=>bytes.toString('latin1'));
  assert.ok(sent.some(text=>text.includes('<h1>Hives</h1>')),'The release as it started was not sent');
  assert.ok(!sent.some(text=>text.includes('Hives, edited')),'An edit made during the upload was sent');
  assert.ok(sent.some(text=>text.endsWith('hive')),'The picture was not sent');
  // The removal waited for the upload to end.
  await assert.rejects(stat(stored),{code:'ENOENT'});
  assert.equal((await call('destination',{})).transfer.state,'completed');
 }finally{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true});}
});

// A website with a page and a picture, and a way to change it from outside a running export or publication.
async function apiary(root){
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),siteId=randomUUID();
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex'),Buffer.from('hive')]);
 const page='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hives</title></head><body><main><h1>Hives</h1><img alt="Hive" src="pictures/hive.png"></main></body></html>';
 const {site}=await store.importFiles(siteId,{name:'Apiary',files:new Map([['index.html',page],['pictures/hive.png',png]])});
 const blob=(await store.export(siteId)).files.get('pictures/hive.png').descriptor.blob;
 const edit=async()=>{
  const began=Date.now(),opened=await store.open(siteId,{path:'index.html'});
  const edited=await store.save(siteId,{expectedRevision:site.revision,html:opened.html.replace('<h1>Hives</h1>','<h1>Hives, edited</h1>'),css:opened.css});
  assert.ok(Date.now()-began<10000,'Saving the website waited for the export');
  // A cleanup removes the picture's stored file: it stays until the export ends.
  await store.scope(()=>store.remove(blob),{write:true});await stat(store.absolute(blob));return edited;
 };
 return {workspace,store,siteId,revision:site.revision,blob,edit};
}

test('a ZIP download sends the release it started with while the website is edited, and keeps its files until it ends',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'obs-site-zip-'));await mkdir(path.join(root,'.observanda'));let resume=()=>{};
 try{
  const {workspace,store,siteId,revision,blob,edit}=await apiary(root);
  // The download stops at its first bytes while the website is changed from elsewhere, as another request would.
  let reached;const downloading=new Promise(resolve=>{reached=resolve;}),resumed=new Promise(resolve=>{resume=resolve;});
  const chunks=[],res=new Writable({write(chunk,_encoding,done){chunks.push(chunk);if(chunks.length===1){reached();resumed.then(()=>done());}else done();}});
  Object.assign(res,{writeHead(){},setHeader(){},setTimeout(){}});
  const url=new URL('/api/website-files/export?siteId='+siteId+'&revision='+revision,'http://localhost');
  const exporting=websiteFilesHttp({method:'GET',socket:{timeout:60000,destroyed:false,setTimeout(){}}},res,{url,workspace,check:async()=>{},json:()=>{}});exporting.catch(()=>{});
  await downloading;await edit();
  resume();await exporting;
  const zip=Buffer.concat(chunks).toString('latin1');
  assert.ok(zip.includes('<h1>Hives</h1>'),'The release as it started was not downloaded');assert.ok(!zip.includes('Hives, edited'),'An edit made during the download was sent');
  assert.ok(zip.includes('pictures/hive.png'),'The picture was not downloaded');
  await assert.rejects(stat(store.absolute(blob)),{code:'ENOENT'});
 }finally{resume();await closeIdleMutationFiles();await rm(root,{recursive:true,force:true});}
});

test('a folder publication writes the release it started with while the website is edited, and keeps its files until it ends',async t=>{
 const area=await mkdtemp(path.join(os.tmpdir(),'obs-site-folder-')),root=path.join(area,'workspace'),folder=path.join(area,'published');let resume=()=>{};
 try{
  await mkdir(path.join(root,'.observanda'),{recursive:true});await mkdir(folder);
  const {workspace,store,siteId,revision,blob,edit}=await apiary(root);
  const call=async(operation,data)=>{let result;await websiteFilesHttp({method:'POST'},new EventEmitter(),{url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,contextId:'test',body:async()=>({siteId,expectedRevision:revision,directory:folder,...data}),check:async()=>{},json:value=>{result=value;}});return result;};
  const plan=await call('folder/plan',{});
  // The folder is written only after its publication has checked the website's revision: it stops
  // there while the website is changed from elsewhere.
  let reached,armed=false;const writing=new Promise(resolve=>{reached=resolve;}),resumed=new Promise(resolve=>{resume=resolve;});
  // The request opens its own store, so the pause is set on every store while it runs.
  const {scope,checkRevision}=WebsiteFileStore.prototype;
  WebsiteFileStore.prototype.scope=function(operation,options){return scope.call(this,options?.publication&&'signal' in options?async(...values)=>{armed=true;return operation(...values);}:operation,options);};
  WebsiteFileStore.prototype.checkRevision=async function(...values){const result=await checkRevision.apply(this,values);if(armed){armed=false;reached();await resumed;}return result;};
  t.after(()=>{Object.assign(WebsiteFileStore.prototype,{scope,checkRevision});});
  const applying=call('folder/apply',{id:plan.id,reviewed:true});applying.catch(()=>{});
  await writing;await edit();
  resume();assert.equal((await applying).state,'completed');
  const written=await readFile(path.join(folder,'index.html'),'utf8');
  assert.match(written,/<h1>Hives<\/h1>/);assert.doesNotMatch(written,/Hives, edited/);
  assert.ok((await readFile(path.join(folder,'pictures','hive.png'))).toString('latin1').endsWith('hive'),'The picture was not written');
  await assert.rejects(stat(store.absolute(blob)),{code:'ENOENT'});
 }finally{resume();await closeIdleMutationFiles();await rm(area,{recursive:true,force:true});}
});

test('a file waiting to be removed after an upload is kept when it is written again',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'obs-site-kept-'));await mkdir(path.join(root,'.observanda'));
 try{
  const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),siteId=randomUUID();
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex'),Buffer.from('hive')]);
  const page=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hives</title></head><body><main>'+body+'</main></body></html>';
  await store.importFiles(siteId,{name:'Apiary',files:new Map([['index.html',page('<img alt="Hive" src="pictures/hive.png">')],['pictures/hive.png',png]])});
  const files=(await store.export(siteId,{upload:true})).files,blob=files.get('pictures/hive.png').descriptor.blob;
  await store.protectUpload(files,async()=>{
   await store.scope(()=>store.remove(blob),{write:true});
   // The same picture is added again while the upload runs: it is in use once more.
   await store.scope(()=>store.siteFile(siteId,'pictures/again.png',png),{write:true});
  });
  await stat(store.absolute(blob));
 }finally{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true});}
});

test('SSH update review pages the exact outgoing files without connecting to the destination',async()=>{
 // The destination names a server login, which is workspace metadata in the workspace database.
 const root=await mkdtemp(path.join(os.tmpdir(),'obs-site-ssh-')),{workspace,vault}=await encryptedFixture(root,createNotebook('Website workspace'));
 try{
  const store=new WebsiteFileStore(workspace),logins=new ServerLogins(workspace);
  const login=(await logins.save({name:'Hosting server',protocol:'ssh',host:'host.example',port:22,user:'research',identityFile:''},(await logins.read()).etag)).logins.at(-1).id;
  const siteId=randomUUID(),html='<!doctype html><html><body><main>Lab release</main></body></html>';
  const files=new Map([['index.html',html],['style.css','']]);
  for(let i=0;i<34;i++)files.set('assays/'+i+'.html',html);
  const page=await store.importFiles(siteId,{name:'Research',files}),expectedRevision=page.site.revision;
  const call=async(operation,options={})=>{let result;await websiteFilesHttp({method:'POST'},new EventEmitter(),{
   url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,check:async()=>{},
   publisherOptions:{request:()=>assert.fail('Review contacted a remote service')},body:async()=>({siteId,expectedRevision,...options}),json:value=>{result=value;},
  });return result;};
  const config=defaultPublishing();config.kind='ssh';config.ssh={login,directory:'/srv/atlas'};
  const saved=await call('destination/save',{config,etag:'new'}),configEtag=saved.etag;
  assert.equal((await call('publish-target')).destination.config.kind,'ssh');
  const plan=await call('plan',{configEtag});assert.equal(plan.included.length,32);
  const next=await call('plan/page',{configEtag,id:plan.id,kind:'included',offset:plan.windows.included.next});
  // The empty stylesheet styles nothing and is not published.
  assert.deepEqual([...plan.included,...next.items].sort(),[...files.keys(),'publication.json'].filter(name=>name!=='style.css').sort());assert.equal(next.next,null);
  await assert.rejects(call('plan/page',{configEtag,id:randomUUID(),kind:'included',offset:32}),{code:'PUBLISH_STALE'});
 }finally{await closeIdleMutationFiles();await clearVault(vault);await rm(root,{recursive:true,force:true});}
});
