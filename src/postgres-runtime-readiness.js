// A managed server is ready only when its application role can use the owned
// database. Cold database startup has a separate, bounded readiness budget.
import {Socket} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from 'pg';
import {AppError} from './errors.js';
import {adminSessionOptions} from './postgres-cluster-admission.js';
const RECOVERY_ANSWER_MS=60000;
export async function connectManagedAdmin(config,{signal,deadline=performance.now()+30000,database='template1',checking=false}={}){
 if(!Number.isFinite(deadline)||!['template1','observanda',...(checking?['postgres']:[])].includes(database))throw new AppError('INVALID');
 for(let recovering=false;;){
  if(signal?.aborted)throw new AppError('DATABASE_CANCELLED');
  const remaining=deadline-performance.now();if(remaining<=0)throw new AppError('DATABASE_RUNTIME');
  const socket=new Socket(),client=new Client({stream:socket,host:'127.0.0.1',port:config.port,user:'observanda_admin',password:config.adminPassword,database,options:adminSessionOptions({checking}),connectionTimeoutMillis:Math.max(1,Math.min(5000,Math.ceil(remaining)))});
  client.on('error',()=>{});const abort=()=>socket.destroy(new AppError('DATABASE_CANCELLED'));
  signal?.addEventListener('abort',abort,{once:true});let connected=false;
  try{if(signal?.aborted)abort();await client.connect();if(signal?.aborted)throw new AppError('DATABASE_CANCELLED');connected=true;return client;}
  catch(error){
   if(signal?.aborted)throw new AppError('DATABASE_CANCELLED');
   // Windows pg_ctl can accept a recently crashed server's stale ready PID
   // before its replacement starts. Authenticate the newly selected endpoint;
   // only connection refusal or recovery-in-progress permits another attempt.
   if(!['ECONNREFUSED','57P03'].includes(error.code))throw error;
   // A server that answers that it is still starting is at work, however long
   // its recovery takes: the budget bounds silence, not progress. Each refused
   // connection adds a line to the server's log, so ask less often.
   recovering=error.code==='57P03';if(recovering)deadline=Math.max(deadline,performance.now()+RECOVERY_ANSWER_MS);
  }finally{signal?.removeEventListener('abort',abort);if(!connected){try{await client.end();}finally{socket.destroy();}}}
  if(performance.now()>=deadline)throw new AppError('DATABASE_RUNTIME');
  try{await delay(Math.min(recovering?1000:100,deadline-performance.now()),undefined,{signal});}catch(error){if(signal?.aborted)throw new AppError('DATABASE_CANCELLED');throw error;}
 }
}
export async function verifyManagedApplication(config,{signal}={}){
 if(signal?.aborted)throw new AppError('DATABASE_CANCELLED');
 const socket=new Socket(),client=new Client({stream:socket,host:'127.0.0.1',port:config.port,user:'observanda',password:config.appPassword,database:'observanda',connectionTimeoutMillis:30000,statement_timeout:30000,application_name:'Observanda startup'});
 client.on('error',()=>{});const abort=()=>socket.destroy(new AppError('DATABASE_CANCELLED'));
 signal?.addEventListener('abort',abort,{once:true});
 try{
  signal?.throwIfAborted();await client.connect();signal?.throwIfAborted();
  const result=await client.query("SELECT current_database() AS database, current_user AS role, current_setting('transaction_read_only') AS read_only");
  if(result.rows.length!==1||result.rows[0].database!=='observanda'||result.rows[0].role!=='observanda'||result.rows[0].read_only!=='off')throw new AppError('DATABASE_RUNTIME');
  signal?.throwIfAborted();
 }catch{throw new AppError(signal?.aborted?'DATABASE_CANCELLED':'DATABASE_RUNTIME');}
 finally{try{await client.end();}finally{signal?.removeEventListener('abort',abort);socket.destroy();}}
}
