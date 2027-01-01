import {test} from 'node:test';
import assert from 'node:assert/strict';
import {locatedOnce,withWalkLocations,checkedRegistry} from '../src/walk-locations.js';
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
