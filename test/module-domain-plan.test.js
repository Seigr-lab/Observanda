import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {workspaceModules} from '../src/modules/index.js';
import {moduleCommandPlan} from '../src/modules/domain-command-plan.js';
import {moduleItemDomains} from '../src/modules/domains.js';

test('each registered module command declares its storage owners without a catch-all writer',()=>{
 for(const action of Object.keys(workspaceModules({root:'.'}).definitions.commands))assert.ok(moduleCommandPlan({action,payload:action==='item.delete'?{type:'resource'}:undefined}).write.length,action);
 assert.throws(()=>moduleCommandPlan({action:'unknown.save'}),{code:'MODULE_FORMAT'});
 for(const action of ['calculation.save','sheet.save','reaction.save','chemical.save','timeline-view.save']){const plan=moduleCommandPlan({action});assert.equal(plan.read.length,0);assert.deepEqual(plan.write,[plan.primary]);}
 assert.deepEqual(moduleCommandPlan({action:'task.save'}),{primary:'tasks',read:[],write:['tasks']});
 assert.deepEqual(moduleCommandPlan({action:'calendar.save'}),{primary:'calendars',read:[],write:['calendars']});
});
test('deleting an item writes only its own tool and reads every other tool that holds items',()=>{
 const inventory=moduleCommandPlan({action:'item.delete',payload:{type:'resource'}});
 assert.deepEqual(inventory,{primary:'inventory',read:moduleItemDomains.filter(domain=>domain!=='inventory'),write:['inventory']});
 for(const domain of ['bom','equipment','tasks','calendars','calculator','laboratory'])assert.ok(inventory.read.includes(domain),domain);
 assert.deepEqual(moduleCommandPlan({action:'item.delete',payload:{type:'task'}}).write,['tasks']);
 assert.equal(moduleCommandPlan({action:'item.delete',payload:{type:'task'}}).read.includes('inventory'),true);
 assert.throws(()=>moduleCommandPlan({action:'item.delete',payload:{type:'record'}}),{code:'MODULE_FORMAT'});
 assert.throws(()=>moduleCommandPlan({action:'item.delete'}),{code:'MODULE_FORMAT'});
});
test('cross-domain invariants and selected links add only their actual transaction participants',()=>{
 assert.deepEqual(moduleCommandPlan({action:'booking.save'}),{primary:'equipment',read:['inventory'],write:['equipment']});
 assert.deepEqual(moduleCommandPlan({action:'resource.save'}),{primary:'inventory',read:['equipment'],write:['inventory']});
 assert.deepEqual(moduleCommandPlan({action:'stock.resolve'}),{primary:'inventory',read:['bom'],write:['inventory']});
 for(const action of ['bom.reserve','bom.finish','bom.cancel'])assert.deepEqual(moduleCommandPlan({action}),{primary:'bom',read:[],write:['bom','inventory']});
 for(const action of ['resource.create','stock.move','stock.reserve','stock.transfer','resource.assign'])assert.deepEqual(moduleCommandPlan({action}),{primary:'inventory',read:[],write:['inventory']});
 const workspaceId=randomUUID(),link=type=>({workspaceId,id:randomUUID(),type});
 assert.deepEqual(moduleCommandPlan({workspaceId,action:'calculation.save',payload:{data:{links:[link('record'),link('event'),link('event'),link('calculation'),{...link('resource'),workspaceId:randomUUID()}]}}}),{primary:'calculator',read:['calendars'],write:['calculator']});
 assert.deepEqual(moduleCommandPlan({workspaceId,action:'stock.move',payload:{links:[link('bom')]}}),{primary:'inventory',read:['bom'],write:['inventory']});
});
