import {RequestAdmission,requestLane} from './request-admission.js';
import {projectPublicationRequest} from './project-publication-requests.js';
import {onResponseClose} from './response-close.js';
import {jsonBody} from './request-body.js';
import {nativeMediaAdmission} from './native-media-admission.js';
import {nativeResources} from './native-resource-budget.js';
import {workspaceEncryptedCopyAccess} from './workspace-encrypted-copy.js';
import {PdfExportService} from './pdf-export-service.js';
import {pdfDocumentRequest,executePdfRequest} from './pdf-document-requests.js';
import {configurationSourceAccess} from './configuration-source-access.js';
import {recordOwnerTransferCompletionError} from './record-owner-transfer-application.js';
import {inventoryOperationAccessFactory} from './inventory-operation-access.js';
import {comparisonSourceFactory} from './comparison-source-access.js';
import {comparisonSourceDiscovery} from './comparison-source-discovery.js';
import {moduleReferenceFactory} from './module-reference-access.js';
import {LabBookDirectory} from './lab-book-directory.js';
import {planningTaskAccessFactory} from './planning-task-access.js';
import {workspaceRenameAccess,workspaceRenameRecovery} from './workspace-rename-recovery.js';
import {publicationSourceFactory} from './project-publication-sources.js';
import {discoverEligibleWebsiteSources} from './website-library-discovery.js';
import {PublicationSourceAccess} from './publication-source-access.js';
import {withWorkspaceDeletionSession} from './workspace-deletion-session.js';
import {projectContentHttp} from './project-content-http.js';
import {checkWorkspaceMoveDestination} from './workspace-move-destination.js';
import {withWorkspaceRenameSession} from './workspace-rename-session.js';
import {withWorkspaceCopySession,checkWorkspaceCopyDestination} from './workspace-copy-session.js';
import {materialHttp} from './material-http.js';
import {materialRequest,executeMaterialRequest} from './material-requests.js';
import {workspaceRename,renameScope} from './workspace-rename-state.js';
import {WorkspaceRenames} from './workspace-rename.js';
import {WorkspaceDirectory} from './workspace-directory.js';
import {synchronizeWorkspaceName,requireCurrentWorkspaceName} from './workspace-name-state.js';
import {workspaceFolderName,workspaceCreationPath} from './workspace-names.js';
import {projectModuleRequest} from './project-module-requests.js';
import {ProjectApplication,projectRequest} from './project-application.js';
import {researchRequest,executeResearchRequest} from './research-requests.js';
import {LiveConnections} from './collaboration/live-connections.js';
import {liveFileHeaders} from './collaboration/live-response.js';
import {LaunchCapabilities} from './launch-capabilities.js';
import {DownloadCapabilities} from './download-capabilities.js';
import {WorkspaceDeletions} from './workspace-deletion.js';
import {SavedWorkspaceDeletion} from './saved-workspace-deletion.js';
import {workspaceDeletion} from './workspace-delete-state.js';
import {forgetWorkspace} from './preferences.js';
import {operationStage} from './operation-progress.js';
import {OperationalDiagnostics,withDiagnostics,diagnostic,diagnosticPhase,diagnosticRoute,requestAbandoned} from './operational-diagnostics.js';
import {diskCapacity} from './disk-capacity.js';
import {serviceHealth} from './service-health.js';
import {UserProfile} from './user-profile.js';
import {rememberWorkspaceLocation,rememberAuthenticatedLocation} from './workspace-reconnection.js';
import {verifyPortableAccess} from './workspace-portability.js';
import {PortableBackupHistory} from './portable-backup-history.js';
import {portableRestoreRequest} from './portable-restore-requests.js';
import {WorkspaceCopyRecovery} from './workspace-copy-recovery.js';
import {organizationCommand,organizationErrorStatus} from './collaboration/local-commands.js';
import {CollaborationRecovery} from './collaboration/identity-recovery.js';
import {identityRecoveryCommand,identityRecoveryStatus} from './collaboration/identity-recovery-command.js';
import {identitySession} from './collaboration/identity-sessions.js';
import {sharingCommand} from './collaboration/commands.js';
import {ResearchExchange} from './collaboration/research-exchange.js';
import {ChangeReview} from './collaboration/change-review.js';
import {sharedReviewFigure} from './collaboration/review-figures.js';
import {httpDrain} from './http-drain.js';
import {storageResponse} from './storage-response.js';
import {moveWorkspaceTo,finishWorkspaceMove,workspaceMoveStatus,readMoveReceipt,sameWorkspaceVolume} from './workspace-move.js';
import {recordWorkspaceRelocation,workspaceRelocationStatus} from './workspace-relocation-receipt.js';
import {WORKSPACE_MOVE_CLEANUP_JOB} from './workspace-move-jobs.js';
import {moveSource} from './workspace-move-state.js';
import {operationTransfer} from './operation-progress.js';
import {operationResponse} from './operation-response.js';
import {createApplicationAssets} from './application-assets.js';
import {WorkspaceReader} from './workspace-reader.js';
import {RecordContent} from './record-content.js';
import {RecordSelectors} from './record-selectors.js';
import {RetainedRecordDocuments} from './retained-record-documents.js';
import {inspectSource} from './migration/runner.js';
import {intakeCommand} from './intake/commands.js';
import {executeReviewRequest,reviewRequest} from './review-requests.js';
import {reviewHttp} from './review-http.js';
import {MediaImports} from './media-imports.js';
import {TimelineQuery} from './timeline-query.js';
import {RecordQuery} from './record-query.js';
import {RecordRuns} from './record-runs.js';
import {DashboardRecords} from './dashboard-records.js';
import {DashboardTypeQuery} from './dashboard-type-query.js';
import {RecordTypeQuery} from './record-type-query.js';
import {DashboardDiscovery} from './dashboard-discovery.js';
import {workspaceJobs,websitePublisher} from './workspace-jobs.js';
import {inventoryMaintenanceRequest,executeInventoryMaintenance} from './inventory-maintenance-jobs.js';
import {websiteFilesHttp} from './website-files-http.js';
import {websiteAnalysisCheck} from './website-analysis-check.js';
import {WebsiteFileStore} from './website-file-store.js';
import {assertScriptsModuleChange} from './website-scripts.js';
import {websiteScriptsModuleOn} from './web/website-scripts-model.js';
import {WorkspaceWebsitePreparation} from './workspace-website-preparation.js';
import {finishLeftoverSourceUpdates} from './website-leftover-updates.js';
import {PublicationConversion} from './publication-conversion.js';
import {websiteRecordUpdates,refreshWebsiteRecords} from './website-record-updates.js';
import {jobSummary} from './jobs.js';
import {databaseStatus,databaseCapacity} from './postgres.js';
import {databaseProvider} from './workspace-database-context.js';
import {recordStarterRequest,executeRecordStarterRequest} from './record-starter-requests.js';
import {ResearchMaterials} from './research-materials.js';
import {RecordHistory} from './record-history.js';
import {readWorkspaceDashboard,writeWorkspaceDashboard} from './security/dashboard-storage.js';
import {DeviceStore,defaultDeviceStore} from './security/device-store.js';
import {workspaceAccess,updateWorkspaceAccess} from './security/workspace-access.js';
import {createWorkspaceAccess,accessSummary} from './access.js';
import {workspaceModules} from './modules/index.js';
import {ModuleHistory} from './modules/history.js';
import {ModuleReader} from './modules/reader.js';
import {ResearchRecords,recordRevisions} from './research.js';
import {RecordWriting} from './record-writing.js';
import {RecordSectionCommands} from './record-section-commands.js';
import {RecordMediaCommands} from './record-media-commands.js';
import {mediaDetails,mediaThumbnail} from './media-details.js';
import {recordCaptionText} from './record-media-caption-file.js';
import {RecordFigureCommands} from './record-figure-commands.js';
import {RecordTagCommands} from './record-tag-commands.js';
import {RecordValues} from './record-values.js';
import {figureCopyChoices,figureCopySource} from './record-figure-copy-values.js';
import {RecordRunCreation} from './record-run-creation.js';
import {validDashboard,defaultDashboard} from './web/dashboard-model.js';
import {validLabBookTypeSelection} from './web/feature-modules.js';
import {MediaPolicy} from './media-policy.js';
import {serveContent,diskSpace} from './file-content.js';
import {idleSocketTimeout} from './http-idle-timeout.js';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createFolderPicker} from './native-folder-picker.js';
import {quantityFavoritePreferences,preferencesSnapshot,resetPreferences,dashboardSnapshot,saveDashboard,rememberLanguage,rememberProblemReports} from './preferences.js';
import {ProblemReports,WindowErrorAdmission,windowErrorReport} from './problem-reports.js';
import {defaultLocation} from './locations.js';
import {CalendarSources} from './calendar/service.js';
import {calendarPage} from './calendar/pages.js';
import {cloneVault,clearVault} from './encryption.js';
import {identityLabel} from './web/workspace-identity.js';
import {validInterface} from './web/interface-ui.js';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readAccess,resolveAccess,verifyAccess,changeAccess,takeCreatedVault} from './access.js';
import {withAccessDevice} from './security/access-context.js';
import {keyringFingerprint} from './security/access-trust.js';
import {unlockKeyring} from './security/keyring.js';
import {exportAccessCheckpoint,inspectAccessCheckpoint,importAccessCheckpoint} from './security/access-checkpoint.js';
import {resolveLocation,inspectLocation,probeLocation,browseFolders,createFolder,storageMap,initializeLocation,namedWorkspaceLocation,readPreferences,rememberInterface} from './locations.js';
import {OperationActivity} from './operation-activity.js';
import {DashboardEdits} from './dashboard-edits.js';
import {requestWriterWait,waitForWriter,withoutWriterWait,writerCapacity} from './writer-wait.js';
import {WorkspaceReadAdmission,workspaceSnapshotRequest} from './workspace-read-admission.js';
import {StructureCommands} from './structure-commands.js';
import {WorkspaceEdits} from './workspace-edits.js';
import {Laboratory} from './laboratory.js';
import {SampleAnalysisReader} from './sample-analysis-reader.js';
import {Publisher} from './publishing.js';
import {githubSerializedRequest} from './github/request-policy.js';
import {checkGithubDestination} from './github/destination-check.js';
import http from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import os from 'node:os';
import {Workspace,workspaceFile,assertRegular} from './storage.js';
import {createNotebook,upgradeNotebook,MAX_BYTES} from './model.js';
import {MAX_RECORD_COMMAND_BYTES} from './web/research-capacity.js';
import {agentRoute,runAgentOperation,agentOpenApi,AGENT_API_VERSION} from './agent-api.js';
import {AGENT_APP_PREFIX,agentAppCommand,agentAppInScope} from './agent-app-commands.js';
import {viewCaptureRequest} from './view-capture-access.js';
import {viewScreenRoute} from './view-screens.js';
import {viewCaptureAvailable,captureView} from './view-capture-service.js';
import {sandboxPreviewPath,serveSandboxPreview} from './website-sandbox-previews.js';
import {AgentKeyStore} from './security/agent-keys.js';
import {admitResearchBytes} from './research-capacity.js';
import {AppError,safeError} from './errors.js';
import {MediaStore} from './media.js';
import {WorkspaceFonts} from './workspace-fonts.js';
import {MAX_FONT_BYTES} from './font-inspector.js';

const assets=await createApplicationAssets();
// A window's session ends this long after its last renewal. An open window renews
// it (/api/session/renew), so it ends only once the window has gone.
const SESSION_LIFETIME=8*60*60*1000;
// A capture window's session (the agent view operation) lasts for one picture at most this long.
const VIEW_SESSION_LIFETIME=110000;
// The most of a refused request body that is read and discarded before the connection closes.
const REFUSED_BODY_DRAIN=64*1024*1024,REFUSED_BODY_DRAIN_MS=15000;
// How long a view request's connection may stay quiet while the desktop app draws the picture.
const VIEW_SOCKET_TIMEOUT_MS=150000;
// Seconds a client waits before retrying a request refused by a passing condition.
export const RETRY_AFTER_SECONDS=Object.freeze({WORKLOAD_BUSY:1,DATABASE_BUSY:2,DATABASE_UNAVAILABLE:5,STORAGE_INTERRUPTED:5,WEBSITE_SOURCES_UPDATING:5,WEBSITE_BUSY:5});
const mime = name => name.endsWith('.bin') ? 'application/octet-stream' : name.endsWith('.csv') ? 'text/csv; charset=utf-8' : name.endsWith('.png') ? 'image/png' : name.endsWith('.mp4') ? 'video/mp4' : name.endsWith('.wav') ? 'audio/wav' : name.endsWith('.ttf') ? 'font/ttf' : name.endsWith('.otf') ? 'font/otf' : name.endsWith('.woff2') ? 'font/woff2' : name.endsWith('.woff') ? 'font/woff' : name.endsWith('.txt') ? 'text/plain; charset=utf-8' : name.endsWith('.css') ? 'text/css; charset=utf-8' : name.endsWith('.js') ? 'text/javascript; charset=utf-8' : name.endsWith('.svg') ? 'image/svg+xml' : name.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8';

async function body(req,limit=MAX_BYTES,capacityOwner=null) {
  return jsonBody(req,{limit:Math.min(limit,req.routePolicy?.limit??limit),retain:bytes=>req.admission.retain(bytes),admit:bytes=>{if(capacityOwner)admitResearchBytes(capacityOwner,bytes);}});
}

