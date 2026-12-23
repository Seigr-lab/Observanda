import {activityResource,activityCommand} from './activity-owner.js';

// Names of running work, shared by the Activity page and the desktop window's close message. `lookup(namespace,key,parameters)`
// answers the text in the person's language, or '' when that catalogue has no such text (or is not loaded).
const websiteOperations={publish:'websitePublish','publish/verify':'websiteVerify','publish/settle':'websiteSettle',plan:'websitePlan','page/plan':'websitePagePlan','page/publish':'websitePagePublish'};
export function activityNames(lookup){
 const text=(key,parameters)=>lookup('activity',key,parameters)||key,optional=(namespace,key)=>lookup(namespace,key);
 function title(kind,view){
  if(kind.startsWith('/api/website-files/'))return text(websiteOperations[kind.slice('/api/website-files/'.length)]??'websiteWork');
  if(/^\/api\/projects\/[a-f0-9-]{36}\/lab-books\/import(?:\/(?:resume|cancel))?$/.test(kind))return text(kind.endsWith('/cancel')?'cancelBookImport':'importBook');
  if(/^\/api\/projects\/[a-f0-9-]{36}\/lab-books\/create(?:\/resume)?$/.test(kind))return text('createBook');
  if(activityResource(kind).startsWith('lab-book:')){const command=activityCommand(kind);if(['/api/storage/copy','/api/storage/export'].some(prefix=>command.startsWith(prefix)))return text(command.endsWith('/cancel')?'cancelBookTransfer':command.includes('/export')?'exportBook':'copyBook');if(command.startsWith('/api/storage/move'))return text('moveBook');if(command.startsWith('/api/storage/delete'))return text('deleteBook');if(command==='/api/storage/rename')return text('renameBook');if(command==='/api/settings/save')return text('bookSettings');if(command==='/api/access/password')return text('bookPassword');if(command==='/api/access/lock')return text('lockBook');if(command==='/api/access/unlock')return text('unlockBook');}
  if(kind.startsWith('/api/workspaces/delete/'))return optional('activity','delete');
  if(kind.startsWith('/api/projects/open'))return text(kind.endsWith('/cancel')?'cancelProjectImport':'openProject');
  if(activityResource(kind).startsWith('project:')&&activityCommand(kind).startsWith('/api/storage/'))return optional('storageProgress',kind.endsWith('/cancel')?'cancel-project-transfer':kind.includes('/export')?'export-project':kind.includes('/copy')?'copy-project':kind.includes('/delete')?'delete-project':'move-project');
  if(['/api/projects/create','/api/projects/create/resume'].includes(kind))return text('createProject');
  if(/^\/api\/projects\/[a-f0-9-]{36}\/directory\/reparent$/.test(kind))return text('projectPlacement');
  if(activityResource(kind).startsWith('project:')&&(activityCommand(kind).startsWith('/api/workspace/')||activityCommand(kind)==='/api/settings/save'))return text('projectStructure');
  kind=activityCommand(kind);
  if(kind.startsWith('/api/maintenance/inventory/'))return text('job:inventory.reconcile');
  if(kind.startsWith('/api/research/records/transfer/'))return text('location');
  if(kind.startsWith('job:'))return optional('activity',kind)||text('operation');
  if(kind.startsWith('/api/storage/')){
   const key=kind.endsWith('/preview')?'review':kind.includes('/database/')?'convert':kind.split('/')[3];
   return optional('activity',key)||text('storage');
  }
  // Reviewing a draft's record changes comes before saving them: applying the review saves the records.
  if(kind.includes('/drafts/review/'))return text(kind.endsWith('/review/apply')?'record':'reviewRecords');
  if(kind.includes('/drafts/'))return text(view?.startsWith('#/modules/scientific-calculator')?'saveCalculationDraft':'saveDraft');
  if(kind.startsWith('/api/modules/'))return text('saveModule');
  if(kind.startsWith('/api/workspace/'))return text('structure');
  if(kind.startsWith('/api/sharing/'))return text('sharing');
  if(kind.includes('/history/restore'))return text('restore');
  if(kind.endsWith('/pin'))return text('pin');
  return optional('activity',kind.split('/').at(-1))||text(kind.startsWith('/api/research/records/')?'record':'operation');
 }
 function stageName(kind,stage){
  if(kind.startsWith('/api/website-files/')){const label=optional('websiteFiles',stage);if(label)return label;}
  if(kind==='website-preparation'){const label=optional('activity','preparation-'+stage);if(label)return label;}
  if(kind==='job:inventory.reconcile'){const label=optional('activity','inventoryStage:'+stage);if(label)return label;}
  if(activityResource(kind).startsWith('lab-book:')||activityCommand(kind).startsWith('/api/lab-books/import')){const label=optional('storageProgress','book-'+stage);if(label)return label;}
  if(activityResource(kind).startsWith('project:')||kind.startsWith('/api/projects/open')){const label=optional('storageProgress','project-'+stage);if(label)return label;}
  for(const namespace of ['storageProgress','recordSaveProgress','activity']){const label=optional(namespace,stage);if(label)return label;}
  // Job definitions also report human-readable domain stages.
  return kind.startsWith('job:')?stage:title(kind);
 }
 return {title,stageName};
}
