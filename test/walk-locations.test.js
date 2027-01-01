import {test} from 'node:test';
import assert from 'node:assert/strict';
import {locatedOnce,withWalkLocations,checkedRegistry,walkFileState,WALK_FILE_STATE_MS} from '../src/walk-locations.js';
const vault={},workspace={root:'synthetic',vault};
const registry=(owner=workspace,workspaceId='w')=>{const calls=[];return {workspace:owner,workspaceId,calls,failing:false,async locate(id){calls.push(id);if(this.failing)throw new Error('moved');return {projectId:id,root:'root/'+id};}};};
test('checks during a walk locate each project once and never share the returned entry',async()=>{
 const source=registry(),asking=registry();
 await withWalkLocations(locatedOnce(source),async()=>{
  const [first,second]=await Promise.all([checkedRegistry(asking).locate('a'),checkedRegistry(asking).locate('a')]);first.root='changed';
  assert.equal(second.root,'root/a');assert.equal((await checkedRegistry(asking).locate('a')).root,'root/a');await checkedRegistry(asking).locate('b');
 });
 assert.deepEqual(source.calls,['a','b']);assert.deepEqual(asking.calls,[]);
});
test('outside a walk, and for another workspace or vault, the registry itself is asked',async()=>{
 const source=registry(),asking=registry();assert.equal(checkedRegistry(asking),asking);
 await withWalkLocations(locatedOnce(source),async()=>{for(const other of [registry({root:'elsewhere',vault}),registry({root:'synthetic',vault:{}}),registry(workspace,'x')])assert.equal(checkedRegistry(other),other);});
 assert.equal(checkedRegistry(asking),asking);
});
test('a failed location is not remembered',async()=>{
 const source=registry(),view=locatedOnce(source);source.failing=true;await assert.rejects(view.locate('a'),/moved/);source.failing=false;assert.equal((await view.locate('a')).root,'root/a');assert.deepEqual(source.calls,['a','a']);
});
const fence='/workspace/.observanda/access.json';
test('a walk reuses the recent state of a fence file, and its closing stage reads it anew',async()=>{
 let reads=0,time=0;const performanceNow=()=>time,read=async()=>++reads,state=file=>walkFileState(file??fence,read,performanceNow);
 await state();await state();assert.equal(reads,2,'outside a walk every look is a read');reads=0;
 await withWalkLocations({},async()=>{
  assert.deepEqual(await Promise.all([state(),state()]),[1,1]);time=WALK_FILE_STATE_MS-1;assert.equal(await state(),1);
  time=WALK_FILE_STATE_MS;assert.equal(await state(),2,'an older answer is read again');
  assert.equal(await state('/workspace/.observanda'),3);assert.equal(await state('/workspace/.observanda'),3);
 });
 await withWalkLocations({},async()=>assert.equal(await state(),4,'nothing is carried into the closing stage'));
});
test('files a walk may write, and work that outlives it, are always read',async()=>{
 let reads=0,later;const read=async()=>++reads;
 await withWalkLocations({},async()=>{
  for(const file of ['/workspace/.observanda/query-cache/rows.bin','/workspace/access.json','/workspace/workspace.observanda']){const before=reads;await walkFileState(file,read);await walkFileState(file,read);assert.equal(reads,before+2,file);}
  await walkFileState(fence,read);let release;const gate=new Promise(resolve=>{release=resolve;});later={release,done:gate.then(()=>walkFileState(fence,read))};
 });
 const before=reads;later.release();await later.done;assert.equal(reads,before+1);
});
test('a missing marker is remembered during a walk, a failed read is not',async()=>{
 const failing=code=>{let reads=0;const read=async()=>{reads++;throw Object.assign(new Error(code),{code});};return {read,count:()=>reads};};
 await withWalkLocations({},async()=>{for(const [code,expected] of [['ENOENT',1],['EIO',2]]){const source=failing(code),file='/'+code+'/.observanda/access.json';for(let i=0;i<2;i++)await assert.rejects(walkFileState(file,source.read),{code});assert.equal(source.count(),expected,code);}});
});
