import {descendants} from './workspace-structure.js';

// Availability and adoption are separate choices. Missing selections never
// imply activation, including older workspaces and newly created children.
export const validToolId=id=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id);
export const validProjectTools=value=>Array.isArray(value)&&value.length<=64&&value.every(validToolId)&&new Set(value).size===value.length;
export const projectUsesTool=(book,projectId,moduleId)=>!projectId||Boolean(book.projects.find(p=>p.id===projectId)?.tools?.includes(moduleId));
export function projectToolScope(book,projectId,moduleId){
 if(!projectId)return 'overview';
 if(projectUsesTool(book,projectId,moduleId))return 'own';
 const ids=descendants(book,projectId);
 return book.projects.some(p=>ids.has(p.id)&&p.tools?.includes(moduleId))?'overview':null;
}
