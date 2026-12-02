// Project media and fonts keep their original bytes, policy and processing jobs
// with the same owner as the project that authors or publishes them.
import {WorkspaceFonts} from './workspace-fonts.js';
import {MAX_FONT_BYTES} from './font-inspector.js';
import {MediaStore} from './media.js';
import {MediaImports,mediaPrepareJob} from './media-imports.js';
import {MediaPolicy} from './media-policy.js';
import {mediaDetails,mediaThumbnail} from './media-details.js';
import {recordCaptionText} from './record-media-caption-file.js';
import {diskSpace} from './file-content.js';
import {jobSummary} from './jobs.js';
import {researchId} from './web/research-reference.js';
import {AppError} from './errors.js';
export function projectAssetRequest(route,method='POST'){
 const operation=route.slice(5),font=/^fonts\/(custom-[a-f0-9]{64})$/.exec(operation),media=/^media\/([a-f0-9-]{36})$/.exec(operation),original=/^media-imports\/original\/([a-f0-9-]{36})$/.exec(operation),receive=/^media-imports\/receive\/([a-f0-9-]{36})$/.exec(operation),facts=/^media\/([a-f0-9-]{36})\/(details|thumbnail-(160|320|640))$/.exec(operation),captions=/^media\/([a-f0-9-]{36})\/captions\/([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/.exec(operation);
 const request=(write,input='json',binary=false)=>({asset:operation,write,input,binary,method,limit:65536});
 // Gallery thumbnails and technical details of a project's media, as for the workspace.
 if(method==='GET'&&facts&&researchId(facts[1]))return request(false,'json',facts[2]!=='details');
 // A caption track of a video, read from the record that holds it, as for the workspace.
 if(method==='GET'&&captions&&researchId(captions[1]))return request(false,'json',true);
 if(method==='GET'&&(operation==='fonts'||operation==='media-policy'||font||media&&researchId(media[1])||original&&researchId(original[1])))return request(false,'json',!!(font||media||original));
 if(method==='POST'){
  if(operation==='fonts/import'||/^media\/(image|audio|video|file)$/.test(operation)||receive&&researchId(receive[1]))return request(true,'stream');
  if(['fonts/update','media-policy','media-imports/start','media-imports/import-local','media-imports/finish','media-imports/cancel','media-imports/retry','media-imports/list','media-imports/job'].includes(operation))return request(!['media-imports/list','media-imports/job'].includes(operation));
 }
 return null;
}
export async function executeProjectAsset(storage,request,data,{signal,stream,query,contentLength,binary,jobs}={}){
 const operation=request.asset;signal?.throwIfAborted();
 if(operation==='media-policy'){const policy=new MediaPolicy(storage);return request.method==='GET'?policy.read():policy.save(data.policy,data.etag);}
 if(operation.startsWith('fonts')){
  const fonts=new WorkspaceFonts(storage);
  if(operation==='fonts')return fonts.list();
  if(operation==='fonts/update')return fonts.update(data.id,data);
  if(operation==='fonts/import'){
   if(!['true','false'].includes(query.embed))throw new AppError('INVALID');const chunks=[];let size=0;
   for await(const chunk of stream){signal?.throwIfAborted();size+=chunk.length;if(size>MAX_FONT_BYTES)throw new AppError('FONT_INVALID');chunks.push(chunk);}return fonts.import(Buffer.concat(chunks),{embed:query.embed==='true',signal});
  }
  const font=await fonts.get(operation.slice(6));try{return await binary({content:font.bytes,mime:'font/'+font.faces[0].file.split('.').at(-1)});}finally{font.bytes.fill(0);}
 }
 if(operation.startsWith('media-imports/')){
  const imports=new MediaImports(storage),method=operation.slice(14);
  if(method.startsWith('original/')){const {session,content}=await imports.original(method.slice(9));return binary({content,mime:'application/octet-stream',download:session.name});}
  if(method.startsWith('receive/'))return imports.receive(method.slice(8),stream,{signal});
  if(method==='start')return imports.start(data);
  // A picture from a folder on this computer, for agents: received and queued like an upload.
  if(method==='import-local'){const {importLocalPicture}=await import('./media-import-local.js');return importLocalPicture(storage,data,{signal,jobs});}
  const owner=await jobs(),{queue,worker}=owner;
  if(method==='list'){const page=await imports.page(data);for(const item of page.items)item.job=jobSummary(await queue.read(item.id));return page;}
  if(method==='finish'){const session=await imports.read(data.id);if(!session.source)throw new AppError('MATERIAL_INCOMPLETE');const job=await queue.enqueue(mediaPrepareJob(session));worker.wake();return {job:jobSummary(job)};}
  const job=await queue.read(data.id);if(!job||job.type!=='media.prepare')throw new AppError('NOT_FOUND');await queue.authorize(job);if(method==='job')return {job:jobSummary(job)};const next=await queue.control(job.id,method);if(method==='cancel')worker.cancel(job.id);else worker.wake();return {job:jobSummary(next)};
 }
 const facts=/^media\/([a-f0-9-]{36})\/(details|thumbnail-(160|320|640))$/.exec(operation);
 const captions=/^media\/([a-f0-9-]{36})\/captions\/([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/.exec(operation);
 if(captions){
  const reference=query?.revision!==undefined?{revision:query.revision,source:{kind:query.sourceKind,...(query.sourceId!==undefined?{id:query.sourceId}:{})}}:{};
  const text=await recordCaptionText(storage,{recordId:query?.record,attachmentId:captions[1],language:captions[2],...reference},{signal});
  return binary({content:Buffer.from(text),mime:'text/vtt; charset=utf-8'});
 }
 if(facts){const store=new MediaStore(storage);if(facts[2]==='details')return mediaDetails(store,facts[1],{signal});const thumbnail=await mediaThumbnail(store,facts[1],Number(facts[3]),{signal});return binary({content:thumbnail.bytes,mime:thumbnail.mime});}
 const media=new MediaStore(storage),id=operation.slice(6);
 if(request.method==='GET'){const asset=await media.get(id,{streamed:true});return binary({content:asset.bytes,mime:asset.mime,...(asset.kind==='file'?{download:asset.name}:{})});}
 const policy=(await new MediaPolicy(storage).read()).policy,size=Number(contentLength??0);
 if(policy.maxUploadBytes&&size>policy.maxUploadBytes)throw new AppError('MEDIA_LIMIT');if(Number.isSafeInteger(size)&&size>0)await diskSpace(storage.root,size,policy.reserveBytes);
 return media.import(stream,id,{signal,name:query.name});
}
