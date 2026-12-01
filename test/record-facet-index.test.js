import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
import {RecordQuery} from '../src/record-query.js';
import {RecordFacetIndex} from '../src/record-facet-index.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {recordBrowse,recordQueryOrder} from '../src/web/record-query.js';
import {recordCounts} from '../src/web/record-workflow.js';
import {pinnedQueryResults} from '../src/pinned-query-result.js';

// One lab book whose records use two lab record types (arts and environmental studies): five studies, one
// untyped note and sixty more notes. `workspace` is the lab book's store, `book` its stored content and
// `target` the only environmental study.
async function fixture(t){
 const temporaryRoot=path.resolve(os.tmpdir()),directory=await mkdtemp(path.join(temporaryRoot,'observanda-record-facets-'));let lab;
 t.after(async()=>{try{await lab?.close();}finally{assert.equal(path.dirname(directory),temporaryRoot);assert.ok(path.basename(directory).startsWith('observanda-record-facets-'));await pinnedQueryResults.clear();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 const types=Object.fromEntries(['arts-creative','environmental-agricultural'].map(profileId=>[profileId,{id:randomUUID(),profileId,label:'Study',description:'',fields:[]}]));
 const configuration={profiles:Object.keys(types).map(id=>({id,version:1,enabled:true})),sections:Object.values(types).map(type=>({...structuredClone(type),key:'study-'+type.profileId,enabled:true}))};
 const template=id=>({...structuredClone(types[id]),values:{}});
 const records=notebookId=>{
  const seed=sampleRecords(notebookId)[0],record=(title,date,tags,extra={})=>({...structuredClone(seed),id:randomUUID(),title,occurredOn:date,tags,figures:[],sections:[],body:'Shared measurement notes',status:'completed',chart:null,...extra});
  const list=[record('Summer take 1','2026-06-01',['sound','summer'],{template:template('arts-creative'),share:false}),record('Summer take 2','2026-06-30',['sound','summer'],{template:template('arts-creative'),status:'incomplete',outcome:'Recorder stopped early'}),record('Field visit','2026-06-15',['summer','wildlife'],{template:template('environmental-agricultural')}),record('Winter take','2026-01-10',['sound'],{template:template('arts-creative')}),record('Summer elsewhere','2026-06-15',['sound','summer'],{template:template('arts-creative')}),record('Untyped summer note','2026-06-20',['summer'],{type:'note'})];
  for(let i=0;i<60;i++)list.push({...structuredClone(list.at(5)),id:randomUUID(),title:'Additional '+i,occurredOn:i%4?'2026-06-01':{kind:'unknown'},sections:[],attachments:[],figures:[],relations:[]});
  return list;
 };
 lab=await labBookWorkspace(directory,{records,configuration});
 const workspace=lab.book.storage,book=(await workspace.read()).book,target=book.entries.find(record=>record.title==='Field visit');
 return {...lab,workspace,vault:lab.book.key,book,target,reader:new RecordQuery(workspace),query:{workspaceId:book.id,query:{projectId:null,notebookId:null,filter:'all',search:'',browse:recordBrowse()},limit:7}};
}
test('record facets and indexed pages agree with complete scans before and after edits, deletion and historical reads',async t=>{
 const f=await fixture(t),original=await f.reader.list(f.query),ids=[],expected=[...f.book.entries].sort(recordQueryOrder());let page=original;
 assert.equal(original.total,expected.length);assert.deepEqual(original.counts,recordCounts(expected));assert.deepEqual(original.domains,['arts-creative','environmental-agricultural']);
 for(;;){ids.push(...page.records.map(value=>value.id));if(!page.nextCursor)break;const previous=page;page=await f.reader.list({...f.query,cursor:page.nextCursor});assert.deepEqual((await f.reader.list({...f.query,cursor:page.previousCursor})).records,previous.records);}
 assert.deepEqual(ids,expected.map(value=>value.id));
 const target=f.target,records=new ResearchRecords(f.workspace,{}),changed={...target,title:'Changed date',occurredOn:'2030-01-01'};
 const saved=await records.save({workspaceId:f.book.id,changes:[{id:target.id,expectedRevision:recordRevision(target),record:changed}]},{recordIds:[target.id]});
 const current=await f.reader.list(f.query);assert.equal(current.records[0].id,target.id);assert.deepEqual(current.domains,original.domains);
 const retained=await f.reader.list({...f.query,snapshotId:original.snapshotId});assert.deepEqual(retained.records,original.records);assert.deepEqual(retained.domains,original.domains);assert.equal(retained.changed,true);
 await records.remove({workspaceId:f.book.id,recordId:target.id,expectedRevision:recordRevision(saved.book.entries[0])});const removed=await f.reader.list(f.query);assert.equal(removed.total,expected.length-1);assert.deepEqual(removed.domains,['arts-creative']);assert.deepEqual(removed.counts,recordCounts(expected.filter(value=>value.id!==target.id)));
 await f.workspace.catalogue(async store=>{const snapshot=await store.snapshot();await new RecordFacetIndex(store).verify(snapshot);});
});
test('a stored snapshot without its facet index is refused as damage and never rewritten',async t=>{
 const f=await fixture(t),first=await f.reader.list(f.query);
 await f.workspace.withLock(()=>f.workspace.catalogue(async store=>{const snapshot=await store.snapshot();delete snapshot.facetIndex;await store.db.run('UPDATE snapshots SET payload=$1 WHERE id=$2',store.encode('snapshot',first.snapshotId,snapshot),first.snapshotId);}));
 const stored=()=>f.workspace.catalogue(store=>store.db.get('SELECT payload FROM snapshots WHERE id=$1',first.snapshotId)),before=await stored();
 await assert.rejects(f.reader.list(f.query),{code:'CATALOGUE_DAMAGED'});
 await assert.rejects(f.workspace.outline(),{code:'CATALOGUE_DAMAGED'});
 assert.deepEqual(await stored(),before);
});
test('an altered record facet branch cannot supply trusted counts',async t=>{
 const f=await fixture(t);
 await f.workspace.withLock(()=>f.workspace.catalogue(async store=>{const snapshot=await store.snapshot(),slot='record-facet-index:'+snapshot.facetIndex.root.hash,row=await store.db.get('SELECT payload FROM state WHERE slot=$1',slot),node=store.decode('state',slot,row.payload);node.revision='0'.repeat(64);await store.db.run('UPDATE state SET payload=$1 WHERE slot=$2',store.encode('state',slot,node),slot);}));
 await assert.rejects(f.reader.list(f.query),{code:'CATALOGUE_DAMAGED'});
});
