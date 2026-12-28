import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,realpath} from 'node:fs/promises';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {launchService} from '../desktop/service-process.js';

const work=fileURLToPath(new URL('../.local/probes/work/',import.meta.url));

test('standalone desktop service keeps IPC without Electron node mode, inherited Node arguments or a certificate check override, in its own folder',{timeout:15000},async t=>{
 await mkdir(work,{recursive:true});const parent=await realpath(work),directory=await mkdtemp(path.join(parent,'observanda-service-process-')),file=path.join(directory,'service with spaces.mjs');let child;
 t.after(async()=>{if(child&&child.exitCode===null&&child.signalCode===null){const ended=once(child,'close');child.kill();await ended;}assert.equal(path.dirname(directory),parent);assert.ok(path.basename(directory).startsWith('observanda-service-process-'));await rm(directory,{recursive:true,force:true});});
 await writeFile(file,`process.send({ready:true,options:process.env.NODE_OPTIONS??null,nodeMode:process.env.ELECTRON_RUN_AS_NODE??null,certificates:process.env.NODE_TLS_REJECT_UNAUTHORIZED??null,folder:process.cwd(),arguments:process.execArgv});process.once('message',value=>process.send({ack:value.id},()=>process.disconnect()));`);
 child=launchService(process.execPath,file,{...process.env,NODE_OPTIONS:'--require nonexistent-module',ELECTRON_RUN_AS_NODE:'1',NODE_TLS_REJECT_UNAUTHORIZED:'0'});child.stdout.resume();child.stderr.resume();
 const exited=once(child,'exit'),[ready]=await once(child,'message');assert.deepEqual(ready,{ready:true,options:null,nodeMode:null,certificates:null,folder:directory,arguments:[]});
 const reply=once(child,'message');child.send({id:'shutdown-check'});assert.deepEqual((await reply)[0],{ack:'shutdown-check'});assert.deepEqual(await exited,[0,null]);
});

test('a missing standalone runtime reports an error without launching a fallback',async()=>{
 const child=launchService(path.join(work,'observanda-missing-runtime','node'),'unused',process.env),closed=once(child,'close').catch(()=>{});
 const error=await new Promise(resolve=>child.once('error',resolve));assert.equal(error.code,'ENOENT');await closed;assert.equal(child.pid,undefined);
});
