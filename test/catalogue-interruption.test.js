import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,unlink,access,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
import {TestDeviceStore} from './device-fixture.js';
import {clearVault} from '../src/encryption.js';
import {initializeLocation,copyPlan,copyWorkspace} from '../src/locations.js';
import {Workspace} from '../src/storage.js';
import {CATALOGUE_FILE,CATALOGUE_ARCHIVE,openCatalogue} from '../src/postgres.js';
import {CATALOGUE_ACTIVATION} from '../src/postgres-activation.js';
import {createNotebook} from '../src/model.js';
import {interruptWorkspace as interrupt} from './fixtures/interrupt-workspace.js';

const RETAINED='.observanda/qualification/item.json';
async function fixture(t){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-activation-crash-'));
 const access=await createWorkspaceAccess('','synthetic recovery password',new TestDeviceStore({file:path.join(directory,'device.key')})),vault=takeCreatedVault(access),source=path.join(directory,'source');
 t.after(async()=>{await clearVault(vault);await rm(directory,{recursive:true,force:true});});
 // The workspace keeps only its own details and metadata; one retained metadata object gives recovery an
 // encrypted payload to authenticate.
 await initializeLocation(source,createNotebook('A closer look'),access,vault);
 const workspace=new Workspace(source,vault);await workspace.withLock(()=>workspace.writeMetadata(RETAINED,'Retained workspace detail'));const before=await workspace.read();
 const backup=await copyWorkspace(await copyPlan(source,path.join(directory,'backup'),{vault}),{vault});
 return {directory,source,vault,workspace,before,backup};
}

// A network share that stops answering during verification is an access
// failure: the archive stays, nothing is bound, and a later open succeeds.
test('a disk or network failure during activation is reported as an access failure, not damage',async t=>{
 const f=await fixture(t),archive=await readFile(path.join(f.backup,CATALOGUE_ARCHIVE));
 const lost=()=>{throw Object.assign(new Error('UNKNOWN: unknown error, open'),{code:'UNKNOWN',errno:-4094,syscall:'open'});};
 await assert.rejects(openCatalogue(f.backup,{vault:f.vault,validate:lost}),{code:'IO'});
 await assert.rejects(openCatalogue(f.backup,{vault:f.vault,validate:()=>{throw new Error('record does not verify');}}),{code:'CATALOGUE_DAMAGED'});
 assert.deepEqual(await readFile(path.join(f.backup,CATALOGUE_ARCHIVE)),archive);
 await assert.rejects(access(path.join(f.backup,CATALOGUE_FILE)),{code:'ENOENT'});
 assert.deepEqual(await new Workspace(f.backup,f.vault).read(),f.before);
});

test('a killed restore resumes its committed catalogue instead of abandoning it',async t=>{
 const f=await fixture(t),archive=await readFile(path.join(f.backup,CATALOGUE_ARCHIVE));
 const stopped=await interrupt(f.backup,f.vault,'commit');
 assert.deepEqual(await readFile(path.join(f.backup,CATALOGUE_ARCHIVE)),archive);
 await assert.rejects(access(path.join(f.backup,CATALOGUE_FILE)),{code:'ENOENT'});
 const recovered=new Workspace(f.backup,f.vault);assert.deepEqual(await recovered.read(),f.before);
 const binding=JSON.parse(await readFile(path.join(f.backup,CATALOGUE_FILE)));
 assert.equal('obs_'+binding.id.replaceAll('-',''),stopped.schema,'resume the verified schema committed by the interrupted process');
 await assert.rejects(access(path.join(f.backup,CATALOGUE_ARCHIVE)),{code:'ENOENT'});
 assert.deepEqual(await f.workspace.read(),f.before);
});

test('a restore killed before commit reimports the unchanged archive with its checkpoint identity',async t=>{
 const f=await fixture(t),archive=await readFile(path.join(f.backup,CATALOGUE_ARCHIVE));
 const stopped=await interrupt(f.backup,f.vault,'before-commit');
 const pending=JSON.parse(await readFile(path.join(f.backup,CATALOGUE_ACTIVATION)));
 assert.deepEqual(await readFile(path.join(f.backup,CATALOGUE_ARCHIVE)),archive);
 await assert.rejects(access(path.join(f.backup,CATALOGUE_FILE)),{code:'ENOENT'});
 const recovered=new Workspace(f.backup,f.vault);assert.deepEqual(await recovered.read(),f.before);
 const binding=JSON.parse(await readFile(path.join(f.backup,CATALOGUE_FILE)));
 assert.equal(binding.id,pending.id);assert.equal('obs_'+binding.id.replaceAll('-',''),stopped.schema);
 await assert.rejects(access(path.join(f.backup,CATALOGUE_ACTIVATION)),{code:'ENOENT'});
 await assert.rejects(access(path.join(f.backup,CATALOGUE_ARCHIVE)),{code:'ENOENT'});
 assert.deepEqual(await f.workspace.read(),f.before);
});

