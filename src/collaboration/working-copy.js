import {createHash} from 'node:crypto';
import {AppError} from '../errors.js';
import {identityHash} from './identity.js';
import {ExchangeParts} from './exchange-parts.js';
import {requireCatalogueExtension} from '../catalogue-format.js';
import {exact,uuid,instant} from '../modules/validation.js';
import {validateSelection} from './selection.js';

// A member's shared lab books: each keeps its working state and the base it was shared from in its own store; the
// workspace keeps one route per grant naming the project and lab books that hold the copy.
export const workingFile='.observanda/collaboration/working.json';
export const receiptPath=id=>'.observanda/collaboration/receipts/'+id+'.json';
export const routePath=grantId=>'.observanda/collaboration/working-routes/'+grantId+'.json';
export const appliedPath=id=>'.observanda/collaboration/applied/'+id+'.json';
const valid=(value,code='COLLABORATION_DENIED')=>{if(!value)throw new AppError(code);};
export const requireSharedLabBooks=store=>store.catalogue(catalogue=>requireCatalogueExtension(catalogue.db,'sharedLabBooks'));
export async function readRoute(workspace,grantId){
 valid(uuid(grantId),'INVALID');const raw=await workspace.readMetadata(routePath(grantId),4*1024*1024);if(!raw)return null;
 const value=JSON.parse(raw);valid(exact(value,['version','projectId','books','selection','receivedAt'])&&value.version===1&&uuid(value.projectId)&&instant(value.receivedAt)&&Array.isArray(value.books)&&value.books.every(b=>exact(b,['labBookId','namespaceId'])&&uuid(b.labBookId)&&uuid(b.namespaceId)),'COLLABORATION_DAMAGED');
 validateSelection(value.selection);valid(value.selection.grant.id===grantId,'COLLABORATION_DAMAGED');return value;
}
export async function readRoutes(workspace){const routes=[];for await(const name of workspace.metadataNames('.observanda/collaboration/working-routes')){const id=name.replace(/\.json$/,'');if(uuid(id)){const route=await readRoute(workspace,id);if(route)routes.push(route);}}return routes;}
export async function writeRoute(workspace,route){await requireSharedLabBooks(workspace);await workspace.writeMetadata(routePath(route.selection.grant.id),JSON.stringify(route));}
export async function readWorking(store){const raw=await store.readMetadata(workingFile,4*1024*1024);if(!raw)return null;const value=JSON.parse(raw);valid(exact(value,['version','selection','receivedAt'])&&value.version===1&&instant(value.receivedAt),'COLLABORATION_DAMAGED');validateSelection(value.selection);return value;}
// A stable request identity, so an interrupted copy resumes each lab book's creation instead of starting another.
export function sharedBookCommandId(...parts){
 const h=createHash('sha256').update(parts.join(':')).digest('hex');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-'+((parseInt(h[16],16)&3)|8).toString(16)+h.slice(17,20)+'-'+h.slice(20,32);
}

export function matchesWorkingCopy(working,selection){
 const base=working?.selection;
 return !!base&&selection.kind==='offer'&&base.metadata.id===selection.metadata.id&&base.owner.identity.id===selection.owner.identity.id&&base.recipient.identity.id===selection.recipient.identity.id&&base.grant.id===selection.grant.id&&base.grant.organizationId===selection.grant.organizationId&&base.grant.principalId===selection.grant.principalId;
}

// A received authority edition is monotonic even when the owner's clock moves
// backwards. Old, already delivered files cannot reset a collaborator's base.
export function requireNewEdition(working,selection){
 valid(matchesWorkingCopy(working,selection));
 valid(selection.edition>working.selection.edition&&selection.grant.generation>=working.selection.grant.generation,'STALE');
}

// A lab book keeps the parts it was shared from, as the base of its next review and return. A lab book's part of
// a package is authenticated when the workspace receives it; the part kept in the lab book carries no attestation.
export async function retainWorkingBase(store,parts,selection,{only=null}={}){
 const retain=()=>retainWorkingBaseFromSnapshot(store,parts,selection,only);
 return parts.workspace.catalogue(retain);
}
async function retainWorkingBaseFromSnapshot(store,parts,selection,only){
 await requireSharedLabBooks(store);
 const base=new ExchangeParts(store,selection.id),old=await store.readMetadata(base.prefix+'/head.json',8192);
 if(old===null){const head=await parts.open();for await(const item of parts.entries())if(!only||item.index===0||only(item.index))await base.add(item);await base.finish({direction:'base',selectionHash:identityHash(selection),...(head.attestation&&!only?{attestation:head.attestation,sender:head.sender,signatureHash:head.signatureHash}:{})});}
 else{await base.open();valid(identityHash(await base.value('description','selection'))===identityHash(selection),'COLLABORATION_DAMAGED');}
 await store.writeMetadata(workingFile,JSON.stringify({version:1,selection,receivedAt:new Date().toISOString()}));
}
