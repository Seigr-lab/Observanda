import {withProjectCollectionDirectory} from './project-collection-directory.js';
// Scope discovery uses the workspace directory and each project's book
// directory. Every catalogue is authenticated through its own access owner.
import {ProjectSessionOwner} from './project-session-owner.js';
import {LabBookRegistry} from './lab-book-registry.js';
import {LabBookRouter} from './lab-book-router.js';
import {LabBookAccessSession} from './lab-book-access-session.js';
import {readAccess} from './access.js';
import {clearVault} from './encryption.js';
import {AppError} from './errors.js';
import {createCatalogueConnections} from './catalogue-connections.js';
import {withQueryCacheScope} from './query-cache-scope.js';
import {validProjectTools} from './web/project-tools.js';
import {openLabBooks} from './lab-book-visits.js';
import {locatedOnce,withWalkLocations} from './walk-locations.js';
// The modules a project uses, from the project's current entry (the same one its lab books report).
async function currentProjectTools(books){
 const tools=(await books.projectEntry()).tools??[];if(!validProjectTools(tools))throw new AppError('FORMAT');return tools;
}
// Final checks wait mostly for files and the database, so a few run together.
const CLOSING_CHECKS_AT_ONCE=4;
const accessCodes=new Set(['ACCESS_LOCKED','ACCESS_DENIED','ACCESS_WAIT','AUTH','DEVICE_UNKNOWN']);
const unavailableCodes=new Set([...accessCodes,'STORAGE_PROJECT_BUSY','LAB_BOOK_IMPORT_PENDING','LAB_BOOK_MOVE_PENDING','STORAGE_INCOMPLETE']);
export function projectRecordCollection(application,client,check){
 return async(consume,{workspaceId,query,scope,signal,selection=null,namespaces=null,workspaceStock=false,includeBooks=true,includeOwner=()=>true,onUnavailable=null,concurrentBooks=1,concurrentProjects=1,projectModules=false})=>{
  if(typeof projectModules!=='boolean')throw new AppError('INVALID');
  if(![concurrentBooks,concurrentProjects].every(value=>Number.isSafeInteger(value)&&value>=1&&value<=8)||concurrentBooks*concurrentProjects>8)throw new AppError('INVALID');
  const registry=await application.registry();
  return withProjectCollectionDirectory(registry,{workspaceId,query,scope,selection,namespaces,workspaceStock,signal},async directory=>{
  // The directory already owns its pinned read. Keep access rechecks on
  // separate request-owned connections so nested project/book reads cannot
  // queue behind that snapshot. Reuse never extends a check's transaction.
  const connections=createCatalogueConnections(application.workspace);
  try{return await connections.run(async()=>{
  const checks=[];
  // During the walk each project's location is read once, also by the checks of
  // the project that asked (walk-locations.js); the final checks read them anew.
  const walkRegistry=locatedOnce(registry);
  await check();signal?.throwIfAborted();
  if(directory.includeRoot&&includeOwner({workspaceId:registry.workspaceId,projectId:null,labBookId:null})&&(!namespaces||namespaces.has(registry.workspaceId)))await withQueryCacheScope(application,client,[],async()=>consume(application.workspace,{workspaceId:registry.workspaceId,projectId:null,labBookId:null},await directory.ownerScope(null)??directory.chosen));
  // Projects are read one at a time unless the caller allows several, as for lab books.
  const visitProject=async entry=>{
   const selectedScope=await directory.ownerScope(entry);
   signal?.throwIfAborted();await check();
   await application.tracked(async()=>{
    const owner=new ProjectSessionOwner(application,client,entry.projectId,{check,recoverRenames:false,registry:async()=>walkRegistry});let admitted=false;
    const unavailable=async(error,address)=>{if(!onUnavailable||!unavailableCodes.has(error.code))return false;await check();await onUnavailable(error,address);return true;};
    try{
     await owner.use(async project=>{
      admitted=true;
      const books=new LabBookRegistry(project),stamp=await books.version(),current=()=>owner.check();
      // With projectModules, every address in this project names the modules the project uses.
      const modules=projectModules?{projectTools:await currentProjectTools(books)}:{};
      if(includeOwner({workspaceId:entry.namespaceId,projectId:entry.projectId,labBookId:null,...modules})&&(!namespaces||namespaces.has(entry.namespaceId)))await consume(project,{workspaceId:entry.namespaceId,projectId:entry.projectId,labBookId:null,projectTitle:entry.summary.title,...modules},selectedScope);
      if(includeBooks)await books.inspect(async bookView=>{
      const selectedBooks=async function*(){if(namespaces){for(const id of [...namespaces].sort()){const row=await bookView.get(id,{index:'namespace'});if(row?.state==='active')yield row.entry;}}else if(selectedScope?.notebookIds){const values=[];for(const id of selectedScope.notebookIds){const row=await bookView.get(id);if(row?.state==='active')values.push(row.entry);}yield* values.sort((a,b)=>a.namespaceId<b.namespaceId?-1:1);}else for await(const row of bookView.entries({index:'namespace',signal}))if(row.state==='active')yield row.entry;};
      // Lab books are visited one at a time unless the caller's results do not depend on the
      // order they arrive in; each is still admitted and checked again at the end on its own.
      const visitBook=async book=>{
       if(!includeOwner({workspaceId:book.namespaceId,projectId:entry.projectId,labBookId:book.labBookId,...modules})||selectedScope?.notebookIds&&!selectedScope.notebookIds.has(book.labBookId)||namespaces&&!namespaces.has(book.namespaceId))return;
       signal?.throwIfAborted();await current();
       const access=new LabBookAccessSession(application,client,project,book.labBookId,current);let vault,accessEtag,bookRoot,bookAdmitted=false;
       try{
        const router=new LabBookRouter(books,{authorize:async()=>{await access.check();return true;},unlock:async(value,saved)=>{bookRoot=value.root;accessEtag=saved.etag;return vault=await access.key(value.root);}});
        // Lab books open in all walks together are bounded (lab-book-visits.js).
        await openLabBooks.run(()=>application.tracked(()=>router.withLabBook(book.labBookId,storage=>{bookAdmitted=true;return withQueryCacheScope(application,client,[access.expected],()=>consume(storage,{workspaceId:book.namespaceId,projectId:entry.projectId,labBookId:book.labBookId,projectTitle:entry.summary.title,...modules},selectedScope));}),entry.projectId,book.labBookId),{signal});
        const assertBook=async()=>{await access.check();if((await readAccess(bookRoot)).etag!==accessEtag)throw access.error(new AppError('ACCESS_LOCKED'));};
        await assertBook();checks.push(assertBook);
       }catch(error){const failure=access.error(error);if(bookAdmitted||!await unavailable(failure,{workspaceId:book.namespaceId,projectId:entry.projectId,labBookId:book.labBookId,projectTitle:entry.summary.title}))throw failure;}finally{await clearVault(vault);}
      };
      const pending=selectedBooks();let failure=null;
      const worker=async()=>{while(!failure){let next;try{next=await pending.next();}catch(error){failure??={error};return;}if(next.done)return;try{await visitBook(next.value);}catch(error){failure??={error};}}};
      try{await Promise.all(Array.from({length:concurrentBooks},worker));}finally{await pending.return();}
      if(failure)throw failure.error;
      });
      if(await books.version()!==stamp)throw new AppError('RECORD_QUERY_CURSOR');
      checks.push(async()=>{await current();const fresh=new ProjectSessionOwner(application,client,entry.projectId,{check:current,recoverRenames:false,registry:async()=>locatedOnce(registry)});try{await fresh.use(async parent=>{if(await new LabBookRegistry(parent).version()!==stamp)throw new AppError('RECORD_QUERY_CURSOR');},{locationOnly:true});}finally{await fresh.close();}});
     },{locationOnly:true});
    }catch(error){if(accessCodes.has(error.code))error.projectId??=entry.projectId;if(admitted||!await unavailable(error,{workspaceId:entry.namespaceId,projectId:entry.projectId,labBookId:null,projectTitle:entry.summary.title}))throw error;}finally{await owner.close();}
   },entry.projectId);
  };
  const projects=directory.projects();let failure=null;
  const worker=async()=>{while(!failure){let next;try{next=await projects.next();}catch(error){failure??={error};return;}if(next.done)return;try{await visitProject(next.value);}catch(error){failure??={error};}}};
  try{await withWalkLocations(walkRegistry,()=>Promise.all(Array.from({length:concurrentProjects},worker)));}finally{await projects.return();}
  if(failure)throw failure.error;
  // The final checks locate every project anew, once for this stage; the revision is compared after them.
  await withWalkLocations(locatedOnce(registry),async()=>{
   let next=0,failure=null;
   const verify=async()=>{while(!failure&&next<checks.length){const check=checks[next++];try{signal?.throwIfAborted();await check();}catch(error){failure??={error};}}};
   await Promise.all(Array.from({length:CLOSING_CHECKS_AT_ONCE},verify));if(failure)throw failure.error;
  });
  if(await registry.version()!==directory.revision)throw new AppError('RECORD_QUERY_CURSOR');await check();
  });}finally{await connections.close();}
  });
 };
}
