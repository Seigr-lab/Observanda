// What a capture window may ask of the app. The desktop app opens the app's own
// pages in a hidden window to take a picture for an agent (the view operation).
// That window's session only reads: every request it makes must be a read the
// app already classifies as one, and project or lab book commands must be within
// the agent key's scope. Reads of the workspace's own details, settings and list
// of projects are what the app needs to draw its frame; for a key narrower than the
// workspace the picture shows only the page's main area, so that frame never
// reaches the agent.
import {AGENT_APP_PREFIX,agentAppCommand,agentAppInScope} from './agent-app-commands.js';
import {workspaceSnapshotRequest} from './workspace-read-admission.js';

// The app's start-up reads that are not lab book commands.
const startGets=new Set(['/api/access/status','/api/storage','/api/language','/api/interface','/api/activity','/api/health','/api/dashboard/pending']);
// Keeping the session alive does not extend a capture session (server.js).
const startPosts=new Set(['/api/session/renew']);
// Entering a lab book reads its fonts and media limits with its records; without them the
// app stays on the dashboard, so a key that reaches the lab book reaches these reads too.
const bookFrame=/^\/api\/projects\/([a-f0-9-]{36})\/lab-books\/([a-f0-9-]{36})\/(?:fonts|media-policy)$/;
const mediaFacts=/^\/api\/media\/[a-f0-9-]{36}\/(?:details|thumbnail-(?:160|320|640)|captions\/[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/;

export function viewCaptureRequest(key,method,pathname){
 if(method==='GET'?startGets.has(pathname)||mediaFacts.test(pathname):method==='POST'&&startPosts.has(pathname))return true;
 const frame=method==='GET'&&bookFrame.exec(pathname);
 if(frame)return key.scope.kind==='workspace'||frame[1]===key.scope.projectId&&(key.scope.kind==='project'||frame[2]===key.scope.labBookId);
 if(pathname.startsWith('/api/')){
  const command=agentAppCommand(method,AGENT_APP_PREFIX+pathname.slice('/api/'.length));
  if(command){
   if(command.write)return false;
   if(agentAppInScope(key,command))return true;
   // The app's frame: the workspace's own details, its list of projects and, for a
   // narrower key, its own project's lab books. Never another lab book's content,
   // another project, or the workspace's websites and PDFs.
   if(command.family!=='research'||command.labBookId)return false;
   return command.projectId?command.projectId===key.scope.projectId:true;
  }
 }
 // Anything else must be a read of the workspace's own snapshot, never a project's.
 return !pathname.startsWith('/api/projects/')&&workspaceSnapshotRequest(method,pathname);
}
