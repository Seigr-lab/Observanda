// Clearing Cloudflare's cache after a publication: exactly the public addresses of the files the
// publication sent or changed, and of the files it removed, so visitors get the new pages at once.
// A page's index.html is also reached at its folder's address, which is cleared too. A failure
// never fails the publication: it is reported as its own line, and the live check runs as before.
import {AppError,safeError} from '../errors.js';
import {LocalExportManifest} from '../local-export-manifest.js';

// The files a publication record lists, as path → checksum.
export async function publishedFiles(workspace,inventory){
 const files=new Map();if(!inventory?.root)return files;
 for await(const row of new LocalExportManifest(workspace).entries(inventory))files.set(row.path,row.sha256);
 return files;
}
// What changed between two publications: the paths sent new or changed, and those removed.
export function changedPaths(before,after){
 const changed=[],removed=[];
 for(const [path,sha256] of after)if(before.get(path)!==sha256)changed.push(path);
 for(const path of before.keys())if(!after.has(path))removed.push(path);
 return {changed:changed.sort(),removed:removed.sort()};
}
// The public addresses of these paths below the website's public address. index.html is also
// cleared at its folder's address (https://example.org/notes/ for notes/index.html). Pages ask for
// a stylesheet or script by an address that names its content (style.css?v=…,
// website-asset-fingerprints.js), and Cloudflare keeps each address apart: with the file's checksum
// in versions (path → sha256), that address is cleared too.
export function purgeAddresses(base,paths,versions=new Map()){
 let root;try{root=new URL(base.endsWith('/')?base:base+'/');}catch{return [];}
 if(root.protocol!=='https:'||root.username||root.password||root.search||root.hash)return [];
 const urls=new Set();
 for(const path of paths){
  if(typeof path!=='string'||!path||path.startsWith('/')||path.split('/').some(part=>part===''||part==='.'||part==='..'))continue;
  const url=new URL(path.split('/').map(encodeURIComponent).join('/'),root);
  if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))continue;
  urls.add(url.href);
  const sha256=versions.get(path);
  if(/\.(?:css|m?js)$/i.test(path)&&/^[a-f0-9]{64}$/.test(sha256??''))urls.add(url.href+'?v='+sha256.slice(0,12));
  if(path==='index.html'||path.endsWith('/index.html'))urls.add(new URL(path.slice(0,-'index.html'.length).split('/').map(encodeURIComponent).join('/'),root).href);
 }
 return [...urls];
}
const hostOf=base=>{try{return new URL(base).hostname.toLowerCase();}catch{return null;}};
// The zone a website's addresses belong to: the one its Cloudflare settings name, or the zone of
// its public address's host.
export async function websiteZone(connection,client,{settings,base,signal}){
 const name=settings.zone??hostOf(base);if(!name)throw new AppError('CLOUDFLARE_NO_ADDRESS');
 return connection.cached('zone:'+name,()=>client.zoneFor(name,{signal}));
}
// The outcome line of clearing the cache, never an exception: {state:'cleared',count} |
// {state:'nothing'} | {state:'failed',code,message,cleared}.
export async function purgeAfterPublication({connection,settings,base,paths,versions,siteId,scope='website',signal}){
 const urls=purgeAddresses(base??'',paths,versions);
 connection?.remember?.(siteId,{at:new Date().toISOString(),scope,address:base??null,urls:urls.slice(0,5000),count:urls.length});
 if(!settings?.purgeAfterPublish||!connection)return null;
 if(!urls.length)return {state:'nothing',count:0};
 try{
  const client=await connection.client(),zone=await websiteZone(connection,client,{settings,base,signal});
  const count=await connection.attempt('purge',()=>client.purge(zone.id,urls,{signal}));
  return {state:'cleared',count,zone:zone.name};
 }catch(error){
  const safe=safeError(error instanceof AppError?error:new AppError('CLOUDFLARE_UNREACHABLE'));
  return {state:'failed',code:safe.code,message:safe.message,cleared:Number.isSafeInteger(error?.cleared)?error.cleared:0,count:urls.length};
 }
}
