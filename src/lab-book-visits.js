// Walks over a workspace (linked records, dashboard cards, record lists) open
// lab books, and each open lab book holds its own database sessions. The
// database admits a fixed number of sessions and refuses the rest at once, so
// the lab books open in all walks together are bounded here, where a walk can
// wait for its turn without holding a lab book's sessions.
export const LAB_BOOKS_OPEN_AT_ONCE=4;

export function labBookVisits(limit=LAB_BOOKS_OPEN_AT_ONCE){
 if(!Number.isSafeInteger(limit)||limit<1)throw new TypeError('A positive whole limit is required');
 let open=0;const waiting=[];
 const next=()=>{while(open<limit&&waiting.length){const turn=waiting.shift();open++;turn.start();}};
 return {
  get open(){return open;},
  get waiting(){return waiting.length;},
  async run(visit,{signal}={}){
   signal?.throwIfAborted();
   if(open<limit)open++;
   else await new Promise((resolve,reject)=>{
    const turn={start:()=>{signal?.removeEventListener('abort',cancel);resolve();}};
    const cancel=()=>{const index=waiting.indexOf(turn);if(index>=0)waiting.splice(index,1);reject(signal.reason);};
    signal?.addEventListener('abort',cancel,{once:true});waiting.push(turn);
   });
   try{return await visit();}finally{open--;next();}
  }
 };
}

// One bound for the whole service.
export const openLabBooks=labBookVisits();
