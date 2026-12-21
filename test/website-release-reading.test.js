import test from 'node:test';
import assert from 'node:assert/strict';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,open,readFile,rename,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {WebsiteFilesCandidate} from '../src/website-files-candidate.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {eachConcurrently} from '../src/concurrent-work.js';

const page=(title,body='')=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';
const elsewhere=createHash('sha256').update('a record of another website').digest('hex');
async function site(t,pages=12){
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-release-reading-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace),id=randomUUID();
 const files=new Map([['style.css','body{color:navy}'],['index.html',page('Field atlas')]]);
 for(let i=1;i<pages;i++)files.set('notes-'+i+'.html',page('Notes '+i));
 const made=await store.importFiles(id,{name:'Field atlas',files});
 const counts={manifests:0,sessions:0},manifest=store.revisionManifest.bind(store),scope=store.scope.bind(store);let depth=0;
 store.revisionManifest=(...args)=>{counts.manifests++;return manifest(...args);};
 store.scope=async(...args)=>{if(!depth)counts.sessions++;depth++;try{return await scope(...args);}finally{depth--;}};
 return {workspace,store,id,revision:made.site.revision,counts};
}

test('a pending change of another website does not make every file read the site description again',async t=>{
 const release=async f=>{
  f.counts.manifests=0;f.counts.sessions=0;const candidate=await WebsiteFilesCandidate.open(f.store,f.id,f.revision);let files=0;const opened=f.counts.sessions;
  await candidate.verify({onFile:()=>{files++;}});assert.equal(files,candidate.files.size);
  return {id:candidate.id,manifests:f.counts.manifests,sessions:f.counts.sessions-opened};
 };
 const reads=[];
 for(const pages of [6,30]){
  const f=await site(t,pages);await f.store.scope(()=>f.store.fence(elsewhere,true),{write:true});
  const pending=await release(f);assert.equal(pending.sessions,1);reads.push(pending.manifests);
  await f.store.scope(()=>f.store.fence(elsewhere,false),{write:true});assert.equal((await release(f)).id,pending.id);
 }
 // A larger site reads its description no more often than a small one.
 assert.equal(reads[1],reads[0]);
});

test('a saved change or a locked workspace is still noticed at the next file',async t=>{
 const f=await site(t,3);await f.store.scope(()=>f.store.fence(elsewhere,true),{write:true});
 const candidate=await WebsiteFilesCandidate.open(f.store,f.id,f.revision);await candidate.verify();
 const style=candidate.files.get('styles/style.css')??candidate.files.get('style.css');assert.ok(style);
 const saved=await f.store.importFiles(f.id,{name:'Field atlas',expectedRevision:f.revision,files:new Map([['style.css','body{color:teal}'],['index.html',page('Field atlas')]])});
 assert.notEqual(saved.site.revision,f.revision);
 await assert.rejects(f.store.siteVersion(f.id).then(revision=>assert.equal(revision,f.revision)));
 await assert.rejects(candidate.verify(),{code:'CONFLICT'});
 const vault=f.workspace.vault;f.workspace.vault={...vault,key:randomBytes(32)};
 await assert.rejects(f.store.siteVersion(f.id));f.workspace.vault=vault;
});

test('private text in any file stops the check',async t=>{
 const f=await site(t);const candidate=await WebsiteFilesCandidate.open(f.store,f.id,f.revision,{blockedValues:['Notes 7']});
 await assert.rejects(candidate.verify(),{code:'PRIVACY'});
});

test('concurrent work keeps its limit and reports a failure after running items finish',async()=>{
 let running=0,most=0;const done=[],started=[];
 await eachConcurrently(Array.from({length:20},(_,i)=>i),4,async i=>{running++;most=Math.max(most,running);await new Promise(resolve=>setTimeout(resolve,2));running--;done.push(i);});
 assert.equal(done.length,20);assert.equal(most,4);
 await assert.rejects(eachConcurrently(Array.from({length:20},(_,i)=>i),4,async i=>{started.push(i);running++;try{await new Promise(resolve=>setTimeout(resolve,i===1?1:10));if(i===1)throw Error('stopped');}finally{running--;}}),/stopped/);
 assert.equal(running,0);assert.ok(started.length<=5);
});

