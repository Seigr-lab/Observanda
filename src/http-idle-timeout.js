// Closes connections whose client stalls: a request that stops arriving, an answer the client stops
// reading, or a connection left idle. The time the server itself takes to prepare an answer to a
// complete request is not the client's inactivity: cutting that connection would lose the answer,
// and a browser re-sends a request whose reused connection closes before any reply.
export function idleSocketTimeout(server,ms){
 const answering=new WeakMap();
 server.on('request',(req,res)=>{
  answering.set(req.socket,{req,res});
  res.once('close',()=>{if(answering.get(req.socket)?.res===res)answering.delete(req.socket);});
 });
 server.setTimeout(ms,socket=>{
  const current=answering.get(socket);
  // Writing the answer refreshes the timer, so a stalled reader is still closed once it starts.
  if(current&&current.req.complete&&!current.res.headersSent&&!current.res.writableEnded)return;
  socket.destroy();
 });
}
