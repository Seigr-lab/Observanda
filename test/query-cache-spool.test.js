import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {openQueryCacheSpool} from '../src/query-cache-spool.js';
import {PinnedQueryResults} from '../src/pinned-query-result.js';
import {QueryCachePressure} from '../src/query-result-sort.js';
import {queryCacheMemoryFiles} from './fixtures/query-cache-memory.js';
const order=(a,b)=>a.n-b.n,point=row=>({n:row.n});
function fixture(limit){
 const seen={opens:0,closes:0,writes:0},workspace={root:path.resolve('synthetic-query-spool'),vault:{id:randomUUID(),key:randomBytes(32)}};
 const open=async(...args)=>{seen.opens++;const files=await queryCacheMemoryFiles(...args);return {...files,write:(...write)=>{seen.writes++;return files.write(...write);},close:async()=>{seen.closes++;return files.close();}};};
 const cache=new PinnedQueryResults({open:(owner,options)=>openQueryCacheSpool(owner,options,{open,...(limit?{limit}:{})}),budget:{reserve:()=>({release(){}})}});
 return {seen,workspace,open,cache,window:(rows,extra={})=>cache.window({workspace,ownerId:randomUUID(),snapshotId:'a'.repeat(64),queryHash:'b'.repeat(64),order,point,limit:25,...extra},()=>({rows}))};
}
const rows=count=>Array.from({length:count},(_,i)=>({n:(i*7919)%count,text:'Row '+i}));
test('a small result is sorted, paged and released without creating any cache file',async()=>{
 const f=fixture(),ownerId=randomUUID(),result=await f.window(rows(400),{ownerId});
 assert.equal(result.total,400);assert.deepEqual(result.records.map(row=>row.n),Array.from({length:25},(_,i)=>i));
 const next=await f.window([],{ownerId,after:{n:199},preceding:true});assert.equal(next.skipped,200);assert.equal(next.records[0].n,200);assert.equal(next.preceding.at(-1).n,199);
 assert.deepEqual(f.seen,{opens:0,closes:0,writes:0});await f.cache.clear();assert.deepEqual(f.seen,{opens:0,closes:0,writes:0});assert.equal(f.cache.stats().entries,0);
});
test('a result that outgrows memory moves to the cache files once and keeps every row in order',async()=>{
 const f=fixture(16*1024),ownerId=randomUUID(),count=3001,result=await f.window(rows(count),{ownerId});
 assert.equal(result.total,count);assert.equal(f.seen.opens,1);assert.ok(f.seen.writes>0);
 for(const offset of [0,1500,2990]){const page=await f.window([],{ownerId,offset});assert.deepEqual(page.records.map(row=>row.n),Array.from({length:Math.min(25,count-offset)},(_,i)=>offset+i));}
 assert.equal(f.seen.opens,1);await f.cache.clear();assert.equal(f.seen.closes,1);
});
test('bytes written before the move are read back unchanged after it',async()=>{
 const f=fixture(),store=await openQueryCacheSpool(f.workspace,{},{open:f.open,limit:64}),first=randomBytes(40),second=randomBytes(40);
 await store.write('a.data',0,first);assert.equal(f.seen.opens,0);assert.deepEqual(await store.read('a.data',0,40),first);await assert.rejects(store.read('a.data',1,40),{code:'CATALOGUE_DAMAGED'});
 await store.write('a.data',40,second);assert.equal(f.seen.opens,1);assert.deepEqual(await store.read('a.data',0,80),Buffer.concat([first,second]));await store.close();await store.close();assert.equal(f.seen.closes,1);
});
test('files that cannot be opened or filled leave the query to run without a cache',async()=>{
 const refused=fixture(1024);refused.cache.open=(owner,options)=>openQueryCacheSpool(owner,options,{limit:1024,open:async()=>{throw new QueryCachePressure();}});assert.equal(await refused.window(rows(400)),null);assert.equal(refused.cache.stats().entries,0);
 let closes=0;const broken=fixture(1024);broken.cache.open=(owner,options)=>openQueryCacheSpool(owner,options,{limit:1024,open:async()=>({async write(){throw new QueryCachePressure();},async close(){closes++;}})});
 assert.equal(await broken.window(rows(400)),null);assert.equal(closes,1);assert.equal(broken.cache.stats().entries,0);
});
test('a lost session or a closed result is refused from memory as from files',async()=>{
 const f=fixture();let allowed=true;const store=await openQueryCacheSpool(f.workspace,{check:()=>{if(!allowed)throw Object.assign(new Error('locked'),{code:'ACCESS_LOCKED'});}},{open:f.open});
 await store.write('pages',0,Buffer.from('held'));allowed=false;await assert.rejects(store.read('pages',0,4),{code:'ACCESS_LOCKED'});await assert.rejects(store.assertNamed(),{code:'ACCESS_LOCKED'});
 allowed=true;await store.close();await assert.rejects(store.read('pages',0,4),QueryCachePressure);assert.equal(f.seen.opens,0);
});
