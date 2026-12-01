import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {parseRecordTagList,formatRecordTagList} from '../src/web/record-tags-model.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {workDirectory} from '../scripts/work-directory.js';
import {queryLabBooks} from './record-query-fixture.js';
import {sampleRecords} from './lab-book-fixture.js';
import {recordBrowse,browseIssue} from '../src/web/record-query.js';
import {queryRecords} from './record-query-helpers.js';
// The project "Patterns in the everyday" holds two lab books (Field journal and Session book);
// "Separate team" holds the third. A project's scope is the records of its own lab books.
async function projectScope(t){
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'observanda-record-query-'));let f;
 t.after(async()=>{try{await f?.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 f=await queryLabBooks(directory);return {f,scope:[...f.book.records,...f.session.records]};
}

test('combined tags, dates and retained lab types query the lab books of a project without duplicating or mutating records',async t=>{
 const {f,scope:scoped}=await projectScope(t),before=structuredClone(scoped);
 const results=queryRecords(scoped,{search:'shared',browse:{tags:'sound, summer',from:'2026-06-01',to:'2026-06-30',domain:'arts-creative',sort:'date-asc'}});
 assert.deepEqual(results.map(e=>e.title),['Summer take 1','Summer take 2']);assert.equal(results[0],f.records[0]);assert.equal(results[0].share,false);
 assert.deepEqual(queryRecords(scoped,{browse:{tags:'sound,summer',domain:'arts-creative',status:'incomplete'}}).map(e=>e.title),['Summer take 2']);
 assert.deepEqual(queryRecords(scoped,{search:'recorder stopped'}).map(e=>e.title),['Summer take 2']);
 assert.deepEqual(queryRecords(scoped,{browse:{domain:'general'}}).map(e=>e.title),['Untyped summer note']);
 assert.deepEqual(scoped,before);
});
test('tag any/all, exact names, inclusive boundaries, record types and lab book scope compose',async t=>{
 const {f,scope}=await projectScope(t);
 assert.equal(queryRecords(scope,{browse:{tags:'sound, wildlife',tagMode:'all'}}).length,0);
 assert.equal(queryRecords(scope,{browse:{tags:'sound, wildlife',tagMode:'any'}}).length,4);
 assert.equal(queryRecords(scope,{browse:{tags:'sum'}}).length,0);
 assert.equal(queryRecords(scope,{browse:{from:'2026-06-01',to:'2026-06-01'}})[0].title,'Summer take 1');
 assert.equal(queryRecords(scope,{notebook:f.book.id,browse:{tags:'sound'}}).length,0);
 // Session book defines one record type for its three takes; Field journal's records use other types.
 assert.deepEqual(queryRecords(scope,{filter:'template:'+f.records[0].template.id}).map(e=>e.title).sort(),['Summer take 1','Summer take 2','Winter take']);
});
test('literal tag filters distinguish case and preserve commas, quotes and authored whitespace',()=>{
 const tags=['Co','CO','Cr, Ni','standard "A"',' baseline '];
 assert.deepEqual(parseRecordTagList(formatRecordTagList(tags)),tags);
 const book={entries:sampleRecords(randomUUID())},model=book.entries[0],entries=tags.map((tag,index)=>({...model,id:String(index),tags:[tag]}));
 const find=query=>queryRecords(entries,{browse:{tags:query}}).map(r=>r.tags[0]);
 assert.deepEqual(find('Co'),['Co']);assert.deepEqual(find('CO'),['CO']);assert.deepEqual(find('co'),[]);
 assert.deepEqual(find('"Cr, Ni"'),['Cr, Ni']);assert.deepEqual(find('"standard ""A"""'),['standard "A"']);
 assert.deepEqual(find('" baseline "'),[' baseline ']);
});
test('invalid date ranges explain empty results and sorting remains deterministic',()=>{
 const book={entries:sampleRecords(randomUUID())};assert.equal(browseIssue(recordBrowse({from:'2026-02-30'})),'invalidRecordDate');
 assert.equal(browseIssue(recordBrowse({from:'2026-06-30',to:'2026-06-01'})),'reversedDateRange');
 assert.equal(browseIssue(recordBrowse({dateKnowledge:'unknown',to:'2026-06-01'})),'unknownDateRange');
 assert.deepEqual(queryRecords(book.entries,{browse:{from:'2026-02-30'}}),[]);
 const a=queryRecords(book.entries,{browse:{sort:'title'}}).map(e=>e.id);
 const b=queryRecords([...book.entries].reverse(),{browse:{sort:'title'}}).map(e=>e.id);assert.deepEqual(a,b);
 assert.equal(recordBrowse(null).domain,'all');assert.equal(recordBrowse({status:'invented'}).status,'all');
});
