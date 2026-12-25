import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FTPError} from 'basic-ftp';
import {FTPTransport} from '../src/ftp-transfer.js';

// A stand-in for the FTP client: a server whose rename never overwrites, as
// many FTP servers behave, so replacing a file must remove the target first.
function client(){
 const files=new Map(),calls=[];let cwd='/';
 const missing=()=>new FTPError({code:550,message:'550 Not found'});
 const value={calls,files,
  async access(options){calls.push(['access',options]);},
  async size(file){if(!files.has(file))throw missing();return files.get(file).length;},
  async downloadTo(sink,file){if(!files.has(file))throw missing();await new Promise((resolve,reject)=>sink.write(files.get(file),error=>error?reject(error):resolve()));},
  async uploadFrom(stream,file){const chunks=[];for await(const chunk of stream)chunks.push(chunk);files.set(file,Buffer.concat(chunks));calls.push(['upload',file]);},
  async list(){return [];},
  async ensureDir(directory){calls.push(['ensureDir',directory]);cwd=directory;},
  async cd(directory){cwd=directory;calls.push(['cd',directory]);},
  async rename(from,to){if(!files.has(from))throw missing();if(files.has(to))throw new FTPError({code:553,message:'553 exists'});files.set(to,files.get(from));files.delete(from);calls.push(['rename',from,to]);},
  async remove(file,ignore){if(!files.has(file)){if(ignore)return;throw missing();}files.delete(file);calls.push(['remove',file]);},
  async removeDir(directory){calls.push(['removeDir',directory]);},
  async removeEmptyDir(directory){if([...files.keys()].some(name=>name.startsWith(directory+'/')))throw new FTPError({code:550,message:'550 Directory not empty'});calls.push(['removeEmptyDir',directory]);},
  close(){calls.push(['close']);},
  get cwd(){return cwd;}};
 return value;
}
const host={host:'example.org',port:21,user:'site',directory:'/public_html'};

test('FTPS is used by default with the certificate checked for the host name, plain FTP only when chosen',async()=>{
 for(const [security,secure] of [['explicit',true],['implicit','implicit'],['none',false]]){
  const c=client(),session=await new FTPTransport({createClient:()=>c}).open({...host,security},{password:'secret'});
  const [,options]=c.calls[0];assert.equal(options.secure,secure);assert.equal(options.secureOptions.servername,'example.org');assert.equal(options.secureOptions.minVersion,'TLSv1.2');assert.equal(options.password,'secret');
  await session.close();assert.deepEqual(c.calls.at(-1),['close']);
 }
 await assert.rejects(new FTPTransport({createClient:client}).open({...host,security:'tls'},{password:'x'}),{code:'PUBLISH_CONFIG'});
 await assert.rejects(new FTPTransport({createClient:client}).open({...host,security:'explicit'}),{code:'PUBLISH_PASSWORD'});
 // Each failure says what went wrong.
 const failing=thrown=>{const c=client();c.access=async()=>{throw thrown;};return new FTPTransport({createClient:()=>c}).open({...host,security:'explicit'},{password:'wrong'});};
 await assert.rejects(failing(new FTPError({code:530,message:'530 Login authentication failed'})),{code:'PUBLISH_FTP_LOGIN'});
 await assert.rejects(failing(Object.assign(new Error("Hostname/IP does not match certificate's altnames"),{code:'ERR_TLS_CERT_ALTNAME_INVALID'})),{code:'PUBLISH_FTP_CERTIFICATE'});
 await assert.rejects(failing(Object.assign(new Error('self-signed certificate'),{code:'DEPTH_ZERO_SELF_SIGNED_CERT'})),{code:'PUBLISH_FTP_CERTIFICATE'});
 await assert.rejects(failing(Object.assign(new Error('connect ECONNREFUSED'),{code:'ECONNREFUSED'})),{code:'PUBLISH_FTP_UNREACHABLE'});
 await assert.rejects(failing(new Error('Timeout (control socket)')),{code:'PUBLISH_FTP_UNREACHABLE'});
 await assert.rejects(failing(new Error('something else')),error=>error.code==='PUBLISH_FTP'&&error.details[0].reply==='something else'&&error.message.endsWith('The connection reported: something else'));
 // A refused step carries the server's own reply, on one line.
 const c=client();c.uploadFrom=async()=>{throw new FTPError({code:553,message:'553 Prohibited file name:\r\n.observanda-owner'});};
 const session=await new FTPTransport({createClient:()=>c}).open({...host,security:'explicit'},{password:'secret'});
 await assert.rejects(session.writeText('/.observanda-owner','owner'),error=>error.code==='PUBLISH_FTP_REFUSED'&&error.details[0].reply==='553 Prohibited file name: .observanda-owner'&&error.message.endsWith('The server replied: 553 Prohibited file name: .observanda-owner'));
 await session.close();
});

