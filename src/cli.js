#!/usr/bin/env node
import {WorkspaceDirectory} from './workspace-directory.js';
import {readPreferences} from './preferences.js';
import {inspectSource} from './migration/runner.js';
import {withConsoleProgress} from './operation-progress-console.js';
import {startWorkspaceDatabases} from './workspace-databases.js';
import {requireAccess,createWorkspaceAccess,takeCreatedVault,verifyAccess} from './access.js';
import {DeviceStore} from './security/device-store.js';
import {AgentKeyStore} from './security/agent-keys.js';
import {clearVault} from './encryption.js';
import {initializeLocation} from './locations.js';
import {defaultLocation,preferencesLocation,readPreference,namedWorkspaceLocation} from './locations.js';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { Workspace } from './storage.js';
import { createNotebook } from './model.js';
import {writeNewFolder} from './new-folder-output.js';
import {WebsiteFileStore} from './website-file-store.js';
import {catalogueDescriptor} from './research-catalogue.js';
import { AppError, safeError } from './errors.js';
import {intakeCLI} from './intake/cli.js';
import {openLabBookTarget} from './intake/lab-book-target.js';
import {commandLineLocalization} from './command-line-localization.js';
import {browserHandoff,browserLaunchCommand} from './browser-handoff.js';

function openBrowser(url) {
  const {command,args}=browserLaunchCommand(url);
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {}); child.unref();
}