test('activation resumes after retiring the archive and refuses mismatched checkpoints',async t=>{
 const f=await fixture(t);await interrupt(f.backup,f.vault,'checkpoint');
 const file=path.join(f.backup,CATALOGUE_ACTIVATION),original=await readFile(file),pending=JSON.parse(original);
 const sourceBinding=JSON.parse(await readFile(path.join(f.source,CATALOGUE_FILE)));
 await assert.rejects(access(path.join(f.backup,CATALOGUE_ARCHIVE)),{code:'ENOENT'});
 await writeFile(file,JSON.stringify({...pending,id:sourceBinding.id}));
 const restored=new Workspace(f.backup,f.vault);
 await assert.rejects(restored.read(),{code:'CATALOGUE_DAMAGED'});
 await writeFile(file,original);
 assert.deepEqual(await restored.read(),f.before);
 await assert.rejects(access(file),{code:'ENOENT'});
 assert.deepEqual(await f.workspace.read(),f.before);
});

test('resumed activation authenticates its committed contents before retiring the recovery source',async t=>{
 const f=await fixture(t),stopped=await interrupt(f.backup,f.vault,'commit'),archive=await readFile(path.join(f.backup,CATALOGUE_ARCHIVE));
 const db=await openCatalogue(f.source);
 try{
  const row=await db.get('SELECT id,payload FROM "'+stopped.schema+'".objects WHERE id=$1','metadata:'+RETAINED),damaged=Buffer.from(row.payload);damaged[damaged.length-1]^=1;
  await db.run('UPDATE "'+stopped.schema+'".objects SET payload=$1 WHERE id=$2',damaged,row.id);
  await assert.rejects(new Workspace(f.backup,f.vault).read(),{code:'ENCRYPTION_DAMAGED'});
  assert.deepEqual(await readFile(path.join(f.backup,CATALOGUE_ARCHIVE)),archive);
  await assert.rejects(access(path.join(f.backup,CATALOGUE_FILE)),{code:'ENOENT'});
  // Only the fixture repairs the corrupted synthetic payload. Retrying the app
  // must reuse the same verified identity after the corruption is resolved.
  await db.run('UPDATE "'+stopped.schema+'".objects SET payload=$1 WHERE id=$2',row.payload,row.id);
 }finally{await db.close();}
 assert.deepEqual(await new Workspace(f.backup,f.vault).read(),f.before);
 assert.deepEqual(await f.workspace.read(),f.before);
});

test('a killed archive retirement finishes before authoring and cannot resurrect old contents',async t=>{
 const f=await fixture(t);await interrupt(f.backup,f.vault,'retire');
 const binding=await readFile(path.join(f.backup,CATALOGUE_FILE));
 await access(path.join(f.backup,CATALOGUE_ARCHIVE));
 const recovered=new Workspace(f.backup,f.vault);assert.deepEqual(await recovered.read(),f.before);
 assert.deepEqual(await readFile(path.join(f.backup,CATALOGUE_FILE)),binding);
 await assert.rejects(access(path.join(f.backup,CATALOGUE_ARCHIVE)),{code:'ENOENT'});
 await recovered.withLock(()=>recovered.writeMetadata(RETAINED,'Authored after interrupted recovery'));const saved=await recovered.read();
 assert.equal(await recovered.readMetadata(RETAINED,1024),'Authored after interrupted recovery');
 const second=await copyWorkspace(await copyPlan(f.backup,path.join(f.directory,'second'),{vault:f.vault}),{vault:f.vault}),copied=new Workspace(second,f.vault);
 assert.deepEqual(await copied.read(),saved);assert.equal(await copied.readMetadata(RETAINED,1024),'Authored after interrupted recovery');
 await unlink(path.join(f.backup,CATALOGUE_FILE));
 await assert.rejects(recovered.read(),{code:'CATALOGUE_DAMAGED'});
 assert.deepEqual(await f.workspace.read(),f.before);
});
