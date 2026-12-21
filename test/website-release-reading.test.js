import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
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
