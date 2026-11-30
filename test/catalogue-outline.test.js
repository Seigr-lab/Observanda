import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {largeCatalogueFixture} from './large-catalogue-fixture.js';
import {MAX_BYTES,MAX_WORKSPACE_RECORDS} from '../src/web/workspace-limits.js';
import {WorkspaceReader} from '../src/workspace-reader.js';
import {workspaceReader} from '../src/web/workspace-reader.js';
import {ResearchCatalogue} from '../src/research-catalogue.js';
import {SnapshotIndex} from '../src/snapshot-index.js';
import {clearVault} from '../src/encryption.js';
async function fixture(t,options){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-large-outline-')),f=await largeCatalogueFixture(directory,options);
 t.after(async()=>{await clearVault(f.vault);await rm(directory,{recursive:true,force:true});});
 return {...f,directory,reader:new WorkspaceReader(f.workspace)};
}
test('catalogues beyond the complete-document byte and count budgets open an outline and select only requested originals',async t=>{
 for(const [count,size] of [[60,40000],[1200,20]]){
  const f=await fixture(t,{count,size}),read=ResearchCatalogue.prototype.read,record=ResearchCatalogue.prototype.record,loaded=[];
  const stored=await f.workspace.catalogue(store=>store.snapshot());assert.ok(count>MAX_WORKSPACE_RECORDS||stored.bytes>MAX_BYTES);
  ResearchCatalogue.prototype.read=()=>{throw Error('Complete workspace requested');};
  ResearchCatalogue.prototype.record=function(id,...args){loaded.push(id);return record.call(this,id,...args);};
  try{
   const client=workspaceReader((route,data,options)=>route.endsWith('/start')?f.reader.start(options):assert.fail('Only the outline may be requested')),outline=await client.read();
   assert.equal(outline.outline,true);assert.equal(outline.total,count);assert.deepEqual(Object.values(outline.notebookCounts),[count/2,count/2]);assert.deepEqual(loaded,[]);
   const missing=randomUUID(),ids=[f.records.at(-1).id,f.records[0].id,missing],result=await f.reader.selection({workspaceId:f.book.id,ids});
   assert.deepEqual(result.book.entries.map(r=>r.id),ids.slice(0,2));assert.deepEqual(result.recordScope.missing,[missing]);assert.deepEqual(loaded,ids.slice(0,2));
   assert.equal(result.recordScope.total,count);assert.equal(result.book.entries[0].body,f.records.at(-1).body);
   assert.equal((await f.workspace.outline()).etag,f.etag);
  }finally{ResearchCatalogue.prototype.read=read;ResearchCatalogue.prototype.record=record;}
 }
});
test('declared ownership with a missing authenticated index entry is rejected, never repaired by a fallback',async t=>{
 const f=await fixture(t,{});
 await f.workspace.withLock(()=>f.workspace.catalogue(async store=>{
  const source=await store.snapshot(),index=new SnapshotIndex(store),row=await store.member(source,f.records[0].id);
  source.membership=await index.change(source.membership,'book:'+row.notebookId+':'+row.id,null);await index.flush(source.membership);
  await store.db.run('UPDATE snapshots SET payload=$1 WHERE id=$2',store.encode('snapshot',f.etag,source),f.etag);
 }));
 await assert.rejects(f.reader.start(),{code:'CATALOGUE_DAMAGED'});
 await assert.rejects(f.reader.selection({workspaceId:f.book.id,ids:[f.records[0].id]}),{code:'CATALOGUE_DAMAGED'});
});
