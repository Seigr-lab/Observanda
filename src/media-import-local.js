// A picture read from a folder on this computer into the media import pipeline,
// for programs that send JSON only (the agent API's records/pictures). The folder
// follows the intake rules (absolute, outside the workspace, no links), the file is
// read through the same checked reader as intake and streamed into
// MediaImports.receive, and the same media.prepare job prepares it. The media
// policy's upload limit applies as for an upload from the app.
import path from 'node:path';
import {AppError} from './errors.js';
import {MediaImports,mediaPrepareJob} from './media-imports.js';
import {intakePath} from './intake/contract.js';
import {intakeSourceFile} from './intake/source.js';
import {sourceChunks} from './migration/source-files.js';
import {jobSummary} from './jobs.js';

// Still pictures the record media pipeline prepares as images; the content itself
// is checked when it is prepared. Animated GIF is prepared as video by the app, so
// it is not a picture here.
export const LOCAL_PICTURE_EXTENSIONS=Object.freeze(['.png','.jpg','.jpeg','.webp','.avif','.bmp','.tif','.tiff','.svg']);
export const localPicturePath=value=>intakePath(value)&&LOCAL_PICTURE_EXTENSIONS.includes(path.posix.extname(value).toLowerCase());

export async function importLocalPicture(storage,data,{signal,jobs}){
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join()!=='path,source')throw new AppError('INVALID');
 if(!localPicturePath(data.path))throw new AppError('INVALID',[{field:'path'}]);
 const {sourceRoot}=await import('./intake/builder.js'),root=sourceRoot({workspace:storage},data.source),known=await intakeSourceFile(root,data.path);
 const imports=new MediaImports(storage),session=await imports.start({name:path.posix.basename(data.path),size:known.size,kind:'image'});
 const received=await imports.receive(session.id,sourceChunks(root,data.path,known,{signal}),{signal});
 const {queue,worker}=await jobs(),job=await queue.enqueue(mediaPrepareJob(received));worker.wake();
 return {id:session.id,job:jobSummary(job)};
}
