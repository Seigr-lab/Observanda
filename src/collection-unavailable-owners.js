import {AppError} from './errors.js';
// Owners a combined collection could not open (a locked project or lab book) are listed, not
// read. Their state is part of the page snapshot, so a page turn after unlocking starts again.
export const unavailableOwners=(snapshots,session)=>{const list=[];let total=0;return {list,get total(){return total;},async record(error,address){
 const marker='unavailable:'+error.code;if(Object.hasOwn(snapshots,address.workspaceId)||session.snapshots&&session.snapshots[address.workspaceId]!==marker)throw new AppError('RECORD_QUERY_CURSOR');snapshots[address.workspaceId]=marker;
 if(++total<=25)list.push({workspaceId:address.workspaceId,projectId:address.projectId,labBookId:address.labBookId??null,projectTitle:address.projectTitle??'',code:error.code});
}};};
