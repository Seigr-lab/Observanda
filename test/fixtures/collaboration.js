import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {readAccess,verifyAccess} from '../../src/access.js';
import {LabBookDirectory} from '../../src/lab-book-directory.js';
import {LabBookRegistry} from '../../src/lab-book-registry.js';
import {LabBookStorage} from '../../src/lab-book-storage.js';
import {AppError} from '../../src/errors.js';
import {OrganizationExchange} from '../../src/collaboration/organization-exchange.js';
import {ResearchExchange} from '../../src/collaboration/research-exchange.js';

// Opens a lab book workspace's project and lab book stores the way the app's sharing routes do: `forward` by store
// (namespaceId), `project` by project id, and `register` lists a new lab book. `open(namespaceId)` returns a lab book
// store for a test to read or edit.
export function fixtureStores(f){
 f.projects??=[f.project];
 // Each lab book is opened once, so a test can watch or change the same store the shared operations use.
 const known=new Map(f.book?[[f.book.workspaceId,f.book.storage]]:[]);
 async function open(namespaceId){
  const project=f.projects.find(p=>p.namespaceId===namespaceId);if(project)return project.storage;if(known.has(namespaceId))return known.get(namespaceId);
  const entry=await new LabBookDirectory(f.registry).read(namespaceId);if(!entry)throw new AppError('NOT_FOUND');
  const owner=f.projects.find(p=>p.id===entry.projectId),book=await new LabBookRegistry(owner.storage).locate(entry.labBookId),key=await verifyAccess(await readAccess(book.root),'','',{deviceStore:f.deviceStore});f.keys.push(key);
  const storage=new LabBookStorage(book.root,entry.labBookId,key);known.set(namespaceId,storage);return storage;
 }
 return {open,known,forward:async(namespaceId,consume)=>consume(await open(namespaceId)),project:async(projectId,consume)=>consume(f.projects.find(p=>p.id===projectId).storage),register:(projectId,entry)=>new LabBookDirectory(f.registry).register(projectId,entry)};
}

// The owner's workspace holds "Field journal" (the sample records) and "Unrelated private book" (one record that must
// never leave) in one project; the member's workspace has its own project to copy shared lab books into. The member
// is a confirmed organization member with an editor grant for "Field journal".
export async function collaborationFixture(t){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-collaboration-'));
 const author=await labBookWorkspace(path.join(directory,'author')),member=await labBookWorkspace(path.join(directory,'member'),{workspaceTitle:'Member workspace',projectTitle:'Shared work',bookTitle:'Member notes',records:()=>[],database:false});
 t.after(async()=>{try{await member.close();}finally{await author.close();await rm(directory,{recursive:true,force:true,maxRetries:5});}});
 const hidden=await author.addLabBook(author.project,'Unrelated private book',{records:id=>[{...sampleRecords(id)[2],title:'Unrelated private note'}]});
 const authorStores=fixtureStores(author),memberStores=fixtureStores(member);authorStores.known.set(hidden.workspaceId,hidden.storage);
 const a=new OrganizationExchange(author.workspace,author.deviceStore),b=new OrganizationExchange(member.workspace,member.deviceStore),sa=new ResearchExchange(author.workspace,author.deviceStore,authorStores),sb=new ResearchExchange(member.workspace,member.deviceStore,memberStores);
 const workspaceId=author.metadata.id,org=(await a.organizations.create({workspaceId,name:'Shared research',administratorName:'Owner',expectedRevision:0,identity:await a.identity.public()})).organization;
 const state=()=>a.organizations.load(),contact=await sb.contact();
 const invitation=await a.command('invitation.create',{organizationId:org.id,identity:contact.identity,verifiedFingerprint:contact.identity.id,name:'Researcher',role:'member',teamIds:[],expiresAt:new Date(Date.now()+86400000).toISOString()},(await state()).revision);
 const acceptance=await b.accept(invitation.file,(await a.identity.public()).id),receipt=await a.receive(acceptance.file);await b.receipt(receipt.file);
 const principalId=(await state()).devices.find(d=>d.identity.id===contact.identity.id).principalId;
 const grant=await sa.access.saveLocal(await a.identity.public(),{workspaceId,expectedRevision:0,id:null,organizationId:org.id,scopes:[{kind:'notebook',id:author.book.workspaceId}],recipient:{kind:'member',id:principalId},role:'editor',active:true});
 // Copies a received offer into the member's project and opens the member's copy of each shared lab book.
 const copy=async id=>{const result=await sb.acceptCopy(id,{projectId:member.project.id}),books={};for(const n of result.notebooks){const entry=(await new LabBookDirectory(member.registry).entries()).find(e=>e.labBookId===n.id);books[n.id]=await memberStores.open(entry.namespaceId);}return books;};
 return {directory,workspaceId,author,member,hidden,authorStores,memberStores,a,b,sa,sb,org,contact,grant:grant.grant,principalId,state,copy};
}
