// Availability and adoption are separate choices. Missing selections never
// imply activation, including older workspaces and newly created children.
export const validToolId=id=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id);
export const validProjectTools=value=>Array.isArray(value)&&value.length<=64&&value.every(validToolId)&&new Set(value).size===value.length;
export const projectUsesTool=(book,projectId,moduleId)=>!projectId||Boolean(book.projects.find(p=>p.id===projectId)?.tools?.includes(moduleId));
export const projectToolScope=(book,projectId,moduleId)=>!projectId?'overview':projectUsesTool(book,projectId,moduleId)?'own':null;
