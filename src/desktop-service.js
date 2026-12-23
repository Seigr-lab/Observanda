import {pdfRenderBridge} from './pdf-render-bridge.js';
import {installPdfRenderer} from './pdf-render-service.js';
import {viewCaptureBridge} from './view-capture-bridge.js';
import {installViewCapture} from './view-capture-service.js';
import {cookieBrowserBridge} from './cookie-browser-bridge.js';
import {installCookieBrowser} from './cookie-browser-service.js';
import {desktopProgressMessage} from './desktop-localization.js';
// The desktop window runs the existing HTTP app in a bundled Node process.
// There is no renderer-to-Node bridge or separate desktop workspace model.
import path from 'node:path';
import {AppError,safeError,installationFileError} from './errors.js';
import {OperationalDiagnostics,withDiagnostics,diagnosticPhase,serviceFailure} from './operational-diagnostics.js';
import {ProblemReports} from './problem-reports.js';
let runtime,server,diagnostics,problemReports,starting=false,stopping=false,closed,phase='startup';const startup=new AbortController(),pending=new Map();let sequence=0;
const pdfBridge=pdfRenderBridge(process),removePdfRenderer=installPdfRenderer((input,options)=>pdfBridge.render(input,options),{capabilities:()=>pdfBridge.capabilities()});
// Pictures of pages for agents are taken by the desktop app, in a hidden window.
const viewBridge=viewCaptureBridge(process),removeViewCapture=installViewCapture((input,options)=>viewBridge.capture(input,options));
// The cookie check opens a published website in a hidden window of the desktop app too.
const cookieBridge=cookieBrowserBridge(process),removeCookieBrowser=installCookieBrowser((input,options)=>cookieBridge.check(input,options));
const send=message=>{if(process.connected)process.send(message);};
const protector={available:()=>true,protect:bytes=>transform('encrypt',bytes.toString('base64')).then(value=>Buffer.from(value,'base64')),unprotect:bytes=>transform('decrypt',bytes.toString('base64')).then(value=>Buffer.from(value,'base64'))};
function transform(operation,value){return new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(new AppError('DEVICE_UNAVAILABLE'));},15000);pending.set(id,{resolve,reject,timer});send({type:'protect',id,operation,value});});}
async function stop(){
 stopping=true;startup.abort();removePdfRenderer();pdfBridge.close();removeViewCapture();viewBridge.close();removeCookieBrowser();cookieBridge.close();if(starting)return;
 return closed??=(async()=>{
  let failure,failedPhase;
  phase='http-drain';send({type:'lifecycle',phase});
  try{await server?.close();}catch(error){failure=error;failedPhase=phase;}
  // A failed HTTP shutdown must not strand any workspace, project or book
  // database. The manager drains every owner before the service disconnects.
  phase='database-stop';send({type:'lifecycle',phase});try{await runtime?.close();}catch(error){if(!failure){failure=error;failedPhase=phase;}}
  finally{
   if(failure){process.exitCode=1;diagnostics?.record('service-failed',serviceFailure(failure,failedPhase));console.error(safeError(failure).message);}
   for(const item of pending.values()){clearTimeout(item.timer);item.reject(new AppError('DEVICE_UNAVAILABLE'));}
   pending.clear();phase='stopped';send({type:'lifecycle',phase});diagnostics?.record('service-stop');await diagnostics?.close();await problemReports?.close();if(process.connected)process.disconnect();
  }
 })();
}
process.on('disconnect',()=>void stop());process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());
process.on('message',async message=>{
  if(message?.type==='shutdown-status'&&Number.isSafeInteger(message.id)){send({type:'shutdown-status',id:message.id,phase,...(server?.shutdownStatus()??{busy:starting||stopping,failure:0})});return;}
  if(message?.type==='protected'){const item=pending.get(message.id);if(item){clearTimeout(item.timer);pending.delete(message.id);message.error?item.reject(new AppError('DEVICE_UNAVAILABLE')):item.resolve(message.value);}return;}
  // A fresh one-use launch reconnects the window after its session ended.
  if(message?.type==='launch'){if(server&&!stopping)send({type:'launch',url:server.url});return;}
  if(message?.type==='stop'){void stop();return;}
  if(message?.type!=='start'||starting||runtime||stopping)return;
  if(typeof message.preferencesFile!=='string'||!path.isAbsolute(message.preferencesFile))return;
  starting=true;
  diagnostics=new OperationalDiagnostics({directory:path.join(path.dirname(message.preferencesFile),'diagnostics')});diagnostics.record('service-start',{phase:'startup'});
  // Problem reports keep a failed start too, to send on a later start when they are turned on.
  problemReports=new ProblemReports({directory:path.join(path.dirname(message.preferencesFile),'diagnostics')});diagnostics.observe(value=>problemReports.observe(value));
  try{
    const [{startWorkspaceDatabases},{startServer},{readPreference},{DeviceStore},{readPreferences}]=await withDiagnostics(diagnostics,()=>diagnosticPhase('startup-modules',()=>Promise.all([
      import('./workspace-databases.js'),import('./server.js'),import('./locations.js'),import('./security/device-store.js'),import('./preferences.js')
    ]))).catch(error=>{throw installationFileError(error);});
    await problemReports.setEnabled(await readPreferences(message.preferencesFile).then(value=>value.problemReports===true,()=>false));
    startup.signal.throwIfAborted();
    runtime=await withDiagnostics(diagnostics,()=>diagnosticPhase('startup',()=>startWorkspaceDatabases({directory:path.join(path.dirname(message.preferencesFile),'postgresql'),signal:startup.signal,onProgress:({stage,percent})=>send({type:'progress',stage,...(Number.isFinite(percent)?{percent}:{}),message:desktopProgressMessage({stage,percent})})})));
    startup.signal.throwIfAborted();const root=await readPreference(message.preferencesFile);
    const deviceStore=new DeviceStore({file:message.preferencesFile+'.device-key',...((process.platform==='darwin'||process.platform==='linux')&&message.deviceProtection===true?{protector}:{})});
    server=await startServer({root,port:0,preferencesFile:message.preferencesFile,expectedExisting:!!root,deviceStore,diagnostics,problemReports});
    startup.signal.throwIfAborted();send({type:'ready',url:server.url});
  }catch(error){
    const cancelled=stopping&&startup.signal.aborted&&(error===startup.signal.reason||error.name==='AbortError'||error.code==='DATABASE_CANCELLED');
    if(!cancelled){diagnostics.record('service-failed',serviceFailure(error,'startup'));if(!stopping){const {code,message}=safeError(error);send({type:'failed',code,message});}process.exitCode=1;}
    stopping=true;
  }
  finally{starting=false;if(stopping)await stop();}
});
if(!process.connected){console.error('Start Observanda from its desktop application.');process.exitCode=1;}
