export function activityOwner(kind, view){
 const bookCreation=/^\/api\/projects\/([a-f0-9-]{36})\/lab-books\/(?:create|import)(?:\/(?:resume|cancel))?$/.exec(kind);if(bookCreation)return '#/projects/'+bookCreation[1];
 const bookDelete=/^\/api\/projects\/([a-f0-9-]{36})\/lab-books\/[a-f0-9-]{36}\/storage\/delete(?:\/resume)?$/.exec(kind);if(bookDelete)return '#/projects/'+bookDelete[1];
 if(/^\/api\/projects\/[a-f0-9-]{36}\/storage\/delete(?:\/resume)?$/.test(kind))return '#/projects';
 if(['/api/storage/rename','/api/storage/rename/resume'].includes(kind))return '#/preferences';
 // Copying, moving, deleting and checking a workspace happen on the Workspaces page;
 // its access and encryption settings stay in Storage & access.
 if(['/api/storage/copy','/api/storage/move','/api/storage/move/finish','/api/storage/delete','/api/storage/delete/finish','/api/storage/portable','job:storage.move-cleanup','job:inventory.reconcile'].includes(kind)||kind.startsWith('/api/maintenance/inventory/'))return '#/workspaces';
 if(kind.startsWith('/api/storage/'))return '#/preferences/storage';
 return typeof view==='string'&&/^#\/[a-zA-Z0-9/_:-]*$/.test(view)?view:null;
}

export function activityViewMatches(view,route){
 const project=typeof view==='string'?/^#\/projects\/([a-f0-9-]{36})$/.exec(view):null;
 return view===route||project&&route==='#/owners/'+project[1]+'/projects/'+project[1]||typeof view==='string'&&/^#\/modules\/[^/]+$/.test(view)&&route.startsWith(view+'/');
}

// A project writer can only explain waiting in the same owner. A workspace
// operation or a sibling project is not the blocker for that request.
export function activityResource(kind){const book=/^\/api\/projects\/([a-f0-9-]{36})\/lab-books\/([a-f0-9-]{36})\//.exec(kind);if(book)return 'lab-book:'+book[1]+':'+book[2];const match=/^\/api\/projects\/([a-f0-9-]{36})\//.exec(kind);return match?'project:'+match[1]:(kind.startsWith('/api/projects/create')||kind.startsWith('/api/projects/open'))?'project-registry':'workspace';}
// A queued write waits for the running operation on its own storage, or for a workspace storage operation
// (copy, move, encryption), which holds every project and lab book of the workspace while it runs.
export function activityBlocker(entry,operations){const running=operations.filter(value=>value!==entry&&value.state==='running'&&value.kind!=='website-preparation'),resource=activityResource(entry.kind);return running.find(value=>activityResource(value.kind)===resource)??running.find(value=>value.kind.startsWith('/api/storage/'))??null;}
export function activityCommand(kind){return kind.replace(/^\/api\/projects\/[a-f0-9-]{36}\/(?:lab-books\/[a-f0-9-]{36}\/)?/,'/api/');}
