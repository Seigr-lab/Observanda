import {FileContent} from './file-content.js';

// The pictures and other binary files of a website whose stored bytes an earlier check read in full
// and confirmed. A stored file is written once under a name of its own, so while the drive still
// holds that same file, with that same size, it need not be read again to prepare a release. A file
// that was replaced, restored or moved with its workspace has another identity and is read again.
// Damage inside the same file is found when it is sent: every stored block is authenticated then.
const KEY='.observanda/checked-files.json',FORMAT=1;
const stored=content=>content instanceof FileContent&&typeof content.descriptor?.blob==='string';

export class WebsiteCheckedFiles{
 constructor(store,siteId){this.store=store;this.metadata=store.publicationWorkspace(siteId);this.known=new Map();this.current=new Map();}
 static async open(store,siteId,files){
  if(![...files].some(([,content])=>stored(content)))return null;
  const checked=new WebsiteCheckedFiles(store,siteId),text=await checked.metadata.readMetadata(KEY);
  // A note that cannot be understood only means that every file is read.
  let value=null;try{value=text&&JSON.parse(text);}catch{/* Read every file. */}
  if(value?.format===FORMAT&&Array.isArray(value.files))for(const row of value.files)if(Array.isArray(row)&&row.length===2&&row.every(part=>typeof part==='string'))checked.known.set(row[0],row[1]);
  return checked;
 }
 async mark(content){
  const file=await this.store.fileStat(content.descriptor.blob);
  return file&&[file.identity,file.size,content.size,content.sha256].join(':');
 }
 // Runs the full reading of one file unless an earlier check already confirmed this stored file.
 async confirm(content,read){
  if(!stored(content))return read();
  const blob=content.descriptor.blob,before=await this.mark(content);
  if(before===null||this.known.get(blob)!==before){await read();if(before===null||await this.mark(content)!==before)return;}
  this.current.set(blob,before);
 }
 // complete: the check reached every file, so notes about files the site no longer has are dropped.
 async save({complete}){
  const next=complete?this.current:new Map([...this.known,...this.current]);
  if(next.size===this.known.size&&[...next].every(([blob,mark])=>this.known.get(blob)===mark))return;
  try{await this.metadata.writeMetadata(KEY,JSON.stringify({format:FORMAT,files:[...next]}));}
  // Another change to the workspace is being written: the next check reads these files again.
  catch(error){if(!['LOCKED','EBUSY','WEBSITE_BUSY'].includes(error.code))throw error;}
 }
}
