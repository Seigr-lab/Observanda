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
 await assert.rejects(failing(new Error('something else')),{code:'PUBLISH_FTP'});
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
