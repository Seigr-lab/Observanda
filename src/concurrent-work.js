// Runs an operation for every item, a few at a time. After a failure no further item starts, and
// the failure is reported only when the items already running have finished and closed their files.
export async function eachConcurrently(items,limit,operation){
 const rows=items[Symbol.iterator]();let failure=null;
 const worker=async()=>{for(;;){
  if(failure)return;const next=rows.next();if(next.done)return;
  try{await operation(next.value);}catch(error){failure??={error};return;}
 }};
 await Promise.all(Array.from({length:limit},worker));
 if(failure)throw failure.error;
}