test('a picture is read once, and again only when its stored file is another one',async t=>{
 const f=await site(t,3),png=await readFile(new URL('../src/preview-assets/image.png',import.meta.url));
 const pictures=Array.from({length:4},(_,i)=>'assets/plot-'+i+'.png'),files=new Map([['style.css','body{color:navy}'],['index.html',page('Field atlas',pictures.map(name=>'<img src="'+name+'" alt="Plot">').join(''))]]);
 pictures.forEach((name,i)=>files.set(name,Buffer.concat([png,Buffer.from([i])])));
 let revision=(await f.store.importFiles(f.id,{name:'Field atlas',expectedRevision:f.revision,files})).site.revision;
 // Every full reading of a stored picture, counted.
 const readings=async({blockedValues,fails}={})=>{
  const candidate=await WebsiteFilesCandidate.open(f.store,f.id,revision,{blockedValues}),read=[];let files=0;
  for(const [name,content] of candidate.files)if(name.endsWith('.png')){const stream=content.stream.bind(content);content.stream=(...args)=>{read.push(name);return stream(...args);};}
  const run=candidate.verify({onFile:()=>{files++;}});
  if(fails)await assert.rejects(run,{code:fails});else{await run;assert.equal(files,candidate.files.size);}
  return {read:read.sort(),candidate};
 };
 const first=await readings();assert.deepEqual(first.read,pictures);
 assert.deepEqual((await readings()).read,[]);
 // Text files are read every time, so private text is found although every picture is known.
 await readings({blockedValues:['Field atlas'],fails:'PRIVACY'});
 // A stored file replaced by a copy of itself is another file: it is read, and only it.
 const blob=name=>f.store.absolute(first.candidate.files.get(name).descriptor.blob),copy=async(name,change)=>{const bytes=await readFile(blob(name));change?.(bytes);await writeFile(blob(name)+'.copy',bytes);await rm(blob(name));await rename(blob(name)+'.copy',blob(name));};
 await closeIdleMutationFiles();await copy(pictures[1]);
 assert.deepEqual((await readings()).read,[pictures[1]]);assert.deepEqual((await readings()).read,[]);
 // Damage in a replaced file stops the release, and the damaged file is never remembered.
 await closeIdleMutationFiles();await copy(pictures[2],bytes=>{bytes[bytes.length-1]^=1;});
 for(let i=0;i<2;i++){const failed=await readings({fails:'ENCRYPTION_DAMAGED'}).catch(error=>error);assert.deepEqual(failed.read,[pictures[2]],String(failed));}
});

test('a remembered picture damaged in place is refused when it is sent',async t=>{
 const f=await site(t,2),png=await readFile(new URL('../src/preview-assets/image.png',import.meta.url));
 const made=await f.store.importFiles(f.id,{name:'Field atlas',expectedRevision:f.revision,files:new Map([['style.css',''],['index.html',page('Field atlas','<img src="plot.png" alt="Plot">')],['plot.png',png]])});
 const candidate=await WebsiteFilesCandidate.open(f.store,f.id,made.site.revision);await candidate.verify();
 const content=candidate.files.get('plot.png'),handle=await open(f.store.absolute(content.descriptor.blob),'r+');
 try{const {size}=await handle.stat(),byte=Buffer.alloc(1);await handle.read(byte,0,1,size-1);byte[0]^=1;await handle.write(byte,0,1,size-1);}finally{await handle.close();}
 await assert.rejects(async()=>{for await(const _ of content.stream(0,content.size-1)){/* As an upload reads it. */}},{code:'ENCRYPTION_DAMAGED'});
});

test('assembling a release reads the site version a fixed number of times and each record copy once',async t=>{
 const {store,id,revision}=await site(t,8);let current=revision;
 for(let i=1;i<6;i++){
  const provenance={workspaceId:store.workspace.vault.id,notebookId:randomUUID(),recordId:randomUUID()},sourceId=websiteSourceId(provenance);
  const source=await store.putSource({sourceId,title:'Hive '+i,visible:true,provenance,html:'<p data-observanda-part="title">Hive '+i+'</p>'},{token:await store.beginSourceUpdate({sourceId,provenance})});
  current=(await store.insertSource(id,{sourceId,sourceRevision:source.revision,expectedRevision:current,path:'notes-'+i+'.html'})).site.revision;
 }
 const read=[],control=store.control.bind(store);store.control=(name,options)=>{read.push(name);return control(name,options);};
 const release=await store.export(id,{expectedRevision:current});
 const heads=read.filter(name=>name.includes('/sources/'));assert.equal(heads.length,5);assert.equal(new Set(heads).size,5);
 assert.equal(read.filter(name=>name.includes('/sites/')&&name.endsWith('/head.json')).length,2);
 assert.ok(read.filter(name=>name.endsWith('/pending.json')).length<=3);
 for(let i=1;i<6;i++)assert.match(release.files.get('notes-'+i+'.html').toString(),/Hive/);
});

test('a change saved while a release is assembled stops it',async t=>{
 const f=await site(t,3),version=f.store.siteVersion.bind(f.store),elsewhereInTheApp=AsyncLocalStorage.snapshot();let saved=null;
 // The change is saved after every page was read, right before the site is confirmed once more.
 f.store.siteVersion=async(...args)=>{
  saved??=(await elsewhereInTheApp(()=>f.store.importFiles(f.id,{name:'Field atlas',expectedRevision:f.revision,files:new Map([['style.css','body{color:teal}'],['index.html',page('Field atlas')]])}))).site.revision;
  return version(...args);
 };
 await assert.rejects(f.store.export(f.id,{expectedRevision:f.revision}),{code:'CONFLICT'});
 assert.notEqual(saved,f.revision);f.store.siteVersion=version;
 assert.equal((await f.store.export(f.id,{expectedRevision:saved})).revision,saved);
});
