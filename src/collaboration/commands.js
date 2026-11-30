import {sharedReviewFigure} from './review-figures.js';
import {recordRevision} from '../research.js';
import {ResearchExchange} from './research-exchange.js';
import {ChangeReview} from './change-review.js';
import {ExchangeParts} from './exchange-parts.js';
import {packageSelection} from './research-package.js';
import {AppError} from '../errors.js';
import {matchesWorkingCopy,receiptPath} from './working-copy.js';

// `stores` ({forward,project,register}) reaches this workspace's projects and lab books (see ResearchExchange).
export async function sharingCommand(workspace,device,operation,data,stores={}){
 if(data.workspaceId!==(await workspace.outline()).metadata.id)throw new AppError('WORKSPACE_CHANGED');
 const exchange=new ResearchExchange(workspace,device,stores),identity=await exchange.identity.signer.public();
 if(operation==='state'){
  const routes=await exchange.routes();let access={revision:0,grants:[]};
  const authority=await exchange.access.organizations.load();if(authority.devices.some(d=>d.active&&d.identity.id===identity.id))access=await exchange.access.directory(identity);
  const packages=[];
  for await(const id of workspace.metadataNames('.observanda/collaboration/staging')){
   if(!/^[a-f0-9-]{36}$/.test(id))continue;const parts=new ExchangeParts(workspace,id);
   if(await workspace.readMetadata(parts.prefix+'/head.json',8192)===null)continue;
   const head=await parts.open();if(!['incoming','outgoing'].includes(head.direction))continue;
   const selection=await packageSelection(parts),receiptRaw=await workspace.readMetadata(receiptPath(selection.id),16*1024*1024),receipt=receiptRaw?JSON.parse(receiptRaw):null,route=routes.find(r=>r.selection.grant.id===selection.grant.id),update=matchesWorkingCopy(route,selection);
   packages.push({...exchange.summary(parts,selection),direction:head.direction,update,obsolete:update&&selection.edition<=route.selection.edition,receipt:receipt?{acceptedAt:receipt.acceptedAt,accepted:receipt.accepted.length,kept:receipt.kept.length}:null});
  }
  packages.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  return {...access,packages,working:routes.map(route=>({grantId:route.selection.grant.id,projectId:route.projectId,role:route.selection.grant.role,receivedAt:route.receivedAt,notebooks:route.selection.metadata.notebooks.map(({id,title})=>({id,title}))}))};
 }
 if(operation==='contact')return {contact:await exchange.contact()};
 if(operation==='grant')return exchange.access.saveLocal(identity,data.command);
 if(operation==='recipients')return {recipients:await exchange.access.recipients(identity,data.grantId)};
 if(operation==='offer')return exchange.prepareOffer({grantId:data.grantId,contact:data.contact});
 if(operation==='changes')return exchange.prepareChanges({grantId:data.grantId});
 if(operation==='copy')return exchange.acceptCopy(data.id,{projectId:data.projectId});
 const review=new ChangeReview(exchange);
 if(operation==='review')return review.review(data.id);
 if(operation==='configuration')return review.configuration(data);
 if(operation==='figure')return sharedReviewFigure(review,data);
 if(operation==='record'){const record=await review.record(data.reviewId,data.recordId,data.version);return {record,revision:record?recordRevision(record):null,materials:await review.materials(data.reviewId,data.recordId,data.version),fonts:await review.fonts(data.reviewId,data.recordId,data.version)};}
 if(operation==='apply')return review.apply({reviewId:data.reviewId,choices:data.choices});
 throw new AppError('INVALID');
}
