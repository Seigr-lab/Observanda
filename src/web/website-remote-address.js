// How a publishing destination is named: plain text only, so pages that only show an
// address (Publishing) need none of the website editor's texts.
export const serverAccount=login=>(login.user?login.user+(login.user.includes('@')?' · ':'@'):'')+login.host;
// A server destination shows its shared login and this website's folder.
export function remoteAddress(config,server=null){
 if(config.kind==='github'){
  const {owner,repository,branch,directory}=config.github;
  return [owner+'/'+repository,branch,directory].filter(Boolean).join(' / ');
 }
 const v=config[config.kind],login=server&&!server.missing?server:null;
 return (login?login.name+' · '+serverAccount(login)+(login.port&&login.port!==(config.kind==='ftp'?21:22)?':'+login.port:''):'')+':'+v.directory+(config.kind==='ssh'?'/current':'');
}
