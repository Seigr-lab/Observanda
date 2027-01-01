// A sorted query result starts in memory and moves to the encrypted cache
// files only when it outgrows a small limit. Most results are a few rows:
// creating, proving and removing a set of files for each of them costs far
// more than the query, above all when the workspace is on a network drive.
// The sorter seals every frame before it reaches this store, so the bytes
// held here are as encrypted as the bytes in the files.
import {randomUUID} from 'node:crypto';
import {openQueryCacheFiles} from './query-cache-files.js';
import {QueryCachePressure} from './query-result-sort.js';
import {detachedQueryCache} from './query-cache-detached.js';
import {AppError} from './errors.js';
export const QUERY_SPOOL_BYTES=1024*1024;
const FILES=['a.data','a.runs','b.data','b.runs','pages'],PART=512*1024;
const whole=value=>Number.isSafeInteger(value)&&value>=0;
export async function openQueryCacheSpool(workspace,{check=()=>{},signal}={},{open=openQueryCacheFiles,limit=QUERY_SPOOL_BYTES}={}){
 check();const held=new Map(FILES.map(file=>[file,{bytes:Buffer.alloc(0),size:0}]));let files=null,closed=false,closing;
 const used=()=>[...held.values()].reduce((sum,value)=>sum+value.size,0);
 const usable=()=>{check();if(closed)throw new QueryCachePressure();};
 // Everything held so far is copied before the files take over; a failure closes them and ends the result.
 async function spill(){
  const target=await detachedQueryCache(()=>open(workspace,{check,signal}));
  try{for(const [file,value] of held)for(let at=0;at<value.size;at+=PART)await target.write(file,at,value.bytes.subarray(at,Math.min(value.size,at+PART)));}
  catch(error){await target.close();throw error;}
  held.clear();files=target;
 }
 return {id:randomUUID(),
  async assertNamed(){usable();await files?.assertNamed();},
  async read(file,at,size){
   usable();if(files)return files.read(file,at,size);const value=held.get(file);
   if(!value||!whole(at)||!whole(size)||at+size>value.size)throw new AppError('CATALOGUE_DAMAGED');return Buffer.from(value.bytes.subarray(at,at+size));
  },
  async write(file,at,data){
   usable();const value=held.get(file);
   if(!files){
    if(!value||!Buffer.isBuffer(data)||!whole(at)||at>value.size)throw new QueryCachePressure();const size=Math.max(value.size,at+data.length);
    if(used()-value.size+size<=limit){
     if(size>value.bytes.length){const grown=Buffer.alloc(Math.min(limit,Math.max(size,value.bytes.length*2,4096)));value.bytes.copy(grown,0,0,value.size);value.bytes=grown;}
     data.copy(value.bytes,at);value.size=size;return;
    }
    await spill();
   }
   await files.write(file,at,data);
  },
  async truncate(file,size){usable();if(files)return files.truncate(file,size);const value=held.get(file);if(!value||!whole(size)||size>value.size)throw new QueryCachePressure();value.size=size;},
  async finish(){usable();await files?.finish();},
  close(){closed=true;held.clear();return closing??=Promise.resolve(files?.close());}
 };
}
