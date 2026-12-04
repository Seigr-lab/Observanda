// FTP and FTPS access to a web host for remote-site-publishing.js. FTPS
// (explicit or implicit TLS, certificate checked) is the default; plain FTP
// sends the password unencrypted and is used only when the author chose it.
import {Writable} from 'node:stream';
import {Client,FTPError} from 'basic-ftp';
import {AppError} from './errors.js';
import {contentStream} from './file-content.js';

import {FTP_SECURITY} from './server-logins.js';
export {FTP_SECURITY};
const missing=error=>error instanceof FTPError&&error.code>=550&&error.code<=553;
// Each failure says what went wrong: the server could not be reached, its
// certificate is not valid for the server name, the login was refused, the
// server refused a step (with its own reply), or an open connection was lost
// (with the cause the connection reported).
const CERTIFICATE=/CERT|SELF_SIGNED|ALTNAME|UNABLE_TO_(?:GET|VERIFY)/;
const NETWORK=new Set(['ECONNREFUSED','ECONNRESET','ECONNABORTED','EPIPE','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','EHOSTUNREACH','ENETUNREACH','ENETRESET']);
const connectionLost=error=>!(error instanceof AppError)&&!(error instanceof FTPError)&&error?.name!=='AbortError'&&(NETWORK.has(error?.code)||/^Timeout|closed|FIN packet|disconnected|transmission error/i.test(String(error?.message??'')));
const oneLine=value=>String(value).replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,300);
const withText=(code,text)=>{const error=new AppError(code);error.details=[{reply:text}];error.message+=' '+text;return error;};
const failed=(error,{open=false}={})=>{
 if(error instanceof AppError||error?.name==='AbortError')return error;
 if(error instanceof FTPError)return error.code===530?new AppError('PUBLISH_FTP_LOGIN'):withText('PUBLISH_FTP_REFUSED',oneLine(error.message));
 if(CERTIFICATE.test(String(error?.code??'')))return new AppError('PUBLISH_FTP_CERTIFICATE');
 if(connectionLost(error))return open?new AppError('PUBLISH_FTP_UNREACHABLE'):withText('PUBLISH_FTP_CONNECTION_LOST',oneLine(error.code?error.code+' '+(error.message??''):error.message));
 return new AppError('PUBLISH_FTP');
};
// A lost connection is opened again and the interrupted step repeated: every
// step can be repeated safely (uploads write the same bytes, a repeated move
// finds its source gone, removals ignore files already gone).
const RECONNECTS=3;

export class FTPTransport{
 constructor({createClient=()=>new Client(30000),reconnectDelay=attempt=>1000*(attempt+1)}={}){this.createClient=createClient;this.reconnectDelay=reconnectDelay;}
 async open(c,{signal,password}={}){
  if(!FTP_SECURITY.includes(c.security))throw new AppError('PUBLISH_CONFIG');
  if(typeof password!=='string')throw new AppError('PUBLISH_PASSWORD');
  const connect=async()=>{
   const client=this.createClient();
   try{await client.access({host:c.host,port:c.port,user:c.user,password,secure:c.security==='none'?false:c.security==='implicit'?'implicit':true,secureOptions:{servername:c.host,minVersion:'TLSv1.2'}});}
   catch(error){client.close();throw error;}
   return client;
  };
  let session=null;const abort=()=>session?.client.close();signal?.addEventListener('abort',abort,{once:true});
  try{session=new FTPSession(await connect(),connect,this.reconnectDelay,()=>signal?.removeEventListener('abort',abort),signal);}
  catch(error){signal?.removeEventListener('abort',abort);signal?.throwIfAborted();throw failed(error,{open:true});}
  return session;
 }
}

class FTPSession{
 constructor(client,connect,delay,detach,signal){this.client=client;this.connect=connect;this.delay=delay;this.detach=detach;this.signal=signal;}
 async run(operation){
  for(let attempt=0;;attempt++){
   try{return await operation(this.client);}
   catch(error){
    this.signal?.throwIfAborted();
    if(!connectionLost(error)||attempt>=RECONNECTS)throw failed(error);
    this.client.close();
    await new Promise(resolve=>setTimeout(resolve,this.delay(attempt)));this.signal?.throwIfAborted();
    try{this.client=await this.connect();}catch(again){this.signal?.throwIfAborted();if(attempt+1>=RECONNECTS||!connectionLost(again))throw failed(again);}
   }
  }
 }
 async exists(file){try{await this.client.size(file);return true;}catch(error){if(missing(error))return false;throw error;}}
 readText(file,{missing:allowMissing=false}={}){return this.run(async client=>{
  // Only a short marker is ever read. A longer file is drained, never kept,
  // and refused once the transfer has ended (a stream error would go unheard).
  const chunks=[];let size=0;
  const sink=new Writable({write(chunk,_encoding,done){size+=chunk.length;if(size<=4096)chunks.push(chunk);done();}});
  try{await client.downloadTo(sink,file);}catch(error){if(allowMissing&&missing(error))return null;throw error;}
  if(size>4096)throw new AppError('PUBLISH_OWNERSHIP');
  return Buffer.concat(chunks).toString('utf8');
 });}
 writeText(file,text){return this.run(client=>client.uploadFrom(contentStream(text),file));}
 list(directory){return this.run(async client=>(await client.list(directory)).filter(entry=>!['.','..'].includes(entry.name)).map(entry=>({name:entry.name,directory:entry.isDirectory,size:entry.size})));}
 ensureDirectory(directory){return this.ensureDirectories([directory]);}
 // ensureDir changes the working folder; every other call uses absolute paths.
 ensureDirectories(directories){return this.run(async client=>{for(const directory of directories){this.signal?.throwIfAborted();await client.ensureDir(directory);}await client.cd('/');});}
 upload(items){return this.run(async client=>{for(const {content,target} of items){this.signal?.throwIfAborted();await client.uploadFrom(contentStream(content),target);}});}
 // Repeating a finished move finds its source gone and leaves the target.
 replace(moves){return this.run(async client=>{
  for(const {from,to} of moves){
   this.signal?.throwIfAborted();
   if(!await this.exists(from))continue;
   try{await client.rename(from,to);}
   catch(error){if(!missing(error)||!await this.exists(to))throw error;await client.remove(to);await client.rename(from,to);}
  }
 });}
 remove(files){return this.run(async client=>{for(const file of files){this.signal?.throwIfAborted();await client.remove(file,true);}});}
 // Only an empty folder is removed; one that still holds anything (or is already gone) is left as it is.
 removeEmptyFolders(directories){return this.run(async client=>{for(const directory of directories){this.signal?.throwIfAborted();await client.removeEmptyDir(directory).catch(()=>{});}});}
 removeTree(directory){return this.run(async client=>{try{await client.removeDir(directory);}catch(error){if(!missing(error))throw error;}await client.cd('/');});}
 async close(){this.detach();this.client.close();}
}
