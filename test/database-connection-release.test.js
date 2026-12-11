import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import {randomUUID} from 'node:crypto';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {WorkspaceDatabases} from '../src/workspace-databases.js';
import {installDatabaseProvider} from '../src/workspace-database-context.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';

// Releasing a connection rolls back only an open or failed transaction: a rollback
// sent outside one makes the server write a warning to its log on every release.
test('a released connection is rolled back only when a transaction is still open',{timeout:180000},async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-connection-release-'));
 const owner=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(owner);
 let workspace;const open=[];
 t.after(async()=>{await Promise.allSettled(open.map(db=>db.close()));await owner.close();detach();await clearVault(workspace?.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 workspace=await encryptedFixture(path.join(directory,'workspace'),createNotebook('Release'));
 const store=workspace.workspace;
 const session=async()=>{const db=await store.openCatalogue();open.push(db);const notices=[];db.client.on('notice',notice=>notices.push(notice.message));return {db,notices};};
 const done=async db=>{open.splice(open.indexOf(db),1);await db.close();};
 const pid=async db=>(await db.get('SELECT pg_catalog.pg_backend_pid() AS pid')).pid;

 // A committed transaction: the release sends nothing that the server warns about.
 let {db,notices}=await session();const first=await pid(db);
 await db.run('BEGIN');await db.run('SELECT 1');await db.run('COMMIT');
 assert.equal(db.client.transactionStatus,'I');
 await done(db);
 assert.deepEqual(notices,[],'no warning after a committed transaction');

 // An open transaction is still rolled back, and the connection is reused clean.
 ({db,notices}=await session());assert.equal(await pid(db),first,'the idle connection was reused');
 await db.run('BEGIN');await db.run('CREATE TEMPORARY TABLE release_probe(value integer)');
 assert.equal(db.client.transactionStatus,'T');
 await done(db);
 ({db}=await session());
 assert.equal((await db.get("SELECT pg_catalog.to_regclass('pg_temp.release_probe') IS NULL AS gone")).gone,true,'the open transaction was rolled back');
 assert.equal(db.client.transactionStatus,'I');

 // A failed transaction is rolled back as well, even when released at once after the error.
 const reused=await pid(db);
 await db.run('BEGIN');await assert.rejects(db.run('SELECT 1/0'));
 await done(db);
 ({db,notices}=await session());
 assert.equal(await pid(db),reused,'the rolled-back connection was reset and reused, not discarded');
 assert.equal((await db.get('SELECT 1 AS one')).one,1,'the connection is usable after the failed transaction');
 await done(db);
 assert.deepEqual(notices,[]);
});
