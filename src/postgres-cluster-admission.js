// A workspace copy may come from another computer or another person, and its
// database cluster comes with it. The cluster is started only when its
// settings files hold nothing Observanda never writes (outside libraries,
// commands, recovery, replication, other sign-in rules or tablespaces), and
// it is used only after its catalogue proves the same: no functions,
// triggers, rules, policies, languages or extensions of its own, no extra
// superusers, role memberships, per-role settings or subscriptions.
import path from 'node:path';
import {readdir,readFile} from 'node:fs/promises';
import {AppError} from './errors.js';
import {assertRegular} from './storage.js';
import {managedPostgresConfiguration} from './postgres-runtime-upgrade-config.js';

const refused=reason=>Object.assign(new AppError('DATABASE_RUNTIME'),{reason});
const FIRST_USER_OID=16384;
// The rules initdb writes for scram-sha-256 sign-in on this computer only.
const signInRule=/^(?:local\s+(?:all|replication)\s+all|host\s+(?:all|replication)\s+all\s+(?:127\.0\.0\.1\/32|::1\/128))\s+scram-sha-256$/;
const lines=bytes=>bytes.toString('utf8').split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('#'));

// Server options that keep outside code out whatever the settings files or
// catalogue say. Event triggers can be switched off from PostgreSQL 17.
export const clusterStartOptions=major=>' -c archive_mode=off -c shared_preload_libraries= -c session_preload_libraries= -c local_preload_libraries='+(major>=17?' -c event_triggers=off':'');
// Sent by every administrative connection, so per-role settings cannot load libraries.
export const adminSessionOptions=({checking=false}={})=>'-c session_preload_libraries= -c local_preload_libraries='+(checking?' -c search_path=pg_catalog':'');

// A settings file is a plain file of at most 1 MB: never a link.
const settingsFile=async file=>{const stat=await assertRegular(file);if(stat.size>1024*1024)throw refused('settings-size');return readFile(file);};
const present=async file=>!!await assertRegular(file,{missing:true}).catch(error=>{if(error.code==='UNSAFE')return true;throw error;});

export async function assertManagedClusterFiles(data){
 for(const name of ['postgresql.conf','postgresql.auto.conf']){
  const bytes=await settingsFile(path.join(data,name));
  try{managedPostgresConfiguration(bytes);}catch(error){if(error.reason==='unsupported-source-configuration')throw refused('settings');throw error;}
 }
 if(!lines(await settingsFile(path.join(data,'pg_hba.conf'))).every(line=>signInRule.test(line)))throw refused('sign-in');
 if(lines(await settingsFile(path.join(data,'pg_ident.conf'))).length)throw refused('identities');
 for(const name of ['recovery.signal','standby.signal','recovery.conf'])if(await present(path.join(data,name)))throw refused('recovery');
 if((await readdir(path.join(data,'pg_tblspc'))).length)throw refused('tablespaces');
}

const shared=`SELECT
 (SELECT count(*) FROM pg_catalog.pg_authid WHERE rolsuper AND oid<>10)::int AS superusers,
 (SELECT count(*) FROM pg_catalog.pg_authid WHERE oid>=${FIRST_USER_OID} AND (rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))::int AS privileged,
 (SELECT count(*) FROM pg_catalog.pg_auth_members WHERE member>=${FIRST_USER_OID} OR roleid>=${FIRST_USER_OID})::int AS memberships,
 (SELECT count(*) FROM pg_catalog.pg_db_role_setting)::int AS settings,
 (SELECT count(*) FROM pg_catalog.pg_subscription)::int AS subscriptions`;
const ownObjects=`SELECT
 (SELECT count(*) FROM pg_catalog.pg_proc WHERE oid>=${FIRST_USER_OID})::int AS functions,
 (SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid=p.prolang WHERE l.lanname='c' AND (p.probin IS NULL OR p.probin !~ '^\\$libdir/[a-z0-9_]+$'))::int AS libraries,
 (SELECT count(*) FROM pg_catalog.pg_language WHERE oid>=${FIRST_USER_OID})::int AS languages,
 (SELECT count(*) FROM pg_catalog.pg_extension WHERE extname<>'plpgsql')::int AS extensions,
 (SELECT count(*) FROM pg_catalog.pg_event_trigger)::int AS event_triggers,
 (SELECT count(*) FROM pg_catalog.pg_trigger WHERE NOT tgisinternal)::int AS triggers,
 (SELECT count(*) FROM pg_catalog.pg_rewrite WHERE oid>=${FIRST_USER_OID})::int AS rules,
 (SELECT count(*) FROM pg_catalog.pg_policy)::int AS policies,
 (SELECT count(*) FROM pg_catalog.pg_foreign_data_wrapper WHERE oid>=${FIRST_USER_OID})::int AS wrappers,
 (SELECT count(*) FROM pg_catalog.pg_cast WHERE oid>=${FIRST_USER_OID})::int AS casts,
 (SELECT count(*) FROM pg_catalog.pg_operator WHERE oid>=${FIRST_USER_OID})::int AS operators`;
const DATABASES=new Set(['template1','postgres','observanda']);
const empty=(row,reason)=>{for(const [name,count] of Object.entries(row))if(count!==0)throw refused(reason+':'+name);};

// connect(database) opens an administrative connection made with
// adminSessionOptions({checking:true}); each one is closed here.
export async function verifyClusterCatalogue(connect){
 const databases=await use(await connect('template1'),async client=>{
  empty((await client.query(shared)).rows[0],'cluster');
  return (await client.query('SELECT datname FROM pg_catalog.pg_database WHERE datallowconn')).rows.map(row=>row.datname);
 });
 if(databases.some(name=>!DATABASES.has(name)))throw refused('databases');
 for(const database of databases)await use(await connect(database),async client=>empty((await client.query(ownObjects)).rows[0],database));
}
async function use(client,work){try{return await work(client);}finally{await client.end();}}
