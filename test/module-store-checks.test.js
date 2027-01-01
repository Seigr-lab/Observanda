// Opening module stores for a read checks each store's owner and head. Those
// answers are read for all the stores at once; damage must still be refused.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import pg from 'pg';
import {createNotebook} from '../src/model.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {moduleDomainStore} from './module-domain-fixture.js';
import {seedModuleCurrent} from './module-current-fixture.js';
import {clearVault} from '../src/encryption.js';
import {ModuleReader} from '../src/modules/reader.js';

async function fixture(t){
 const temporaryRoot=path.resolve(os.tmpdir()),directory=await mkdtemp(path.join(temporaryRoot,'observanda-module-store-checks-')),book=createNotebook('Store checks'),f=await encryptedFixture(directory,book),now=new Date().toISOString();
 t.after(async()=>{await clearVault(f.vault);assert.equal(path.dirname(directory),temporaryRoot);await rm(directory,{recursive:true,force:true});});
 const resource={id:randomUUID(),type:'resource',revision:1,createdAt:now,updatedAt:now,data:{projectId:null,placementId:null,name:'Kept name',code:'',kind:'material',description:'',categoryId:null,schemaRevision:null,fieldSchema:[],values:{},location:'',unit:'items',capacity:1,status:'available',links:[]}};
 await seedModuleCurrent(f.workspace,book.id,[resource]);
 return {...f,book,resource,damage:operation=>moduleDomainStore(f.workspace,book.id,'inventory',operation,{write:true})};
}
// Every query text sent to PostgreSQL while the operation runs.
async function sent(operation){
 const original=pg.Client.prototype.query,texts=[];
 pg.Client.prototype.query=function(...args){texts.push(typeof args[0]==='string'?args[0]:args[0]?.text??'');return original.apply(this,args);};
 try{return {result:await operation(),texts};}finally{pg.Client.prototype.query=original;}
}

test('a read across every module type checks its stores from one batch and gives the same items',async t=>{
 const f=await fixture(t),reader=new ModuleReader(f.workspace);
 const {result,texts}=await sent(()=>reader.list({workspaceId:f.book.id}));
 assert.deepEqual(result.items.map(item=>item.id),[f.resource.id]);
 assert.equal(texts.filter(text=>text==='SELECT version FROM domain_format').length,0,'each store format came from the batch');
 assert.equal(texts.filter(text=>text.includes('.domain_format) AS formats')).length,1,'one batch for the stores of this read');
 assert.equal((await reader.list({workspaceId:f.book.id,type:'resource'})).items[0].title,'Kept name');
});

const damages={
 'its changes are missing':db=>db.run('DELETE FROM module_events'),
 'its format row is missing':db=>db.run('DELETE FROM domain_format'),
 'its owner object is missing':db=>db.run("DELETE FROM objects WHERE id='owner'"),
 'an index node is missing':db=>db.run("DELETE FROM state WHERE slot IN (SELECT slot FROM state WHERE slot LIKE 'module-member-index:%' LIMIT 1)")
};
for(const [name,damage] of Object.entries(damages))test('a store is refused when '+name,async t=>{
 const f=await fixture(t);
 await f.damage(store=>damage(store.db));
 await assert.rejects(new ModuleReader(f.workspace).list({workspaceId:f.book.id}),{code:'CATALOGUE_DAMAGED'});
 await assert.rejects(new ModuleReader(f.workspace).list({workspaceId:f.book.id,type:'resource'}),{code:'CATALOGUE_DAMAGED'});
});
