// The app's own commands, reached by agent keys. An agent works with the same
// commands the app's screens use (lab book data, websites, PDFs), so it can do
// what the owner does with the logged data and every check still applies.
// Passwords, keys, devices, preferences and workspace storage stay with the
// owner: those commands are not reachable with a key.
import {projectRequest} from './project-application.js';
import {pdfDocumentRequest} from './pdf-route-policy.js';

export const AGENT_APP_PREFIX='/api/v1/agent/app/';

const workspaceReads=new Set(['version','start'].map(name=>'/api/workspace/read/'+name));
// The workspace's own tools, such as its inventory of every project's stock. Only
// /api/modules/command and moving inventory items change anything; the rest read.
const workspaceModules=new Set(['command','items','item','labels','version','inventory/stock','inventory/ledger','inventory/dashboard','inventory/discovery','inventory/places','inventory/costs','inventory/supplier','inventory/spending','inventory/place-costs','inventory/move','inventory/move/plan','inventory/move/places','inventory/move/sources','inventory/move/items'].map(name=>'/api/modules/'+name));
const workspaceModuleWrites=new Set(['/api/modules/command','/api/modules/inventory/move']);
// Website editor commands that only read; any other is treated as a change.
const websiteReads=new Set(['session','list','open','version','starters/preview','page/review-lifecycle','page/review-inclusion','page/delivery','page/archive-list','site/review-lifecycle',
 'styles/read','themes/read','breakpoints/review','appearance/read','menu','regions','regions/adopt-review','source/check','source/locate','feed/read','downloads/list','pictures/list','media-files/list','outgoing','cookies/check','scripts/read','scripts/in-use','cloudflare/read','cloudflare/check','cloudflare/visitors','cloudflare/dns','cloudflare/rewrites','cloudflare/changed','cloudflare/overview','addresses/read','addresses/parts','listing-summary/read','record-counts/choices','record-counts/count','media/library','gallery/source-read',
 'library','library/search','library/facets','library/sites','library/validate','library/preview','library/gallery-items','library/saved-searches/list','library/placements',
 'library/presentation-options','library/presentation-preview','publish-target','destination','destination/owners','destination/repositories','destination/check','release/overview','release/pending','review/catalogue','discovery/read','preparation','export/check','sandbox-preview','plan/page',
 'recovery/page','recovery/list','recovery/read','recovery/compare','recovery/validate']);
const websiteGets=/^(preview|edition|gallery\/image)\/|^export$|^designs\/export$/;
// Reaching other workspaces' or lab books' credentials is the owner's alone.
const credentials=/(^|\/)access\/|^\/api\/projects\/move\/target\/unlock$/;
// Commands whose body names another project or lab book (moving records, lab
// books or projects, comparing with other books, listing other owners): only a
// workspace key reaches them, so a key for one project or lab book stays there.
const crossOwner=/(^|\/)(research\/records\/transfer\/|research\/records\/runs\/comparison|storage\/move|directory\/reparent|workspace-owners$|workspace-owner-records$)/;
// A key for one lab book reaches that book's own records and the files brought into them.
const bookOwn=/^\/api\/projects\/[a-f0-9-]{36}\/lab-books\/[a-f0-9-]{36}\/(research\/|workspace\/read\/|media-imports\/|v1\/intake\/)/;

// The command an agent addresses, or null when keys cannot reach it.
export function agentAppCommand(method,pathname){
 if(!pathname.startsWith(AGENT_APP_PREFIX))return null;
 const route='/api/'+pathname.slice(AGENT_APP_PREFIX.length);
 if(route.includes('//')||/(^|\/)\.\.?(\/|$)/.test(route))return null;
 if(route.startsWith('/api/projects/')){
  const request=projectRequest(route,method);
  if(!request||credentials.test(route.slice('/api/projects/'.length))||credentials.test(route))return null;
  const book=/^\/api\/projects\/[a-f0-9-]{36}\/lab-books\/([a-f0-9-]{36})\//.exec(route);
  return {route,family:'research',write:!!request.write,projectId:request.projectId??null,labBookId:book?.[1]??null,...(crossOwner.test(route)?{workspace:true}:{}),bookOwn:bookOwn.test(route)};
 }
 // The workspace keeps only its own metadata; records live in lab books (above).
 if(method==='POST'&&workspaceReads.has(route))return {route,family:'research',write:false,workspace:true};
 if(method==='POST'&&workspaceModules.has(route))return {route,family:'research',write:workspaceModuleWrites.has(route),workspace:true};
 if(route.startsWith('/api/website-files/')){
  const operation=route.slice('/api/website-files/'.length);
  if(method==='GET')return websiteGets.test(operation)||operation==='session'?{route,family:'website',write:false,workspace:true}:null;
  return method==='POST'?{route,family:'website',write:!websiteReads.has(operation),workspace:true}:null;
 }
 if(method==='POST'&&['/api/website-record-updates/check','/api/website-analysis/check'].includes(route))return {route,family:'website',write:false,workspace:true};
 if(method==='POST'&&route==='/api/website-record-updates/apply')return {route,family:'website',write:true,workspace:true};
 const pdf=pdfDocumentRequest(route,method);
 if(pdf)return {route,family:'pdf',write:pdf.write,workspace:true};
 if(method==='GET'&&['/api/dashboard','/api/dashboard/pending'].includes(route))return {route,family:'research',write:false,workspace:true};
 return null;
}

// Whether a key's scope covers the command: website and workspace-wide commands
// need a workspace key; project and lab book commands need that project or book.
export function agentAppInScope(key,command){
 if(key.scope.kind==='workspace')return true;
 if(command.workspace||!command.projectId||command.projectId!==key.scope.projectId)return false;
 return key.scope.kind==='project'||command.labBookId===key.scope.labBookId&&command.bookOwn===true;
}