test('files are replaced in place on servers that refuse to rename over an existing file, and a repeated move is harmless',async()=>{
 const c=client(),session=await new FTPTransport({createClient:()=>c}).open({...host,security:'explicit'},{password:'secret'});
 assert.equal(await session.readText('/public_html/.observanda-owner',{missing:true}),null);
 await session.writeText('/public_html/.observanda-owner','owner');assert.equal(await session.readText('/public_html/.observanda-owner'),'owner');
 await session.ensureDirectories(['/public_html/a/b']);assert.deepEqual(c.calls.filter(call=>call[0]==='ensureDir'||call[0]==='cd').slice(-2),[['ensureDir','/public_html/a/b'],['cd','/']]);
 c.files.set('/public_html/index.html',Buffer.from('old'));
 await session.upload([{content:'new',target:'/public_html/.up/index.html'}]);
 await session.replace([{from:'/public_html/.up/index.html',to:'/public_html/index.html'}]);
 assert.equal(c.files.get('/public_html/index.html').toString(),'new');assert.equal(c.files.has('/public_html/.up/index.html'),false);
 await session.replace([{from:'/public_html/.up/index.html',to:'/public_html/index.html'}]);
 assert.equal(c.files.get('/public_html/index.html').toString(),'new');
 await session.remove(['/public_html/index.html','/public_html/never-existed.html']);assert.equal(c.files.has('/public_html/index.html'),false);
 // Emptied folders are removed one by one; a folder that still holds a file is refused by the server and stays.
 c.files.set('/public_html/notes/kept.html',Buffer.from('kept'));await session.removeEmptyFolders(['/public_html/emptied','/public_html/notes']);
 assert.deepEqual(c.calls.filter(call=>call[0]==='removeEmptyDir'),[['removeEmptyDir','/public_html/emptied']]);assert.ok(c.files.has('/public_html/notes/kept.html'));
 c.files.set('/public_html/.observanda-owner',Buffer.alloc(5000,'x'));await assert.rejects(session.readText('/public_html/.observanda-owner'),{code:'PUBLISH_OWNERSHIP'});
 await session.close();
});

test('a connection lost during a transfer is opened again and the step repeated; one that stays lost says so with its cause',async()=>{
 // The first connection drops while the server confirms an upload; the next one works.
 const clients=[];let drops=1;
 const create=()=>{const c=client();clients.push(c);const upload=c.uploadFrom;c.uploadFrom=async(stream,file)=>{if(drops>0){drops--;throw new Error('Timeout (control socket)');}return upload(stream,file);};return c;};
 const transport=new FTPTransport({createClient:create,reconnectDelay:()=>0});
 const session=await transport.open({...host,security:'explicit'},{password:'secret'});
 await session.upload([{content:'<p>page</p>',target:'/public_html/index.html'},{content:'body{}',target:'/public_html/site.css'}]);
 assert.equal(clients.length,2);assert.deepEqual(clients[0].calls.at(-1),['close']);
 assert.equal(clients[1].files.get('/public_html/index.html').toString(),'<p>page</p>');assert.equal(clients[1].files.get('/public_html/site.css').toString(),'body{}');
 assert.equal(clients[1].calls.filter(call=>call[0]==='access').length,1);
 await session.close();
 // A connection that keeps dropping is given up after a few new connections, with what the connection reported.
 drops=Infinity;const failing=await transport.open({...host,security:'explicit'},{password:'secret'}),before=clients.length;
 await assert.rejects(failing.writeText('/public_html/.observanda-owner','owner'),error=>error.code==='PUBLISH_FTP_CONNECTION_LOST'&&error.details[0].reply==='Timeout (control socket)'&&error.message.endsWith('The connection reported: Timeout (control socket)'));
 assert.equal(clients.length-before,5);
 // A refusal is the server's answer, not a lost connection: it is not repeated.
 const refusing=client(),count=clients.length;refusing.uploadFrom=async()=>{throw new FTPError({code:552,message:'552 Disk quota exceeded'});};
 const refused=await new FTPTransport({createClient:()=>{clients.push(refusing);return refusing;},reconnectDelay:()=>0}).open({...host,security:'explicit'},{password:'secret'});
 await assert.rejects(refused.writeText('/public_html/index.html','x'),{code:'PUBLISH_FTP_REFUSED'});assert.equal(clients.length,count+1);
});

