// Small files that every admission check reads and validates again (access
// keyrings, trust records) are kept here as the exact text that passed
// validation, under the file's signature. Replacing or rewriting a file gives it
// a new signature, so a changed file is always read and checked again; an
// unchanged one costs one stat instead of a read, a parse and its validation.
// Only text that already passed validation is ever reused: a file altered
// without changing its signature is ignored, never accepted.
const signature=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs,stat.birthtimeMs].join(':');
export class ValidatedFileCache{
 constructor(limit=256){this.limit=limit;this.entries=new Map();}
 get(file,stat){
  const entry=this.entries.get(file);if(!entry)return null;
  if(entry.signature!==signature(stat)){this.entries.delete(file);return null;}
  this.entries.delete(file);this.entries.set(file,entry);return entry.text;
 }
 set(file,stat,text){
  this.entries.delete(file);this.entries.set(file,{signature:signature(stat),text});
  if(this.entries.size>this.limit)this.entries.delete(this.entries.keys().next().value);
 }
 forget(file){this.entries.delete(file);}
}
