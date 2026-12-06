import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {connect} from 'node:net';
import {once} from 'node:events';
import {idleSocketTimeout} from '../src/http-idle-timeout.js';

async function serve(t,handler){
 const server=createServer(handler);idleSocketTimeout(server,100);
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;
}
const post=(port,body)=>new Promise((resolve,reject)=>{const req=request({port,host:'127.0.0.1',method:'POST',path:'/',headers:{'Content-Type':'text/plain'}},res=>{let text='';res.setEncoding('utf8');res.on('data',part=>text+=part);res.on('end',()=>resolve(text));});req.on('error',reject);req.end(body);});

// A request the server takes longer than the idle limit to answer (a database that is still
// starting) keeps its connection, so the client receives the answer and never re-sends it.
test('a complete request keeps its connection while the server prepares a slow answer',async t=>{
 let received=0;
 const port=await serve(t,(req,res)=>{received++;req.resume();req.on('end',()=>setTimeout(()=>res.end('answer'),350));});
 assert.equal(await post(port,'open'),'answer');assert.equal(received,1);
});

// A client that stops sending its request, or leaves its connection idle, is still closed.
test('a stalled request and an idle connection are closed after the idle limit',async t=>{
 let handled=0;
 const port=await serve(t,(req,res)=>{handled++;req.resume();req.on('end',()=>res.end('done'));});
 const stalled=connect(port,'127.0.0.1');await once(stalled,'connect');
 stalled.write('POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 10\r\n\r\nabc');
 const started=Date.now();await once(stalled,'close');assert.ok(Date.now()-started<2000);assert.equal(handled,1);
 const idle=connect(port,'127.0.0.1');await once(idle,'connect');await once(idle,'close');
});
