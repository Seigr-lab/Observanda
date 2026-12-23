import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {GithubPlanIndex,githubPlanReader} from '../src/github-plan-index.js';
import {indexedGithubFilePlan,githubPlanReview,admitGithubPlan,writeGithubOwnership,readGithubOwnership} from '../src/github-publication-plan.js';
import {Publisher,defaultPublishing} from '../src/publishing.js';
import {deployGithub} from '../src/github-deployment.js';
import {githubFixture} from './github-fixture.js';
import {truncatedGithubTrees} from './github-tree-fixture.js';
import {serialize} from '../src/storage-format.js';
async function fixture(t){const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-indexed-deploy-'));const f=await encryptedFixture(directory,createNotebook('A closer look'));t.after(async()=>{await clearVault(f.vault);assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-indexed-deploy-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});return f;}
const plan=(changes,head=null,baseTree=null)=>({version:2,id:randomUUID(),releaseId:'c'.repeat(64),configEtag:'d'.repeat(64),repositoryId:123,head,baseTree,pages:null,requiresReview:false,...changes});
test('indexed GitHub reviews hold many long paths without enlarging headers or review pages',async t=>{
 const f=await fixture(t),files=new Map(),prefix=Array.from({length:19},(_,i)=>String(i).padStart(2,'0')+'a'.repeat(197)).join('/')+'/';
 for(let i=0;i<1537;i++)files.set(prefix+String(i).padStart(5,'0')+'.txt','Shared public bytes');
 console.log('Indexed capacity: preparing1537 long paths');
 const changes=await indexedGithubFilePlan(f.workspace,{files},[],null),saved=plan(changes),reader=githubPlanReader(f.workspace,saved);
 console.log('Indexed capacity: verifying bounded review and reopen');
 assert.ok(Buffer.byteLength(serialize(saved))<8192);assert.equal(reader.count('uploads'),1);assert.equal(reader.count('entries'),files.size);
 const review=await githubPlanReview(f.workspace,saved);assert.equal(review.added.length,32);assert.equal(review.counts.added,files.size);assert.equal(review.document,undefined);
 const visited=new Set();for(let offset=0;offset!==null;){const page=await reader.page('added',{offset});assert.ok(page.items.length<=32);for(const row of page.items){assert.ok(files.has(row.path));assert.equal(visited.has(row.path),false);visited.add(row.path);}offset=page.next;}assert.equal(visited.size,files.size);
});
test('indexed deployment resumes lost tree and activation replies, retains ownership and detects later conflicts',async t=>{
 const f=await fixture(t),remote=githubFixture({branch:'main',initialFiles:{'README.md':'Keep outside publishing'}}),adapter=truncatedGithubTrees(remote),publisher=new Publisher(f.workspace.root,{request:adapter.request},f.vault),config=defaultPublishing();Object.assign(config.github,{owner:'example',repository:'notebook',pages:false,directory:'site'});await publisher.save(config,'new');await publisher.connect('synthetic_github_token_1234567890');
 const files=new Map([['publication.json','{"public":true}']]);for(let i=0;i<310;i++)files.set('page-'+i+'.txt','Shared public bytes');
 const candidate={id:'c'.repeat(64),files},parent=remote.head,baseTree=remote.commits.get(parent).tree,changes=await indexedGithubFilePlan(f.workspace,candidate,remote.trees.get(baseTree),null,'site'),saved=plan(changes,parent,baseTree);saved.configEtag=(await publisher.read()).etag;
 let durable={},lostTree=false,lostActivation=false;const checkpoints=[];
 remote.setHook(async(call,phase)=>{if(phase!=='after')return;if(!lostTree&&call.route.endsWith('/git/trees')&&call.method==='POST'){lostTree=true;throw Error('Lost tree reply');}if(!lostActivation&&call.method==='PATCH'&&call.route.includes('/git/refs/heads/')){lostActivation=true;throw Error('Lost activation reply');}});
 const run=()=>deployGithub(publisher,candidate,config,{plan:saved,journal:structuredClone(durable),save:async journal=>{durable=structuredClone(journal);checkpoints.push(Buffer.byteLength(serialize(journal)));await f.workspace.withLock(()=>f.workspace.writeMetadata('.observanda/deployments/'+saved.id+'.json',serialize({version:2,intent:{plan:saved},journal})));},guard:async()=>{}});
 await assert.rejects(run(),{code:'PUBLISH_REMOTE'});assert.equal(lostTree,true);assert.equal(remote.head,parent);assert.equal(durable.uploadedCount,2);
 await assert.rejects(run(),{code:'PUBLISH_REMOTE'});assert.equal(lostActivation,true);assert.equal(durable.pushAttempted,true);assert.equal(remote.head,durable.commit);
 const writes=remote.calls.filter(call=>call.method!=='GET').length,receipt=await run();assert.equal(remote.calls.filter(call=>call.method!=='GET').length,writes);assert.equal(receipt.status,'uploaded-repository-only');assert.ok(Math.max(...checkpoints)<10000);assert.equal(durable.entries,undefined);assert.equal(durable.uploaded,undefined);
 await f.workspace.withLock(()=>writeGithubOwnership(f.workspace,publisher.destinationKey(config),durable));const owned=await readGithubOwnership(publisher,config,receipt);assert.equal(owned.version,2);assert.equal(githubPlanReader(f.workspace,owned).count('entries'),files.size);
 const tree=remote.trees.get(remote.commits.get(remote.head).tree);assert.ok(tree.some(row=>row.path==='README.md'));const current=await indexedGithubFilePlan(f.workspace,candidate,tree,owned,'site');assert.equal(current.counts.conflicts,0);assert.equal(current.counts.unchanged,files.size);
 const altered=tree.map(row=>row.path==='site/page-9.txt'?{...row,sha:'f'.repeat(40)}:row),conflicting=await indexedGithubFilePlan(f.workspace,candidate,altered,owned,'site');assert.equal(conflicting.counts.conflicts,1);
 const entries=()=>Array.fromAsync(new GithubPlanIndex(f.workspace,durable.document).values('entries'));assert.equal((await entries()).length,files.size);
 const block=durable.document.collections.entries.hash;await f.workspace.withLock(()=>f.workspace.writeMetadata('.observanda/publishing-plan-blocks/index-'+block+'.json','{}'));await assert.rejects(entries(),{code:'PUBLISH_OWNERSHIP'});
});

// GitHub can answer a read of the branch with its previous head for a moment after it moved;
// lag such reads, or answer with another writer's head, after the branch write.
async function laggingBranch(t,{lagging=0,foreign=null}){
 const f=await fixture(t),remote=githubFixture({branch:'main',initialFiles:{'README.md':'Keep outside publishing'}}),parent=remote.head;
 let moved=false,reads=0;
 const request=async(url,options={})=>{
  const route=new URL(url).pathname,method=options.method??'GET';
  if(method==='GET'&&route.endsWith('/git/ref/heads/main')&&moved){
   reads++;
   if(foreign)return new Response(JSON.stringify({object:{sha:foreign}}),{status:200});
   if(lagging>0){lagging--;return new Response(JSON.stringify({object:{sha:parent}}),{status:200});}
  }
  const response=await remote.request(url,options);if(method==='PATCH'&&route.includes('/git/refs/heads/'))moved=true;return response;
 };
 const publisher=new Publisher(f.workspace.root,{request},f.vault),config=defaultPublishing();Object.assign(config.github,{owner:'example',repository:'notebook',pages:false,directory:'site'});await publisher.save(config,'new');await publisher.connect('synthetic_github_token_1234567890');
 const candidate={id:'c'.repeat(64),files:new Map([['publication.json','{"public":true}'],['page.txt','Shared public bytes']])},baseTree=remote.commits.get(parent).tree;
 const saved=plan(await indexedGithubFilePlan(f.workspace,candidate,remote.trees.get(baseTree),null,'site'),parent,baseTree);saved.configEtag=(await publisher.read()).etag;
 const run=deployGithub(publisher,candidate,config,{plan:saved,journal:{},save:async()=>{},guard:async()=>{}});
 return {run,remote,parent,left:()=>lagging,reads:()=>reads};
}
test('a branch read that still shows the previous head right after the move is read again',async t=>{
 const s=await laggingBranch(t,{lagging:2}),receipt=await s.run;
 assert.equal(s.left(),0);assert.equal(s.reads(),3);assert.equal(receipt.commit,s.remote.head);assert.notEqual(s.remote.head,s.parent);assert.equal(receipt.status,'uploaded-repository-only');
});
test('a branch read that shows another writer\'s head after the move stops the publication at once',async t=>{
 const s=await laggingBranch(t,{foreign:'e'.repeat(40)});
 await assert.rejects(s.run,{code:'PUBLISH_STALE'});assert.equal(s.reads(),1);
});

test('a version 1 inline review, its inline deployment journal and its file ownership record are refused',async t=>{
 const f=await fixture(t),remote=githubFixture({branch:'main',initialFiles:{'README.md':'Keep unrelated content','site/publication.json':'{"public":true}','site/first.txt':'First retained page','site/second.txt':'Second retained page'}}),publisher=new Publisher(f.workspace.root,{request:remote.request},f.vault),config=defaultPublishing();Object.assign(config.github,{owner:'example',repository:'notebook',pages:false,directory:'site'});await publisher.save(config,'new');await publisher.connect('synthetic_github_token_1234567890');
 const candidate={id:'c'.repeat(64),files:new Map([['publication.json','{"public":true}'],['first.txt','First retained page'],['second.txt','Second retained page']])},parent=remote.head,baseTree=remote.commits.get(parent).tree,tree=remote.trees.get(baseTree),owned=tree.filter(row=>row.path.startsWith('site/'));
 const inline={...plan({},parent,baseTree),version:1,configEtag:(await publisher.read()).etag,entries:owned,preservedEntries:tree.filter(row=>!row.path.startsWith('site/')),removed:[]};
 assert.throws(()=>admitGithubPlan(inline),{code:'PUBLISH_STALE'});
 const writes=remote.calls.filter(call=>call.method!=='GET').length;
 await assert.rejects(deployGithub(publisher,candidate,config,{plan:inline,journal:{entries:owned,preservedEntries:inline.preservedEntries,removed:[],uploaded:[],baseTree,repositoryId:123,parent},save:async()=>assert.fail('Inline journal saved'),guard:async()=>{}}),{code:'PUBLISH_STALE'});
 assert.equal(remote.calls.filter(call=>call.method!=='GET').length,writes);
 const receipt={commit:parent,releaseId:candidate.id};
 await f.workspace.withLock(()=>f.workspace.writeMetadata('.observanda/publishing-ownership/'+publisher.destinationKey(config)+'.json',serialize({version:1,files:owned,repositoryId:123,...receipt})));await assert.rejects(readGithubOwnership(publisher,config,receipt),{code:'PUBLISH_OWNERSHIP'});
});
