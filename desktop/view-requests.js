// The requests a capture window's page has open. A picture is taken only once the page
// has had none open for a moment: parts of the app that load after the page (a record's
// runs, its linked records, pictures further down) are then drawn, not their loading text.
export const VIEW_QUIET_MS=400;

export function viewRequests({now=Date.now,quietMs=VIEW_QUIET_MS}={}){
 const open=new Set();let last=now();
 return {
  begin(id){open.add(id);last=now();},
  end(id){if(open.delete(id))last=now();},
  quiet(){return open.size===0&&now()-last>=quietMs;},
  get open(){return open.size;}
 };
}
