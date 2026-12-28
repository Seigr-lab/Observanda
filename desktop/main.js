import {attachPdfService} from './pdf-service.js';
import {attachViewCaptureService} from './view-capture.js';
import {attachCookieCheckService} from './cookie-check.js';
import {app,BrowserWindow,Menu,dialog,shell,session,safeStorage,nativeTheme} from 'electron';
import {launchService} from './service-process.js';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {windowPreferences,localUrl,externalUrl,launchUrl,reconnectRequest,deviceProtectionAvailable,protectDeviceValue} from './policy.js';
import {windowIcon,followWindowTheme} from './branding.js';
import {closeGuard} from './close-guard.js';
import {ServiceSupervisor} from './service-supervisor.js';

app.setName('Observanda');app.setAppUserModelId('org.observanda.desktop');app.enableSandbox();
const development=!app.isPackaged,here=path.dirname(fileURLToPath(import.meta.url));
// Visibility applies to both executable modes; packaged profile layout stays
// beside the disposable home's normal preferences, exactly as for a user launch.
const testLaunch=!!process.env.OBSERVANDA_DESKTOP_TEST_HOME;
const profile=development&&testLaunch?path.resolve(process.env.OBSERVANDA_DESKTOP_TEST_HOME):null;
// Keep the window profile beside the existing application preferences. This
// also avoids depending on Windows shell-folder registration at startup.
app.setPath('userData',path.join(profile??path.join(os.homedir(),'.observanda'),'window'));
let main=null,child=null,origin=null,quitting=false,stopping=null,childExited,resolveExit,progress={stage:'startup'};
const stateRequests=new Map();let stateSequence=0,closingGuard;
let serviceDegraded=false,closeScheduled=false,reconnectWebsite=false;
const resources=development?path.resolve(here,'../dist/desktop-resources'):process.resourcesPath;
const preferencesFile=path.join(profile??path.join(os.homedir(),'.observanda'),'preferences.json');
const localizationPath=development?path.resolve(here,'../src/desktop-localization.js'):path.join(resources,'service/src/desktop-localization.js');
const {desktopLocalization,desktopStartupPage,desktopMenuTemplate}=await import(pathToFileURL(localizationPath).href);
const localized=desktopLocalization({preferencesFile,onChange:refreshNativeLanguage}),dt=localized.text;
app.on('browser-window-focus',()=>localized.refresh());app.on('will-quit',()=>localized.dispose());
const supervisor=new ServiceSupervisor({query:()=>{if(!child?.connected)throw Error('Service is disconnected');return serviceState();},
 onState:({state})=>{if(main&&!main.isDestroyed()){if(state==='degraded')main.setTitle(dt('degradedTitle'));else if(serviceDegraded&&(state==='starting'||state==='ready'))main.setTitle('Observanda');}serviceDegraded=state==='degraded';},
 onWaiting:async({phase,responding})=>{
  if(testLaunch){console.error(dt('shutdownMessage'));return;}
  const detail=(responding?(dt(['http-drain','database-stop'].includes(phase)?phase:'shutdownDetail')):dt('shutdownUnresponsive'))+'\n\n'+dt('shutdownRecovery');
  await dialog.showMessageBox({type:'warning',title:dt('shutdownTitle'),message:dt('shutdownMessage'),detail,buttons:[dt('keepWaiting')],defaultId:0,cancelId:0});
 }});
