// An import batch lives in its destination lab book: its originals, provenance and
// reversal travel with the records, so every lab book stays portable on its own.
import {MigrationImport} from './import-service.js';
import {MAX_BYTES} from '../model.js';

const reads=new Set(['detail','page','list','provenance','evidenceReview']);
export function migrationRequest(route,method='POST'){
 const original=/^\/api\/migration\/original\/([a-f0-9-]{36})\/(\d{1,5})\/(\d{1,5})$/.exec(route),operation=/^\/api\/migration\/import\/([A-Za-z]{1,32})$/.exec(route)?.[1];
 if(method==='GET'&&original)return {migration:'original',original:{id:original[1],index:Number(original[2]),file:Number(original[3])},method,write:false,binary:true,input:'json',limit:16384};
 // Every command reports progress when the caller asks for a stream.
 if(method==='POST'&&operation)return {migration:operation,method,write:!reads.has(operation),progress:true,input:'json',limit:MAX_BYTES};
 return null;
}
// `workspaceRoot` is the workspace holding the lab book: a source inside it (any project, lab book or the
// workspace's own data) is refused, as for the lab book itself.
export async function executeMigrationRequest(storage,selected,data,{signal,onProgress,binary,workspaceRoot}={}){
 const service=new MigrationImport(storage);
 if(!selected.original)return service.run(selected.migration,data,{signal,onProgress,forbiddenRoots:workspaceRoot?[workspaceRoot]:[]});
 const {metadata}=await storage.outline(),{name,content}=await service.download({workspaceId:metadata.id,...selected.original});
 return binary({content,download:name,mime:'application/octet-stream'});
}
