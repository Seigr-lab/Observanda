// Opens the store that holds a published record (its lab book) through the person's source reader. The
// storage given to `consume` reads that store at the reader's pinned snapshot, so a refreshed copy and the
// record it came from belong to the same reading.
export function withRecordStore(reader,workspaceId,consume){
 return reader.use(workspaceId,undefined,async(catalogue,snapshot,pinned)=>{
  const storage=new Proxy(pinned.storage,{get(target,key){if(key==='catalogue')return use=>use(catalogue);const value=target[key];return typeof value==='function'?value.bind(target):value;}});
  return consume(storage,catalogue,snapshot);
 });
}
