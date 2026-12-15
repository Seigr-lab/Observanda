import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {Publisher} from '../src/publishing.js';
import {githubAnswerOf,githubRequestStep} from '../src/github-answer.js';
import {buildGithubTree,verifyRemoteGithubTree} from '../src/github-trees.js';

const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.local','probes','work');
const sha=letter=>letter.repeat(40);

test('each GitHub request is named by the publication step it belongs to',()=>{
 const base='/repos/example-lab/field-notes';
 assert.equal(githubRequestStep('POST',base+'/git/blobs'),'upload');
 assert.equal(githubRequestStep('POST',base+'/git/trees'),'tree');
 assert.equal(githubRequestStep('GET',base+'/git/trees/'+sha('a')+'?recursive=1'),'treeCheck');
 assert.equal(githubRequestStep('POST',base+'/git/commits'),'commit');
 assert.equal(githubRequestStep('PATCH',base+'/git/refs/heads/main'),'branch');
 assert.equal(githubRequestStep('GET',base+'/git/ref/heads/main'),'branch');
 assert.equal(githubRequestStep('POST',base+'/pages'),'pages');
 assert.equal(githubRequestStep('GET',base),'repository');
});

test('a refused GitHub request reports the step, the status and what GitHub answered',async t=>{
 await mkdir(work,{recursive:true});const root=await mkdtemp(path.join(work,'github-answer-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const answer=JSON.stringify({message:'Server Error\nplease retry',documentation_url:'https://docs.github.com/rest'});
 const publisher=new Publisher(root,{request:async()=>new Response(answer,{status:502,headers:{'Content-Type':'application/json'}})});
 publisher.token='test-token';
 const error=await publisher.github('/repos/example-lab/field-notes/git/trees','POST',{tree:[]}).then(()=>assert.fail('accepted'),error=>error);
 assert.equal(error.code,'PUBLISH_REMOTE');
 assert.deepEqual(githubAnswerOf(error),{step:'tree',status:502,message:'Server Error please retry'});
 // An answer that is not JSON still gives the step and the status.
 const plain=new Publisher(root,{request:async()=>new Response('Bad gateway',{status:502})});plain.token='test-token';
 assert.deepEqual(githubAnswerOf(await plain.github('/repos/example-lab/field-notes/git/blobs','POST',{}).catch(error=>error)),{step:'upload',status:502,message:''});
});

test('a tree GitHub accepted but answered differently is reported as such, without a status',async()=>{
 const expected=[{path:'index.html',mode:'100644',type:'blob',sha:sha('b')}];
 const call=async()=>({sha:sha('c'),tree:[{path:'index.html',mode:'100644',type:'blob',sha:sha('d')}]});
 const checked=await verifyRemoteGithubTree(call,sha('c'),expected).catch(error=>error);
 assert.deepEqual(githubAnswerOf(checked),{step:'treeCheck',status:null,message:''});
 const entries=[{path:'index.html',mode:'100644',type:'blob',sha:sha('b')}];
 const reader={count:name=>name==='entries'?1:0,at:async(name,index)=>entries[index]};
 const built=await buildGithubTree(async()=>({sha:'not a sha'}),{treeMode:'update',baseTree:null},{reader,checkpoint:async()=>{}}).catch(error=>error);
 assert.deepEqual(githubAnswerOf(built),{step:'tree',status:null,message:''});
});
