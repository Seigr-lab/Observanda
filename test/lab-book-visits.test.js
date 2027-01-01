// Lab books open in all workspace walks together stay within one bound; a walk
// waits for its turn, can be cancelled while waiting, and frees its turn on failure.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {labBookVisits,openLabBooks,LAB_BOOKS_OPEN_AT_ONCE} from '../src/lab-book-visits.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('walks together never open more lab books than the bound, and all of them run',async()=>{
 const visits=labBookVisits(3);let open=0,most=0;const done=[];
 const visit=id=>visits.run(async()=>{open++;most=Math.max(most,open);for(let i=0;i<3;i++)await tick();open--;done.push(id);return id;});
 // Two walks, each asking for five lab books at once.
 const results=await Promise.all([0,1].flatMap(walk=>Array.from({length:5},(_,i)=>visit(walk+':'+i))));
 assert.equal(most,3);assert.equal(done.length,10);assert.deepEqual(results.sort(),done.sort());
 assert.equal(visits.open,0);assert.equal(visits.waiting,0);
});

test('a cancelled walk leaves the queue and a failed visit frees its turn',async()=>{
 const visits=labBookVisits(1);let release;const held=visits.run(()=>new Promise(resolve=>release=resolve));
 const controller=new AbortController(),cancelled=visits.run(async()=>assert.fail('A cancelled walk opens nothing'),{signal:controller.signal});
 await tick();assert.equal(visits.waiting,1);controller.abort(new DOMException('Stopped','AbortError'));
 await assert.rejects(cancelled,{name:'AbortError'});assert.equal(visits.waiting,0);
 const failing=visits.run(async()=>{throw new Error('Unreadable lab book');});release();await held;
 await assert.rejects(failing,/Unreadable lab book/);
 assert.equal(await visits.run(async()=>'next'),'next');assert.equal(visits.open,0);
 await assert.rejects(visits.run(async()=>{},{signal:AbortSignal.abort()}),{name:'AbortError'});assert.equal(visits.open,0);
});

test('the service shares one bound and refuses a meaningless one',()=>{
 assert.equal(LAB_BOOKS_OPEN_AT_ONCE,4);assert.equal(openLabBooks.open,0);
 for(const limit of [0,-1,1.5,null])assert.throws(()=>labBookVisits(limit),TypeError);
});
