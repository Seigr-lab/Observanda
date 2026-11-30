// A workspace as the app builds it today: the workspace keeps only its own details, each
// project has its own store, and each lab book its own store inside its project, listed
// in the project's lab book directory. Records are saved with the same command the app
// runs. Tests that need "a lab book with records" start here.
import path from 'node:path';
import {mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createNotebook} from '../src/model.js';
import {upgradeRecord} from '../src/web/record-model.js';
import {readAccess,verifyAccess} from '../src/access.js';
import {clearVault} from '../src/encryption.js';
import {WorkspaceDatabases} from '../src/workspace-databases.js';
import {installDatabaseProvider} from '../src/workspace-database-context.js';
import {ProjectRegistry} from '../src/project-registry.js';
import {ProjectCreation} from '../src/project-creation.js';
import {ProjectStorage} from '../src/project-storage.js';
import {LabBookCreation} from '../src/lab-book-creation.js';
import {LabBookDirectory} from '../src/lab-book-directory.js';
import {LabBookStorage} from '../src/lab-book-storage.js';
import {LabBookSettings} from '../src/lab-book-settings.js';
import {ResearchRecords} from '../src/research.js';
import {MediaStore} from '../src/media.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';

// Fictional records for appearance and behaviour checks: an observation with a chart, a
// hypothesis and a private note, in the lab book `notebookId`.
export function sampleRecords(notebookId,{author='A curious observer',at=new Date().toISOString()}={}){
 const shared={notebookId,author,occurredOn:'2026-09-20',createdAt:at,updatedAt:at,share:true,chart:null,status:'draft',sections:[],attachments:[]};
 return [
  {...shared,id:randomUUID(),type:'observation',title:'Watching a seed unfold',body:'A small question: how does a seedling change over its first few days?\n\nThis is fictional sample content for exploring your lab book’s appearance. In a real entry, record the conditions, what you observed, and anything that might have affected the result.\n\nThe measurements below are illustrative, not experimental evidence.',tags:['growth','sample'],chart:{title:'Illustrative seedling height',kind:'line',xLabel:'Observation day',yLabel:'Height (mm)',points:[{label:'1',value:3},{label:'2',value:5},{label:'3',value:8},{label:'4',value:12},{label:'5',value:17}]}},
  {...shared,id:randomUUID(),occurredOn:'2026-09-19',type:'hypothesis',title:'Does paper change the color we see?',body:'Would the same pigment appear warmer on unbleached paper?\n\nA possible experiment: compare one pigment on two papers under the same light. Keep a record of the materials, and photograph the results together.\n\nAn unanswered question belongs in a lab book too.',tags:['color','sample']},
  {...shared,id:randomUUID(),occurredOn:'2026-09-18',type:'note',title:'Listening to the room',body:'The room sounds different with the curtains closed.\n\nBefore explaining why, I want to record the conditions and repeat the observation. What else changed between the two listening sessions?',tags:['sound','sample'],share:false},
 ].map(upgradeRecord);
}

// The content a project store starts with: its own details and no lab books, which live
// in their own stores.
export function projectContent(title,{id=randomUUID(),share=true,description=''}={}){
 const book=createNotebook(title);book.projects=[{id,title,description,share,logoId:null}];return book;
}

// The content of one lab book store: the lab book itself, the project it belongs to, and
// its records (the sample records unless given).
export function labBookContent(title,{project=projectContent('Patterns in the everyday').projects[0],id=randomUUID(),records=sampleRecords}={}){
 const book=createNotebook(title);book.projects=[{...project}];book.notebooks=[{id,projectId:project.id,title}];book.entries=records(id);return book;
}

// Creates the workspace in `directory/workspace` with one project and one lab book holding
// `records(notebookId)` (the sample records unless given). `database:false` leaves the
// database provider to the caller. Call `close()` when done: it stops the provider and
// clears every key the fixture opened.
export async function labBookWorkspace(directory,{workspaceTitle='A closer look',projectTitle='Patterns in the everyday',bookTitle='Field journal',projectPassword='',bookPassword='',records=sampleRecords,configuration=null,database=true}={}){
 await mkdir(directory,{recursive:true});
 const keys=[];let detach=()=>{},provider=null;
 if(database){provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}});detach=installDatabaseProvider(provider);}
 const close=async()=>{try{await provider?.close();}finally{detach();await Promise.all(keys.map(clearVault));}};
 try{
  const base=await encryptedFixture(directory,createNotebook(workspaceTitle));keys.push(base.vault);
  const {workspace,vault,deviceStore}=base,metadata=(await workspace.outline()).metadata,registry=new ProjectRegistry(workspace,metadata.id);
  const fixture={directory,root:workspace.root,workspace,vault,deviceStore,metadata,registry,provider,keys,close};
  // `tools` are the project's tools, as its Settings dialog saves them; `username` and `password` protect its store.
  fixture.addProject=async(title,{password='',username='',tools=null}={})=>{
   const id=randomUUID(),{project:entry}=await new ProjectCreation(registry,deviceStore).create({id:randomUUID(),username,password,project:{id,title,description:'',parentId:null,share:false,logoId:null,...(tools?{tools}:{})}});
   const key=await verifyAccess(await readAccess(entry.root),username,password,{deviceStore});keys.push(key);
   return {...entry,id,title,key,storage:new ProjectStorage(entry.root,id,key)};
  };
  // `configuration` ({profiles,sections}) is saved through the lab book's own settings, as the app saves it, before
  // any records, so records may use its record types.
  fixture.addLabBook=async(project,title,{password='',records:make=null,configuration=null}={})=>{
   const id=randomUUID(),created=await new LabBookCreation(project.storage,deviceStore,{publish:value=>new LabBookDirectory(registry).register(project.id,value)}).create({id:randomUUID(),username:'',password,book:{id,projectId:project.id,title}});
   const key=await verifyAccess(await readAccess(created.book.root),'',password,{deviceStore});keys.push(key);
   const storage=new LabBookStorage(created.book.root,id,key);
   if(configuration)await new LabBookSettings(project.storage).save(storage,{id:randomUUID(),etag:(await storage.outline()).etag,book:{id,projectId:project.id,title,configuration}});
   const workspaceId=(await storage.outline()).metadata.id,saved=make?make(id).map(upgradeRecord):[];
   if(saved.length)await new ResearchRecords(storage,new MediaStore(storage)).save({workspaceId,changes:saved.map(record=>({id:record.id,expectedRevision:null,record}))});
   return {...created.book,id,title,projectId:project.id,key,storage,workspaceId,records:saved};
  };
  fixture.project=await fixture.addProject(projectTitle,{password:projectPassword});
  fixture.book=await fixture.addLabBook(fixture.project,bookTitle,{password:bookPassword,records,configuration});
  fixture.records=fixture.book.records;
  return fixture;
 }catch(error){await close().catch(()=>{});throw error;}
}
