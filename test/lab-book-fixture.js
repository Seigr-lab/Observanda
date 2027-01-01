// A workspace as the app builds it today: the workspace keeps only its own details, each
// project has its own store, and each lab book its own store inside its project, listed
// in the project's lab book directory. Records are saved with the same command the app
// runs. Tests that need "a lab book with records" start here.
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createNotebook} from '../src/model.js';
import {upgradeRecord} from '../src/web/record-model.js';
import {readAccess,verifyAccess,createWorkspaceAccess,takeCreatedVault} from '../src/access.js';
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
import {ResearchRecords,recordRevision} from '../src/research.js';
import {MediaStore} from '../src/media.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {copyLabBookLocation} from '../src/lab-book-transfer.js';
import {rekeyCatalogue} from '../src/research-catalogue.js';
import {workspaceFile,atomicWrite} from '../src/storage.js';
import {serialize} from '../src/storage-format.js';

// Fictional records for appearance and behaviour checks: an observation with a chart, a
// hypothesis and a private note, in the lab book `notebookId`.
export function sampleRecords(notebookId,{author='A curious observer',at=new Date().toISOString()}={}){
 const shared={notebookId,author,occurredOn:'2026-09-20',createdAt:at,updatedAt:at,share:true,chart:null,status:'completed',sections:[],attachments:[]};
 return [
  {...shared,id:randomUUID(),type:'observation',title:'Watching a seed unfold',body:'A small question: how does a seedling change over its first few days?\n\nThis is fictional sample content for exploring your lab book’s appearance. In a real entry, record the conditions, what you observed, and anything that might have affected the result.\n\nThe measurements below are illustrative, not experimental evidence.',tags:['growth','sample'],chart:{title:'Illustrative seedling height',kind:'line',xLabel:'Observation day',yLabel:'Height (mm)',points:[{label:'1',value:3},{label:'2',value:5},{label:'3',value:8},{label:'4',value:12},{label:'5',value:17}]}},
  {...shared,id:randomUUID(),occurredOn:'2026-09-19',type:'hypothesis',title:'Does paper change the color we see?',body:'Would the same pigment appear warmer on unbleached paper?\n\nA possible experiment: compare one pigment on two papers under the same light. Keep a record of the materials, and photograph the results together.\n\nAn unanswered question belongs in a lab book too.',tags:['color','sample']},
  {...shared,id:randomUUID(),occurredOn:'2026-09-18',type:'note',title:'Listening to the room',body:'The room sounds different with the curtains closed.\n\nBefore explaining why, I want to record the conditions and repeat the observation. What else changed between the two listening sessions?',tags:['sound','sample'],share:false},
 ].map(upgradeRecord);
}

// A lab book's request path as the route it serves: `/api/projects/<p>/lab-books/<b>/research/records/save`
// reads `/api/research/records/save`, so request checks name the operation, whichever lab book served it.
export const labBookRoute=pathname=>pathname.replace(/^\/api\/projects\/[0-9a-f-]{36}\/lab-books\/[0-9a-f-]{36}\//,'/api/');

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

// The lab book configuration that defines the record types `records` use, added to `configuration` (a lab
// book's {profiles,sections}, or null): each record type snapshot (a record's template without its values)
// becomes an enabled section, and each lab type it names an enabled profile. Null when nothing is added.
export function recordTypeConfiguration(records,configuration=null){
 const sections=[...(configuration?.sections??[])],profiles=[...(configuration?.profiles??[])];let added=false;
 for(const record of records){
  if(!record.template||sections.some(section=>section.id===record.template.id))continue;
  const {values:_values,...type}=record.template;sections.push({...structuredClone(type),key:'type-'+type.id.slice(0,8),enabled:true});added=true;
  if(type.profileId&&!profiles.some(profile=>profile.id===type.profileId))profiles.push({id:type.profileId,version:1,enabled:true});
 }
 return added?{...(configuration??{}),profiles,sections}:null;
}

// Creates the workspace in `directory/workspace` with one project and one lab book holding
// `records(notebookId)` (the sample records unless given). `database:false` leaves the
// database provider to the caller; `workspacePassword`, `projectPassword` and `bookPassword` protect each store's key. Call `close()` when done: it stops the provider and
// clears every key the fixture opened.
export async function labBookWorkspace(directory,{workspaceTitle='A closer look',projectTitle='Patterns in the everyday',bookTitle='Field journal',workspacePassword='',projectPassword='',bookPassword='',tools=null,records=sampleRecords,configuration=null,database=true,databaseDirectory=path.join(directory,'runtime')}={}){
 await mkdir(directory,{recursive:true});
 const keys=[];let detach=()=>{},provider=null;
 // The database runtime records its installation owner the way the command line reads it, so a command-line
 // process given `databaseDirectory` as its `postgresql` folder serves the same databases.
 if(database){const ownerId=randomUUID();await mkdir(databaseDirectory,{recursive:true});await writeFile(path.join(databaseDirectory,'workspace-owner.json'),JSON.stringify({id:ownerId}));provider=new WorkspaceDatabases({directory:databaseDirectory,ownerId,env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}});detach=installDatabaseProvider(provider);}
 const close=async()=>{try{await provider?.close();}finally{detach();await Promise.all(keys.map(clearVault));}};
 try{
  const base=await encryptedFixture(directory,createNotebook(workspaceTitle),undefined,{password:workspacePassword});keys.push(base.vault);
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
   // Record types the records use and the configuration leaves out are added to it, as the app requires.
   const saved=make?make(id).map(upgradeRecord):[];configuration=recordTypeConfiguration(saved,configuration)??configuration;
   if(configuration)await new LabBookSettings(project.storage).save(storage,{id:randomUUID(),etag:(await storage.outline()).etag,book:{id,projectId:project.id,title,configuration}});
   const workspaceId=(await storage.outline()).metadata.id;
   if(saved.length)await new ResearchRecords(storage,new MediaStore(storage)).save({workspaceId,changes:saved.map(record=>({id:record.id,expectedRevision:null,record}))});
   return {...created.book,id,title,projectId:project.id,key,storage,workspaceId,records:saved};
  };
  fixture.project=await fixture.addProject(projectTitle,{password:projectPassword,tools});
  fixture.book=await fixture.addLabBook(fixture.project,bookTitle,{password:bookPassword,records,configuration});
  fixture.records=fixture.book.records;
  return fixture;
 }catch(error){await close().catch(()=>{});throw error;}
}

