import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,readFile,writeFile,appendFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {Client} from 'pg';
import {startManagedPostgres} from '../src/postgres-runtime.js';
import {clearVault} from '../src/encryption.js';
import {clusterStartOptions} from '../src/postgres-cluster-admission.js';

const work=fileURLToPath(new URL('../.local/probes/work/',import.meta.url));
const environment=()=>{const env={...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN??''};delete env.OBSERVANDA_DATABASE_URL;return env;};
async function query(env,sql){const client=new Client({connectionString:env.OBSERVANDA_DATABASE_URL});await client.connect();try{return (await client.query(sql)).rows;}finally{await client.end();}}

// A workspace copy received from someone else: its files and its database
// catalogue were last written outside this installation.
async function workspace(t){
 await mkdir(work,{recursive:true});
 const parent=await mkdtemp(path.join(work,'observanda-cluster-admission-')),root=path.join(parent,'Received workspace'),vault={id:randomUUID(),key:randomBytes(32)},active=new Set();
 await mkdir(path.join(root,'.observanda'),{recursive:true});
 t.after(async()=>{for(const service of active)await service.close();await clearVault(vault);await rm(parent,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const directory=path.join(root,'.observanda','postgresql'),data=path.join(directory,'data');
 const start=async()=>{const env=environment(),service=await startManagedPostgres({directory,env,workspace:{root,vault,ownerId:randomUUID()}});active.add(service);return {env,close:async()=>{await service.close();active.delete(service);}};};
 return {data,start};
}
// Restore a settings file and prove the cluster opens again unchanged.
async function reopens(f,file,original){await writeFile(file,original);const again=await f.start();assert.deepEqual(await query(again.env,'SELECT value FROM public.kept'),[{value:'kept'}]);await again.close();}

test('a database whose settings files load outside code, recover, accept other sign-ins or use tablespaces is never started',async t=>{
 const f=await workspace(t),first=await f.start();
 await query(first.env,'CREATE TABLE public.kept(value text)');await query(first.env,"INSERT INTO public.kept VALUES ('kept')");await first.close();
 const settings=path.join(f.data,'postgresql.auto.conf'),signIn=path.join(f.data,'pg_hba.conf');
 const originalSettings=await readFile(settings),originalSignIn=await readFile(signIn);
 for(const line of ["shared_preload_libraries = 'outside'","archive_command = 'copy %p elsewhere'","include_dir = 'elsewhere'","ssl_passphrase_command = 'outside'"]){
  await writeFile(settings,Buffer.concat([originalSettings,Buffer.from(line+'\n')]));
  await assert.rejects(f.start(),{code:'DATABASE_RUNTIME',reason:'settings'},line);
 }
 await reopens(f,settings,originalSettings);
 await appendFile(signIn,'host all all 0.0.0.0/0 trust\n');await assert.rejects(f.start(),{code:'DATABASE_RUNTIME',reason:'sign-in'});
 await reopens(f,signIn,originalSignIn);
 await writeFile(path.join(f.data,'recovery.signal'),'');await assert.rejects(f.start(),{code:'DATABASE_RUNTIME',reason:'recovery'});
 await unlink(path.join(f.data,'recovery.signal'));await reopens(f,settings,originalSettings);
});

test('a database whose catalogue holds functions or per-role settings Observanda never creates is refused before use',async t=>{
 const f=await workspace(t),first=await f.start();
 await query(first.env,'CREATE TABLE public.kept(value text)');await query(first.env,"INSERT INTO public.kept VALUES ('kept')");
 await query(first.env,'CREATE FUNCTION public.outside() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$');await first.close();
 await assert.rejects(f.start(),{code:'DATABASE_RUNTIME',reason:'observanda:functions'});
 const second=await workspace(t),own=await second.start();
 await query(own.env,'CREATE TABLE public.kept(value text)');await query(own.env,"ALTER ROLE CURRENT_USER SET work_mem='8MB'");await own.close();
 await assert.rejects(second.start(),{code:'DATABASE_RUNTIME',reason:'cluster:settings'});
});

test('server options keep outside libraries and archiving off, and event triggers off where PostgreSQL allows it',()=>{
 for(const major of [16,17,18]){
  const options=clusterStartOptions(major);
  for(const setting of ['archive_mode=off','shared_preload_libraries=','session_preload_libraries=','local_preload_libraries='])assert.ok(options.includes(' -c '+setting),setting);
  assert.equal(options.includes('event_triggers=off'),major>=17);
 }
});
