import {bookPlacementPending} from './lab-book-placement-state.js';
import {readLabBookArchiveIdentity} from './lab-book-archive.js';
import {LabBookStorage} from './lab-book-storage.js';
import {requireAccess} from './access.js';
import {authenticateKeyring} from './security/keyring.js';
import {catalogueBinding} from './postgres-activation.js';
import {AppError} from './errors.js';
export class LabBookRouter{
 constructor(registry,{authorize,unlock}){if(typeof authorize!=='function'||typeof unlock!=='function')throw new AppError('INVALID');this.registry=registry;this.authorize=authorize;this.unlock=unlock;}
 async withLabBook(labBookId,operation,{action='read',withStorage}={}){
  if(!['read','write'].includes(action)||typeof operation!=='function'||withStorage!==undefined&&typeof withStorage!=='function')throw new AppError('INVALID');
  if(await this.authorize({labBookId,action})!==true)throw new AppError('ACCESS_DENIED');
  // A pending placement owns this book's storage handoff. Refuse at once rather
  // than wait behind it: a held move must not occupy the reader's request and
  // database slots, which the project's other reads need.
  const placement=await bookPlacementPending(this.registry.project,labBookId);if(placement)throw new AppError(placement.kind==='import'?'LAB_BOOK_IMPORT_PENDING':'LAB_BOOK_MOVE_PENDING');
  const entry=await this.registry.locate(labBookId),binding=await catalogueBinding(entry.root),access=await requireAccess(entry.root);
  if(binding&&(binding.placement!=='lab-book'||binding.labBookId!==labBookId)||access.value.formatVersion!==3||access.value.vaultId!==entry.vaultId)throw new AppError('DATABASE_LOCATION');
  const vault=await this.unlock(entry,access);if(!vault?.key)throw new AppError('ACCESS_LOCKED');authenticateKeyring(access.value,vault);
  if(!binding){const identity=await readLabBookArchiveIdentity(entry.root,vault);if(identity.labBookId!==labBookId||identity.namespaceId!==entry.namespaceId)throw new AppError('DATABASE_LOCATION');}
  const storage=new LabBookStorage(entry.root,labBookId,vault,{project:await this.registry.projectEntry()});
  const admit=async()=>{
   const outline=await storage.outline();
   if(outline.metadata.id!==entry.namespaceId||outline.metadata.notebooks[0].projectId!==this.registry.project.projectId||outline.metadata.notebooks[0].title!==entry.directory)throw new AppError('DATABASE_LOCATION');
   return operation(storage,outline);
  };
  // A request may own this selected storage's connection lifetime. Its scope
  // includes the same mandatory outline admission and must drain on failure.
  return withStorage?withStorage(storage,admit):admit();
 }
}