// A new workspace whose lab book starts without records, for records built in memory. `content` is the lab
// book's stored content to build them in, so their references carry the lab book's own ids; `keep(content)`
// saves its records into the lab book as new records, in batches of 40, the way the app saves them (adding
// the record types they use to its settings), replaces each built record in place by its stored version, and returns
// the fixture with `workspace` (the lab book's store), `vault` (its key), `labBook` and `addressOf(id)` (a
// record's page). Options are `labBookWorkspace`'s: its `configuration` is saved through the lab book's settings.
export async function labBookDraft(directory,options={}){
 const f=await labBookWorkspace(directory,{...options,records:()=>[]});
 try{
  const storage=f.book.storage,saved=await storage.read();
  return {...f,content:saved.book,async keep(book){
   const records=new ResearchRecords(storage,new MediaStore(storage)),entries=book.entries,notebook=saved.book.notebooks[0];
   // Record types the records use are added to the lab book's settings first, as the app requires.
   const configuration=recordTypeConfiguration(entries,notebook.configuration??null);
   if(configuration)await new LabBookSettings(f.project.storage).save(storage,{id:randomUUID(),etag:(await storage.outline()).etag,book:{id:f.book.id,projectId:f.project.id,title:notebook.title,configuration}});
   const built=new Map(entries.map(record=>[record.id,new Set([recordRevision(record)])]));
   for(let offset=0;offset<entries.length;offset+=40)await records.save({workspaceId:f.book.workspaceId,changes:entries.slice(offset,offset+40).map(record=>({id:record.id,expectedRevision:null,record}))});
   const read=async()=>new Map((await storage.read()).book.entries.map(record=>[record.id,record]));let stored=await read();
   // A saved record can differ from its built form, so exact references between the built records (a relation
   // naming a record's revision) are moved to the revisions the lab book keeps, as an author would re-link them.
   for(let pass=0;pass<16;pass++){
    const changes=[];
    for(const [id,record] of stored){
     if(!built.has(id))continue;const next=structuredClone(record);let moved=false;
     for(const link of next.relations??[]){const target=link?.target,current=target&&stored.get(target.id);if(current&&target.revision&&built.get(target.id)?.has(target.revision)&&target.revision!==recordRevision(current)){target.revision=recordRevision(current);moved=true;}}
     if(moved)changes.push({id,expectedRevision:recordRevision(record),record:next});
    }
    if(!changes.length)break;
    for(const change of changes)built.get(change.id).add(change.expectedRevision);
    await records.save({workspaceId:f.book.workspaceId,changes});stored=await read();
   }
   // The built records become the stored ones, in place, so their revisions are those the lab book keeps.
   for(const entry of book.entries){const value=stored.get(entry.id);if(!value)continue;for(const key of Object.keys(entry))delete entry[key];Object.assign(entry,value);}
   if(configuration)book.notebooks=(await storage.read()).book.notebooks;
   return {...f,workspace:storage,vault:f.book.key,labBook:f.book,addressOf:id=>'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+id};
  }};
 }catch(error){await f.close().catch(()=>{});throw error;}
}

// A lab book's backup as the app makes one: its own copy path, under the same key, placed in folder `name`
// of its project (a lab book opens only inside a project of a workspace). Returns the copy's store.
export async function backupLabBook(storage,project,name='Restored '+randomUUID().slice(0,8)){
 const destination=path.join(project.root,name,path.basename(storage.root));await mkdir(path.dirname(destination),{recursive:true});
 await copyLabBookLocation(storage,destination,{id:randomUUID()});return new LabBookStorage(destination,storage.labBookId,storage.vault);
}
// A lab book's catalogue re-keyed under a fresh key into another open workspace (a database role holds one
// key per workspace). `f` is a `labBookWorkspace` fixture: the new keys are cleared by its `close()`.
// Returns the re-keyed store; `access` and `vault` are its new keyring and key (made here unless given).
export async function rekeyLabBook(f,storage,{access=null,vault=null,name='Receiving workspace'}={}){
 const receiver=await encryptedFixture(path.join(f.directory,name+'-'+randomUUID().slice(0,8)),createNotebook(name,''));f.keys.push(receiver.vault);await receiver.workspace.outline();
 if(!access){access=await createWorkspaceAccess('','',f.deviceStore);vault=takeCreatedVault(access);f.keys.push(vault);}
 const root=path.join(receiver.workspace.root,'rekey',path.basename(storage.root)),fresh=new LabBookStorage(root,storage.labBookId,vault),descriptor=await storage.readFile(await workspaceFile(storage.root),'utf8');
 await mkdir(path.join(root,'.observanda'),{recursive:true});await atomicWrite(path.join(root,'.observanda/access.json'),serialize(access));await fresh.writeFile(await workspaceFile(root),descriptor);
 await rekeyCatalogue(storage,fresh,JSON.parse(descriptor));return fresh;
}