export async function startServer({ root=null, port = 4173, publishingOptions, githubConnections, preferencesFile, expectedExisting=false, headless=false, folderPicker, folderBrowser=browseFolders, diagnostics:providedDiagnostics, problemReports:providedProblemReports, requestAdmission=new RequestAdmission(), browserAssets=assets, deviceStore=preferencesFile?new DeviceStore({file:preferencesFile+'.device-key'}):defaultDeviceStore } = {}) {
  const diagnostics=providedDiagnostics??new OperationalDiagnostics({directory:preferencesFile?path.join(path.dirname(preferencesFile),'diagnostics'):null});
  diagnostics.record('service-start');
  const {GithubConnections}=await import('./github/connections.js');
  const {HostCredentials,hostCredentialsFile}=await import('./host-credentials.js');
  // FTP passwords belong to this computer, beside its device key, never to a workspace.
  publishingOptions={...publishingOptions,hostCredentials:publishingOptions?.hostCredentials??new HostCredentials({file:hostCredentialsFile(preferencesFile??deviceStore.file),deviceStore})};
  // The GitHub App's tokens are kept with those passwords, under keys of their own.
  const github=githubConnections??(preferencesFile?new GithubConnections({file:preferencesFile+'.github.json',request:publishingOptions.request,hostCredentials:publishingOptions.hostCredentials}):null);
  // The Cloudflare connection belongs to this installation too: its API token is kept with those
  // passwords under a key of its own. cloudflareRequest replaces the requests to Cloudflare in tests.
  const {CloudflareConnection}=await import('./cloudflare/connection.js');
  publishingOptions.cloudflare??=new CloudflareConnection({credentials:publishingOptions.hostCredentials,request:publishingOptions.cloudflareRequest??fetch});
  const picker=folderPicker??createFolderPicker({headless}),folderRequests=new Set(),inventoryRequests=new Set();
  const websiteFolderPicker={
   capabilities:()=>picker.capabilities(),
   async choose({path,signal}){
    if(changing||loginBusy)throw new AppError('LOCKED');
    const controller=new AbortController();folderRequests.add(controller);
    try{return await picker.choose({initialPath:path,signal:AbortSignal.any([signal,controller.signal])});}
    finally{folderRequests.delete(controller);}
   }
  };
  const cancelFolderRequests=()=>{for(const controller of [...folderRequests,...inventoryRequests])controller.abort();};
  const responseBook = result => {const book=upgradeNotebook(result.book);return {...result,book,recordRevisions:recordRevisions(book)};};
  const makeContext=(location,required=false,vault={id:null,key:null})=>({readers:new WorkspaceReadAdmission(),calendarSources:new CalendarSources(),vault,id:randomBytes(24).toString('hex'),root:location,expectedExisting:!!location&&required,workspace:location?new Workspace(location,vault):null,media:location?new MediaStore(location,vault):null,laboratory:location?new Laboratory(location,vault):null,publisher:location?new Publisher(location,{...publishingOptions,connection:github?.forWorkspace(location)},vault):null});
  const activities=new OperationActivity();
  const dashboardEdits=new DashboardEdits((preferencesFile??deviceStore.file)+'.pending-settings');
  const workspaceDirectory=new WorkspaceDirectory((preferencesFile??deviceStore.file)+'.workspace-directory.json',{seed:async()=>preferencesFile?(await readPreferences(preferencesFile)).recent.map(item=>item.path):[]});
  const renames=new WorkspaceRenames((preferencesFile??deviceStore.file)+'.workspace-renames',{relocate:async(source,destination,target)=>{
   if(target.vault?.key)await dashboardEdits.relocate(new Workspace(source,target.vault),target);
   await rememberWorkspaceLocation(preferencesFile,destination,{title:workspaceFolderName(destination),label:'Workspace'},{github,movingFrom:source});
  }});
  if(root)root=await renames.resolvedRoot(root);
  const ensureWorkspaceIdentity=async ctx=>{
   if(!ctx.workspace)return;
   ctx.identityPrepared??=(async()=>{
    await renames.clearCompleted(ctx.root,ctx.vault).catch(async error=>{if(error.code!=='STORAGE_RENAME_STATE'||!await renames.pending(ctx.root))throw error;});
    let pending=await renames.pending(ctx.root);
    if(['preparing','prepared'].includes(pending?.phase)&&!await workspaceRename(pending.source)){await renames.resume(ctx.root,ctx.vault);pending=null;}
    if(pending){
     const result=await workspaceDirectory.using(pending.destination,{replacing:pending.source},()=>renames.resume(ctx.root,ctx.vault));
     if(result.destination!==ctx.root)Object.assign(ctx,makeContext(result.destination,true,ctx.vault));
    }
    if(!await assertRegular(await workspaceFile(ctx.root),{missing:true}))return;
    await workspaceDirectory.using(ctx.root,{allowExisting:true,replacing:await renames.completedSource(ctx.root)},async()=>{
     // A workspace whose move was interrupted is offered as a recovery screen by /api/storage.
     try{await synchronizeWorkspaceName(ctx.workspace);}catch(error){if(!['MISSING','CATALOGUE_UNAVAILABLE','STORAGE_MOVED'].includes(error.code))throw error;}
    });
   })().catch(async error=>{
    ctx.identityPrepared=null;
    // Authentication has already succeeded. An interrupted rename remains
    // usable as a recovery screen even if the startup attempt cannot finish.
    const recovery=await renames.recovery(ctx.root).catch(()=>null);
    if(recovery){ctx.renameAccessRoot=recovery.root;return;}
    throw error;
   });
   return ctx.identityPrepared;
  };
  const dashboardTasks=new Set();
  const readDashboardPending=async ctx=>{
    const pending=await dashboardEdits.read(ctx.workspace),failure=ctx.dashboardFailure;
    return pending&&failure?.id===pending.id&&!pending.error?{...pending,state:'failed',error:failure.code}:pending;
  };
  // The Settings choices in force for a workspace, a change still waiting to be written first.
  const currentDashboard=async(ctx,workspace)=>{
    if(ctx.vault?.id){
      const pending=ctx.vault.key?await readDashboardPending(ctx):null;
      return pending&&!pending.error?pending.settings:(await readWorkspaceDashboard(workspace)).settings;
    }
    return preferencesFile?(await readPreferences(preferencesFile)).dashboard:localPreferences.dashboard;
  };
  const startDashboardEdits=ctx=>{
    if(ctx.dashboardTask||!ctx.workspace||!ctx.vault.key||ctx.manualLock||shuttingDown)return;
    let commandId=null;
    const task=(async()=>{
      while(context===ctx&&!ctx.manualLock&&ctx.vault.key&&!shuttingDown){
        commandId=null;
        const pending=await readDashboardPending(ctx);if(!pending||pending.error)return;
        commandId=pending.id;
        if(!changing&&!loginBusy){
          activeWrites++;
          try{await withoutWriterWait(()=>dashboardEdits.apply(ctx.workspace));}
          finally{activeWrites--;}
        }
        await new Promise(resolve=>setTimeout(resolve,250));
      }
    })().catch(async error=>{
      if(!commandId||ctx.manualLock||context!==ctx||shuttingDown)return;
      const failure={id:commandId,code:error.code??'IO'};ctx.dashboardFailure=failure;
      // Preserve the failure across restarts when possible. If the intent file
      // itself cannot be written, its owning panel still receives this error.
      try{await dashboardEdits.recordFailure(ctx.workspace,failure.id,failure.code);}catch{}
    }).finally(()=>{ctx.dashboardTask=null;dashboardTasks.delete(task);});
    ctx.dashboardTask=task;dashboardTasks.add(task);
  };
  const startJobs=ctx=>{if(ctx.workspace&&ctx.vault.key&&!ctx.manualLock&&!shuttingDown&&!changing){ctx.publicationSourceAccess??=new PublicationSourceAccess();ctx.jobs??=workspaceJobs(ctx.workspace,ctx.publisher,{sourceAccess:ctx.publicationSourceAccess,observe:job=>activities.job(ctx.id,job)});ctx.jobs.worker.start();void ctx.jobs.recover().catch(error=>diagnostic('worker-claim',{error}));startDashboardEdits(ctx);}};
  const projectApplication=ctx=>ctx.projects??=new ProjectApplication(ctx.workspace,{publicationConversion:ctx.publicationConversion??=new PublicationConversion(ctx.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})});
  // Preparation has no page of its own: the Activity panel shows how far it is.
  const websitePreparation=ctx=>ctx.websitePreparation??=new WorkspaceWebsitePreparation(ctx.workspace,{activity:()=>activities.begin(ctx.id,'website-preparation')});
  // A person resuming preparation from the website editor still holds research access.
  const prepareWebsites=(ctx,client,{retry=false,resume=false}={})=>{
   if(!ctx.workspace||!ctx.vault.key||ctx.manualLock||shuttingDown||changing||client.filesOnly&&!resume||!client.access)return;
   const check=async()=>{if(context!==ctx||ctx.manualLock||shuttingDown||client.expires<=Date.now()||![...sessions.values()].includes(client)||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');};
   const projects=projectApplication(ctx),sourceReader=publicationSourceFactory(projects,client,ctx.workspace,{check});
   websitePreparation(ctx).start(client,{check,retry,requested:resume,finish:async({signal,onProgress})=>{
    const reader=await sourceReader({signal});
    try{return await finishLeftoverSourceUpdates(ctx.publicationConversion.files,ctx.publicationConversion,reader,{signal,onProgress});}
    finally{await reader.close();}
   },discover:async({signal})=>{
    const reader=await sourceReader({signal});
    try{return await discoverEligibleWebsiteSources(ctx.publicationConversion.files,reader,{signal});}
    finally{await reader.close();}
   }});
  };
  const stopWebsitePreparation=async ctx=>{await ctx.websitePreparation?.stop();delete ctx.websitePreparation;};
  const stopWorkspaceJobs=async ctx=>{await ctx.publicationConversion?.settled();await stopWebsitePreparation(ctx);await ctx.pdfs?.close();delete ctx.pdfs;await ctx.live?.close();delete ctx.live;await ctx.jobs?.stop();ctx.publicationSourceAccess?.clear();ctx.jobs?.comparisonAccess.clear();await ctx.publisher?.connection?.clear();};
  const stopJobs=async ctx=>{await stopWebsitePreparation(ctx);await ctx.projects?.close();delete ctx.projects;await stopWorkspaceJobs(ctx);};
  const deletions=new WorkspaceDeletions((preferencesFile??deviceStore.file)+'.workspace-deletions');
  if(root&&(await workspaceDeletion(root)||(await deletions.list()).some(item=>item.source===root&&item.phase!=='prepared')))root=null;
  let context=makeContext(root,expectedExisting), origin, publishing=false, importing=false, changing=false, activeWrites=0, loginBusy=false;
  const assertGithubIdle=async()=>{if(publishing||await context.jobs?.queue.hasActive(['publication.repository']))throw new AppError('GITHUB_PUBLICATION_BUSY');};
  const sessions=new Map(), plans=new Map(), failures=new Map();
  const launches=new LaunchCapabilities(),downloads=new DownloadCapabilities();
  let contextRequired=false;
  const localPreferences=await readPreferences(preferencesFile);
  // Anonymous problem reports observe this service's error events. The desktop service makes its own before startup, to keep a failed start too.
  const problemReports=providedProblemReports??new ProblemReports({directory:preferencesFile?path.join(path.dirname(preferencesFile),'diagnostics'):null,enabled:localPreferences.problemReports===true});
  const stopObservingProblems=providedProblemReports?null:diagnostics.observe(value=>problemReports.observe(value));
  if(providedProblemReports)await problemReports.setEnabled(localPreferences.problemReports===true);
  const windowErrors=new WindowErrorAdmission();
  const quantityFavorites=quantityFavoritePreferences(preferencesFile,localPreferences);
  const forgetDeleted=async source=>{
    // Another workspace may now occupy the old location. Its local bindings
    // belong to it, just as its new files do.
    if(await assertRegular(source,{directory:true,missing:true}))return;
    await github?.forgetWorkspace(source);await forgetWorkspace(preferencesFile,source);await workspaceDirectory.forget(source);
    localPreferences.recent=localPreferences.recent.filter(item=>item.path!==source);
    if(localPreferences.workspace===source)localPreferences.workspace=null;
  };
  const detachDeleted=async(source,client)=>{
    if(context.root!==source)return;
    await stopJobs(context);cancelFolderRequests();await context.calendarSources.clear();await clearVault(context.vault);context=makeContext(null);contextRequired=true;plans.clear();
    for(const session of sessions.values())session.access=null;
    client.access='none';client.expires=Date.now()+SESSION_LIFETIME;
  };
  const sessionResponse=(res,id)=>{res.setHeader('X-Observanda-Session',id);res.setHeader('Set-Cookie','observanda=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/');return {ok:true,session:id};};
  const contextAccess=async()=>{
   const raw=await withAccessDevice(null,()=>workspaceRenameAccess(context,renames));
   if(raw.value===null)return raw;
   try{return await resolveAccess(raw,{deviceStore,root:context.root});}
   catch(error){if(error.code!=='ACCESS_STATE_CHANGED')throw error;const trusted=await deviceStore.accessTrust.current(raw.value.vaultId);if(!trusted)throw error;return {value:trusted.keyring,etag:'untrusted:'+keyringFingerprint(raw.value),updateRequired:true};}
  };
  // Only a context without a workspace descriptor (setup, folder picker, a missing workspace) has no access file;
  // a workspace whose access file is missing is damaged, never open.
  const missingAccess=async access=>access.value===null&&(context.protectedOnce||!!context.root&&!!await assertRegular(await workspaceFile(context.root),{missing:true}));
  const status=async client=>{const access=await contextAccess();if(await missingAccess(access))throw new AppError('ACCESS_FORMAT');context.protectedOnce ||= access.value!==null;return {access,locked:!!access.updateRequired||!!context.manualLock||access.value!==null&&(client.access!==access.etag||client.expires<Date.now()||!context.vault.key)};};
  const limitedAuthentication=async(root,operation)=>{
    const attempts=failures.get(root)??{count:0,until:0};if(attempts.count>=5&&Date.now()<attempts.until)throw new AppError('ACCESS_WAIT');
    try{const result=await operation();failures.delete(root);return result;}catch(e){if(e.code==='ACCESS_DENIED')failures.set(root,{count:Date.now()>attempts.until?1:attempts.count+1,until:Date.now()+60000});throw e;}
  };
  const authenticate=(root,access,username,password,recovery='')=>limitedAuthentication(root,()=>verifyAccess(access,username,password,{deviceStore,recovery}));
  const savedDeletion=new SavedWorkspaceDeletion({deletions,deviceStore,locations:()=>workspaceDirectory.list(),protectedPaths:[preferencesFile,deviceStore.file,fileURLToPath(new URL('..',import.meta.url))],authenticate,activeRoot:()=>context.root,forget:forgetDeleted,checkClient:client=>{if(!Number.isFinite(client?.expires)||client.expires<=Date.now())throw new AppError('AUTH');}});
  const forgetSession=id=>{const client=sessions.get(id);if(client){sessions.delete(id);client.access=null;client.expires=0;savedDeletion.revoke(client);}};
  // Bearer lifetime is independent of the selected workspace's lock state.
  // Every route, including download grants and launch retries, uses this gate.
  const liveSession=id=>{const client=sessions.get(id);if(client&&Number.isFinite(client.expires)&&client.expires>Date.now())return client;if(client)forgetSession(id);return null;};
  const requireSession=id=>{const client=liveSession(id);if(!client)throw new AppError('AUTH');return client;};
  // Agent keys reach this app only from programs on this computer, and only
  // through a live owner session that has the key's workspace, and the project
  // or lab book it addresses, unlocked. A key never unlocks anything itself.
  const agentKeys=typeof deviceStore?.file==='string'?new AgentKeyStore(deviceStore.file+'.agents'):null;
  const agentOwner=async()=>{
   let editor=null;
   for(const id of [...sessions.keys()].reverse()){
    // A capture window's session only reads, for one picture: it is never the owner.
    const client=liveSession(id);if(!client?.access||client.capture||(await status(client)).locked)continue;
    if(!client.filesOnly)return {id,client};editor??={id,client};
   }
   // The owner may be working in the website editor, whose session keeps the
   // workspace unlocked with research closed. An agent's research request
   // reopens it there, exactly as the owner's own next research request would.
   if(editor){await ensureWorkspaceIdentity(context);editor.client.filesOnly=false;startJobs(context);return editor;}
   throw new AppError('ACCESS_LOCKED');
  };
  const agentAuthority=async req=>{
   if(req.headers['x-observanda-session']||req.headers.cookie)throw new AppError('AUTH');
   const token=/^Bearer (\S+)$/.exec(req.headers.authorization??'')?.[1];if(!token||!agentKeys)throw new AppError('AGENT_KEY_INVALID');
   const key=await agentKeys.authenticate(token),selectedContext=context;
   if(!selectedContext.workspace||selectedContext.manualLock||(await selectedContext.workspace.outline()).metadata.id!==key.workspaceId)throw new AppError('ACCESS_LOCKED');
   return {key,selectedContext,owner:await agentOwner()};
  };
  // An app command reached with a key runs as the owner's own request would,
  // through the owner's unlocked session, within the key's scope and access.
  const agentAppRequest=async(req,res,url,command)=>{
   const {key,owner,selectedContext}=await agentAuthority(req);
   if(!agentAppInScope(key,command)||command.write&&key.access!=='write')throw new AppError('AGENT_KEY_SCOPE');
   // The key was checked against this workspace: a workspace opened meanwhile is not its.
   if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
   url.pathname=command.route;req.url=command.route+url.search;
   req.headers['x-observanda-session']=owner.id;req.headers['x-observanda-workspace']=selectedContext.id;
   // A program may stop waiting before a long operation ends; the operation finishes on its own.
   req.agentCommand=true;
   // The owner sees every change an agent made, under the key's name.
   // It is recorded before the reply ends, so the change is listed once the agent hears it is done.
   if(command.write){
    const end=res.end.bind(res);
    res.end=(...args)=>{
     if(res.statusCode>=400)return end(...args);
     void agentKeys.recordActivity({key,operation:'app/'+command.family,projectId:command.projectId??null,labBookId:command.labBookId??null,recordId:null,title:command.route.slice('/api/'.length).slice(0,180)}).catch(()=>{}).finally(()=>end(...args));
     return res;
    };
   }
  };
  // A picture of a page for an agent (the view operation), drawn by the desktop app in a hidden
  // window. A record page, an app screen or a website page is the app itself: the window opens it with a one-use launch,
  // issued here and handed to the desktop process only, for a capture session that reads, only
  // within the key's scope (view-capture-access.js), and is forgotten once the picture is taken.
  // A PDF page is drawn from the PDF the app makes of that saved revision; it needs no session.
  const agentView=async(request,{key,owner,selectedContext,check})=>{
   if(!viewCaptureAvailable())throw new AppError('VIEW_DESKTOP');
   const picture={version:1,width:request.width,height:request.height,fullPage:request.fullPage},workspace=selectedContext.workspace;
   // The same admission as the website and PDF commands' own reads.
   const reading=async work=>{
    if(changing||loginBusy)throw new AppError('LOCKED');
    const release=selectedContext.readers.enter();if(!release)throw new AppError('LOCKED');
    try{await check();return await work();}finally{release();}
   };
   if(request.kind==='pdf'){
    const publicationFiles=(selectedContext.publicationConversion??=new PublicationConversion(workspace)).files;
    const exported=await reading(()=>executePdfRequest(workspace,pdfDocumentRequest('/api/pdf/export','POST'),{workspaceId:key.workspaceId,id:request.documentId,revision:request.revision},{check,binary:file=>file,publicationFiles,publicationConversion:selectedContext.publicationConversion}));
    await check();return captureView({...picture,kind:'pdf',pdf:Buffer.from(exported.content).toString('base64'),page:request.page});
   }
   let page;
   if(request.kind==='screen'&&request.screen==='website-editor')await reading(()=>{const store=new WebsiteFileStore(workspace);return store.scope(()=>store.current(request.websiteId));});
   if(request.kind==='website-page'){
    const store=new WebsiteFileStore(workspace),site=await reading(()=>store.scope(()=>store.current(request.websiteId)));
    const selected=site.pages.find(item=>item.path===request.path&&!item.archived);
    if(!selected||request.edition==='published'&&selected.draft)throw new AppError('NOT_FOUND');
    page='/api/website-files/'+(request.edition==='published'?'edition':'preview')+'/'+request.websiteId+'/'+site.revision+'/'+request.path.split('/').map(encodeURIComponent).join('/');
   }
   const capture={key,owner:owner.id,contextId:selectedContext.id,expires:Date.now()+VIEW_SESSION_LIFETIME,session:null,closed:false},launch=launches.issue(capture);
   try{
    await check();
    return await captureView({...picture,kind:request.kind,launch,...(page?{path:page}:{route:request.kind==='screen'?viewScreenRoute(request):'#/owners/'+request.projectId+'/books/'+request.labBookId+'/records/'+request.recordId+'/read',clip:request.clip})});
   }finally{capture.closed=true;launches.revoke(launch);if(capture.session)forgetSession(capture.session);}
  };
  const agentHttp=async(req,res,operation,json)=>{
   const {key,selectedContext,owner}=await agentAuthority(req),input=operation.method==='POST'?await body(req,operation.access==='write'?MAX_RECORD_COMMAND_BYTES:65536):undefined;
   const check=async()=>{if(shuttingDown)throw new AppError('SERVER_CLOSING');if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');if(!liveSession(owner.id)||(await status(owner.client)).locked)throw new AppError('ACCESS_LOCKED');};
   const run=async(route,data)=>{
    const selected=projectRequest(route,'POST');if(!selected)throw new AppError('NOT_FOUND');
    if(selected.write&&key.access!=='write')throw new AppError('AGENT_KEY_SCOPE');
    await check();return projectApplication(selectedContext).run(owner.client,selected,data,{check});
   };
   const output=await runAgentOperation(operation,input,{key,run,view:request=>{
    // A picture can take longer than the idle limit of other requests; the connection waits for it.
    req.socket.setTimeout(VIEW_SOCKET_TIMEOUT_MS);return agentView(request,{key,owner,selectedContext,check});}});
   if(operation.media==='image/png'){res.writeHead(200,{'Content-Type':'image/png','Content-Length':output.length});res.end(output);return;}
   // The owner sees every agent change under the key's name; the change is already saved.
   if(operation.access==='write'&&operation.activity!==null)await agentKeys.recordActivity({key,operation:operation.activity??operation.name,projectId:input.projectId,labBookId:input.labBookId??output.labBookId??null,recordId:output.id??null,title:output.title}).catch(()=>{});
   return json(output);
  };
  // A copy session holds the source workspace's projects and lab books until it ends, and releases them through
  // that workspace's database. Activating the copy inside the session therefore closes the source database only
  // after the session has ended, and only when the application no longer uses it.
  const withPriorDatabase=async run=>{const deferred=[];let failed=false;try{return await run(deferred);}catch(error){failed=true;throw error;}finally{
    const closing=deferred.filter(root=>root!==context.root).map(root=>databaseProvider()?.closeWorkspace(root));
    if(failed)await Promise.allSettled(closing);else await Promise.all(closing);}};
  const activate=async(location,client,vault=null,{movingFrom,followSettings=false,deferPriorDatabase=null}={})=>operationStage('activate',{},async()=>{
    savedDeletion.assertAvailable(location);
    if(context.workspace&&context.root!==location){
      try{const prior=(await context.workspace.outline()).metadata,detail=await rememberWorkspaceLocation(preferencesFile,context.root,{title:context.vault.id?'':prior.title,label:context.vault.id?'Encrypted workspace':identityLabel(prior.identity)},{github});localPreferences.recent=[detail,...localPreferences.recent.filter(item=>item.path!==context.root)].slice(0,30);}catch(e){if(!['MISSING','CATALOGUE_UNAVAILABLE',...(movingFrom===context.root?['STORAGE_MOVED']:[])].includes(e.code))throw e;}
    }
    const opened=(await synchronizeWorkspaceName(new Workspace(location,vault))).metadata;
    const detail=await rememberWorkspaceLocation(preferencesFile,location,{title:vault?.id?'':opened.title,label:vault?.id?'Encrypted workspace':identityLabel(opened.identity)},{github,movingFrom});
    const priorContextId=context.id;
    const priorContext=context;priorContext.adopting=true;
    try{
    savedDeletion.assertAvailable(location);
    priorContext.concurrentReads=false;await priorContext.readers.close();
    await Promise.all(priorContext.settingsWrites??[]);
    cancelFolderRequests();await stopJobs(context);
    if(followSettings&&context.workspace&&context.vault.key&&vault?.key)await dashboardEdits.relocate(context.workspace,new Workspace(location,vault));
    if(context.root&&context.root!==location){if(deferPriorDatabase)deferPriorDatabase.push(context.root);else await databaseProvider()?.closeWorkspace(context.root);}
    savedDeletion.assertAvailable(location);
    localPreferences.recent=[detail,...localPreferences.recent.filter(item=>item.path!==location&&item.path!==movingFrom)].slice(0,30);if(context.publisher)context.publisher.token=null;await context.calendarSources.clear();await clearVault(context.vault);context=makeContext(location,true,vault??{id:null,key:null});contextRequired=true;plans.clear();const access=await readAccess(location);context.protectedOnce=access.value!==null;client.access=access.etag;client.expires=Date.now()+SESSION_LIFETIME;activities.relocate(priorContextId,context.id);startJobs(context);
    }finally{priorContext.adopting=false;if(context===priorContext)priorContext.readers.open();}
  });
  const metadata=async()=>{
    const rename=await workspaceRenameRecovery(renames,context.root);
    if(rename)return {root:context.root,contextId:context.id,rename,locations:[],database:{ready:false},preferencesFile:preferencesFile??null,folderPicker:await picker.capabilities(),available:false,expectedExisting:true,encrypted:!!context.vault.id,unavailableReason:'workspace-renaming'};
    const provider=databaseProvider(),moving=context.root?await moveSource(context.root):null;let status;
    try{status=await databaseStatus(provider&&context.vault.key&&!moving?await provider.environment(context.root,{vault:context.vault}):undefined);}catch(error){status={engine:'PostgreSQL',ready:false,code:error.code??'DATABASE_UNAVAILABLE'};}
    const database={...status,...(provider?await provider.details(context.workspace):{placement:'external',path:null}),message:status.ready?'PostgreSQL is connected.':safeError(new AppError(status.code)).message};
    if(!context.workspace){const pending=await deletions.list();return {database,root:null,locations:[],preferencesFile:preferencesFile??null,suggestedLocation:defaultLocation(),workspaceParent:path.dirname(defaultLocation()),applicationRoot:fileURLToPath(new URL('..',import.meta.url)),contextId:context.id,folderPicker:await picker.capabilities(),available:false,unavailableReason:pending.length?'workspace-deleting':null,encrypted:false,expectedExisting:!!pending.length,deletions:pending};}
    let available=true,unavailableReason=null;
    try{await context.workspace.outline();}catch(e){
      if(!['MISSING','CATALOGUE_UNAVAILABLE','STORAGE_MOVED'].includes(e.code))throw e;
      available=false;
      unavailableReason=e.code==='STORAGE_MOVED'?'workspace-moved':e.code==='CATALOGUE_UNAVAILABLE'?'database-missing':await assertRegular(context.root,{directory:true,missing:true})?'record-missing':'folder-missing';
    }
    return {database,nameConflict:(await workspaceDirectory.list()).find(item=>item.path===context.root)?.conflict??false,workspaceParent:path.dirname(context.root),movedTo:moving?.destination??null,move:available?await workspaceMoveStatus(context.root)??await workspaceRelocationStatus(context.root):null,...storageMap(context.root,preferencesFile),applicationRoot:fileURLToPath(new URL('..',import.meta.url)),contextId:context.id,folderPicker:await picker.capabilities(),available,unavailableReason,encrypted:!!context.vault.id,expectedExisting:context.expectedExisting||!!moving};
  };
  let shuttingDown=false,closePromise,githubMutation=false,collaborationSession;const pending=new Set(),drained=[];
  const server = http.createServer((req, res) => withAccessDevice(deviceStore,()=>withDiagnostics(diagnostics,correlation=>requestWriterWait(req,res,async()=>{
    const diagnosticStart=performance.now();let diagnosticError;
    res.setHeader('X-Observanda-Request',correlation);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'");
    const json = (value, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
    let countedWrite=false,ownsGithubMutation=false,releaseRead;const request={};pending.add(request);
    const admissionAbort=new AbortController(),abortAdmission=()=>admissionAbort.abort(new AppError('WRITE_CANCELLED')),releaseAdmissionClose=onResponseClose(res,abortAdmission);
    try {
      if(shuttingDown)throw new AppError('SERVER_CLOSING');
      if (req.headers.host !== new URL(origin).host) throw new AppError('ORIGIN');
      if (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== origin)) throw new AppError('ORIGIN');
      if (!['GET', 'POST'].includes(req.method)) throw new AppError('ORIGIN');
      // Programs on this computer call the agent API with a key and no browser origin.
      const agentCall=new URL(req.url,origin).pathname.startsWith('/api/v1/agent/')&&/^Bearer /.test(req.headers.authorization??'')&&!req.headers['x-observanda-session']&&!req.headers.cookie;
      if (req.method === 'POST' && req.headers.origin !== origin && !agentCall) throw new AppError('ORIGIN');
      const url = new URL(req.url, origin);
      if(agentCall&&url.pathname.startsWith(AGENT_APP_PREFIX)){
       const command=agentAppCommand(req.method,url.pathname);if(!command)throw new AppError('NOT_FOUND');
       await agentAppRequest(req,res,url,command);
      }
      let downloadSession;
      if(url.searchParams.has('__observanda_download')){
       if(req.method!=='GET'||url.searchParams.getAll('__observanda_download').length!==1)throw new AppError('AUTH');
       const token=url.searchParams.get('__observanda_download');url.searchParams.delete('__observanda_download');
       downloadSession=downloads.consume(token,context.id,url.pathname+url.search);
      }
      req.routePolicy=projectPublicationRequest(url.pathname,req.method);
      const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (req.method === 'GET' && browserAssets.has(asset)) {
       const value=await browserAssets.response(asset);res.setHeader('Cache-Control',value.cacheControl);if(value.etag)res.setHeader('ETag',value.etag);
       if(value.etag&&req.headers['if-none-match']===value.etag){res.writeHead(304);res.end();return;}
       res.writeHead(200, { 'Content-Type': mime(asset) }); res.end(value.bytes); return;
      }
      if(req.method==='GET'&&asset.startsWith('assets/'))throw new AppError('NOT_FOUND');
      // Admission precedes session bootstrap, parsing and owner activation.
      // A reserved control slot does not grant access: normal authorization
      // still applies below. No request-supplied value changes these limits.
      req.admission=await requestAdmission.acquire(requestLane(req.method,url.pathname),{signal:admissionAbort.signal});
      if(shuttingDown)throw new AppError('SERVER_CLOSING');
      const agent=agentRoute(req.method,url.pathname);
      if(agent?.description)return json(agentOpenApi(origin));
      if(agent)return await agentHttp(req,res,agent.operation,json);
      if(url.pathname.startsWith('/api/v1/agent/')||url.pathname==='/api/v1/openapi.json')throw new AppError('NOT_FOUND');
      if(url.pathname.startsWith(sandboxPreviewPath))return await serveSandboxPreview(req,res,{pathname:url.pathname,contextId:context.id});
      if (req.method === 'POST' && url.pathname === '/api/session') {
        const data = await body(req);
        const claim=launches.claim(data?.token,data?.binding);
        if(claim.replay){const session=await claim.replay;requireSession(session);return json(sessionResponse(res,session));}
        if(claim.descriptor){
         // A capture window (agent view): it reads with the owner's unlocked access, for one picture, within the key's scope.
         try{
          const capture=claim.descriptor,owner=liveSession(capture.owner);
          if(capture.closed||capture.session||capture.expires<=Date.now()||context.id!==capture.contextId||!owner?.access||(await status(owner)).locked)throw new AppError('AUTH');
          if(sessions.size>=128)forgetSession(sessions.keys().next().value);
          const session=randomBytes(32).toString('hex');
          sessions.set(session,{access:owner.access,expires:Math.min(owner.expires,capture.expires),filesOnly:false,capture:{key:capture.key}});capture.session=session;
          claim.complete(session);return json(sessionResponse(res,session));
         }catch(error){claim.fail(error);throw error;}
        }
        try{
        if(changing||loginBusy){
          const prior=req.headers['x-observanda-session'],client=liveSession(prior);
          if(client&&!(await status(client)).locked){claim.complete(prior);return json(sessionResponse(res,prior));}
          throw new AppError('LOCKED');
        }
        const sessionContext=context,session=randomBytes(32).toString('hex'),access=await diagnosticPhase('session-access',contextAccess);
        // A workspace whose access file is missing is damaged; it never opens as an unprotected folder.
        if(await missingAccess(access))throw new AppError('ACCESS_FORMAT');
        if(sessions.size>=128)forgetSession(sessions.keys().next().value);
        const local={access:access.value!==null?null:access.etag,expires:Date.now()+SESSION_LIFETIME,filesOnly:data.filesOnly===true};
        if(access.value?.formatVersion===3&&!context.manualLock&&!access.updateRequired){
         try{
          const vault=await diagnosticPhase('session-device',()=>verifyAccess(access,'','',{deviceStore}));
          const latest=await diagnosticPhase('session-access',contextAccess);
          if(context!==sessionContext){await clearVault(vault);throw new AppError('WORKSPACE_CHANGED');}
          if(context.manualLock||latest.etag!==access.etag){await clearVault(vault);}
          else if(context.vault.key&&context.vault.id===vault.id&&context.vault.key.equals(vault.key)){await clearVault(vault);local.access=access.etag;}
          else{await diagnosticPhase('session-workers',()=>stopJobs(sessionContext));if(context!==sessionContext){await clearVault(vault);throw new AppError('WORKSPACE_CHANGED');}if(context.manualLock||changing||loginBusy){await clearVault(vault);throw new AppError('LOCKED');}await context.calendarSources.clear();await clearVault(context.vault);Object.assign(context.vault,vault);local.access=access.etag;}
         }
         catch(error){if(!['DEVICE_UNKNOWN','DEVICE_UNAVAILABLE','DEVICE_INVALID','ACCESS_STATE_CHANGED'].includes(error.code))throw error;}
        }
        if(local.access&&data.filesOnly!==true){await diagnosticPhase('workspace-identity',()=>ensureWorkspaceIdentity(sessionContext));}
        if(local.access)await diagnosticPhase('session-location',()=>rememberAuthenticatedLocation(preferencesFile,sessionContext.root));
        if(context!==sessionContext)throw new AppError('WORKSPACE_CHANGED');sessions.set(session,local);if(local.access&&data.filesOnly!==true)startJobs(context);
        claim.complete(session);return json(sessionResponse(res,session));
        }catch(error){claim.fail(error);throw error;}
      }
      const session=downloadSession??req.headers['x-observanda-session'],client=requireSession(session);
      // A capture window draws a page for an agent: it only reads, within the agent key's scope.
      if(client.capture&&!viewCaptureRequest(client.capture.key,req.method,url.pathname))throw new AppError('AGENT_KEY_SCOPE');
      if(req.method==='POST'&&url.pathname==='/api/session/download'){
       if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
       const data=await body(req),target=new URL(data?.url,origin);
       if(typeof data?.url!=='string'||target.origin!==origin||target.hash||target.searchParams.has('__observanda_download'))throw new AppError('INVALID');
       target.search=target.searchParams.toString();const token=downloads.issue(session,context.id,target.pathname+target.search);target.searchParams.set('__observanda_download',token);
       return json({url:target.pathname+target.search});
      }
      if(req.method==='POST'&&url.pathname==='/api/session/renew'){await body(req);if(!client.capture)client.expires=Date.now()+SESSION_LIFETIME;return json({ok:true});}
      if(req.method==='GET'&&url.pathname==='/api/health'){
       const health=await serviceHealth({root:context.root,workspace:context.workspace,locked:context.manualLock||client.expires<=Date.now()||context.protectedOnce&&(!client.access||!context.vault.key),authorize:async()=>!(await status(client)).locked,closing:shuttingDown,provider:databaseProvider()});
       return json({...health,capacity:databaseCapacity(),requests:requestAdmission.stats(),nativeResources:nativeResources.stats()},health.ready?200:503);
      }
      if(req.method==='GET'&&(url.pathname==='/api/diagnostics'||url.pathname==='/api/diagnostics/status')){
       if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
       const workers=[...(context.jobs?[context.jobs.worker]:[]),...[...(context.projects?.jobs.entries??[])].map(entry=>entry.worker)].map(worker=>worker.status());
       const report=url.pathname.endsWith('/status')?{status:diagnostics.status()}:await diagnostics.snapshot();
       return json({...report,workers,requests:requestAdmission.stats(),writers:writerCapacity(),nativeMedia:nativeMediaAdmission.stats(),nativeResources:nativeResources.stats(),disk:diskCapacity.stats()});
      }
      const selectedContext=context;
      const snapshotRead=workspaceSnapshotRequest(req.method,url.pathname);
      // Ephemeral preview requests own no saved work. Drain their read leases,
      // but cancel their connections immediately when the app is closing.
      if(req.method==='POST'&&/\/(?:design-preview|appearance-preview)$/.test(url.pathname)||req.method==='GET'&&/\/appearance-preview\/[a-f0-9]{64}\//.test(url.pathname))request.abortPreview=()=>res.destroy();
      if(!snapshotRead)req.operationActivity=()=>req.activity??=activities.begin(selectedContext.id,url.pathname,{view:req.headers['x-observanda-view'],recoveryKey:req.activityRecoveryKey});
      req.waitForWriter=req.headers['x-observanda-wait']==='1'&&(snapshotRead||req.method==='POST'&&!['/api/storage/','/api/access/','/api/security/','/api/preferences/reset','/api/notebook/create'].some(prefix=>url.pathname.startsWith(prefix)));
      req.checkWriter=async()=>{if(shuttingDown)throw new AppError('SERVER_CLOSING');requireSession(session);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');};
      let {workspace,publisher}=selectedContext;
      const {media,laboratory}=selectedContext;
      if(req.method==='POST'&&['/api/workspaces/portable-restore/review','/api/workspaces/portable-restore/apply'].includes(url.pathname)){
        const data=await body(req,32768);
        if(context!==selectedContext||contextRequired&&req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
        if(changing||loginBusy||selectedContext.restoringBackup||!selectedContext.readers.accepting)throw new AppError('LOCKED');
        releaseRead=selectedContext.readers.enter();if(!releaseRead)throw new AppError('LOCKED');
        if(workspace&&(await status(client)).locked)throw new AppError('ACCESS_LOCKED');
        selectedContext.restoringBackup=true;
        try{return await storageResponse(req,res,({signal})=>portableRestoreRequest(url.pathname.split('/').at(-1),data,{client,context:selectedContext,deviceStore,preferencesFile,authenticate,signal}),json);}
        finally{selectedContext.restoringBackup=false;}
      }
      if(req.method==='POST'&&url.pathname.startsWith('/api/workspaces/delete/')){
        const operation=url.pathname.slice('/api/workspaces/delete/'.length),data=await body(req,16384);
        req.waitForWriter=false;req.checkWriter=async()=>{if(shuttingDown)throw new AppError('SERVER_CLOSING');requireSession(session);};await req.checkWriter();
        if(operation==='preview')return json(await savedDeletion.review(client,data));
        if(operation==='unlock')return json(await savedDeletion.unlock(client,data));
        if(operation==='cancel')return json(await savedDeletion.cancel(client,data));
        if(operation==='confirm')return await operationResponse(req,res,()=>savedDeletion.confirm(client,data),json);
        if(operation==='finish')return await operationResponse(req,res,()=>savedDeletion.finish(data),json);
        throw new AppError('NOT_FOUND');
      }
      const blockedValues=[selectedContext.root,os.homedir(),os.hostname()].filter(Boolean);
      // Personal display preferences are independent of a workspace's lock and contents.
      if(url.pathname==='/api/language'&&['GET','POST'].includes(req.method)){
        if(req.method==='POST'){
          const data=await body(req);
          if(context!==selectedContext||(contextRequired&&req.headers['x-observanda-workspace']!==context.id))throw new AppError('WORKSPACE_CHANGED');
          if(!data||Object.keys(data).length!==1||typeof data.language!=='string')throw new AppError('INVALID');
          activeWrites++;countedWrite=true;await rememberLanguage(preferencesFile,data.language);localPreferences.language=data.language;
        }
        return json({language:preferencesFile?(await readPreferences(preferencesFile)).language:localPreferences.language});
      }
      if(url.pathname==='/api/problem-reports'&&['GET','POST'].includes(req.method)){
        if(req.method==='POST'){
          const data=await body(req);
          if(context!==selectedContext||(contextRequired&&req.headers['x-observanda-workspace']!==context.id))throw new AppError('WORKSPACE_CHANGED');
          if(!data||Object.keys(data).length!==1||typeof data.enabled!=='boolean')throw new AppError('INVALID');
          activeWrites++;countedWrite=true;await rememberProblemReports(preferencesFile,data.enabled);localPreferences.problemReports=data.enabled;await problemReports.setEnabled(data.enabled);
        }
        const {enabled,available,waiting,lastSent}=await problemReports.status();
        return json({enabled:preferencesFile?(await readPreferences(preferencesFile)).problemReports===true:enabled,available,waiting,lastSent});
      }
      // Exactly what is waiting to be sent, and what was sent last.
      if(req.method==='GET'&&url.pathname==='/api/problem-reports/content')return json(await problemReports.content());
      // An error in the app's window: only its built-in type and the app's own script positions.
      if(req.method==='POST'&&url.pathname==='/api/diagnostics/window-error'){
        const report=windowErrorReport(await body(req,4096),{known:name=>browserAssets.has(name)});
        if(!report)throw new AppError('INVALID');
        if(windowErrors.admit())diagnostics.record('window-error',{error:{code:'IO'},...report});
        return json({ok:true});
      }
      if(url.pathname==='/api/interface'){
        if(req.method==='POST'){const settings=await body(req);if(context!==selectedContext||(contextRequired&&req.headers['x-observanda-workspace']!==context.id))throw new AppError('WORKSPACE_CHANGED');activeWrites++;countedWrite=true;if(!validInterface(settings))throw new AppError('INVALID');await rememberInterface(preferencesFile,settings);localPreferences.interface=settings;}
        return json(localPreferences.interface);
      }
      if(req.method==='POST'&&url.pathname==='/api/security/device'){await body(req);return json(await deviceStore.identity());}
      if(req.method==='POST'&&url.pathname.startsWith('/api/security/collaboration-identity/')){
        const data=await body(req,32768),operation=url.pathname.slice('/api/security/collaboration-identity/'.length);
        if(context!==selectedContext||data.contextId!==context.id)throw new AppError('WORKSPACE_CHANGED');
        if(changing||loginBusy||activeWrites||publishing||importing)throw new AppError('LOCKED');
        changing=true;
        try{
          const access=await status(client);
          if(operation==='backup'&&access.locked)throw new AppError('ACCESS_LOCKED');
          const mutate=['restore','activate'].includes(operation);
          if(mutate&&(!context.manualLock||context.vault.key||context.live))throw new AppError('COLLABORATION_IDENTITY_LOCK');
          const run=()=>identityRecoveryCommand(new CollaborationRecovery(deviceStore),operation,data);
          return json(await (mutate?collaborationSession.exclusive(run):run()));
        }finally{changing=false;}
      }
      if(req.method==='GET'&&url.pathname==='/api/access/status'){
        let state=await status(client);
        // A workspace this device opens without a password also unlocks here, for example when its folder
        // became available after this session started. A manual lock and a changed access file are kept.
        if(state.locked&&state.access.value?.formatVersion===3&&!state.access.updateRequired&&!context.manualLock&&!changing&&!loginBusy&&context===selectedContext){
         // Replacing the key drains snapshot readers; they must be admitted again afterwards, as after an unlock.
         loginBusy=true;let drained=false;
         try{
          const vault=await verifyAccess(state.access,'','',{deviceStore}),latest=await contextAccess();
          if(context!==selectedContext||context.manualLock||latest.etag!==state.access.etag)await clearVault(vault);
          else{
           if(context.vault.key&&context.vault.id===vault.id&&context.vault.key.equals(vault.key))await clearVault(vault);
           else{drained=true;await context.readers.close();await stopJobs(context);await context.calendarSources.clear();await clearVault(context.vault);Object.assign(context.vault,vault);}
           if(!client.filesOnly)await ensureWorkspaceIdentity(context);await rememberAuthenticatedLocation(preferencesFile,context.root);
           client.access=state.access.etag;client.expires=Date.now()+SESSION_LIFETIME;if(!client.filesOnly)startJobs(context);state=await status(client);
          }
         }catch(error){if(!['DEVICE_UNKNOWN','DEVICE_UNAVAILABLE','DEVICE_INVALID','ACCESS_STATE_CHANGED'].includes(error.code))throw error;}
         finally{if(drained)selectedContext.readers.open();loginBusy=false;}
        }
        const {access,locked}=state;return json({...await accessSummary(access.value,deviceStore),locked,updateRequired:!!access.updateRequired,username:locked?'':access.value?.username??''});
      }
      if(req.method==='POST'&&url.pathname==='/api/access/checkpoint'){
       const data=await body(req,600000);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
       if(data.operation==='export'){if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');return json(await exportAccessCheckpoint(context.root,context.vault,deviceStore));}
       if(data.operation==='inspect')return json(await inspectAccessCheckpoint(data.checkpoint,deviceStore));
       if(data.operation!=='import')throw new AppError('INVALID');
       if(changing||loginBusy||activeWrites||importing||publishing)throw new AppError('LOCKED');
       const target=await resolveLocation(data.root??context.root);loginBusy=true;
       try{
        await context.readers.close();await stopJobs(context);
        const result=await importAccessCheckpoint(target,data.checkpoint,data,deviceStore,{authorize:value=>limitedAuthentication(target,()=>unlockKeyring(value,{username:data.username??'',password:data.password??'',recovery:data.recovery??'',deviceStore}))});
        return json(result);
       }finally{
        // An interrupted file write may already have advanced trusted grants.
        // Invalidate old sessions and jobs on both success and failure.
        selectedContext.manualLock=true;for(const local of sessions.values())local.access=null;await selectedContext.calendarSources.clear();await clearVault(selectedContext.vault);
        selectedContext.readers.open();loginBusy=false;
       }
      }
      if(req.method==='POST'&&url.pathname==='/api/access/unlock'){
        if(changing||loginBusy)throw new AppError('LOCKED');
        const data=await body(req);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');if(changing||loginBusy)throw new AppError('LOCKED');loginBusy=true;
        try{const {access}=await status(client);const vault=await authenticate(context.root,access,data.username??'',data.password??'',data.recovery??'');if(vault){await context.readers.close();await stopJobs(context);await context.calendarSources.clear();await clearVault(context.vault);Object.assign(context.vault,vault);}if(data.filesOnly!==true)await ensureWorkspaceIdentity(context);await rememberAuthenticatedLocation(preferencesFile,context.root);context.manualLock=false;client.access=access.etag;client.expires=Date.now()+SESSION_LIFETIME;if(data.filesOnly!==true)startJobs(context);return json({ok:true});}
        finally{selectedContext.readers.open();loginBusy=false;}
      }
      if(req.method==='POST'&&url.pathname==='/api/access/lock'){if(activeWrites||importing||publishing||changing||loginBusy)throw new AppError('LOCKED');cancelFolderRequests();context.manualLock=true;deviceStore?.forgetPrivateKey?.();await context.readers.close();await stopJobs(context);if(context.root)await databaseProvider()?.closeWorkspace(context.root);for(const session of sessions.values())session.access=null;await context.calendarSources.clear();await clearVault(context.vault);if(publisher)publisher.token=null;return json({ok:true});}
      const accessState=await status(client);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');if(accessState.locked)throw new AppError('ACCESS_LOCKED');
      // Reading observations never opens the catalogue or competes for its lock.
      if(req.method==='GET'&&url.pathname==='/api/activity')return json({contextId:context.id,busy:changing||loginBusy||activeWrites>0,readable:context.readers.accepting&&!loginBusy&&(!changing||!!context.concurrentReads),operations:activities.list(context.id)});
      if(req.method==='POST'&&url.pathname==='/api/activity/clear'){
        await body(req);if(context!==selectedContext||req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
        activities.clear(context.id);return json({ok:true});
      }
      if(contextRequired&&(req.method==='POST'||['/api/dashboard','/api/dashboard/pending','/api/media-policy','/api/laboratory','/api/publishing','/api/modules/data','/api/modules/version','/api/modules/history','/api/calendars'].includes(url.pathname))&&req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
      if(url.pathname.startsWith('/api/website-files/')){
       if(!workspace||changing||loginBusy||!selectedContext.readers.accepting)throw new AppError('LOCKED');
       releaseRead=selectedContext.readers.enter();if(!releaseRead)throw new AppError('LOCKED');
       if(url.pathname==='/api/website-files/session'){
        // Entering an editor must not cancel an existing export or another
        // session's job. An idle worker can stop polling until research reopens.
        client.filesOnly=true;
        const worker=selectedContext.jobs?.worker,otherResearchSession=[...sessions.values()].some(s=>s!==client&&s.access&&s.expires>Date.now()&&!s.filesOnly);
        if(!otherResearchSession&&worker?.emptyClaims>0&&!worker.running&&!worker.active)await worker.stop();
       }
       return await websiteFilesHttp(req,res,{url,workspace,contextId:selectedContext.id,title:workspaceFolderName(selectedContext.root),body,json,check:req.checkWriter,blockedValues,folderPicker:websiteFolderPicker,
        actor:accessState.access.value?.username?{kind:'user',label:accessState.access.value.username}:{kind:'workspace'},
        publisherOptions:{...publishingOptions,connection:github?.forWorkspace(selectedContext.root)},
        repositoryJobs:{queue:()=>{startJobs(selectedContext);if(!selectedContext.jobs)throw new AppError('ACCESS_LOCKED');return selectedContext.jobs.queue;},wake:()=>selectedContext.jobs?.worker.wake(),cancel:id=>selectedContext.jobs?.worker.cancel(id)},
        scriptsModule:async()=>websiteScriptsModuleOn(await currentDashboard(selectedContext,workspace)),
        withPublication:async work=>{if(publishing)throw new AppError('GITHUB_PUBLICATION_BUSY');publishing=true;try{return await work();}finally{publishing=false;}},
        githubAccount:async(operation,data)=>{
         // Signing in, switching or forgetting the GitHub account stays with the owner.
         if(operation!=='status'&&req.agentCommand)throw new AppError('AGENT_KEY_SCOPE');
         const connection=publisher?.connection;
         if(!connection){if(operation==='status')return json({available:false,accounts:[],selected:null,connected:false,signIn:null,error:null});throw new AppError('GITHUB_HELPER_MISSING');}
         if(operation==='status')return json(await connection.status());
         if(!['start','cancel','choose','disconnect'].includes(operation))throw new AppError('INVALID');
         const worker=selectedContext.jobs?.worker;if(publishing||worker?.running&&(!worker.active||['publication.deploy','publication.repository','publication.destination-review'].includes(worker.active.type)))throw new AppError('GITHUB_PUBLICATION_BUSY');
         if(operation==='start'&&headless)throw new AppError('GITHUB_BROWSER_UNAVAILABLE');
         publishing=true;try{publisher.token=null;
          if(operation==='start')return json(await connection.start({method:data.method??'app'}),202);
          if(operation==='cancel')return json(await connection.cancel());
          if(operation==='choose')return json(await connection.choose(data.login));
          return json(await connection.disconnect({forget:data.forget===true}));
         }finally{publishing=false;}
        },
        onWrite:()=>{if(!countedWrite){activeWrites++;countedWrite=true;}},
        preparation:()=>websitePreparation(selectedContext).status(),
        preparationControl:{cancel:()=>websitePreparation(selectedContext).cancel(),resume:async()=>{prepareWebsites(selectedContext,client,{retry:true,resume:true});return websitePreparation(selectedContext).status();}}});
      }
      const reopenResearch=async()=>{if(client.filesOnly){await ensureWorkspaceIdentity(selectedContext);client.filesOnly=false;startJobs(selectedContext);}};
      // The website editor's checks of placed lab book records open research
      // only when the website places records; a website without them stays files-only.
      const placedRecordCheck=req.method==='POST'&&['/api/website-record-updates/check','/api/website-analysis/check'].includes(url.pathname);
      if(!placedRecordCheck)await reopenResearch();
      const historyProjects=projectApplication(selectedContext);
      const researchReader=publicationSourceFactory(historyProjects,client,selectedContext.workspace,{check:req.checkWriter});
      const sourceReader=placedRecordCheck?async options=>{await reopenResearch();return researchReader(options);}:researchReader,comparisonSources=comparisonSourceFactory(historyProjects,client,{check:req.checkWriter});
      {
      // Checks the analyses behind an editor website's placed research before it is published.
      // Lab book records placed on an editor website that changed after the
      // website took its copy, and the author's choice to update those copies.
      if(req.method==='POST'&&url.pathname==='/api/website-record-updates/check'){
        const data=await body(req);if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join()!=='expectedRevision,siteId')throw new AppError('INVALID');
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{return json(await websiteRecordUpdates(new WebsiteFileStore(workspace),data.siteId,{expectedRevision:data.expectedRevision,sourceReader,signal:controller.signal}));}finally{res.off('close',abort);}
      }
      if(req.method==='POST'&&url.pathname==='/api/website-record-updates/apply'){
        const data=await body(req);if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join()!=='expectedRevision,siteId,sourceIds')throw new AppError('INVALID');
        await req.checkWriter();if(!countedWrite){activeWrites++;countedWrite=true;}
        const conversion=selectedContext.publicationConversion??=new PublicationConversion(workspace);
        // Updating many copies takes minutes; the operation keeps its connection open and reports each record.
        return await operationResponse(req,res,()=>operationStage('recordUpdates',{unit:'records',total:Array.isArray(data.sourceIds)?data.sourceIds.length:undefined},()=>
         refreshWebsiteRecords(conversion.files,conversion,data.siteId,{expectedRevision:data.expectedRevision,sourceIds:data.sourceIds,sourceReader})),json);
      }
      if(req.method==='POST'&&url.pathname==='/api/website-analysis/check'){
        const data=await body(req);if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join()!=='expectedRevision,siteId')throw new AppError('INVALID');
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{return json(await websiteAnalysisCheck(new WebsiteFileStore(workspace),data.siteId,{expectedRevision:data.expectedRevision,sourceReader,signal:controller.signal}));}finally{res.off('close',abort);}
      }
      const selectedProject=projectRequest(url.pathname,req.method);
      if(selectedProject&&(req.method==='POST'||(selectedProject.material||selectedProject.publication||selectedProject.asset||selectedProject.sampleAnalysis||selectedProject.review||selectedProject.migration)&&req.method==='GET')){
        if(!workspace||req.method==='POST'&&req.headers['x-observanda-workspace']!==selectedContext.id)throw new AppError('WORKSPACE_CHANGED');
        if(selectedProject.pdf||selectedProject.publication||selectedProject.asset||selectedProject.starter||selectedProject.sampleAnalysis||selectedProject.migration){
          // An import shows its own progress on its page.
          const check=req.checkWriter;await check();if(selectedProject.pdf||selectedProject.migration)req.operationActivity=null;if(selectedProject.write){activeWrites++;countedWrite=true;}else if(selectedProject.publication==='export')req.operationActivity=()=>req.activity??=activities.begin(selectedContext.id,url.pathname,{view:req.headers['x-observanda-view']});else req.operationActivity=null;
          // Import commands share the inspection cap (two at once) and stop when the workspace changes or closes.
          const admission=selectedProject.migration&&req.method==='POST'?new AbortController():null;
          if(admission){if(inventoryRequests.size>=2)throw new AppError('LOCKED');inventoryRequests.add(admission);}
          try{return await projectContentHttp(req,res,selectedProject,{body,json,mime,headless,contextId:context.id,execute:(data,options)=>historyProjects.run(client,selectedProject,data,{...options,...(admission?{signal:options.signal?AbortSignal.any([options.signal,admission.signal]):admission.signal}:{}),check,setCheck:next=>{req.checkWriter=next;}})});}
          finally{if(admission)inventoryRequests.delete(admission);}
        }
        if(selectedProject.review){
          const check=req.checkWriter;await check();if(selectedProject.write){activeWrites++;countedWrite=true;}else req.operationActivity=null;
          return await reviewHttp(req,res,selectedProject,{contextId:context.id,body,json,execute:(data,options)=>historyProjects.run(client,selectedProject,data,{...options,check,setCheck:next=>{req.checkWriter=next;}})});
        }
        if(selectedProject.material){
          const check=req.checkWriter;await check();
          const projects=selectedContext.projects??=new ProjectApplication(workspace,{publicationConversion:selectedContext.publicationConversion??=new PublicationConversion(workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})});
          if(selectedProject.write){activeWrites++;countedWrite=true;}else req.operationActivity=null;
          return await materialHttp(req,res,selectedProject,{contextId:selectedContext.id,body,json,execute:(data,options)=>projects.run(client,selectedProject,data,{...options,quantityFavorites,check,setCheck:next=>{req.checkWriter=next;}})});
        }
        const data=await body(req,selectedProject.limit,selectedProject.capacity),check=req.checkWriter;
        await check();
        const projects=selectedContext.projects??=new ProjectApplication(workspace,{publicationConversion:selectedContext.publicationConversion??=new PublicationConversion(workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})});
        if(selectedProject.recordTransfer&&selectedProject.write)req.activityRecoveryKey='record-transfer:'+data?.id;
        if(['create','create/resume'].includes(selectedProject.operation))req.activityRecoveryKey='project-create:'+data?.id;
        if(['lab-books/import','lab-books/import/resume','lab-books/import/cancel'].includes(selectedProject.operation))req.activityRecoveryKey='lab-book-import:'+data?.id;
        if(['lab-books/create','lab-books/create/resume'].includes(selectedProject.operation))req.activityRecoveryKey='lab-book-create:'+data?.id;
        if(['lab-books/storage/delete','lab-books/storage/delete/resume'].includes(selectedProject.operation))req.activityRecoveryKey='lab-book-delete:'+data?.id;
        if(/^lab-books\/storage\/(copy|export|move)(?:\/(resume|cancel))?$/.test(selectedProject.operation))req.activityRecoveryKey='lab-book-'+selectedProject.operation.split('/')[2]+':'+data?.id;
        if(['settings/save','directory/reparent'].includes(selectedProject.operation))req.activityRecoveryKey=(selectedProject.operation==='settings/save'?'project-settings':'project-placement')+':'+data?.id;
        if(['open','open/cancel','open/access/finish'].includes(selectedProject.operation))req.activityRecoveryKey='project-open:'+data?.id;
        if(['storage/delete','storage/delete/resume'].includes(selectedProject.operation))req.activityRecoveryKey='project-delete:'+data?.id;
        if(/^storage\/(copy|export|move)(?:\/(resume|cancel))?$/.test(selectedProject.operation))req.activityRecoveryKey='project-'+selectedProject.operation.split('/')[1]+':'+data?.id;
        if(['lab-books/access/unlock','lab-books/access/lock'].includes(selectedProject.operation)){
         req.operationActivity=null;const result=await projects.run(client,selectedProject,data,{check});
         if(selectedProject.operation==='lab-books/access/unlock')prepareWebsites(selectedContext,client,{retry:true});
         return json(result);
        }
        if(selectedProject.operation==='access/unlock'){
         const result=await projects.unlock(client,selectedProject.projectId,data,{check});prepareWebsites(selectedContext,client,{retry:true});return json(result);
        }
        if(selectedProject.operation==='access/lock'){if(Object.keys(data).length)throw new AppError('INVALID');return json(await projects.lock(client,selectedProject.projectId));}
        if(selectedProject.write){activeWrites++;countedWrite=true;}
        else req.operationActivity=null;
        const execute=options=>projects.run(client,selectedProject,data,{...options,calendarSources:selectedContext.calendarSources,check,setCheck:next=>{req.checkWriter=next;}});
        if(selectedProject.write)return await operationResponse(req,res,execute,json,{completionError:selectedProject.recordTransfer?recordOwnerTransferCompletionError:undefined,continueAfterDisconnect:['record-transfer/start','record-transfer/resume','record-transfer/cancel','lab-books/import','lab-books/import/resume','lab-books/import/cancel','lab-books/storage/copy','lab-books/storage/move','lab-books/storage/move/resume','lab-books/storage/copy/resume','lab-books/storage/export','lab-books/storage/export/resume','storage/copy','storage/copy/resume','storage/export','storage/export/resume','storage/move','storage/move/resume','create','create/resume','open','open/resume','open/cancel','open/access/finish','settings/save','directory/reparent','lab-books/create','lab-books/create/resume','lab-books/storage/rename','lab-books/settings/save','lab-books/storage/delete','lab-books/storage/delete/resume'].includes(selectedProject.operation)});
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{return json(await execute({signal:controller.signal}));}finally{res.off('close',abort);}
      }
      // Device profiles own their identity lock and protected files. They do
      // not acquire the workspace writer or follow its database transition.
      if(url.pathname==='/api/user-profile'&&req.method==='POST'){
        const data=await body(req,70*1024),profiles=new UserProfile(deviceStore);
        if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        if(data?.operation==='read'&&Object.keys(data).length===1)return json(await profiles.state());
        if(data?.operation==='contact'&&Object.keys(data).length===2)return json(await profiles.contact(data.userId));
        if(data?.operation==='save'&&Object.keys(data).length===2){activeWrites++;countedWrite=true;return json(await profiles.save(data.command));}
        throw new AppError('INVALID');
      }
      if(snapshotRead){
        do{
          await waitForWriter(async()=>{if(loginBusy||changing&&!selectedContext.concurrentReads||!selectedContext.readers.accepting)throw new AppError('LOCKED');});
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
          if(!loginBusy&&(!changing||selectedContext.concurrentReads))releaseRead=selectedContext.readers.enter();
        }while(!releaseRead);
      }
      if(url.pathname==='/api/dashboard/pending'){
        if(!workspace?.vault?.key)throw new AppError('ACCESS_LOCKED');
        let accepted=null;
        if(req.method==='POST'){
          const data=await body(req);if(context!==selectedContext||req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
          if(context.adopting)throw new AppError('WORKSPACE_CHANGED');
          if(context.settingsClosed)throw new AppError('STORAGE_DELETING');
          activeWrites++;countedWrite=true;
          const task=(async()=>{
            if(data.action==='discard'||data.action==='retry'){
              const before=await readDashboardPending(selectedContext);
              if(before?.id===data.id&&before.error)await selectedContext.dashboardTask;
              if(data.action==='discard')await dashboardEdits.discard(workspace,data.id);
              else await dashboardEdits.retry(workspace,data.id);
              if(selectedContext.dashboardFailure?.id===data.id)selectedContext.dashboardFailure=null;
            }
            else if(data.action==='save'){
              // The Website scripts module is not turned off while pages still load authors' scripts.
              await assertScriptsModuleChange(new WebsiteFileStore(workspace),await currentDashboard(selectedContext,workspace),data.settings);
              accepted=await dashboardEdits.submit(workspace,{id:data.id,settings:data.settings,etag:data.etag});
            }
            else throw new AppError('INVALID');
          })();
          (selectedContext.settingsWrites??=new Set()).add(task);
          try{await task;}finally{selectedContext.settingsWrites.delete(task);}
        }
        const pending=await readDashboardPending(selectedContext);startDashboardEdits(selectedContext);return json({pending,accepted});
      }
      if(url.pathname==='/api/dashboard'&&['GET','POST'].includes(req.method)){
        if(req.method==='GET'&&context.vault.id)return json(await readWorkspaceDashboard(workspace));
        if(req.method==='GET')return json(dashboardSnapshot(preferencesFile?(await readPreferences(preferencesFile)).dashboard:localPreferences.dashboard));
        const data=await body(req);
        if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        await waitForWriter(async()=>{if(changing||loginBusy)throw new AppError('LOCKED');});
        if(!data||Object.keys(data).length!==2||!validDashboard(data.settings)||typeof data.etag!=='string')throw new AppError('INVALID');
        if(context.vault.id&&workspace)await assertScriptsModuleChange(new WebsiteFileStore(workspace),await currentDashboard(context,workspace),data.settings);
        activeWrites++;countedWrite=true;
        let result;
        if(context.vault.id)result=await writeWorkspaceDashboard(workspace,data.settings,data.etag);
        else if(preferencesFile)result=await saveDashboard(preferencesFile,data.settings,data.etag);
        else {if(dashboardSnapshot(localPreferences.dashboard).etag!==data.etag)throw new AppError('DASHBOARD_CHANGED');result=dashboardSnapshot(data.settings);}
        if(!context.vault.id)localPreferences.dashboard=result.settings;return json(result);
      }
      if(req.method==='GET'&&url.pathname==='/api/preferences'){
        const snapshot=await preferencesSnapshot(preferencesFile);
        return json({file:preferencesFile??null,etag:snapshot.etag});
      }
      if(req.method==='POST'&&url.pathname==='/api/preferences/reset'){
        const data=await body(req);
        if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        if(data.confirmed!==true)throw new AppError('INVALID');
        if(changing||loginBusy||activeWrites||publishing||importing)throw new AppError('LOCKED');
        changing=true;
        try{
          await selectedContext.readers.close();
          const result=await resetPreferences(preferencesFile,data.etag);
          cancelFolderRequests();
          if(context.publisher)context.publisher.token=null;
          await stopJobs(context);if(context.root)await databaseProvider()?.closeWorkspace(context.root);await context.calendarSources.clear();await clearVault(context.vault);plans.clear();
          context=makeContext(null);contextRequired=true;Object.assign(localPreferences,result.value);await problemReports.setEnabled(false);
          for(const session of sessions.values())session.access=null;
          client.access='none';client.expires=Date.now()+SESSION_LIFETIME;
          return json({storage:await metadata(),backup:result.backup});
        }finally{selectedContext.readers.open();changing=false;}
      }
      if(url.pathname==='/api/security/workspace'){
       if(!workspace)throw new AppError('MISSING');
       if(req.method==='GET')return json(await workspaceAccess(context.root,context.vault));
       const data=await body(req);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
       if(changing||loginBusy||activeWrites||publishing||importing)throw new AppError('LOCKED');
       changing=true;try{
        // Password re-checks share the unlock attempt limit.
        const result=await updateWorkspaceAccess(context.root,context.vault,data,{authenticate:(access,username,password)=>authenticate(context.root,access,username,password)});
        client.access=result.etag;client.expires=Date.now()+SESSION_LIFETIME;return json(result);
       }finally{changing=false;}
      }
      // The owner creates, lists and revokes agent keys for the open, unlocked workspace.
      if(req.method==='POST'&&url.pathname.startsWith('/api/security/agent-keys/')){
       if(!workspace)throw new AppError('MISSING');if(!agentKeys)throw new AppError('DEVICE_UNAVAILABLE');
       const operation=url.pathname.slice('/api/security/agent-keys/'.length),data=await body(req,16384);
       if(context!==selectedContext||contextRequired&&req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
       if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
       const workspaceId=(await workspace.outline()).metadata.id;
       if(operation==='list'){if(!data||Object.keys(data).length)throw new AppError('INVALID');return json({workspaceId,agentKeys:await agentKeys.list(workspaceId),endpointFile:agentKeys.endpointFile()});}
       if(operation==='activity'){if(!data||Object.keys(data).length)throw new AppError('INVALID');return json({activity:await agentKeys.activity(workspaceId)});}
       if(operation==='revoke'){if(!data||Object.keys(data).join()!=='id')throw new AppError('INVALID');activeWrites++;countedWrite=true;return json(await agentKeys.revoke(workspaceId,data.id));}
       if(operation==='create'){
        if(!data||Object.keys(data).some(key=>!['name','scope','access','expiresAt'].includes(key)))throw new AppError('INVALID');
        // A scoped key must name a project, and lab book, that exist in this workspace now.
        if(data.scope?.kind!=='workspace'){
         const listing=projectRequest('/api/projects/'+data.scope?.projectId+'/lab-books/list','POST');if(!listing)throw new AppError('INVALID');let after=null,found=false;
         do{const page=await projectApplication(selectedContext).run(client,listing,{after,limit:50,revision:null},{check:req.checkWriter});found||=page.items.some(item=>item.labBookId===data.scope.labBookId);after=page.next;}while(data.scope.kind==='lab-book'&&!found&&after);
         if(data.scope.kind==='lab-book'&&!found)throw new AppError('NOT_FOUND');
        }
        activeWrites++;countedWrite=true;
        return json(await agentKeys.create({name:data.name,workspaceId,scope:data.scope,access:data.access,expiresAt:data.expiresAt??null}));
       }
       throw new AppError('NOT_FOUND');
      }
      if(req.method==='GET'&&url.pathname==='/api/storage'){
       const result=await metadata();
       if(context===selectedContext&&result.available)prepareWebsites(selectedContext,client);
       return json(result);
      }
      if(req.method==='GET'&&url.pathname==='/api/workspaces'){
        let current=null;
        try{if(workspace){const book=(await workspace.outline()).metadata;current={path:workspace.root,title:workspaceFolderName(workspace.root),label:identityLabel(book.identity)};}}catch(e){if(!['MISSING','CATALOGUE_UNAVAILABLE'].includes(e.code))throw e;}
        const recent=(await workspaceDirectory.list()).map(item=>({...item,label:'Workspace'}));
        if(current)current.conflict=recent.find(item=>item.path===current.path)?.conflict??false;
        const pending=await deletions.list();return json({workspaces:[...(current?[current]:[]),...recent.filter(item=>item.path!==selectedContext.root&&!pending.some(p=>p.source===item.path))],active:selectedContext.root,deletions:pending});
      }
      if(req.method==='POST'&&['/api/storage/pick','/api/storage/browse'].includes(url.pathname)){
        const data=await body(req);
        if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        if(changing||loginBusy)throw new AppError('LOCKED');
        const controller=new AbortController();folderRequests.add(controller);
        const disconnected=()=>{if(!res.writableEnded)controller.abort();};res.once('close',disconnected);
        try{
          const selection=url.pathname==='/api/storage/pick'
            ?await picker.choose({initialPath:data.path??'',signal:controller.signal})
            :await folderBrowser(data.path,{search:data.search,offset:data.offset,hidden:data.hidden,signal:controller.signal});
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
          if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
          if(!res.destroyed)return json(selection);
          return;
        }finally{folderRequests.delete(controller);res.off('close',disconnected);}
      }
      if(req.method==='POST'&&url.pathname==='/api/storage/check'){
        const data=await body(req);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        if(data.storageParent!==undefined&&data.path!==undefined||data.purpose!==undefined&&!['copy','move','portable'].includes(data.purpose)||data.purpose!==undefined&&(!workspace||data.storageParent!==undefined))throw new AppError('INVALID');
        const input=data.storageParent===undefined?data.path:await namedWorkspaceLocation({parent:data.storageParent,name:data.name});
        const result=['copy','portable'].includes(data.purpose)?await checkWorkspaceCopyDestination(workspace,input,{portable:data.purpose==='portable'}):data.purpose==='move'?await checkWorkspaceMoveDestination(workspace,input):await probeLocation(input);
        if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');return json(result);
      }
      if(req.method==='POST'&&['/api/storage/portable/status','/api/storage/portable/verify'].includes(url.pathname)){
        const data=await body(req);
        if(!workspace||context!==selectedContext||req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
        if(changing||loginBusy||!selectedContext.readers.accepting)throw new AppError('LOCKED');
        releaseRead=selectedContext.readers.enter();if(!releaseRead)throw new AppError('LOCKED');
        if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
        const history=new PortableBackupHistory(preferencesFile??deviceStore.file,workspace);
        if(url.pathname.endsWith('/status')){
          if(Object.keys(data).length)throw new AppError('INVALID');
          return json(await history.read());
        }
        const {backup}=await history.read();
        if(Object.keys(data).length!==1||!backup||data.id!==backup.id)throw new AppError('CONFLICT');
        return await storageResponse(req,res,async({signal})=>{
          if(selectedContext.checkingBackup)throw new AppError('LOCKED');
          selectedContext.checkingBackup=true;
          try{
            let receipt;
            try{receipt=await new WorkspaceCopyRecovery(workspace,backup.destination).verifyPortable(backup.id,{signal});}
            catch(error){if(!signal?.aborted)await history.failed(backup.id);throw error;}
            await history.remember(backup.destination,receipt);
          }finally{selectedContext.checkingBackup=false;}
          return history.read();
        },json);
      }
      if(req.method==='POST'&&url.pathname.startsWith('/api/storage/')){
        const data=await body(req);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        if(changing||loginBusy||activeWrites||publishing||importing)throw new AppError('LOCKED');
        changing=true;
        if(['/api/storage/delete','/api/storage/delete/finish'].includes(url.pathname))selectedContext.settingsClosed=true;
        try{
          selectedContext.concurrentReads=['/api/storage/copy/preview','/api/storage/copy','/api/storage/portable/preview','/api/storage/portable','/api/storage/move','/api/storage/encrypt'].includes(url.pathname);
          if(!selectedContext.concurrentReads)await selectedContext.readers.close();
          // Independent project workers and grants remain available while a
          // workspace snapshot is copied. Activation revokes the old context.
          if(selectedContext.concurrentReads||['/api/storage/rename','/api/storage/rename/resume','/api/storage/delete/preview','/api/storage/delete'].includes(url.pathname))await stopWorkspaceJobs(selectedContext);else await stopJobs(selectedContext);
          if(['/api/storage/rename','/api/storage/delete/preview','/api/storage/delete','/api/storage/delete/finish','/api/storage/copy/preview','/api/storage/copy','/api/storage/encrypt','/api/storage/portable/preview','/api/storage/portable','/api/storage/move','/api/storage/move/finish'].includes(url.pathname)&&await context.jobs?.queue.hasActive(null,{except:url.pathname==='/api/storage/move/finish'?[WORKSPACE_MOVE_CLEANUP_JOB]:[]}))throw new AppError('JOB_BUSY');
          if(url.pathname==='/api/storage/delete/finish'){
            if(data.confirmed!==true)throw new AppError('INVALID');
            return await storageResponse(req,res,async()=>{
              const receipt=await deletions.read(data.id);let vault;
              try{
                const retired=path.join(path.dirname(receipt.source),'.observanda-delete-'+receipt.id);
                if(receipt.phase!=='complete'&&!await assertRegular(retired,{directory:true,missing:true})&&receipt.phase!=='retired'&&receipt.binding?.placement==='workspace')vault=await authenticate(receipt.source,await readAccess(receipt.source),data.username??'',data.password??'',data.recovery??'');
                const result=await deletions.finish(data.id,{vault});
                if(result.complete){await forgetDeleted(result.source);await deletions.acknowledge(data.id);}
                return {result,storage:await metadata()};
              }finally{await clearVault(vault);}
            },json);
          }
          if(url.pathname==='/api/storage/rename'){
           const current=await workspace.outline();req.activityRecoveryKey='workspace-rename:'+current.metadata.id;
           if(Object.keys(data).sort().join()!=='etag,name'||typeof data.name!=='string'||current.etag!==data.etag)throw new AppError('CONFLICT');
           return await storageResponse(req,res,async()=>{
            const source=context.root,target=workspaceCreationPath(path.dirname(source),data.name);if(target===source)return metadata();
            const vault=cloneVault(context.vault);
            try{
             return await withWorkspaceRenameSession(historyProjects,client,async rename=>{
              const result=await workspaceDirectory.using(target,{replacing:source},async()=>{return rename.begin(renames,data.name,{checkpoint:async stage=>{if(stage==='renamed')selectedContext.renameAccessRoot=target;},protectedPaths:[preferencesFile,deviceStore.file,fileURLToPath(new URL('..',import.meta.url)),...(await workspaceDirectory.list()).filter(item=>item.path!==source).map(item=>item.path)]});});
              await activate(result.destination,client,vault,{movingFrom:source});
              await rename.install(context.projects??=new ProjectApplication(context.workspace,{publicationConversion:context.publicationConversion??=new PublicationConversion(context.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})}));return metadata();
             });
            }catch(error){await clearVault(vault);throw error;}
           },json);
          }
          if(url.pathname==='/api/storage/rename/resume'){
           if(Object.keys(data).join()!=='id'||typeof data.id!=='string')throw new AppError('INVALID');
           const recovery=await renames.recovery(context.root);if(!recovery||recovery.value.id!==data.id)throw new AppError('STORAGE_RENAME_STATE');
           const receipt=recovery.value;req.activityRecoveryKey='workspace-rename:'+receipt.workspaceId;
           return await storageResponse(req,res,async()=>{
            const vault=cloneVault(context.vault);
            try{return await withWorkspaceRenameSession(historyProjects,client,async rename=>{
             const result=await workspaceDirectory.using(receipt.destination,{replacing:receipt.source,allowExisting:true},async()=>rename.resume(renames,data.id,{checkpoint:async stage=>{if(stage==='renamed')selectedContext.renameAccessRoot=receipt.destination;},protectedPaths:[preferencesFile,deviceStore.file,fileURLToPath(new URL('..',import.meta.url)),...(await workspaceDirectory.list()).filter(item=>item.path!==receipt.source).map(item=>item.path)]}));
             await activate(result.destination,client,vault,{movingFrom:receipt.source});
             await rename.install(context.projects??=new ProjectApplication(context.workspace,{publicationConversion:context.publicationConversion??=new PublicationConversion(context.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})}));return metadata();
            });}catch(error){await clearVault(vault);throw error;}
           },json);
          }
          if(url.pathname==='/api/storage/folder')return json(await createFolder(data.parent,data.name),201);
          if(url.pathname==='/api/storage/open'){
           return await storageResponse(req,res,async()=>{
            const location=await renames.resolvedRoot(data.path);await renames.clearCompleted(location).catch(async error=>{if(error.code!=='STORAGE_RENAME_STATE'||!await renames.pending(location))throw error;});
            const renamePending=await renames.pending(location),info=await (renamePending?renameScope(renamePending.id,()=>inspectLocation(location)):inspectLocation(location));if(info.kind!=='workspace')throw new AppError('MISSING');
            const vault=await authenticate(info.root,await readAccess(info.root),data.username??'',data.password??'',data.recovery??'');
            const moved=context.root?await moveSource(context.root):null,receipt=moved?.destination===info.root?await readMoveReceipt(info.root):null;
            const movingFrom=receipt?.id===moved?.id&&receipt?.source===context.root?context.root:undefined;
            try{let pending=await renames.pending(info.root);if(['preparing','prepared'].includes(pending?.phase)&&!await workspaceRename(pending.source)){await renames.resume(info.root,vault);pending=null;}await workspaceDirectory.using(pending?.destination??info.root,{replacing:pending?.source??movingFrom??null,allowExisting:true},async()=>{const result=await renames.resume(info.root,vault);await activate(result.destination,client,vault,{movingFrom:pending?.source??movingFrom,followSettings:!!movingFrom});});}catch(error){await clearVault(vault);throw error;};return metadata();
           },json);
          }
          if(!workspace)throw new AppError('MISSING');
          if(url.pathname==='/api/storage/delete/preview'){
            if(workspace.vault?.key&&await dashboardEdits.read(workspace))throw new AppError('DASHBOARD_PENDING');
            const plan=await deletions.review(workspace,{protectedPaths:[preferencesFile,deviceStore.file,fileURLToPath(new URL('..',import.meta.url))],recent:preferencesFile?(await readPreferences(preferencesFile)).recent:localPreferences.recent});
            const id=randomBytes(24).toString('hex');plans.set(id,{deletion:true,plan,expires:Date.now()+10*60*1000});while(plans.size>5)plans.delete(plans.keys().next().value);
            return json({id,source:plan.source,title:plan.title,database:plan.binding?.placement==='workspace'?'workspace':plan.binding?'catalogue':'files'});
          }
          if(url.pathname==='/api/storage/delete'){
            if(workspace.vault?.key&&await dashboardEdits.read(workspace))throw new AppError('DASHBOARD_PENDING');
            const plan=plans.get(data.id);if(!plan?.deletion||plan.expires<Date.now())throw new AppError('STALE');
            if(data.confirmed!==true||data.title!==plan.plan.title||data.path!==plan.plan.source)throw new AppError('STORAGE_DELETE_CONFIRM');
            const vault=cloneVault(context.vault),target=new Workspace(context.root,vault);
            return await storageResponse(req,res,async()=>{
              try{
                const result=await withWorkspaceDeletionSession(historyProjects,client,owners=>deletions.begin(target,plan.plan,{...owners,onFrozen:receipt=>detachDeleted(receipt.source,client)}));
                await forgetDeleted(result.source);await deletions.acknowledge(result.id);return {result,storage:await metadata()};
              }finally{
                try{if(await workspaceDeletion(target.root))await detachDeleted(target.root,client);}finally{await clearVault(vault);}
              }
            },json);
          }
          if(['/api/storage/copy/preview','/api/storage/portable/preview'].includes(url.pathname)){
           return await storageResponse(req,res,async()=>{
            const portable=url.pathname==='/api/storage/portable/preview';
            if(portable)await verifyPortableAccess(context.root,data);
            const plan=await withWorkspaceCopySession(historyProjects,client,copy=>copy.plan(data.path,{portable})),id=randomBytes(24).toString('hex');
            plans.set(id,{...plan,portable,expires:Date.now()+10*60*1000});while(plans.size>5)plans.delete(plans.keys().next().value);
            return {id,source:plan.source,destination:plan.destination,files:plan.fileCount,bytes:plan.bytes,fileBytes:plan.fileBytes,transferFiles:plan.transferFiles,databaseBytes:plan.databaseBytes,resume:!!plan.resume};
           },json);
          }
          if(url.pathname==='/api/storage/portable'){
            const history=new PortableBackupHistory(preferencesFile??deviceStore.file,workspace);
            async function completed(copy,destination){
              const receipt=await copy.portableCompletion(destination);
              await history.remember(destination,receipt);
              return {destination,portable:true,receipt};
            }
            if(data.path!==undefined){
             if(data.confirmed!==true||data.id!==undefined)throw new AppError('INVALID');
             return await storageResponse(req,res,async()=>{
              await verifyPortableAccess(context.root,data);
              return withWorkspaceCopySession(historyProjects,client,async copy=>{
               const destination=await copy.exportPortable(data.path);
               return completed(copy,destination);
              });
             },json);
            }
            const plan=plans.get(data.id);if(!plan?.portable||plan.expires<Date.now()||data.reviewed!==true)throw new AppError('STALE');
            return await storageResponse(req,res,async()=>{
             // Retain the verified receipt for a lost response. Opening the
             // destination here would consume its portable database archive.
             if(!plan.completed){
              plan.completed=await withWorkspaceCopySession(historyProjects,client,async copy=>{
               const destination=plan.completedDestination??=await copy.portable(plan);
               return {...await completed(copy,destination),files:plan.fileCount,bytes:plan.bytes};
              });
              plan.expires=Date.now()+10*60*1000;
             }
             return plan.completed;
            },json);
          }
          if(url.pathname==='/api/storage/encrypt'){
            const plan=plans.get(data.id);if(!plan||plan.portable||plan.expires<Date.now()||data.reviewed!==true)throw new AppError('STALE');
           return await storageResponse(req,res,async()=>{
            return withPriorDatabase(deferred=>withWorkspaceCopySession(historyProjects,client,async copy=>{
              const {access,vault}=await workspaceEncryptedCopyAccess(workspace,plan,{username:data.username??'',password:data.password??'',deviceStore});
              let adopted=false;
              try{return await workspaceDirectory.using(plan.destination,{},async()=>{
                const location=await copy.encrypted(plan,access,vault);plans.delete(data.id);
                await activate(location,client,vault,{deferPriorDatabase:deferred});adopted=true;
                await copy.install(context.projects??=new ProjectApplication(context.workspace,{publicationConversion:context.publicationConversion??=new PublicationConversion(context.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})}));
                return metadata();
              });}catch(error){if(!adopted)await clearVault(vault);throw error;}
            }));
           },json);
          }
          if(url.pathname==='/api/storage/copy'){
            if(data.path!==undefined){
              if(data.confirmed!==true||data.id!==undefined||data.catalogue!==undefined)throw new AppError('INVALID');
              return await storageResponse(req,res,async()=>workspaceDirectory.using(await resolveLocation(data.path),{},()=>withPriorDatabase(deferred=>withWorkspaceCopySession(historyProjects,client,async copy=>{
                const location=await copy.copy(await copy.plan(data.path,{inspect:false}));operationTransfer({phase:'opening'});
                await activate(location,client,cloneVault(context.vault),{followSettings:true,deferPriorDatabase:deferred});
                await copy.install(context.projects??=new ProjectApplication(context.workspace,{publicationConversion:context.publicationConversion??=new PublicationConversion(context.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})}));return metadata();
              }))),json);
            }
            const plan=plans.get(data.id);if(!plan||plan.portable||plan.expires<Date.now()||data.reviewed!==true)throw new AppError('STALE');
            if(data.catalogue!==undefined)throw new AppError('INVALID');
            return await storageResponse(req,res,()=>workspaceDirectory.using(plan.destination,{},()=>withPriorDatabase(deferred=>withWorkspaceCopySession(historyProjects,client,async copy=>{
              const location=await copy.copy(plan);plans.delete(data.id);operationTransfer({phase:'opening'});
              await activate(location,client,cloneVault(context.vault),{followSettings:true,deferPriorDatabase:deferred});
              await copy.install(context.projects??=new ProjectApplication(context.workspace,{publicationConversion:context.publicationConversion??=new PublicationConversion(context.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})}));return metadata();
            }))),json);
          }
          if(url.pathname==='/api/storage/move'){
            if(data.confirmed!==true||data.id!==undefined)throw new AppError('INVALID');
            return await storageResponse(req,res,async()=>{
              const source=context.root,destination=await resolveLocation(data.path);
              const install=move=>move.install(context.projects??=new ProjectApplication(context.workspace,{publicationConversion:context.publicationConversion??=new PublicationConversion(context.workspace),deviceStore,authenticate,workspaceLocations:()=>workspaceDirectory.list(),publisherOptions:storage=>({...publishingOptions,connection:github?.forWorkspace(storage.root)})}));
              // One database per workspace. On the same volume the whole stopped
              // workspace folder is moved, keeping its cluster, cluster identity
              // and every project and lab book binding (a journalled rename to a
              // new parent, recovered like any rename). As for a rename, the
              // rename journal carries the dashboard settings to the new folder.
              if(await sameWorkspaceVolume(source,destination)){
                const vault=cloneVault(context.vault);
                try{await withWorkspaceRenameSession(historyProjects,client,async rename=>{
                  const result=await workspaceDirectory.using(destination,{replacing:source},async()=>rename.begin(renames,path.basename(destination),{parent:path.dirname(destination),checkpoint:async stage=>{if(stage==='renamed')selectedContext.renameAccessRoot=destination;},protectedPaths:[preferencesFile,deviceStore.file,fileURLToPath(new URL('..',import.meta.url)),...(await workspaceDirectory.list()).filter(item=>item.path!==source).map(item=>item.path)]}));
                  await recordWorkspaceRelocation(result.destination,{id:result.id??randomUUID(),source});
                  await activate(result.destination,client,vault,{movingFrom:source});await install(rename);
                });}catch(error){await clearVault(vault);throw error;}
                return metadata();
              }
              const projectCount=await (await historyProjects.registry()).inspect(view=>view.count);
              if(projectCount){
                // Across volumes a workspace with projects is copied into a new
                // cluster that activates every project and lab book; then the
                // verified original is deleted with its own cluster through the
                // journalled deletion, and the copy opens. An interruption leaves
                // the complete copy, and the deletion resumes like any other.
                const vault=cloneVault(context.vault),target=new Workspace(source,vault);let opening=cloneVault(context.vault);
                try{await withPriorDatabase(deferred=>withWorkspaceCopySession(historyProjects,client,async copy=>{
                  const location=await workspaceDirectory.using(destination,{},async()=>copy.copy(await copy.plan(destination,{inspect:false})));
                  const review=await deletions.review(target,{protectedPaths:[preferencesFile,deviceStore.file,fileURLToPath(new URL('..',import.meta.url)),location],recent:preferencesFile?(await readPreferences(preferencesFile)).recent:localPreferences.recent});
                  const deleted=await withWorkspaceDeletionSession(historyProjects,client,owners=>deletions.begin(target,review,{...owners,onFrozen:receipt=>detachDeleted(receipt.source,client)}));
                  await forgetDeleted(deleted.source);await deletions.acknowledge(deleted.id);await recordWorkspaceRelocation(location,{id:deleted.id,source});
                  operationTransfer({phase:'opening'});const adopted=opening;opening=null;
                  await workspaceDirectory.using(location,{replacing:source,allowExisting:true},()=>activate(location,client,adopted,{movingFrom:source,followSettings:true,deferPriorDatabase:deferred}));await install(copy);
                }));}finally{await clearVault(vault);await clearVault(opening);}
                return metadata();
              }
              return workspaceDirectory.using(destination,{replacing:source},async()=>{await moveWorkspaceTo(source,data.path,{vault:context.vault,activate:(moved,movingFrom)=>activate(moved,client,cloneVault(context.vault),{movingFrom,followSettings:true})});return metadata();});
            },json);
          }
          if(url.pathname==='/api/storage/move/finish'){
            if(data.reviewed!==true)throw new AppError('INVALID');
            return await storageResponse(req,res,async()=>{await finishWorkspaceMove(context.workspace.root,{vault:context.workspace.vault});return metadata();},json);
          }
          throw new AppError('NOT_FOUND');
        }finally{selectedContext.settingsClosed=false;selectedContext.concurrentReads=false;selectedContext.readers.open();changing=false;startJobs(context);}
      }
      if(req.method==='POST'&&url.pathname==='/api/access/change'){
        if(!workspace)throw new AppError('MISSING');
        if(changing||loginBusy||activeWrites)throw new AppError('LOCKED');changing=true;
        try{const data=await body(req);
        // A password-protected workspace changes its credentials only with its current password, even in an unlocked session. An empty password would fall back to this device's trust, so it is refused before checking.
        if(accessState.access.value?.password){if(typeof data.currentPassword!=='string'||!data.currentPassword)throw new AppError('ACCESS_DENIED');const verified=await authenticate(context.root,accessState.access,accessState.access.value.username,data.currentPassword);await clearVault(verified);}
        const next=await changeAccess(context.root,data,accessState.access.etag,{deviceStore,vault:context.vault});context.protectedOnce=true;client.access=next.etag;client.expires=Date.now()+SESSION_LIFETIME;return json({...await accessSummary(next.value,deviceStore),locked:false});}
        finally{changing=false;}
      }
      if(!releaseRead)await waitForWriter(async()=>{if(changing||loginBusy)throw new AppError('LOCKED');});
      if(githubSerializedRequest(req.method,url.pathname)){if(githubMutation)throw new AppError('GITHUB_PUBLICATION_BUSY');githubMutation=true;ownsGithubMutation=true;}
      // Peer requests affect the remote host; local shutdown aborts and drains
      // them. Polling must not prevent locking or opening another workspace.
      if(req.method==='POST'&&!snapshotRead&&!['/api/live/request','/api/live/state','/api/live/drafts','/api/migration/inventory'].includes(url.pathname)){activeWrites++;countedWrite=true;}
      const requiredWorkspaceMissing=context.expectedExisting&&!await assertRegular(await workspaceFile(context.root),{missing:true});
      // An unavailable prior location blocks operations on it, but must not block an
      // explicit request to create a workspace in a folder selected by the user.
      if(requiredWorkspaceMissing&&!(req.method==='POST'&&url.pathname==='/api/notebook/create'))throw new AppError('STORAGE_UNAVAILABLE');
      if(req.method==='POST'&&url.pathname.startsWith('/api/v1/intake/')){
        const data=await body(req),controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');startJobs(context);
          const result=await intakeCommand(workspace,context.jobs.queue,url.pathname.slice('/api/v1/intake/'.length),data,{signal:controller.signal,sourceAccess:comparisonSources});
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
          context.jobs.worker.wake();return json(result);
        }finally{res.removeListener('close',abort);}
      }
      if(req.method==='POST'&&['/api/workspace/read/version','/api/workspace/read/start','/api/workspace/read/changes','/api/workspace/read/change-page','/api/workspace/read/selection','/api/workspace/read/labels','/api/workspace/read/dashboard','/api/workspace/read/dashboard-types','/api/workspace/read/record-types','/api/workspace/read/discovery','/api/workspace/read/timeline','/api/workspace/read/record-content','/api/workspace/read/record-selectors'].includes(url.pathname)){
        const data=await body(req),reader=new WorkspaceReader(workspace),controller=new AbortController();
        if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        const abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{
          const result=url.pathname.endsWith('/record-selectors')?await new RecordSelectors(workspace).read(data,{signal:controller.signal}):url.pathname.endsWith('/record-content')?await new RecordContent(workspace).read(data,{signal:controller.signal}):url.pathname.endsWith('/version')?await reader.version(data,{signal:controller.signal}):url.pathname.endsWith('/record-types')?await new RecordTypeQuery(workspace).read(data,{signal:controller.signal}):url.pathname.endsWith('/dashboard-types')?await new DashboardTypeQuery(workspace).read(data,{signal:controller.signal}):url.pathname.endsWith('/timeline')?await new TimelineQuery(workspace).list(data,{signal:controller.signal}):url.pathname.endsWith('/labels')?await reader.labels(data,{signal:controller.signal}):url.pathname.endsWith('/discovery')?await new DashboardDiscovery(workspace).read(data,{signal:controller.signal}):url.pathname.endsWith('/dashboard')?await new DashboardRecords(workspace).read(data,{signal:controller.signal}):url.pathname.endsWith('/selection')?await reader.selection(data,{signal:controller.signal}):url.pathname.endsWith('/start')?await reader.start({...data,signal:controller.signal}):url.pathname.endsWith('/change-page')?await reader.changePage(data,{signal:controller.signal}):await reader.changes(data,{signal:controller.signal});
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
          if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
          return json(result);
        }finally{res.removeListener('close',abort);}
      }
      if (req.method === 'POST' && url.pathname === '/api/notebook/create') {
        if(activeWrites>1)throw new AppError('LOCKED');changing=true;
        try{
        const data = await body(req);
        if(requiredWorkspaceMissing&&(data.createNew!==true||typeof (data.storageParent??data.storagePath)!=='string'||!(data.storageParent??data.storagePath).trim()))throw new AppError('STORAGE_UNAVAILABLE');
        const selectedTypes=data.labBookTypes===undefined?[]:data.labBookTypes;if(!validLabBookTypeSelection(selectedTypes))throw new AppError('INVALID');
        const dashboard=defaultDashboard();dashboard.enabledModules=[...new Set([...dashboard.enabledModules,...selectedTypes])];
        if(data.storageParent!==undefined&&data.storagePath!==undefined)throw new AppError('INVALID');
        const locationInput=await namedWorkspaceLocation({parent:data.storageParent,root:data.storagePath??workspace?.root,name:data.title});
        const book=createNotebook(data.title,data.description??'',data.startingTheme??'research');
        if(data.identity!==undefined)book.identity=data.identity;
        return await operationResponse(req,res,async()=>{
        const access=await createWorkspaceAccess(data.username??'',data.password??'',deviceStore),vault=takeCreatedVault(access);
        await workspaceDirectory.using(locationInput,{},async()=>{const location=await initializeLocation(locationInput,book,access,vault,{dashboard});await activate(location,client,vault);});
        return {...responseBook(await context.workspace.read()),storage:await metadata(),access:{...await accessSummary(access,deviceStore),locked:false}};
        },value=>json(value,201));
        }finally{changing=false;startJobs(context);}
      }
      if(!workspace)throw new AppError('MISSING');
      const pdf=pdfDocumentRequest(url.pathname,req.method);
      if(pdf){req.operationActivity=null;const publicationFiles=(selectedContext.publicationConversion??=new PublicationConversion(workspace)).files;const service=['export-start','export-resume','library-batch'].includes(pdf.pdf)?selectedContext.pdfs??=new PdfExportService(workspace,{publicationFiles,check:async()=>{if(shuttingDown||context!==selectedContext||selectedContext.manualLock||!selectedContext.vault.key)throw new AppError('ACCESS_LOCKED');}}):null;return await projectContentHttp(req,res,pdf,{body,json,mime,headless,contextId:context.id,execute:(data,options)=>executePdfRequest(workspace,pdf,data,{...options,publicationFiles,publicationConversion:selectedContext.publicationConversion,check:req.checkWriter,sourceReader,exportService:service})});}
      const starter=recordStarterRequest(url.pathname,req.method);
      if(starter){
        if(!starter.write)req.operationActivity=null;
        return await projectContentHttp(req,res,starter,{body,json,mime,headless,contextId:context.id,execute:(data,options)=>executeRecordStarterRequest(workspace,starter,data,options)});
      }
      const moduleRequest=req.method==='POST'?projectModuleRequest(url.pathname):null;
      if(moduleRequest){
        const data=await body(req,moduleRequest.limit),controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{const result=await moduleRequest.run(workspace,data,{signal:controller.signal,check:req.checkWriter,referenceAccess:moduleReferenceFactory(historyProjects,client,{check:req.checkWriter}),taskSourceAccess:planningTaskAccessFactory(historyProjects,client,{check:req.checkWriter}),inventorySourceAccess:inventoryOperationAccessFactory(historyProjects,client,{check:req.checkWriter})});
          if(url.pathname==='/api/modules/command'&&result.entities)selectedContext.calendarSources.reconcile(result.entities,{partial:true,removed:result.removedIds??[]});
          return json(result);
        }finally{res.off('close',abort);}
      }
      if(req.method==='POST'&&url.pathname==='/api/calendars/page'){
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{const result=await calendarPage(workspace,selectedContext.calendarSources,await body(req),{signal:controller.signal});
          if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');return json(result);
        }finally{res.removeListener('close',abort);}
      }
      if(req.method==='POST'&&url.pathname==='/api/calendars/event'){
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{const result=await selectedContext.calendarSources.detail(workspace,await body(req),{signal:controller.signal});
          if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');return json(result);
        }finally{res.removeListener('close',abort);}
      }
      if(req.method==='POST'&&url.pathname==='/api/calendars/unlock'){
        const data=await body(req),{metadata:book}=await workspace.outline(),{entity}=await new ModuleReader(workspace).selected({workspaceId:book.id,id:data.id});
        if(entity.type!=='calendar-connection'||!entity.data.enabled)throw new AppError('NOT_FOUND');
        if(path.resolve(entity.data.path)===path.resolve(workspace.root))throw new AppError('CALENDAR_SELF');
        const title=await selectedContext.calendarSources.unlock(entity,data,authenticate);
        return json({title});
      }
      if(req.method==='POST'&&url.pathname==='/api/migration/inventory'){
        const data=await body(req);if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
        if(!workspace||req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');
        if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
        if(changing||loginBusy)throw new AppError('LOCKED');
        if(inventoryRequests.size>=2)throw new AppError('LOCKED');
        const controller=new AbortController();inventoryRequests.add(controller);
        const disconnected=()=>{if(!res.writableEnded)controller.abort();};res.once('close',disconnected);
        const send=value=>{if(!res.destroyed&&!controller.signal.aborted)res.write(JSON.stringify(value)+'\n');};
        res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'});
        try{
          const result=await inspectSource(data,{signal:controller.signal,onProgress:progress=>send({progress})});
          if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');
          if((await status(client)).locked)throw new AppError('ACCESS_LOCKED');
          send({result});
        }catch(error){send({error:safeError(error)});}
        finally{inventoryRequests.delete(controller);res.off('close',disconnected);res.end();}
        return;
      }
      if(req.method==='POST'&&url.pathname.startsWith('/api/live/')){
        const data=await body(req,2*1024*1024);if(data.workspaceId!==(await workspace.outline()).metadata.id)throw new AppError('WORKSPACE_CHANGED');
        if(context!==selectedContext||changing||selectedContext.manualLock||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');
        // Hosting opens shared lab books with this session for as long as it stays the selected, unlocked one.
        const hostCheck=async()=>{if(context!==selectedContext||selectedContext.manualLock||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');};
        const liveStores={forward:async(namespaceId,consume)=>{const access=await moduleReferenceFactory(historyProjects,client,{check:hostCheck})((await context.workspace.outline()).metadata.id);try{return await access.useStore(namespaceId,consume);}finally{await access.close();}}};
        const manager=selectedContext.live??=new LiveConnections(workspace,deviceStore),result=await manager.command(url.pathname.slice('/api/live/'.length),data,liveStores);
        if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');return json(result);
      }
      const liveFigure=/^\/api\/live\/figures\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(req.method==='GET'&&liveFigure){
        if(url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        const selection=url.searchParams.get('selection');if(url.searchParams.getAll('selection').length!==1||!selection||selection.length>4096)throw new AppError('INVALID');
        let data;try{data=JSON.parse(selection);}catch{throw new AppError('INVALID');}
        if(data?.recordId!==liveFigure[2]||data?.figureId!==liveFigure[3])throw new AppError('INVALID');
        const manager=selectedContext.live??=new LiveConnections(workspace,deviceStore),controller=new AbortController(),abort=()=>controller.abort();res.once('close',abort);
        try{
          const remote=await(await manager.client(liveFigure[1])).call('figure-export',data,{stream:true,signal:controller.signal});
          if(context!==selectedContext||(await status(client)).locked){remote.destroy();throw new AppError('ACCESS_LOCKED');}
          try{res.writeHead(200,liveFileHeaders(remote.headers,{format:data.format}));await pipeline(remote,res);}finally{remote.destroy();}
        }finally{res.off('close',abort);}return;
      }
      const liveFile=/^\/api\/live\/files\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/(media|artifact)\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(req.method==='GET'&&liveFile){
        if(url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');activeWrites++;countedWrite=true;
        const manager=selectedContext.live??=new LiveConnections(workspace,deviceStore),controller=new AbortController(),abort=()=>controller.abort();res.once('close',abort);
        try{const remote=await (await manager.client(liveFile[1])).call('file',{recordId:liveFile[2],kind:liveFile[3],id:liveFile[4],...(url.searchParams.has('link')?{linkId:url.searchParams.get('link'),revision:url.searchParams.get('revision')}:{}),...(url.searchParams.has('artifactRevision')?{artifactRevision:url.searchParams.get('artifactRevision')}:{}),...(url.searchParams.has('evidenceKind')?{evidenceRef:{kind:url.searchParams.get('evidenceKind'),id:url.searchParams.get('evidenceId'),revision:url.searchParams.get('evidenceRevision')},evidenceTrail:JSON.parse(url.searchParams.get('evidenceTrail')??'[]')}:{}),...(url.searchParams.has('attemptKind')?{attemptRef:{kind:url.searchParams.get('attemptKind'),id:url.searchParams.get('attemptId'),revision:url.searchParams.get('attemptRevision')},attemptTrail:JSON.parse(url.searchParams.get('attemptTrail')??'[]')}:{})},{stream:true,signal:controller.signal});try{if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');res.writeHead(200,liveFileHeaders(remote.headers,{media:liveFile[3]==='media'}));await pipeline(remote,res);}finally{remote.destroy();}}finally{res.off('close',abort);}
        return;
      }
      if(req.method==='POST'&&url.pathname.startsWith('/api/organizations/')){
        const data=await body(req,100000),operation=url.pathname.slice('/api/organizations/'.length);
        const result=await organizationCommand(workspace,deviceStore,operation,data);
        if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');return json(result);
      }
      // Sharing reaches this workspace's projects and lab books as reviews do: each store is opened for one use and
      // closed after it.
      const sharingStores={
        forward:async(namespaceId,consume)=>{const access=await moduleReferenceFactory(historyProjects,client,{check:req.checkWriter})((await context.workspace.outline()).metadata.id);try{return await access.useStore(namespaceId,consume);}finally{await access.close();}},
        project:(projectId,consume)=>historyProjects.writeProject(client,projectId,consume,{check:req.checkWriter}),
        register:async(projectId,entry)=>{await req.checkWriter();await new LabBookDirectory(await historyProjects.registry()).register(projectId,entry);}
      };
      const sharedFigure=/^\/api\/sharing\/figures\/([a-f0-9-]{36})\/(base|incoming|current)\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(req.method==='GET'&&sharedFigure){
        if(url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        const {metadata}=await workspace.outline(),controller=new AbortController(),abort=()=>controller.abort();res.once('close',abort);
        try{
          await sharedReviewFigure(new ChangeReview(new ResearchExchange(workspace,deviceStore,sharingStores)),{workspaceId:metadata.id,reviewId:sharedFigure[1],version:sharedFigure[2],recordId:sharedFigure[3],figureId:sharedFigure[4],revision:url.searchParams.get('revision'),expectedRevision:url.searchParams.get('expectedRevision'),format:url.searchParams.get('format')},{signal:controller.signal,exporting:true,download:async({name,contentType,chunks})=>{
            if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');
            res.writeHead(200,{'Content-Type':contentType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name)});
            await pipeline(Readable.from(chunks),res);
          }});
        }finally{res.off('close',abort);}return;
      }
      const sharedDownload=/^\/api\/sharing\/download\/([a-f0-9-]{36})$/.exec(url.pathname);
      const sharedFile=/^\/api\/sharing\/reviews\/([a-f0-9-]{36})\/(base|incoming|current)\/([a-f0-9-]{36})\/(media|artifact|font)\/([a-f0-9-]{36}|custom-[a-f0-9]{64})$/.exec(url.pathname);
      if(req.method==='GET'&&sharedFile){
        if(url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        return await new ChangeReview(new ResearchExchange(workspace,deviceStore,sharingStores)).file(sharedFile[1],sharedFile[3],sharedFile[2],sharedFile[4],sharedFile[5],async file=>{
          if(sharedFile[4]==='artifact')res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name));
          return serveContent(req,res,file.content,file.mime);
        });
      }
      if(req.method==='GET'&&sharedDownload){
        if(url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        activeWrites++;countedWrite=true;
        return await workspace.withLock(async()=>{
          const stream=await new ResearchExchange(workspace,deviceStore,sharingStores).outgoing(sharedDownload[1]);
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="research.observanda-share"'});
          await pipeline(Readable.from(stream),res);
        });
      }
      if(req.method==='POST'&&url.pathname==='/api/sharing/receive'){
        if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        let expiry;const expire=()=>{const remaining=client.expires-Date.now();if(remaining<=0)controller.abort(new AppError('AUTH'));else{expiry=setTimeout(expire,Math.min(2147483647,remaining));expiry.unref?.();}};expire();
        const timeout=req.socket.timeout;res.setTimeout(0);
        try{const result=await new ResearchExchange(workspace,deviceStore,sharingStores).receive(req,{signal:controller.signal,check:req.checkWriter});if(context!==selectedContext)throw new AppError('WORKSPACE_CHANGED');return json(result);}
        finally{clearTimeout(expiry);res.removeListener('close',abort);if(!req.socket.destroyed)req.socket.setTimeout(timeout??60000);}
      }
      if(req.method==='POST'&&url.pathname.startsWith('/api/sharing/')){
        const data=await body(req,16*1024*1024),operation=url.pathname.slice('/api/sharing/'.length);
        return await storageResponse(req,res,async()=>{const result=await sharingCommand(workspace,deviceStore,operation,data,sharingStores);if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');return result;},json);
      }
      const selectedReview=reviewRequest(url.pathname,req.method);
      if(selectedReview){
        const check=async()=>{if(context!==selectedContext||(await status(client)).locked)throw new AppError('ACCESS_LOCKED');};await check();if(selectedReview.write&&!countedWrite){activeWrites++;countedWrite=true;}else if(!selectedReview.write)req.operationActivity=null;
        return await reviewHttp(req,res,selectedReview,{contextId:context.id,body,json,execute:(data,options)=>executeReviewRequest(workspace,deviceStore,selectedReview.review,data,{...options,check,contacts:context.workspace,forward:async(namespaceId,consume)=>{const access=await moduleReferenceFactory(historyProjects,client,{check:req.checkWriter})((await context.workspace.outline()).metadata.id,{signal:options.signal});try{return await access.useStore(namespaceId,consume);}finally{await access.close();}}})});
      }
      if(req.method==='GET'&&url.pathname==='/api/modules/data'){
        return json({data:await workspaceModules(workspace).current()});
      }
      if(req.method==='GET'&&url.pathname==='/api/modules/version')return json(await workspaceModules(workspace).version());
      if(req.method==='GET'&&url.pathname==='/api/modules/history'){
        const history=new ModuleHistory(workspace),id=url.searchParams.get('id');
        return json(url.searchParams.has('revision')?await history.read({id,revision:Number(url.searchParams.get('revision'))}):await history.page({id,cursor:url.searchParams.get('cursor')}));
      }
      const material=materialRequest(url.pathname);
      if(material&&req.method===material.method)return await materialHttp(req,res,material,{contextId:context.id,body,json,execute:(data,options)=>executeMaterialRequest(workspace,material,data,{...options,quantityFavorites,check:req.checkWriter,referenceAccess:moduleReferenceFactory(historyProjects,client,{check:req.checkWriter}),sourceAccess:comparisonSources,sourceDiscovery:(host,operation,input,options)=>comparisonSourceDiscovery(historyProjects,client,host,operation,input,{...options,check:req.checkWriter}),jobs:()=>{startJobs(context);return context.jobs;}})});
      const research=researchRequest(url.pathname);
      if(req.method==='POST'&&research){
        const data=await body(req,research.limit,research.capacity);
        if(research.write)return await operationResponse(req,res,options=>executeResearchRequest(workspace,url.pathname,data,{...options,publicationConversion:selectedContext.publicationConversion??=new PublicationConversion(workspace),publicationBackground:true,withConfigurationSource:configurationSourceAccess(historyProjects,client,{check:req.checkWriter})}),json);
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{return json(await executeResearchRequest(workspace,url.pathname,data,{signal:controller.signal}));}finally{res.off('close',abort);}
      }
      if(req.method==='POST'&&url.pathname==='/api/workspace/save'){const data=await body(req);requireCurrentWorkspaceName(workspace,data.metadata?.title);return json(await new WorkspaceEdits(workspace).save(data));}
      if(req.method==='POST'&&url.pathname==='/api/workspace/structure'){
        const data=await body(req),execute=async options=>{
          const result=await (selectedContext.publicationConversion??=new PublicationConversion(workspace)).mutate(workspace,{route:url.pathname,data},()=>new StructureCommands(workspace).execute('structure',data,options));
          return result.recordUpdate||result.recordPatch||result.outline?result:responseBook(result);
        };
        return await operationResponse(req,res,execute,json);
      }
      if (req.method === 'GET' && url.pathname === '/api/laboratory') return json(await laboratory.read());
      if(req.method==='POST'&&['/api/laboratory/read/query','/api/laboratory/read/selected','/api/laboratory/read/result-source'].includes(url.pathname)){
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{const reader=new SampleAnalysisReader(laboratory),data=await body(req);return json(await reader[url.pathname.endsWith('/result-source')?'resultSource':url.pathname.endsWith('/query')?'query':'selected'](data,{signal:controller.signal,referenceAccess:moduleReferenceFactory(historyProjects,client,{check:req.checkWriter})}));}finally{res.removeListener('close',abort);}
      }
      if (req.method === 'POST' && url.pathname === '/api/laboratory/change') { await workspace.outline(); const {commandId,...command}=await body(req);return json(await laboratory.change(command,{compact:url.searchParams.get('compact')==='1',commandId:commandId??null,check:req.checkWriter,referenceAccess:moduleReferenceFactory(historyProjects,client,{check:req.checkWriter})})); }
      const resultSheet = /^\/api\/laboratory\/report\/([a-f0-9-]{36})$/.exec(url.pathname);
      if (req.method === 'GET' && resultSheet) return sendBytes(req, res, await laboratory.report(resultSheet[1], url.searchParams.get('revision'), blockedValues, {language:url.searchParams.get('language')}), 'text/html; charset=utf-8');
      const issuedSheet=/^\/api\/laboratory\/issued\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(req.method==='GET'&&issuedSheet)return sendBytes(req,res,await laboratory.report(issuedSheet[1],url.searchParams.get('revision'),blockedValues,{retained:true,language:url.searchParams.get('language')}),'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/api/publishing') return json(await publisher.read());
      if(req.method==='POST'&&url.pathname.startsWith('/api/github-connection/')){
        const data=await body(req),operation=url.pathname.slice('/api/github-connection/'.length),connection=publisher.connection;
        // A live check: GitHub itself says who the connection signs in as.
        if(operation==='check')return json(await checkGithubDestination(publisher));
        if(!connection){if(operation==='status')return json({available:false,accounts:[],selected:null,connected:false,signIn:null,error:null});throw new AppError('GITHUB_HELPER_MISSING');}
        if(operation==='status')return json(await connection.status());
        if(operation==='cancel')return json(await connection.cancel());
        await assertGithubIdle();
        if(operation==='start'){if(headless)throw new AppError('GITHUB_BROWSER_UNAVAILABLE');publisher.token=null;return json(await connection.start({method:data.method??'app'}),202);}
        if(operation==='choose'){publisher.token=null;return json(await connection.choose(data.login));}
        if(operation==='disconnect'){publisher.token=null;return json(await connection.disconnect({forget:data.forget===true}));}
        throw new AppError('INVALID');
      }
      const maintenance=inventoryMaintenanceRequest(url.pathname,req.method);
      if(maintenance){
        const data=await body(req,maintenance.limit);startJobs(context);if(!context.jobs)throw new AppError('ACCESS_LOCKED');
        return json(await executeInventoryMaintenance(workspace,context.jobs,maintenance.maintenance,data),maintenance.maintenance==='start'?202:200);
      }
      // Server logins belong to the whole workspace; each website chooses one.
      if (req.method === 'POST' && url.pathname.startsWith('/api/server-logins/')) {
        const data = await body(req),{serverLoginRequest}=await import('./server-login-requests.js');
        return json(await serverLoginRequest(url.pathname.slice('/api/server-logins/'.length),data,{workspace:selectedContext.workspace,hostCredentials:publishingOptions.hostCredentials,...(publishingOptions.ssh?{ssh:publishingOptions.ssh}:{}),...(publishingOptions.ftp?{ftp:publishingOptions.ftp}:{}),...(publishingOptions.sftp?{sftp:publishingOptions.sftp}:{})}));
      }
      // Integrations: this installation's Cloudflare connection, an API token the person pastes.
      // The token is never answered; only whether it is kept and what it may do.
      if(req.method==='POST'&&url.pathname.startsWith('/api/cloudflare/')){
        const data=await body(req),connection=publishingOptions.cloudflare,operation=url.pathname.slice('/api/cloudflare/'.length);
        if(operation==='status')return json(await connection.status());
        if(operation==='connect')return json(await connection.connect(data.token,{remember:data.remember!==false}));
        if(operation==='check')return json(await connection.check());
        if(operation==='forget')return json(await connection.forget());
        throw new AppError('NOT_FOUND');
      }
      // Integrations: a temporary GitHub token for this session, or forget it.
      if(req.method==='POST'&&['/api/publishing/connect','/api/publishing/disconnect'].includes(url.pathname)){
        const data=await body(req);if(publishing)throw new AppError('LOCKED');await assertGithubIdle();
        if(url.pathname==='/api/publishing/connect'){await publisher.connection?.cancel();return json(await publisher.connect(data.token));}
        publisher.token=null;return json(await publisher.read());
      }
      const mediaOriginal=/^\/api\/media-imports\/original\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(req.method==='GET'&&mediaOriginal){
        if(url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        const {session,content}=await new MediaImports(workspace).original(mediaOriginal[1]);
        res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(session.name));
        return await serveContent(req,res,content,'application/octet-stream');
      }
      if(req.method==='POST'&&url.pathname.startsWith('/api/media-imports/')){
        if(!workspace.vault?.key)throw new AppError('ACCESS_LOCKED');
        const imports=new MediaImports(workspace),operation=url.pathname.slice('/api/media-imports/'.length);
        const receive=/^receive\/([a-f0-9-]{36})$/.exec(operation);
        if(receive){
          if(importing)throw new AppError('LOCKED');
          if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
          importing=true;const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
          try{return json(await imports.receive(receive[1],req,{signal:controller.signal}));}
          finally{importing=false;res.removeListener('close',abort);}
        }
        const data=await body(req);
        if(operation==='start')return json(await imports.start(data),201);
        if(operation==='list'){
          const page=await imports.page(data),items=page.items;
          await workspace.catalogue(async()=>{for(const item of items)item.job=context.jobs?jobSummary(await context.jobs.queue.read(item.id)):null;});
          return json({...page,items});
        }
        if(operation==='finish'){
          const session=await imports.read(data.id);if(!session.source)throw new AppError('MATERIAL_INCOMPLETE');
          startJobs(context);if(!context.jobs)throw new AppError('ACCESS_LOCKED');
          const job=await context.jobs.queue.enqueue({id:session.id,type:'media.prepare',scope:session.workspaceId,input:{importId:session.id,size:session.size}});context.jobs.worker.wake();
          return json({job:jobSummary(job)},202);
        }
        if(['job','cancel','retry'].includes(operation)){
          const job=await context.jobs?.queue.read(data.id);if(!job||job.type!=='media.prepare')throw new AppError('NOT_FOUND');await context.jobs.queue.authorize(job);
          if(operation==='job')return json({job:jobSummary(job)});
          const result=await context.jobs.queue.control(data.id,operation);
          if(operation==='cancel')context.jobs.worker.cancel(data.id);else{startJobs(context);context.jobs.worker.wake();}
          return json({job:jobSummary(result)});
        }
        throw new AppError('INVALID');
      }
      if(url.pathname==='/api/media-policy'){const policy=new MediaPolicy(workspace);if(req.method==='GET')return json(await policy.read());if(req.method==='POST'){const data=await body(req);return json(await policy.save(data.policy,data.etag));}}
      if(url.pathname.startsWith('/api/fonts')){
        const fonts=new WorkspaceFonts(workspace);
        if(req.method==='GET'&&url.pathname==='/api/fonts'){if(req.headers['x-observanda-workspace']!==context.id)throw new AppError('WORKSPACE_CHANGED');return json(await fonts.list());}
        const fontRequest=/^\/api\/fonts\/(custom-[a-f0-9]{64})$/.exec(url.pathname);
        if(req.method==='GET'&&fontRequest){if(url.searchParams.get('workspace')!==context.id)throw new AppError('WORKSPACE_CHANGED');const font=await fonts.get(fontRequest[1]);return await serveContent(req,res,font.bytes,'font/'+font.faces[0].file.split('.').at(-1));}
        if(req.method==='POST'&&url.pathname==='/api/fonts/update'){const data=await body(req);return json(await fonts.update(data.id,data));}
        if(req.method==='POST'&&url.pathname==='/api/fonts/import'){
          if(importing)throw new AppError('LOCKED');if(req.headers['content-type']!=='application/octet-stream'||!['true','false'].includes(url.searchParams.get('embed')))throw new AppError('INVALID');
          importing=true;const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
          try{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>MAX_FONT_BYTES)throw new AppError('FONT_INVALID');chunks.push(chunk);}return json(await fonts.import(Buffer.concat(chunks),{embed:url.searchParams.get('embed')==='true',signal:controller.signal}),201);}finally{res.removeListener('close',abort);importing=false;}
        }
        throw new AppError('INVALID');
      }
      const upload = /^\/api\/media\/(image|audio|video|file)$/.exec(url.pathname);
      if (req.method === 'POST' && upload) {
        if (importing) throw new AppError('LOCKED');
        if (req.headers['content-type'] !== 'application/octet-stream') throw new AppError('INVALID');
        await workspace.outline();
        importing = true;
        try {
          const policy=(await new MediaPolicy(workspace).read()).policy,size=Number(req.headers['content-length']??0);
          if(policy.maxUploadBytes&&size>policy.maxUploadBytes)throw new AppError('MEDIA_LIMIT');
          if(Number.isSafeInteger(size)&&size>0)await diskSpace(workspace.root,size,policy.reserveBytes);
          const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
          try{req.once('end',()=>req.setTimeout(0));return json(await media.import(req,upload[1],{signal:controller.signal,name:url.searchParams.get('name')}),201);}finally{res.removeListener('close',abort);req.setTimeout(60000);}
        } finally { importing = false; }
      }
      // Technical and capture details, and gallery thumbnails, of one media file.
      const mediaFacts=/^\/api\/media\/([a-f0-9-]{36})\/(details|thumbnail-(160|320|640))$/.exec(url.pathname);
      if(req.method==='GET'&&mediaFacts){
        if(url.searchParams.has('context')&&url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{
          if(mediaFacts[2]==='details')return json(await mediaDetails(media,mediaFacts[1],{signal:controller.signal}));
          const thumbnail=await mediaThumbnail(media,mediaFacts[1],Number(mediaFacts[3]),{signal:controller.signal});
          res.setHeader('Cache-Control','private, max-age=86400');return await serveContent(req,res,thumbnail.bytes,thumbnail.mime);
        }finally{res.removeListener('close',abort);}
      }
      // A caption track of a lab book video, read from its record by the owner.
      const captionRequest=/^\/api\/media\/([a-f0-9-]{36})\/captions\/([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/.exec(url.pathname);
      if(req.method==='GET'&&captionRequest){
        if(url.searchParams.has('context')&&url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();};res.once('close',abort);
        try{
          const reference=url.searchParams.has('revision')?{revision:url.searchParams.get('revision'),source:{kind:url.searchParams.get('sourceKind'),...(url.searchParams.has('sourceId')?{id:url.searchParams.get('sourceId')}:{})}}:{};
          const text=await recordCaptionText(workspace,{recordId:url.searchParams.get('record'),attachmentId:captionRequest[1],language:captionRequest[2],...reference},{signal:controller.signal});
          res.setHeader('Cache-Control','private, no-cache');return await serveContent(req,res,Buffer.from(text),'text/vtt; charset=utf-8');
        }finally{res.removeListener('close',abort);}
      }
      const mediaRequest = /^\/api\/media\/([a-f0-9-]{36})$/.exec(url.pathname);
      if (req.method === 'GET' && mediaRequest) {
        if(url.searchParams.has('context')&&url.searchParams.get('context')!==context.id)throw new AppError('WORKSPACE_CHANGED');
        const asset = await media.get(mediaRequest[1],{streamed:true});
        if(asset.kind==='file')res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(asset.name));
        return await serveContent(req, res, asset.bytes, asset.mime);
      }
      throw new AppError('NOT_FOUND');
      }
    } catch (error) {
      // The page or program that asked has gone, which stopped the work: nothing failed and nobody is left to answer.
      if(requestAbandoned(res,error)){diagnosticError={code:'ABORT_ERR'};req.activity?.finish(error);return;}
      diagnosticError=error;
      req.activity?.finish(error);
      const safe = safeError(error);
      const statuses = { WEBSITE_CHANGED:409, TASK_DEPENDENCY_OWNER_LIMIT:422, TASK_DEPENDENCY_DATABASE_LIMIT:422, TASK_PREREQUISITE_ACCESS:403, TASK_PREREQUISITE_CHANGED:409, TASK_PREREQUISITE_UNSUPPORTED:422, RECORD_COMMAND_LIMIT:413, DRAFT_SIZE_LIMIT:413, STARTER_CHANGED:409, STARTER_ARCHIVED:409, RECORD_SELECTION_LIMIT:413, RECORD_SIZE_LIMIT:413, WORKSPACE_METADATA_LIMIT:413, WORKSPACE_READ_LIMIT:413, SERVER_CLOSING:503, DATABASE_BUSY:503, DATABASE_UNAVAILABLE:503, STORAGE_INTERRUPTED:503, WEBSITE_SOURCES_UPDATING:409, WEBSITE_BUSY:409, WEBSITE_PLACEMENT_MISSING:409, WEBSITE_SCRIPTS_IN_USE:409, WEBSITE_SCRIPTS_MODULE_OFF:409, WEBSITE_SCRIPTS_OFF:409, WEBSITE_MEDIA_TYPE:422, WEBSITE_DOWNLOAD_ACTIVE:422, WEBSITE_MEDIA_EXISTS:409, WEBSITE_MEDIA_NAME:422, RECORD_VIEW_CHANGED:409, RECORD_VIEW_NAME:409, RECORD_VIEW_FORMAT:500, MODULE_CHANGED:409, MODULE_REPLAY:409, MODULE_ITEM_IN_USE:409, MODULE_ITEM_HISTORY:409, INVENTORY_MOVE_RESERVED:409, INVENTORY_MOVE_IN_USE:409, INVENTORY_MOVE_PURCHASE_ITEMS:409, INVENTORY_MOVE_CHANGED:409, BOOKING_CONFLICT:409, STOCK_UNAVAILABLE:409, RESOURCE_QUALITY_BLOCK:409, DRAFT_CHANGED:409, RECORD_CHANGED:409, DASHBOARD_CHANGED:409, FOLDER_PICKER_BUSY:409, PREFERENCES_CHANGED:409, ACCESS_LOCKED:401, ACCESS_DENIED:401, ACCESS_WAIT:429, WORKSPACE_CHANGED:409, AUTH: 401, AGENT_KEY_INVALID: 401, AGENT_KEY_SCOPE: 403, VIEW_BUSY: 409, ORIGIN: 403, CONFLICT: 409, EXISTS: 409, STALE: 409, LOCKED: 423, MISSING: 404, NOT_FOUND: 404, LIMIT: 413, IO: 500 };
      if (!res.headersSent){
       // A request refused for its size is read to its end (discarded, within a byte and time
       // cap) so the client receives this answer instead of a broken connection. Any other
       // unfinished request, such as a slow one, is not waited for.
       if(!req.complete){
        res.setHeader('Connection','close');
        if(statuses[safe.code]!==413)req.pause();
        else await new Promise(resolve=>{let drained=0;const stop=()=>{req.destroy();resolve();},timer=setTimeout(stop,REFUSED_BODY_DRAIN_MS);req.on('data',chunk=>{drained+=chunk.length;if(drained>REFUSED_BODY_DRAIN)stop();});for(const name of ['end','error','close'])req.once(name,()=>{clearTimeout(timer);resolve();});req.resume();});
       }
       // Passing conditions say when to try again: a full queue clears at once, a database or drive
       // that stopped answering (a network share reconnecting) needs a few seconds.
       const retryAfter=RETRY_AFTER_SECONDS[safe.code];if(retryAfter)res.setHeader('Retry-After',String(retryAfter));
       json(safe,safe.code==='WORKLOAD_BUSY'?503:safe.code==='REQUEST_TIMEOUT'?408:identityRecoveryStatus[safe.code] ?? organizationErrorStatus[safe.code] ?? statuses[safe.code] ?? 422);
      }else res.destroy();
    } finally {
      if(req.url?.startsWith('/api/'))diagnostic('request',{method:req.method,route:diagnosticRoute(req.url),durationMs:performance.now()-diagnosticStart,error:diagnosticError,status:res.statusCode,pendingRequests:pending.size,activeWrites});
      releaseRead?.();req.activity?.finish();req.admission?.release();releaseAdmissionClose();if(ownsGithubMutation)githubMutation=false;if(countedWrite)activeWrites--;pending.delete(request);if(!pending.size)for(const resolve of drained.splice(0))resolve();
    }
  }))));
  const connections=httpDrain(server);
  server.maxConnections=128;server.maxRequestsPerSocket=256;
  server.requestTimeout = 0; server.headersTimeout = 10000; idleSocketTimeout(server,60000);
  collaborationSession=await identitySession(deviceStore);
  try{await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });}
  catch(error){await collaborationSession.close();throw error;}
  origin = `http://127.0.0.1:${server.address().port}`;
  // Agents find this run's address here; a failure never stops the app.
  await agentKeys?.publishEndpoint(origin,AGENT_API_VERSION).catch(()=>{});
  diagnostics.record('service-ready');
  const expiry=setInterval(()=>{
   const memory=process.memoryUsage(),cpu=process.cpuUsage(),capacity=Object.values(requestAdmission.stats()),total=key=>capacity.reduce((sum,lane)=>sum+lane[key],0);diagnostics.record('resource',{rssBytes:memory.rss,heapBytes:memory.heapUsed,externalBytes:memory.external,cpuUserUs:cpu.user,cpuSystemUs:cpu.system,pendingRequests:pending.size,activeWrites,activeRequests:total('active'),queuedRequests:total('queued'),requestBytes:total('retainedBytes'),queuedWriters:writerCapacity().queued});
   context.projects?.expire();
   for(const id of sessions.keys())liveSession(id);
   if(shuttingDown||loginBusy||pending.size||activeWrites||importing||publishing||changing||![context.vault.key,context.calendarSources.connections.size,context.calendarSources.cache.size].some(Boolean)||[...sessions.values()].some(s=>s.access&&s.expires>Date.now()))return;
   loginBusy=true;const expiring=context;
   void stopJobs(expiring).then(async()=>{if(expiring.root)await databaseProvider()?.closeWorkspace(expiring.root);await expiring.calendarSources.clear();await clearVault(expiring.vault);if(expiring.publisher)expiring.publisher.token=null;}).catch(()=>{/* Retry on the next expiry tick; never abandon an active worker's key. */}).finally(()=>{loginBusy=false;});
  },30000);expiry.unref();
  const shutdownStatus=()=>{
   const operations=activities.list(context.id);
   const running=operations.filter(item=>item.kind!=='website-preparation'&&['running','queued'].includes(item.state));
   // The desktop window names this work when it asks whether to close: only each operation's route and stage, never its content.
   return {busy:!!(activeWrites||changing||importing||publishing||loginBusy||context.dashboardTask||context.jobs?.worker.active||running.length),failure:activities.failureSequence,
    work:running.slice(0,8).map(item=>({kind:item.kind,stage:typeof item.progress?.stage==='string'?item.progress.stage:null}))};
  };
  return {server,origin,get launchToken(){return launches.issue();},get url(){return origin+'/#'+launches.issue();},shutdownStatus,close:()=>closePromise??=(async()=>{
   shuttingDown=true;const withdrawn=agentKeys?.withdrawEndpoint(origin).catch(()=>{});launches.clear();downloads.clear();requestAdmission.close();clearInterval(expiry);cancelFolderRequests();for(const request of pending)request.abortPreview?.();const stoppedJobs=stopJobs(context);
   const disconnected=connections.close();
   const timeout=setTimeout(()=>server.closeAllConnections(),60000);timeout.unref();
   try{await Promise.all([stoppedJobs,withdrawn,...dashboardTasks,disconnected,pending.size?new Promise(resolve=>drained.push(resolve)):Promise.resolve()]);}
    finally{clearTimeout(timeout);await savedDeletion.close();if(context.root)await databaseProvider()?.closeWorkspace(context.root);await context.calendarSources.clear();await clearVault(context.vault);sessions.clear();if(context.publisher)context.publisher.token=null;await collaborationSession.close();stopObservingProblems?.();if(!providedProblemReports)await problemReports.close();diagnostics.record('service-stop');if(!providedDiagnostics)await diagnostics.close();}
  })()};
}


function sendBytes(req, res, content, type) {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
  res.setHeader('Content-Type', type); res.setHeader('Accept-Ranges', 'bytes');
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    let start = match?.[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match?.[2]));
    let end = match?.[1] && match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;
    if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= bytes.length) {
      res.writeHead(416, { 'Content-Range': `bytes */${bytes.length}` }); res.end(); return;
    }
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, 'Content-Length': end - start + 1 }); res.end(bytes.subarray(start, end + 1)); return;
  }
  res.writeHead(200, { 'Content-Length': bytes.length }); res.end(bytes);
}
