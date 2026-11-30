
// One structural tree. User-defined labels have no effect on storage or behavior.
export const parentOf=node=>node.parentId??null;
export function ancestors(book,id){
 const result=[],seen=new Set();
 for(let node=book.projects.find(p=>p.id===id);node&&!seen.has(node.id);node=book.projects.find(p=>p.id===parentOf(node))){
  seen.add(node.id);result.unshift(node);
 }
 return result;
}
export const locationName=(book,id)=>ancestors(book,id).map(p=>p.title).join(' / ');
export const childrenOf=(book,id=null)=>book.projects.filter(p=>parentOf(p)===id);
export function validHierarchy(projects){
 if(!Array.isArray(projects)||projects.some(p=>!p||typeof p!=='object'))return false;
 const byId=new Map(projects.map(p=>[p.id,p]));
 return projects.every(p=>{
  const seen=new Set([p.id]);let parent=parentOf(p);
  while(parent){if(!byId.has(parent)||seen.has(parent))return false;seen.add(parent);parent=parentOf(byId.get(parent));}
  return true;
 });
}
export const notebooksIn=(book,id)=>book.notebooks.filter(n=>!id||n.projectId===id);
export const recordsIn=(book,id)=>{const ids=new Set(notebooksIn(book,id).map(n=>n.id));return book.entries.filter(e=>ids.has(e.notebookId));};