let runtime,app,handoff,localization=commandLineLocalization(preferencesLocation());const startup=new AbortController();
const text=(key,parameters)=>localization.text(key,parameters);
let stopping;
const stop=()=>{startup.abort();if(!app)return Promise.resolve();return stopping??=(async()=>{try{await handoff?.close();}finally{try{await app.close();}finally{await runtime?.close();}}})().catch(error=>{console.error(localization.error(safeError(error)));process.exitCode=1;});};
process.on('SIGINT',stop);process.on('SIGTERM',stop);
try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    source:{type:'string'}, manifest:{type:'string'}, 'expect-pin':{type:'string'}, json:{type:'boolean'},
    action:{type:'string'}, 'workspace-id':{type:'string'}, 'record-id':{type:'string'}, project:{type:'string'}, 'lab-book':{type:'string'}, id:{type:'string'}, pin:{type:'string'}, wait:{type:'boolean'},
    workspace: { type: 'string' }, title: { type: 'string' }, out: { type: 'string' }, site: { type: 'string' }, port: { type: 'string' },
    'password-stdin': {type:'boolean'}, 'no-browser': { type: 'boolean' }, headless: {type:'boolean'}, setup: {type:'boolean'}, preferences: {type:'string'}, help: { type: 'boolean', short: 'h' }
  } });
  const command = positionals[0] ?? 'open';
  const preferencesFile=values.preferences?path.resolve(values.preferences):preferencesLocation();
  localization=commandLineLocalization(preferencesFile);
  if (values.help || !['open', 'init', 'validate', 'build','inventory','intake','api'].includes(command) || positionals.length > 1) {
    console.log(localization.help()); if (!values.help) process.exitCode = 1;
  } else if(command==='api') {
    // Where the running app serves its agent API: read by programs on this computer.
    if(Object.keys(values).some(key=>key!=='preferences'))throw new AppError('INVALID');
    const endpoint=await new AgentKeyStore(preferencesFile+'.device-key.agents').endpoint();if(!endpoint)throw new AppError('AGENT_APP_CLOSED');
    console.log(JSON.stringify({version:1,ok:true,result:{origin:endpoint.origin,description:endpoint.description,apiVersion:endpoint.apiVersion,startedAt:endpoint.startedAt}}));
  } else if(command==='inventory') {
    if(!values.source||Object.keys(values).some(k=>!['source','manifest','expect-pin','json','preferences'].includes(k)))throw new AppError('INVENTORY_INVALID');
    const report=await inspectSource({source:path.resolve(values.source),...(values.manifest?{manifest:values.manifest}:{}),...(values['expect-pin']?{expectedPin:values['expect-pin']}:{})},{signal:startup.signal});
    if(values.json)console.log(JSON.stringify(report));
    else console.log(localization.inventory(report));
    if(!report.complete)process.exitCode=2;
  } else {
    if(values.setup&&(command!=='open'||values.workspace))throw new AppError('INVALID');
    let previousStage='',previousPercent=-10;
    runtime=await startWorkspaceDatabases({directory:path.join(path.dirname(preferencesFile),'postgresql'),signal:startup.signal,onProgress:({stage,percent})=>{
     const log=command==='intake'?console.error:console.log;
     if(stage==='download'){if(percent>=previousPercent+10){log(text('databaseDownload',{percent}));previousPercent=percent;}}
     else if(stage!==previousStage){log(text(({install:'databaseInstall',extract:'databaseExtract',initialize:'databaseInitialize',start:'databaseStart'})[stage]));previousStage=stage;}
    }});
    const remembered=command==='open'&&!values.workspace&&!values.setup?await readPreference(preferencesFile):null;
    const creationName=values.title??(values.workspace?path.basename(path.resolve(values.workspace)):'My field notes');
    const root=command==='open'?(values.setup?null:values.workspace?path.resolve(values.workspace):remembered):command==='init'?await namedWorkspaceLocation({root:values.workspace?path.resolve(values.workspace):undefined,parent:values.workspace?undefined:path.dirname(defaultLocation()),name:creationName}):path.resolve(values.workspace??defaultLocation());
    const deviceStore=new DeviceStore({file:preferencesFile+'.device-key'});
    let password='',vault=null;
    if(values['password-stdin']){
     if(command==='open')throw new AppError('INVALID');
     const chunks=[];let size=0;for await(const bytes of process.stdin){size+=bytes.length;if(size>4096)throw new AppError('ACCESS_INVALID');chunks.push(bytes);}
     password=Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/,'');for(const bytes of chunks)bytes.fill(0);
     if(!password)throw new AppError('ACCESS_INVALID');
    }
    if(root&&['validate','build','intake'].includes(command)){const access=await requireAccess(root);vault=await verifyAccess(access,access.value.username,password,{deviceStore});}
    const workspace=root?new Workspace(root,vault):null;
    if(command==='intake'){
      // A record kept in a lab book is reached through its project, as the app's lab book intake route reaches it;
      // the lab book's own store identity is the intake workspace identity unless one is given.
      let target=null;
      try{
       if(values.project!==undefined||values['lab-book']!==undefined){
        target=await openLabBookTarget(workspace,{projectId:values.project,labBookId:values['lab-book'],password,deviceStore});
        values['workspace-id']??=(await target.storage.outline()).metadata.id;
       }
       const result=await intakeCLI(target?.storage??workspace,values,{signal:startup.signal});console.log(JSON.stringify({version:1,ok:!['failed','cancelled'].includes(result.job?.state),result}));if(['failed','cancelled'].includes(result.job?.state))process.exitCode=2;}
      finally{await target?.close();await clearVault(vault);password='';}
    }
    if (command === 'init') { const access=await createWorkspaceAccess('',password,deviceStore);vault=takeCreatedVault(access);try{await new WorkspaceDirectory(preferencesFile+'.workspace-directory.json',{seed:async()=>(await readPreferences(preferencesFile)).recent.map(item=>item.path)}).using(root,{},()=>initializeLocation(root,createNotebook(creationName),access,vault));}finally{await clearVault(vault);} console.log(text('created')); }
    if (command === 'validate') {
     const outline=await withConsoleProgress(async()=>{
      const outline=await workspace.outline();
      await workspace.catalogue(store=>store.verify(catalogueDescriptor(outline.metadata)));
      return outline;
     },{translate:localization.translate});
     console.log(text('validated',{entries:outline.recordCount,revision:outline.metadata.revision}));
    }
    if (command === 'build') {
      if (!values.out) { console.log(text('chooseOutput')); process.exitCode = 1; }
      else {
        // A website made in the website editor holds only what its lab books
        // allow; its saved files are exported exactly as the editor publishes them.
        const store=new WebsiteFileStore(workspace),sites=[];let after=null;
        do{const page=await store.list({limit:100,after,signal:startup.signal});sites.push(...page.items);after=page.next;}while(after);
        const named=sites.filter(site=>site.name===values.site),chosen=values.site===undefined?(sites.length===1?sites[0]:null):sites.find(site=>site.id===values.site)??(named.length===1?named[0]:null);
        if(!chosen){console.log(sites.length?text('chooseSite',{sites:sites.map(site=>site.name).join(', ')}):text('noSites'));process.exitCode=1;}
        else{
          const exported=await store.export(chosen.id,{signal:startup.signal});
          await writeNewFolder(exported.files,values.out);
          console.log(text('exported',{pages:exported.site.pages.length,files:exported.files.size}));
        }
      }
    }
    await clearVault(vault);password='';
    if (command === 'open') {
      const port = values.port === undefined ? 4173 : Number(values.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
      const { startServer } = await import('./server.js');
      app = await startServer({ root, port, preferencesFile, expectedExisting:!!remembered,headless:values.headless===true,deviceStore });
      handoff=await browserHandoff(app.url,preferencesFile);
      console.log(text('ready',{url:app.origin}));
      if (!values['no-browser']&&!values.headless) openBrowser(handoff.url);
      else console.log(text('browserAuthorization',{file:handoff.name}));
      if(startup.signal.aborted)await stop();
    }
  }
} catch (error) {
  if(app)await stop();
  const safe = safeError(error);
  if(['intake','api'].includes(process.argv[2]))console.log(JSON.stringify({version:1,ok:false,error:safe}));
  else{console.error(`${safe.code}: ${localization.error(safe)}`);
  for (const issue of safe.details) console.error(text(issue.recordId?'checkRecord':'checkField',{field:issue.field,...(issue.recordId?{recordId:issue.recordId}:{})}));}
  process.exitCode = 1;
} finally {
 if(!app){await runtime?.close();process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
}