test('a file whose data connection failed, or that the server refused for now, is sent again; any other stop says what was reported',async()=>{
 // Each file travels over its own data connection; the client reports its failures in words.
 for(const thrown of [new Error('Upload should begin but no data connection is available.'),new Error('Timeout when trying to open data connection to 192.0.2.1:40000'),new FTPError({code:425,message:'425 Unable to build data connection'}),new FTPError({code:421,message:'421 Too many connections'}),Object.assign(new Error('decryption failed or bad record mac'),{code:'ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC'})]){
  const clients=[];let drops=1;
  const create=()=>{const c=client();clients.push(c);const upload=c.uploadFrom;c.uploadFrom=async(stream,file)=>{if(drops>0){drops--;throw thrown;}return upload(stream,file);};return c;};
  const session=await new FTPTransport({createClient:create,reconnectDelay:()=>0}).open({...host,security:'explicit'},{password:'secret'});
  await session.upload([{content:'<p>page</p>',target:'/public_html/index.html'}]);
  assert.equal(clients.length,2,thrown.message);assert.equal(clients[1].files.get('/public_html/index.html').toString(),'<p>page</p>');
  await session.close();
 }
 // A host that limits how often one account connects refuses the new login of an account it has just
 // accepted with 530, as for a wrong password; that refusal is waited out like a lost connection.
 {
  const clients=[];let drops=1,refusals=2;
  const create=()=>{const c=client();clients.push(c);const access=c.access;c.access=async options=>{if(clients.length>1&&refusals>0){refusals--;throw new FTPError({code:530,message:'530 Login authentication failed'});}return access(options);};const upload=c.uploadFrom;c.uploadFrom=async(stream,file)=>{if(drops>0){drops--;throw new Error('Server closed connection unexpectedly.');}return upload(stream,file);};return c;};
  const session=await new FTPTransport({createClient:create,reconnectDelay:()=>0}).open({...host,security:'explicit'},{password:'secret'});
  await session.upload([{content:'<p>page</p>',target:'/public_html/index.html'}]);
  assert.equal(clients.at(-1).files.get('/public_html/index.html').toString(),'<p>page</p>');await session.close();
  // A new login refused every time is reported as a connection that could not be opened again, with the server's reply.
  clients.length=0;refusals=Infinity;drops=1;const refusing=await new FTPTransport({createClient:create,reconnectDelay:()=>0}).open({...host,security:'explicit'},{password:'secret'});
  await assert.rejects(refusing.upload([{content:'x',target:'/public_html/a.html'}]),error=>error.code==='PUBLISH_FTP_CONNECTION_LOST'&&error.details[0].reply==='530 Login authentication failed');
  // A first login refused with 530 is still a wrong user name or password.
  const wrong=client();wrong.access=async()=>{throw new FTPError({code:530,message:'530 Login authentication failed'});};
  await assert.rejects(new FTPTransport({createClient:()=>wrong}).open({...host,security:'explicit'},{password:'x'}),{code:'PUBLISH_FTP_LOGIN'});
 }
 // A failure of no known kind is not repeated, and the cause the client reported is kept.
 const c=client();c.uploadFrom=async()=>{throw new Error("PASV returned another host (198.51.100.7) for data transfer");};
 const created=[];const session=await new FTPTransport({createClient:()=>{created.push(c);return c;},reconnectDelay:()=>0}).open({...host,security:'explicit'},{password:'secret'});
 await assert.rejects(session.upload([{content:'x',target:'/public_html/a.html'}]),error=>error.code==='PUBLISH_FTP_STOPPED'&&error.details[0].reply==='PASV returned another host (198.51.100.7) for data transfer'&&error.message.endsWith('The connection reported: PASV returned another host (198.51.100.7) for data transfer'));
 assert.equal(created.length,1);await session.close();
});
