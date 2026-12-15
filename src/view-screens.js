// The app screens an agent can see with the view operation, what each needs to be
// found, and the address the app opens it at (src/web/navigation.js). A screen shows
// the workspace as the owner sees it, so only a workspace key sees one. Screens that
// show keys, passwords, connections, the owner's profile or places on this computer
// are not here, and the desktop app opens no other address (desktop/view-capture.js).
export const VIEW_SCREENS=Object.freeze({
 dashboard:[],
 'all-records':[],
 projects:[],
 project:['projectId'],
 'lab-book':['projectId','labBookId'],
 tools:[],
 publishing:[],
 'website-editor':['websiteId'],
 'pdf-editor':[],
 inventory:[],
 'sample-analysis':[],
 calendar:[],
 preferences:['section']
});
// Preferences sections that hold no secrets and nothing about this computer.
export const VIEW_PREFERENCE_SECTIONS=Object.freeze(['general','interface','dashboard','templates','fonts']);
export const VIEW_SCREEN_FIELDS=Object.freeze(['projectId','labBookId','websiteId','section']);

export function viewScreenRoute(target){
 switch(target.screen){
  case 'dashboard':return '#/workspace';
  case 'all-records':return '#/records';
  case 'projects':return '#/projects';
  case 'project':return '#/owners/'+target.projectId+'/projects/'+target.projectId;
  case 'lab-book':return '#/owners/'+target.projectId+'/books/'+target.labBookId+'/notebooks/'+target.labBookId;
  case 'tools':return '#/tools';
  case 'publishing':return '#/publishing';
  case 'website-editor':return '#/websites/'+target.websiteId+'/editor';
  case 'pdf-editor':return '#/modules/pdf-editor';
  // Workspace-wide views of these modules, at the address the app settles on for them.
  case 'inventory':return '#/modules/resources/scope/workspace/resource';
  case 'sample-analysis':return '#/laboratory/samples';
  case 'calendar':return '#/modules/planning/scope/workspace/agenda';
  case 'preferences':return '#/preferences/'+target.section;
 }
 throw new Error('Unknown screen');
}