async function reportFailure(message){
 await supervisor.reportFailure(async()=>{
  const reason=localized.error(message);
  if(testLaunch){
   console.error(reason);
   if(main&&!main.isDestroyed())await main.loadURL(desktopStartupPage(localized.language,dt,reason));
   return;
  }
  const options={type:'error',title:dt('startFailedTitle'),message:reason,detail:dt('startFailedDetail'),buttons:[dt('ok')]};
  if(main&&!main.isDestroyed()){await dialog.showMessageBox(main,options);main?.close();}
  else await dialog.showMessageBox(options);
 });
}
function serviceState(){
  if(!child?.connected)return Promise.resolve({busy:false,failure:0});
  return new Promise((resolve,reject)=>{
    const id=++stateSequence,timer=setTimeout(()=>{stateRequests.delete(id);reject(Error('Service status unavailable'));},5000);
    stateRequests.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
    child.send({type:'shutdown-status',id},error=>{if(error){stateRequests.delete(id);clearTimeout(timer);reject(error);}});
  });
}
function showProgress(value){progress=value;if(main&&!main.isDestroyed()&&!origin)void main.webContents.executeJavaScript('document.documentElement.lang='+JSON.stringify(localized.language)+';document.getElementById("status").textContent='+JSON.stringify(localized.progress(progress))).catch(()=>{});}
function installMenu(){Menu.setApplicationMenu(Menu.buildFromTemplate(desktopMenuTemplate({text:dt,quit:()=>app.quit(),cancelClose:()=>closingGuard?.cancel(),scheduled:closeScheduled,about:()=>dialog.showMessageBox({title:'Observanda',message:'Observanda '+app.getVersion(),detail:dt('aboutDetail'),buttons:[dt('ok')]})})));}
function refreshNativeLanguage(){if(!main||main.isDestroyed())return;installMenu();if(serviceDegraded)main.setTitle(dt('degradedTitle'));else if(closeScheduled)main.setTitle(dt('waitingTitle'));if(!origin)showProgress(progress);}
async function openExternal(value){const url=externalUrl(value);if(!url)return;const result=await dialog.showMessageBox({type:'question',title:dt('externalTitle'),message:dt('externalMessage'),detail:url,buttons:[dt('cancelAction'),dt('externalOpen')],defaultId:0,cancelId:0});if(result.response===1)await shell.openExternal(url);}
function guardWindow(win){
  followWindowTheme(win,nativeTheme,here);
  win.webContents.on('will-navigate',(event,url)=>{
    if(!localUrl(url,origin)){event.preventDefault();void openExternal(url);return;}
    // The window's session has ended: give it a fresh launch instead of the reconnect page.
    const request=win===main?reconnectRequest(url,origin):null;
    if(request&&child?.connected&&!stopping){event.preventDefault();reconnectWebsite=request.website;child.send({type:'launch'});}
  });
  win.webContents.on('will-redirect',(event,url)=>{if(!localUrl(url,origin))event.preventDefault();});
  win.webContents.on('will-attach-webview',event=>event.preventDefault());
  win.webContents.setWindowOpenHandler(({url})=>{
    if(localUrl(url,origin))return {action:'allow',overrideBrowserWindowOptions:{title:dt('previewTitle'),show:!testLaunch,webPreferences:{...windowPreferences,session:win.webContents.session}}};
    void openExternal(url);return {action:'deny'};
  });
  win.webContents.on('did-create-window',guardWindow);
  win.webContents.on('will-prevent-unload',event=>{
    if(dialog.showMessageBoxSync(win,{type:'question',title:dt('unsavedTitle'),message:dt('unsavedMessage'),detail:dt('unsavedDetail'),buttons:[dt('keepWorking'),dt('leaveUnsaved')],defaultId:0,cancelId:0})===1)event.preventDefault();
  });
}
function stopService(){
  return stopping??=(async()=>{
    await supervisor.stop(()=>{if(child?.connected)child.send({type:'stop'});},childExited??Promise.resolve());
    quitting=true;app.quit();
  })();
}
// An installed app never opens a debugging port: another program could drive
// the unlocked window through it.
const debugging=['remote-debugging-port','remote-debugging-pipe','inspect','inspect-brk'].some(name=>app.commandLine.hasSwitch(name));
if(app.isPackaged&&debugging){app.exit(1);}
else if(!app.requestSingleInstanceLock()){app.quit();}
else{
  app.on('second-instance',()=>{if(main&&!testLaunch){if(main.isMinimized())main.restore();main.maximize();main.show();main.focus();}});
  app.on('before-quit',event=>{if(quitting)return;event.preventDefault();if(main&&!main.isDestroyed())main.close();else void stopService();});
  app.on('window-all-closed',()=>void stopService());
  void app.whenReady().then(async()=>{
  const isolated=session.fromPartition('observanda-desktop');
  isolated.setPermissionRequestHandler((contents,permission,callback)=>callback(permission==='clipboard-sanitized-write'&&contents===main?.webContents&&localUrl(contents.getURL(),origin)));
  isolated.setPermissionCheckHandler((contents,permission)=>permission==='clipboard-sanitized-write'&&contents===main?.webContents&&localUrl(contents.getURL(),origin));
  isolated.on('will-download',(_event,item)=>{const url=item.getURL();if(!localUrl(url,origin)&&!url.startsWith('blob:'+origin+'/'))item.cancel();});
  main=new BrowserWindow({title:'Observanda',show:false,width:1320,height:900,minWidth:800,minHeight:600,backgroundColor:'#f5f6fa',icon:windowIcon(here,nativeTheme.shouldUseDarkColors),webPreferences:{...windowPreferences,session:isolated}});
  // Let the window manager fit the current display before showing the window.
  main.once('ready-to-show',()=>{if(main&&!testLaunch){main.maximize();main.show();}});
  guardWindow(main);main.on('closed',()=>{main=null;for(const win of BrowserWindow.getAllWindows())win.close();if(!BrowserWindow.getAllWindows().length)void stopService();});
  closingGuard=closeGuard({status:serviceState,close:()=>main?.close(),
    ask:async current=>{const work=localized.work(current?.work);return (await dialog.showMessageBox(main,{type:'question',title:dt('busyTitle'),message:work.length?dt('busyWork',{work:work.join(', ')}):dt('busyMessage'),detail:dt('busyDetail'),buttons:[dt('keepOpen'),dt('whenFinished')],defaultId:0,cancelId:0})).response===1;},
    waiting:value=>{closeScheduled=value;if(main&&!main.isDestroyed())main.setTitle(value?dt('waitingTitle'):'Observanda');const item=Menu.getApplicationMenu()?.getMenuItemById('cancel-scheduled-close');if(item)item.enabled=value;},
    failed:()=>dialog.showMessageBox(main,{type:'warning',title:dt('failedTitle'),message:dt('failedMessage'),detail:dt('failedDetail'),buttons:[dt('ok')]}),
    unavailable:()=>dialog.showMessageBox(main,{type:'warning',title:dt('unavailableTitle'),message:dt('unavailableMessage'),detail:dt('unavailableDetail'),buttons:[dt('ok')]})});
  main.on('close',event=>{if(quitting||stopping||closingGuard.allowed)return;event.preventDefault();void closingGuard.request();});
  main.on('closed',()=>closingGuard.dispose());
  installMenu();
  await main.loadURL(desktopStartupPage(localized.language,dt));showProgress(progress);
  const service=development?path.resolve(here,'../src/desktop-service.js'):path.join(resources,'service/src/desktop-service.js');
  const executable=development?(process.env.OBSERVANDA_DESKTOP_NODE??'node'):path.join(resources,'runtime',process.platform==='win32'?'node.exe':'bin/node');
  const env={...process.env};delete env.NODE_OPTIONS;delete env.ELECTRON_RUN_AS_NODE;
  if(!development){env.OBSERVANDA_POSTGRES_BIN=path.join(resources,'postgresql/bin');env.PATH=path.join(resources,'media/bin')+path.delimiter+(env.PATH??'');}
  // Development may select an explicit runtime pair. Leave a partial pair
  // incomplete so githubRuntime rejects it instead of mixing runtime sources.
  if(!development||!env.OBSERVANDA_GITHUB_HELPER&&!env.OBSERVANDA_GITHUB_GIT){
   env.OBSERVANDA_GITHUB_HELPER=path.join(resources,'github/credential-manager/git-credential-manager'+(process.platform==='win32'?'.exe':''));
   env.OBSERVANDA_GITHUB_GIT=path.join(resources,'github/git',process.platform==='win32'?'cmd/git.exe':'bin/git');
  }
  childExited=new Promise(resolve=>{resolveExit=resolve;});
  child=launchService(executable,service,env);
  supervisor.monitor();
  attachPdfService(child);attachViewCaptureService(child,{origin:()=>origin});attachCookieCheckService(child);child.stdout.resume();child.stderr.resume();
  child.on('error',error=>{resolveExit();void reportFailure(error.code==='ENOENT'?{code:'INSTALL_FILE_MISSING'}:dt('serviceStartFailed'));});
  child.on('exit',()=>{const unexpected=supervisor.exited();resolveExit();for(const request of stateRequests.values())request.reject(Error('Service stopped'));stateRequests.clear();if(unexpected)void reportFailure(dt('serviceStopped'));});
  child.on('message',async message=>{
    if(!message||typeof message!=='object')return;
    if(message.type==='shutdown-status'&&Number.isSafeInteger(message.id)&&typeof message.busy==='boolean'&&Number.isFinite(message.failure)){const request=stateRequests.get(message.id);stateRequests.delete(message.id);request?.resolve({busy:message.busy,failure:message.failure,phase:message.phase,work:Array.isArray(message.work)?message.work.slice(0,8):[]});return;}
    if(message.type==='lifecycle')supervisor.progress(message.phase);
    if(message.type==='ready'&&launchUrl(message.url)&&main&&!stopping){supervisor.ready();const url=new URL(message.url);origin=url.origin;if(process.argv.includes('--website'))url.searchParams.set('view','website');await main.loadURL(url.href);}
    if(message.type==='launch'&&launchUrl(message.url)&&new URL(message.url).origin===origin&&main&&!stopping){const url=new URL(message.url);if(reconnectWebsite)url.searchParams.set('view','website');
      // A launch differs from the open page only after '#', so load the opening page first to start the app afresh.
      await main.loadURL(desktopStartupPage(localized.language,dt));if(main&&!stopping)await main.loadURL(url.href);}
    if(message.type==='progress'&&typeof message.message==='string')showProgress(message);
    if(message.type==='failed'&&typeof message.message==='string')void reportFailure(message);
    if(message.type==='protect'&&(process.platform==='darwin'||process.platform==='linux')&&Number.isSafeInteger(message.id)){
      const result=protectDeviceValue(safeStorage,message);
      if(child.connected)child.send({type:'protected',id:message.id,...(typeof result==='string'?{value:result}:{error:true})});
    }
  });
  child.send({type:'start',preferencesFile,deviceProtection:deviceProtectionAvailable(safeStorage)});
  }).catch(async()=>{await reportFailure(dt('windowFailed'));main?.destroy();await stopService();});
}
