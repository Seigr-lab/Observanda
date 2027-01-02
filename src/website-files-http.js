import {AppError} from './errors.js';
import {randomUUID} from 'node:crypto';
import {WebsiteFileStore} from './website-file-store.js';
import {STARTER_IDS,starterPreview,starterText} from './website-starters.js';
import {saveWebsiteRecovery,inspectWebsiteRecovery,listWebsiteRecovery,readWebsiteRecovery,discardWebsiteRecovery,websiteRecoveryResource,websiteRecoveryInput,registerRecoveryWrite,finishRecoveryInputs} from './website-recovery.js';
import {writeRecordingDraft} from './website-recovery-input.js';
import {WebsiteFilesCandidate} from './website-files-candidate.js';
import {Publisher} from './publishing.js';
import {websitePublicationMetadata} from './website-publication-metadata.js';
import {rememberPublishTarget,websitePublishTarget} from './website-publish-target.js';
import {savedAppearance} from './website-saved-appearance.js';
import {websiteThemes} from './website-scoped-themes.js';
import {websiteStyleBook} from './website-style-book.js';
import {websiteBreakpoints} from './website-breakpoints.js';
import {websitePageDesigns} from './website-page-designs.js';
import {pageInclusion} from './website-page-inclusion.js';
import {archivedWebsitePages,websitePageLifecycle} from './website-page-lifecycle.js';
import {websiteSiteLifecycle} from './website-site-lifecycle.js';
import {publishWebsiteTransfer,remoteTransferStatus,settleWebsiteTransfer} from './website-remote-transfer.js';
import {operationResponse} from './operation-response.js';
import {operationStage,operationAdvance,operationTotal,operationWork} from './operation-progress.js';
import {savedWebsiteSearches} from './website-saved-searches.js';
import {LocalExport} from './local-export.js';
import {LocalExportManifest} from './local-export-manifest.js';
import {serveContent,contentHash,contentSize} from './file-content.js';
import {sandboxPreviewStore as sandbox,sandboxPreviewPath} from './website-sandbox-previews.js';
import {publicationExportHttp} from './publication-export-http.js';
import {researchId} from './web/research-reference.js';
import {jobSummary} from './jobs.js';
import {fileSiteRepositorySetup,fileSiteJobQueue} from './website-files-repository.js';
import {componentOperation} from './website-component-storage.js';
import {regionOperation} from './website-region-storage.js';
import {validateWebsiteLibraryRows,websiteLibraryFacets} from './website-file-library.js';
import {websiteSourceUsage,websitesUsingSource,changeWebsitePlacement,placementPresentationOptions,setPlacementPresentation,previewPlacementPresentation} from './website-file-placements.js';
import {listGalleryItems,openGalleryImage,readSourceGallery,saveSourceGallery,saveSourceGalleryLook} from './website-source-gallery.js';
import {websitePictureUpload} from './website-picture-upload.js';
import {importStaticWebsite,readWebsiteFolder,readWebsiteImportUpload,readWebsiteZip} from './website-import.js';
import {listWebsiteDownloads,readDownloadUpload,removeWebsiteDownload,saveWebsiteDownload} from './website-downloads.js';
import {readRecordingUpload,saveRecordingUpload,websiteRecordingLibrary} from './website-recordings.js';
import {onResponseClose} from './response-close.js';
import {websiteVersions} from './website-versions.js';
import {restoreWebsitePageVersion} from './website-version-restore.js';
import {websiteVersionDesign} from './website-version-design.js';
import {websiteEdition,isWithdrawalRelease} from './website-withdrawal-edition.js';
import {websitePagePublication} from './website-page-publication.js';
import {placedReleaseRecords,websiteReleasePending} from './website-release-records.js';
import {recordRelease} from './website-release-ledger.js';
import {websiteReleaseOverview} from './website-release-overview.js';
import {websiteDiscovery} from './website-discovery-settings.js';
import {websiteReview,assertPublicationApproval} from './website-review.js';
import {readVersionIndex} from './website-version-retention.js';
import {exportWebsiteDesign} from './website-design-package.js';
import {applyWebsiteDesign,reviewWebsiteDesign} from './website-design-import.js';
import {designArchiveLimits,designPackageExtension,designPackageType} from './website-design-archive.js';
import {zipStream} from './zip-stream.js';
import {withOperationProgress} from './operation-progress.js';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {githubOwners,githubRepositories,checkGithubDestination} from './github/destination-check.js';
import {readWebsiteScripts,saveWebsiteScripts,addWebsiteScript,removeWebsiteScript,websiteScriptsInUse} from './website-scripts.js';
import {readWebsiteCloudflare,saveWebsiteCloudflare,checkWebsiteCloudflare,websiteCloudflareVisitors,websiteCloudflareDns,applyWebsiteCloudflareDns,websiteCloudflareRewrites,websiteCloudflareChanged,cloudflareVisitorsOverview} from './cloudflare/website-cloudflare.js';
import {publishedFiles,changedPaths,purgeAfterPublication} from './cloudflare/publication-purge.js';
import {cloudflareSettings} from './website-options.js';

const prefix='/api/website-files/';
// Component operations that change pages.
const componentWrites=new Set(['create','insert','wrap','update','detach','remove','customize']);
const writes=new Set(['create','logos/save','listing-summary/save','cookies/write','cookies/save','cookies/live','scripts/save','page-security/save','scripts/add-file','scripts/remove-file','cloudflare/save','cloudflare/dns-apply','import/folder','downloads/remove','media-files/remove','media-files/rename','addresses/remove-forward','save','insert-source','insert-sources','feed/save','feed/remove','gallery/source-save','gallery/source-look','library/saved-searches/save','library/saved-searches/remove','destination/save','plan','publish','publish/settle','publish/verify','folder/plan','folder/apply','folder/discard','page/plan','page/publish']);
const revision=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const sshReviewKey='.observanda/website-ssh-review.json';
// Hosts reached over SSH, SFTP or FTP are reviewed by the files they will receive.
const hostKinds=['ssh','sftp','ftp'];
// A design upload is length-prefixed JSON followed by the package bytes.
async function designUpload(req,signal){
 const parts=[];let size=0;
 for await(const chunk of req){signal?.throwIfAborted();size+=chunk.length;if(size>designArchiveLimits.archive+64*1024)throw new AppError('LIMIT');parts.push(chunk);}
 const bytes=Buffer.concat(parts,size);if(bytes.length<4)throw new AppError('INVALID');
 const length=bytes.readUInt32BE(0);if(!length||length>64*1024||4+length>bytes.length)throw new AppError('INVALID');
 let data;try{data=JSON.parse(bytes.subarray(4,4+length).toString('utf8'));}catch{throw new AppError('INVALID');}
 if(!data||typeof data!=='object'||Array.isArray(data)||!researchId(data.siteId))throw new AppError('INVALID');
 return {data,bytes:bytes.subarray(4+length)};
}
const designFileName=name=>(name.normalize('NFKD').replace(/[^\w .-]+/g,'').replace(/\s+/g,' ').trim().slice(0,80)||'website')+designPackageExtension;
async function sshReview(metadata,id,revision,etag){
 const value=JSON.parse(await metadata.readMetadata(sshReviewKey,8192));
 if(!value||value.id!==id||value.revision!==revision||value.configEtag!==etag)throw new AppError('PUBLISH_STALE');
 return value;
}
// Only files belonging to this saved revision can be embedded. The same
// loopback origin also serves protected research routes.
// Preview and edition files share the app's own address. Their pages never
// run scripts, so a request to load one of their files as a script or worker
// can only come from somewhere else and is refused.
const scriptDestinations=new Set(['script','worker','sharedworker','serviceworker','audioworklet','paintworklet']);
const previewPolicy=directory=>"default-src 'none'; style-src "+directory+" 'unsafe-inline'; img-src "+directory+" data:; media-src "+directory+"; font-src "+directory+"; script-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

// Runs after ordinary workspace authentication, before any research routing.
// Websites open and are edited while the database is away. The Settings choice is kept there, so
// until it can be read the Scripts panel is not offered; what needs the choice still asks for it.
const scriptsOffered=store=>store.authorScriptsAllowed().catch(error=>{if(error.code==='DATABASE_UNAVAILABLE')return false;throw error;});
// scriptsModule: whether the Website scripts module is on in Settings (an async function).
export async function websiteFilesHttp(req,res,{url,workspace,contextId,title,actor,body,json,check,publisherOptions={},blockedValues=[],onWrite=()=>{},preparation,preparationControl,githubAccount,folderPicker,repositoryJobs=null,withPublication=work=>work(),scriptsModule=async()=>false}={}){
 if(!url.pathname.startsWith(prefix))return false;
 if(!workspace)throw new AppError('MISSING');
 await check();
 const store=new WebsiteFileStore(workspace,{actor,scriptsModule}),operation=url.pathname.slice(prefix.length);
 // This installation's Cloudflare connection (src/cloudflare/connection.js), when there is one.
 const cloudflare=publisherOptions.cloudflare??null;
 const controller=new AbortController(),abort=()=>{if(!res.writableEnded)controller.abort();},releaseClose=onResponseClose(res,abort);
 const signal=controller.signal;
 // Long website work is recorded in Activity whoever started it: a plain answer (an agent's call) is
 // recorded too, not only a streamed one, so Activity and the close question can always name it.
 const observed=task=>req.headers?.accept==='application/x-ndjson'||req.operationActivity?operationResponse(req,res,task,json):task().then(json);
 // Each listed website says whether its saved draft has changes not yet published. A site whose
 // publication state cannot be read is listed without it.
 const publicationStates=items=>Promise.all(items.map(async site=>({...site,publication:await websiteReleasePending(store,site.id,store.publicationWorkspace(site.id),{signal}).catch(()=>null)})));
 const publisher=async siteId=>{
  const metadata=websitePublicationMetadata(await store.publicationWorkspace(siteId));
  return new Publisher(workspace.root,{...publisherOptions,workspace:metadata,authorizeCandidate:async candidate=>{
   if(!(candidate instanceof WebsiteFilesCandidate)||candidate.store!==store||candidate.siteId!==siteId)throw new AppError('STALE');
   // An upload candidate was the saved revision when the publication started (WebsiteFilesCandidate).
   await check();if(!candidate.upload)await store.checkRevision(siteId,candidate.revision);
  }},workspace.vault);
 };
 // The history version that holds this saved revision, recorded with each
 // completed delivery so the edition can later be reopened from history.
 const savedVersion=(siteId,expectedRevision)=>store.scope(async()=>(await readVersionIndex(store,await store.current(siteId,expectedRevision))).entries[0]?.id??null,{signal});
 // Placed records are known only while the delivered revision is still the saved one, so a
 // publication reads them as it starts.
 const releaseRecords=(siteId,revision)=>placedReleaseRecords(store,siteId,revision,{signal}).catch(error=>{if(['CONFLICT','WEBSITE_SOURCES_UPDATING'].includes(error.code))return null;throw error;});
 // Clearing Cloudflare's cache of what a publication changed, for a website whose Cloudflare settings
 // ask for it (src/cloudflare/publication-purge.js). Its outcome is a line of its own: it never fails
 // the publication. The changed public addresses are also remembered for agents.
 const cloudflareSiteSettings=siteId=>store.scope(async()=>cloudflareSettings(await store.current(siteId,undefined,{updating:true})),{signal}).catch(()=>null);
 const cloudflarePurge=async(target,siteId,settings,paths,scope,versions)=>{
  const saved=await target.read().catch(()=>null),base=saved?.configured?target.liveBase(saved.config):'';
  return purgeAfterPublication({connection:cloudflare,settings,base,paths,versions,siteId,scope,signal:req.agentCommand?undefined:signal});
 };
 const recordRemoteRelease=async(target,transfer,version,expectedRevision,siteId,placed)=>{
  if(!transfer?.receipt||!['completed','settled'].includes(transfer.state))return;
  const saved=await target.read();if(!saved.destinationKey)return;
  const withdrawal=isWithdrawalRelease(transfer.releaseId),current=transfer.revision===expectedRevision,page=transfer.scope==='page'&&typeof transfer.page==='string';
  // One page published on its own is recorded as a page update, without the records of a whole release.
  const records=!withdrawal&&!page&&current?(placed!==undefined?placed:await releaseRecords(siteId,transfer.revision)):null;
  await recordRelease(target.workspace,{releaseId:transfer.releaseId,revision:transfer.revision,version:current?version:null,edition:withdrawal?'withdrawal':'website',...(page?{scope:'page',page:transfer.page}:{}),destination:{kind:saved.config.kind,key:saved.destinationKey},completedAt:transfer.receipt.at??transfer.updatedAt},{records});
 };
 try{
  if(req.method==='GET'&&operation.startsWith('gallery/image/')){
   const match=/^gallery\/image\/([a-f0-9]{64})\/([a-f0-9]{64})\/((?:media|figure)(?:%3A|:)[a-f0-9-]{36})$/i.exec(operation);
   if(!match)throw new AppError('INVALID');
   const file=await openGalleryImage(store,match[1],match[2],decodeURIComponent(match[3]),signal,url.searchParams.get('display')==='thumbnail');
   await check();res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'; style-src 'unsafe-inline'");
   await serveContent(req,res,file.content,file.contentType,{signal});return true;
  }
  if(req.method==='GET'&&(operation.startsWith('preview/')||operation.startsWith('edition/'))){
   const editor=operation.startsWith('preview/');
   const match=/^(?:preview|edition)\/([^/]+)\/([a-f0-9]{64})\/(.+)$/.exec(operation);
   if(!match||!researchId(match[1])||scriptDestinations.has(req.headers['sec-fetch-dest']))throw new AppError('INVALID');
   const policy=previewPolicy(url.origin+prefix+(editor?'preview/':'edition/')+match[1]+'/'+match[2]+'/');
   if(editor&&url.searchParams.get('canvas')==='1'){
    await store.canvasDocument(match[1],decodeURIComponent(match[3]),match[2],{signal});
    res.setHeader('Content-Security-Policy',policy);res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html><head></head><body></body></html>');return true;
   }
   const privateResource=editor&&/^_recovery\/([a-f0-9-]{36})\/([a-f0-9]{64})\/((?:pictures\/[a-f0-9-]{36}\.(?:png|svg)|recordings\/[a-f0-9-]{36}\.(?:mp4|wav|vtt)))$/.exec(match[3]);
   const file=privateResource?await websiteRecoveryResource(store,match[1],{path:url.searchParams.get('page'),id:privateResource[1],revision:privateResource[2],name:privateResource[3],assetStamp:match[2],signal}):await store.file(match[1],decodeURIComponent(match[3]),{revision:match[2],signal,editor});
   if(privateResource)res.setHeader('Cache-Control','no-store');
   await check();res.setHeader('Content-Security-Policy',policy);
   await serveContent(req,res,file.content??file.bytes,file.contentType,{signal});return true;
  }
  if(req.method==='GET'&&operation==='export'){
   const siteId=url.searchParams.get('siteId'),expectedRevision=url.searchParams.get('revision');
   if(!researchId(siteId)||!revision(expectedRevision))throw new AppError('INVALID');
   // An export sends the saved release it started with, read by checksum, so websites stay editable while it downloads.
   await store.protectUpload(new Map(),protect=>publicationExportHttp(req,res,async options=>{
    await check();await store.checkRevision(siteId,expectedRevision);
    const candidate=await WebsiteFilesCandidate.open(store,siteId,expectedRevision,{blockedValues,upload:true});protect(candidate.files);await candidate.verify(options);return candidate.files;
   }));return true;
  }
  if(req.method==='GET'&&operation==='designs/export'){
   const siteId=url.searchParams.get('siteId'),expectedRevision=url.searchParams.get('revision');
   if(!researchId(siteId)||!revision(expectedRevision))throw new AppError('INVALID');
   const labels={heading:url.searchParams.get('heading'),text:url.searchParams.get('text'),image:url.searchParams.get('image')};
   const activity=req.operationActivity?.(),socket=req.socket,timeout=socket.timeout;res.setTimeout(0);
   try{
    const result=await withOperationProgress(value=>activity?.progress(value),()=>operationStage('designPackageExport',{unit:'files'},()=>exportWebsiteDesign(store,siteId,{expectedRevision,includeDrafts:url.searchParams.get('drafts')==='1',labels,blockedValues,signal})));
    await check();
    res.writeHead(200,{'Content-Type':designPackageType,'Content-Disposition':'attachment; filename="'+designFileName(result.name)+'"','Cache-Control':'no-store'});
    await pipeline(Readable.from(zipStream(result.members)),res,{signal});activity?.finish();
   }catch(error){activity?.finish(signal.aborted?new AppError('WRITE_CANCELLED'):error);throw error;}
   finally{if(!socket.destroyed)socket.setTimeout(timeout??60000);}
   return true;
  }
  if(!['GET','POST'].includes(req.method))throw new AppError('NOT_FOUND');
  if(operation==='import/zip'&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   onWrite();await check();const upload=await readWebsiteImportUpload(req,{signal});
   json(await importStaticWebsite(store,{name:upload.name,source:'zip',read:async()=>readWebsiteZip(upload.zip),signal}));return true;
  }
  // A picture or file replaced from the media organizer.
  if(operation==='media-files/replace-picture'&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   onWrite();await check();
   const {data,pictures}=await websitePictureUpload(req,signal);
   if(!researchId(data.siteId)||!revision(data.expectedRevision)||typeof data.name!=='string')throw new AppError('INVALID');
   const {replaceWebsitePicture}=await import('./website-media-files.js');
   json(await replaceWebsitePicture(store,data.siteId,{expectedRevision:data.expectedRevision,name:data.name,pictures:data.pictures,receivePictures:pictures,signal}));return true;
  }
  if(operation==='media-files/replace-file'&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   onWrite();await check();
   const {replaceWebsiteFile,readMediaReplacement}=await import('./website-media-files.js');
   const {data,bytes}=await readMediaReplacement(req,signal);
   if(!researchId(data.siteId)||!revision(data.expectedRevision)||typeof data.name!=='string')throw new AppError('INVALID');
   json(await replaceWebsiteFile(store,data.siteId,{expectedRevision:data.expectedRevision,name:data.name,fileName:data.fileName,size:data.size,bytes,signal}));return true;
  }
  if(operation==='downloads/save'&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   onWrite();await check();const {data,bytes}=await readDownloadUpload(req,{signal});
   if(!researchId(data.siteId)||!revision(data.expectedRevision))throw new AppError('INVALID');
   json(await saveWebsiteDownload(store,data.siteId,{...data,bytes,signal}));return true;
  }
  if(operation==='media/save'&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   onWrite();await check();const upload=await readRecordingUpload(req,signal);
   json(await saveRecordingUpload(store,upload,{signal,check,recoverInput:ref=>websiteRecoveryInput(store,upload.data.siteId,{...ref,path:upload.data.path,slot:'upload',signal})}));return true;
  }
  if(req.method==='GET'&&!['session','preparation','list','library','pdf-version'].includes(operation))throw new AppError('NOT_FOUND');
  if((operation==='designs/import/review'||operation==='designs/import/apply')&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   const apply=operation==='designs/import/apply';if(apply){onWrite();await check();}
   const {data,bytes}=await designUpload(req,signal),request={expectedRevision:data.expectedRevision,path:data.path,options:data.options,reviewId:data.reviewId,bytes,blockedValues,signal};
   if(!apply){json(await reviewWebsiteDesign(store,data.siteId,request));return true;}
   await observed(()=>applyWebsiteDesign(store,data.siteId,request));return true;
  }
  if(operation==='recovery/save-inputs'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   await check();json(await writeRecordingDraft(store,req,{save:saveWebsiteRecovery,register:registerRecoveryWrite,finishDraft:finishRecoveryInputs},{signal}));return true;
  }
  if(['save-pictures','components/update-pictures','recovery/save-pictures','logos/save-pictures'].includes(operation)&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream')throw new AppError('INVALID');
   onWrite();await check();
   const {data,pictures}=await websitePictureUpload(req,signal);
   if(!researchId(data.siteId))throw new AppError('INVALID');
   // A website logo chosen from this computer arrives with the choice.
   if(operation==='logos/save-pictures'){json(await store.saveWebsiteLogos(data.siteId,{logos:data.logos,place:data.place,height:data.height??null,path:data.path,expectedRevision:data.expectedRevision,pictures:data.pictures,receivePictures:pictures,signal}));return true;}
   if(operation==='recovery/save-pictures'){json(await saveWebsiteRecovery(store,data.siteId,{...data,uploadedInputs:undefined,receivePictures:pictures,signal}));return true;}
   if(operation==='components/update-pictures'){
    json(await componentOperation(store,'update',data.siteId,{...data,receivePictures:pictures,signal},true));return true;
   }
   json(await store.save(data.siteId,{html:data.html,css:data.css,path:data.path,expectedRevision:data.expectedRevision,historyKey:data.historyKey,recovery:data.recovery,receivePictures:pictures,signal}));return true;
  }
  const data=req.method==='POST'?await body(req,20*1024*1024):{};
  if(!data||typeof data!=='object'||Array.isArray(data))throw new AppError('INVALID');
  if(writes.has(operation)||operation==='menu/save'||operation==='regions/assign'||operation==='regions/adopt'||operation.startsWith('components/')&&componentWrites.has(operation.slice(11))||/^library\/(remove|move|present)-placement$/.test(operation)){onWrite();await check();}
  if(operation==='session'){
   const [result,progress]=await Promise.all([store.list({limit:100}),preparation()]);
   json({workspaceId:workspace.vault?.id,title,contextId,sites:await publicationStates(result.items),next:result.next,preparation:progress,defaultSiteId:progress.defaultSiteId,scriptsModule:await scriptsOffered(store)});return true;
  }
  if(operation==='preparation'){json({preparation:await preparation()});return true;}
  // An export is checked before it is downloaded, so a refused website (a private
  // path, an unpublishable file) is explained instead of ending as a cancelled download.
  if(operation==='export/check'&&req.method==='POST'){
   if(!researchId(data.siteId)||!revision(data.revision)||Object.keys(data).length!==2)throw new AppError('INVALID');
   await check();await store.checkRevision(data.siteId,data.revision);
   await store.protectUpload(new Map(),async protect=>{const candidate=await WebsiteFilesCandidate.open(store,data.siteId,data.revision,{blockedValues,upload:true});protect(candidate.files);await candidate.verify({signal});});
   json({ready:true});return true;
  }
  if((operation==='preparation/cancel'||operation==='preparation/resume')&&req.method==='POST'){if(!preparationControl)throw new AppError('INVALID');json({preparation:await preparationControl[operation.slice(12)]()});return true;}
  if(operation==='list'){const result=await store.list(data);json(data.archived?result:{...result,items:await publicationStates(result.items)});return true;}
  if(operation==='recovery/list'){json(await listWebsiteRecovery(store,{...data,signal}));return true;}
  if(operation==='pdf-version'){json({revision:await store.pdfVersion({signal})});return true;}
  if(operation==='library'){json(await store.library(data));return true;}
  if(operation==='library/search'){json(await store.searchLibrary({...data,signal}));return true;}
  if(operation==='library/facets'){json(await store.scope(scope=>websiteLibraryFacets(store,scope,{...data,signal}),{signal}));return true;}
  // The lists and saved searches a page can show the number of records of.
  if(operation==='record-counts/choices'||operation==='record-counts/count'){
   const {recordCountChoices,recordCountOf}=await import('./website-record-counts.js');
   if(!researchId(data.siteId))throw new AppError('INVALID');
   json(operation==='record-counts/choices'?await recordCountChoices(store,data.siteId,{signal}):await recordCountOf(store,data.siteId,{key:data.key,signal}));return true;
  }
  if(operation==='library/sites'){json(await websitesUsingSource(store,{...data,signal}));return true;}
  if(operation==='library/validate'){json(await store.scope(()=>validateWebsiteLibraryRows(store,{...data,signal}),{signal}));return true;}
  if(operation==='library/preview'){json(await store.previewSource({...data,signal}));return true;}
  if(operation==='library/gallery-items'){json(await listGalleryItems(store,{...data,signal}));return true;}
  if(operation==='import/chooser'||operation==='import/choose'){
   if(Object.keys(data).some(key=>key!=='path')||data.path!==undefined&&typeof data.path!=='string')throw new AppError('INVALID');
   if(operation==='import/chooser'){json(folderPicker?await folderPicker.capabilities():{mode:'server'});return true;}
   if(!folderPicker)throw new AppError('FOLDER_PICKER_UNAVAILABLE');
   const selection=await folderPicker.choose({path:data.path??'',signal});await check();json(selection);return true;
  }
  if(operation==='import/folder'){
   if(Object.keys(data).some(key=>!['name','directory'].includes(key))||typeof data.name!=='string'||typeof data.directory!=='string')throw new AppError('INVALID');
   json(await importStaticWebsite(store,{name:data.name,source:'folder',read:()=>readWebsiteFolder(data.directory,{signal}),signal}));return true;
  }
  // A page that exists only in the browser (a new page's layout) is shown the same way.
  if(operation==='sandbox-preview'){
   if(Object.keys(data).some(key=>key!=='html'))throw new AppError('INVALID');
   json({url:sandboxPreviewPath+sandbox.keep(contextId,data.html)});return true;
  }
  if(operation==='starters/preview'){
   if(Object.keys(data).some(key=>!['starter','name','language'].includes(key))||!STARTER_IDS.includes(data.starter)||typeof data.name!=='string'||data.name.length>160||typeof data.language!=='string'||data.language.length>64)throw new AppError('INVALID');
   const html=starterPreview(data.starter,{name:data.name,language:data.language,text:await starterText(data.language)});
   json({html,url:sandboxPreviewPath+sandbox.keep(contextId,html)});return true;
  }
  // The pages of every website that load their authors' own scripts (before the module is turned off).
  if(operation==='scripts/in-use'){if(Object.keys(data).length)throw new AppError('INVALID');json(await websiteScriptsInUse(store,{signal}));return true;}
  // Visitors of every website counted by Cloudflare Web Analytics, for the Publishing page.
  if(operation==='cloudflare/overview'){if(Object.keys(data).some(key=>key!=='days'))throw new AppError('INVALID');json(await cloudflareVisitorsOverview({store,connection:cloudflare,publisherOf:publisher,days:data.days??7,signal}));return true;}
  if(operation==='create'){json(await store.create({name:data.name,html:data.html,css:data.css,language:data.language,starter:data.starter,signal}));return true;}
  if(operation.startsWith('connection/')&&githubAccount){await githubAccount(operation.slice('connection/'.length),data);return true;}
  const {siteId,expectedRevision,...options}=data;
  if(!researchId(siteId))throw new AppError('INVALID');
  if(operation==='page/archive-list'){json(await archivedWebsitePages(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(['page/review-lifecycle','page/apply-lifecycle','site/review-lifecycle','site/apply-lifecycle'].includes(operation)){
   const write=operation.includes('/apply-');if(write){onWrite();await check();}
   const handler=operation.startsWith('site/')?websiteSiteLifecycle:websitePageLifecycle;
   json(await handler(store,siteId,{...options,expectedRevision,signal},write));return true;
  }
  if(operation.startsWith('versions/')){
   const action=operation.slice('versions/'.length);
   if(['name','release','restore','restore-design'].includes(action)){onWrite();await check();}
   const request={...options,expectedRevision,signal};
   if(action==='review'||action==='restore')json(await restoreWebsitePageVersion(store,siteId,request,action==='restore'));
   else if(action==='review-design'||action==='restore-design')json(await websiteVersionDesign(store,siteId,request,action==='restore-design'));
   else json(await websiteVersions(store,siteId,action,request));
   return true;
  }
  if(operation==='page/create'){
   onWrite();await check();const {path,title,language,inclusion}=options;
   json(await store.createPage(siteId,{expectedRevision,path,title,language,inclusion,signal}));return true;
  }
  if(operation==='page/review-inclusion'||operation==='page/apply-inclusion'){
   const write=operation==='page/apply-inclusion';if(write){onWrite();await check();}
   json(await pageInclusion(store,siteId,{...options,expectedRevision,signal},write));return true;
  }
  if(operation==='page/delivery'){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   const path=options.path;
   const current=await store.scope(async()=>{
    const manifest=await store.current(siteId,expectedRevision),page=manifest.pages.find(p=>p.path===path);
    if(!page)throw new AppError('NOT_FOUND');
    const file=manifest.publicPageFiles?.find(p=>p.file.name===path)?.file??manifest.files.find(f=>f.name===path);
    return {included:!page.draft,sha256:file.sha256};
   },{signal});
   const target=await publisher(siteId),metadata=target.workspace;
   const selected=await websitePublishTarget(metadata,async()=>{const saved=await target.read();return {...saved,transfer:await remoteTransferStatus(target,saved)};});
   let delivery=null;
   if(selected.kind==='folder')delivery=await new LocalExport(metadata).deliveredMember(selected.directory,path);
   if(selected.kind==='remote'){
    const {receipt,transfer}=selected.destination;
    if(transfer?.uncertain)delivery={state:'unconfirmed'};
    else if(receipt?.fileInventory){
     const member=await new LocalExportManifest(metadata).find(receipt.fileInventory,path);
     delivery={state:'confirmed',releaseId:receipt.releaseId,sha256:member?.sha256??null};
    }else if(receipt)delivery={state:'unconfirmed'};
   }
   await store.checkRevision(siteId,expectedRevision);
   let state='unknown';
   if(delivery?.state==='confirmed'){
    if(delivery.sha256&&current.included){
     // Published pages can carry generated discovery declarations, so compare
     // the delivered bytes with the edition that would be published now.
     const candidate=await WebsiteFilesCandidate.open(store,siteId,expectedRevision),published=candidate.files.get(path);
     const matches=!!published&&contentHash(published)===delivery.sha256&&candidate.id===delivery.releaseId;
     state=matches?'delivered':'changed';
    }else if(delivery.sha256)state='withdrawal';
    else state=current.included?'pending':'excluded';
   }
   json({revision:expectedRevision,path,destination:selected.kind,state});return true;
  }
  if(operation==='recovery/page'){json(await inspectWebsiteRecovery(store,siteId,{...options,signal}));return true;}
  if(operation==='recovery/validate'){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   await store.scope(async()=>{const site=await store.current(siteId,expectedRevision);await store.inspectPageSource(site,options.path,options.html,options.css,signal);},{signal});
   json({revision:expectedRevision});return true;
  }
  if(operation==='recovery/read'||operation==='recovery/compare'){json(await readWebsiteRecovery(store,siteId,{...options,compare:operation==='recovery/compare',signal}));return true;}
  if(operation==='recovery/discard'){await check();json(await discardWebsiteRecovery(store,siteId,{...options,signal}));return true;}
  if(operation==='recovery/save'){await check();json(await saveWebsiteRecovery(store,siteId,{...options,receivePictures:undefined,uploadedInputs:undefined,signal}));return true;}
  if(operation==='recovery/track'){
   const ref={...options,slot:'vtt',signal},file=await websiteRecoveryInput(store,siteId,ref),parts=[];
   if(file.size>2*1024*1024)throw new AppError('LIMIT');
   for await(const bytes of file.readStaged({signal}))parts.push(bytes);
   await websiteRecoveryInput(store,siteId,ref);json({text:Buffer.concat(parts,file.size).toString('utf8')});return true;
  }
  if(operation==='page-designs'){
   if(options.action!=='list'){onWrite();await check();}
   json(await websitePageDesigns(store,siteId,{...options,expectedRevision,signal}));return true;
  }
  if(operation==='styles/read'||operation==='styles/change'){
   const action=operation==='styles/read'?'list':options.action;
   if(operation==='styles/change'){if(!action||action==='list')throw new AppError('INVALID');onWrite();await check();}
   json(await websiteStyleBook(store,siteId,{...options,action,expectedRevision,blockedValues,signal}));return true;
  }
  if(operation==='breakpoints/review'||operation==='breakpoints/apply'){
   const apply=operation==='breakpoints/apply';if(apply){onWrite();await check();}
   json(await websiteBreakpoints(store,siteId,{...options,expectedRevision,signal},apply));return true;
  }
  if(operation==='themes/read'||operation==='themes/change'){
   const write=operation==='themes/change';if(write){onWrite();await check();}
   json(await websiteThemes(store,siteId,{...options,expectedRevision,signal},write));return true;
  }
  if(operation==='source/check'){json(await store.checkDraft(siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='source/locate'){json(await store.locateSource(siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='appearance/read'||operation==='appearance/save'){
   const write=operation==='appearance/save';if(write){onWrite();await check();}
   json(await savedAppearance(store,siteId,{...options,expectedRevision,signal},write));return true;
  }
  if(operation==='review/catalogue'){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   const inventory=await store.publicationInventory(siteId,{expectedRevision,signal});await check();
   json({...inventory,files:[...inventory.files,'publication.json']});return true;
  }
  if(operation==='discovery/read'||operation==='discovery/save'){
   const write=operation==='discovery/save';if(write){onWrite();await check();}
   json(await websiteDiscovery(store,siteId,{...options,expectedRevision,signal},write));return true;
  }
  if(operation.startsWith('review/')&&operation!=='review/catalogue'){
   const action=operation.slice(7);
   if(!['read','changes'].includes(action)){onWrite();await check();}
   if(!revision(expectedRevision))throw new AppError('INVALID');
   const metadata=websitePublicationMetadata(await store.publicationWorkspace(siteId)),candidate=await WebsiteFilesCandidate.open(store,siteId,expectedRevision,{blockedValues});
   const result=await websiteReview(metadata,candidate,{...options,operation:action,actor:actor??{kind:'workspace'}});
   await store.checkRevision(siteId,expectedRevision);json(result);return true;
  }
  // Whether the saved draft has changes its last publication does not show, and how many of the
  // lab book records on it changed since then. Read from the release ledger only.
  if(operation==='release/pending'){
   if(Object.keys(data).length!==1)throw new AppError('INVALID');
   json(await websiteReleasePending(store,siteId,store.publicationWorkspace(siteId),{records:true,signal}));return true;
  }
  if(operation==='release/overview'){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   const target=await publisher(siteId),candidate=await WebsiteFilesCandidate.open(store,siteId,expectedRevision,{blockedValues});
   json(await websiteReleaseOverview({store,siteId,expectedRevision,target,candidate,signal}));return true;
  }
  if(operation==='publish-target'){
   await store.siteVersion(siteId,{signal});
   const target=await publisher(siteId);
   json(await websitePublishTarget(target.workspace,async()=>{
    const saved=await target.read();return {...saved,transfer:await remoteTransferStatus(target,saved)};
   }));return true;
  }
  if(['feed/read','feed/save','feed/remove'].includes(operation)){
   const {readWebsiteFeed,saveWebsiteFeed,removeWebsiteFeed}=await import('./website-dynamic-feeds.js');
   const run=operation==='feed/read'?readWebsiteFeed:operation==='feed/save'?saveWebsiteFeed:removeWebsiteFeed;
   const task=()=>run(store,siteId,{...options,expectedRevision,signal});
   if(operation==='feed/save')await observed(task);else json(await task());return true;
  }
  if(operation.startsWith('library/saved-searches/')){json(await savedWebsiteSearches(store,operation.slice('library/saved-searches/'.length),{...options,siteId,signal}));return true;}
  // Old addresses of moved pages, and the page shown for addresses that do not exist.
  if(operation==='addresses/read'){const {websiteAddresses}=await import('./website-page-forwards.js');json(await websiteAddresses(store,siteId,{expectedRevision,signal}));return true;}
  // A record's summary in this website's lists.
  if(operation==='listing-summary/read'||operation==='listing-summary/save'){
   const {readListingSummary,saveListingSummary}=await import('./website-listing-summaries.js');
   json(operation==='listing-summary/read'?await readListingSummary(store,siteId,{sourceId:options.sourceId,signal}):await saveListingSummary(store,siteId,{expectedRevision,path:options.path,sourceId:options.sourceId,summary:options.summary,signal}));return true;
  }
  if(operation==='addresses/parts'){const {websitePageParts}=await import('./website-page-forwards.js');json(await websitePageParts(store,siteId,{expectedRevision,path:options.path,signal}));return true;}
  if(operation==='addresses/add-forward'){const {addForward}=await import('./website-page-forwards.js');json(await addForward(store,siteId,{expectedRevision,from:options.from,path:options.path,fragment:options.fragment,signal}));return true;}
  if(operation==='addresses/remove-forward'){const {removeForward}=await import('./website-page-forwards.js');json(await removeForward(store,siteId,{expectedRevision,from:options.from,signal}));return true;}
  // The website's own pictures, for choosing one already in the site.
  if(operation==='pictures/list'){const {websitePictureLibrary}=await import('./website-picture-library.js');json(await websitePictureLibrary(store,siteId,{expectedRevision,offset:options.offset??0,signal}));return true;}
  // The cookie check: what the website stores on visitors' devices, its notice and how it shows.
  if(operation.startsWith('cookies/')){
   const cookies=await import('./website-cookie-check.js'),{path,notice,footer,ownPage}=options;
   if(operation==='cookies/check'){json(await cookies.websiteCookieCheck(store,siteId,{expectedRevision,notice,signal}));return true;}
   if(operation==='cookies/write'){json(await cookies.writeCookieNotice(store,siteId,{expectedRevision,path,notice,footer,ownPage,signal}));return true;}
   if(operation==='cookies/save'){json(await cookies.saveCookieNotice(store,siteId,{expectedRevision,path,notice,footer,ownPage,signal}));return true;}
   if(operation==='cookies/live'){json(await cookies.checkPublishedCookies(store,siteId,{expectedRevision,path,signal}));return true;}
  }
  // The website's Cloudflare section: its settings, visitors, DNS records and page rewrites.
  if(operation.startsWith('cloudflare/')){
   const ctx={store,siteId,expectedRevision,connection:cloudflare,publisher:()=>publisher(siteId),signal};
   if(operation==='cloudflare/read'){json(await readWebsiteCloudflare(ctx));return true;}
   if(operation==='cloudflare/save'){json(await saveWebsiteCloudflare({...ctx,path:options.path,zone:options.zone,purgeAfterPublish:options.purgeAfterPublish,analyticsSite:options.analyticsSite}));return true;}
   if(operation==='cloudflare/check'){json(await checkWebsiteCloudflare(ctx));return true;}
   if(operation==='cloudflare/visitors'){json(await websiteCloudflareVisitors(ctx,{days:options.days??7}));return true;}
   if(operation==='cloudflare/dns'){json(await websiteCloudflareDns(ctx,{target:options.target}));return true;}
   // A DNS change is the person's own decision, confirmed in the editor's dialog: agents cannot make it.
   if(operation==='cloudflare/dns-apply'){if(req.agentCommand)throw new AppError('AGENT_KEY_SCOPE');json(await applyWebsiteCloudflareDns(ctx,{target:options.target,change:options.change,confirmed:options.confirmed}));return true;}
   if(operation==='cloudflare/rewrites'){json(await websiteCloudflareRewrites(ctx));return true;}
   if(operation==='cloudflare/changed'){json(websiteCloudflareChanged(ctx));return true;}
  }
  // The website's own scripts (the Website scripts module).
  if(operation.startsWith('scripts/')){
   const {path,enabled,origins,name,text}=options;
   if(operation==='scripts/read'){json(await readWebsiteScripts(store,siteId,{expectedRevision,signal}));return true;}
   if(operation==='scripts/save'){json(await saveWebsiteScripts(store,siteId,{expectedRevision,path,enabled,origins,signal}));return true;}
   if(operation==='scripts/add-file'){json(await addWebsiteScript(store,siteId,{expectedRevision,path,name,text,blockedValues,signal}));return true;}
   if(operation==='scripts/remove-file'){json(await removeWebsiteScript(store,siteId,{expectedRevision,path,name,signal}));return true;}
  }
  if(operation==='page-security/save'){
   const {savePageSecurity}=await import('./website-page-security.js');
   json(await savePageSecurity(store,siteId,{expectedRevision,path:options.path,enabled:options.enabled,signal}));return true;
  }
  // What the public pages send to or load from other websites, reviewed before publishing.
  if(operation==='outgoing'){const {websiteOutgoing}=await import('./website-outgoing-review.js');json(await websiteOutgoing(store,siteId,{expectedRevision,signal}));return true;}
  if(operation==='gallery/source-read'){json(await readSourceGallery(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='gallery/source-save'){json(await saveSourceGallery(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='gallery/source-look'){json(await saveSourceGalleryLook(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='folder/chooser'||operation==='folder/choose'){
   if(Object.keys(options).some(key=>key!=='path')||options.path!==undefined&&typeof options.path!=='string')throw new AppError('INVALID');
   if(operation==='folder/chooser'){json(folderPicker?await folderPicker.capabilities():{mode:'server'});return true;}
   if(!folderPicker)throw new AppError('FOLDER_PICKER_UNAVAILABLE');
   const selection=await folderPicker.choose({path:options.path??'',signal});await check();json(selection);return true;
  }
  // The media organizer: the website's pictures, recordings and files with where each is used.
  if(operation==='media-files/list'||operation==='media-files/remove'||operation==='media-files/rename'){
   const {websiteMediaFiles,removeWebsiteMedia,renameWebsiteMedia}=await import('./website-media-files.js');
   if(operation==='media-files/rename'){json(await renameWebsiteMedia(store,siteId,{expectedRevision,name:options.name,to:options.to,signal}));return true;}
   if(operation==='media-files/list'){const {kind,usage,query,offset}=options;json(await websiteMediaFiles(store,siteId,{expectedRevision,kind,usage,query,offset,signal}));return true;}
   json(await removeWebsiteMedia(store,siteId,{expectedRevision,names:options.names,signal}));return true;
  }
  if(operation==='downloads/list'){json(await listWebsiteDownloads(store,siteId,{expectedRevision,signal}));return true;}
  if(operation==='downloads/remove'){if(typeof options.name!=='string')throw new AppError('INVALID');json(await removeWebsiteDownload(store,siteId,{expectedRevision,name:options.name,signal}));return true;}
  if(operation==='library/placements'){json(await websiteSourceUsage(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='library/presentation-options'){json(await placementPresentationOptions(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='library/present-placement'){json(await setPlacementPresentation(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='library/presentation-preview'){json(await previewPlacementPresentation(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='library/move-placement'||operation==='library/remove-placement'){json(await changeWebsitePlacement(store,siteId,operation==='library/move-placement'?'move':'remove',{...options,expectedRevision,signal}));return true;}
  if(operation.startsWith('components/')){
   // A change to a shared part rewrites every page that shows it, which takes long on a large website:
   // it reports its progress, so the connection is kept while the pages are written.
   const op=operation.slice(11),task=()=>componentOperation(store,op,siteId,{...options,expectedRevision,signal},true);
   if(componentWrites.has(op))await observed(()=>operationStage('componentSave',{unit:'files'},task));else json(await task());return true;
  }
  if(operation==='open'){json(await store.open(siteId,{...options,signal}));return true;}
  if(operation==='media/library'){json(await websiteRecordingLibrary(store,siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='regions'){json(await regionOperation(store,'list',siteId,{...options,expectedRevision,signal}));return true;}
  // A save answers with the panel's own data at the new revision, so the panel need not ask again.
  if(operation==='regions/assign'){await observed(()=>operationStage('regionSave',{unit:'files'},async()=>{const saved=await regionOperation(store,'assign',siteId,{...options,expectedRevision,signal});return {...saved,panel:await regionOperation(store,'list',siteId,{path:options.path,expectedRevision:saved.site.revision,signal})};}));return true;}
  // A page's own header or footer used on every page: first what changes, then the change itself.
  if(operation==='regions/adopt-review'){json(await regionOperation(store,'adopt-review',siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='regions/adopt'){await observed(()=>operationStage('regionSave',{unit:'files'},async()=>{const saved=await regionOperation(store,'adopt',siteId,{...options,expectedRevision,signal});return {...saved,panel:await regionOperation(store,'list',siteId,{path:options.path,expectedRevision:saved.site.revision,signal})};}));return true;}
  if(operation==='menu'){json(await store.menu(siteId,{expectedRevision,menuId:options.menuId,signal}));return true;}
  if(operation==='menu/save'){await observed(()=>operationStage('menuSave',{unit:'files'},async()=>{const saved=await store.saveMenu(siteId,{...options,expectedRevision,signal});return {...saved,panel:await store.menu(siteId,{expectedRevision:saved.site.revision,menuId:options.remove?null:options.menuId??null,signal})};}));return true;}
  if(operation==='version'){
   if(options.path!==undefined&&(typeof options.path!=='string'||!options.path.endsWith('.html')||!revision(expectedRevision)))throw new AppError('INVALID');
   json(await store.versionStatus(siteId,{path:options.path,historyKey:options.historyKey,media:options.media,expectedRevision,updating:true,signal}));return true;
  }
  if(operation==='save'){
   if(Object.hasOwn(options,'recordings')||Object.hasOwn(options,'receivePictures'))throw new AppError('INVALID');
   const {path,html,css,title,historyKey,recovery}=options;json(await store.save(siteId,{path,html,css,title,historyKey,recovery,expectedRevision,signal}));return true;
  }
  if(operation==='logos/save'){json(await store.saveWebsiteLogos(siteId,{logos:options.logos,place:options.place,height:options.height??null,path:options.path,expectedRevision,signal}));return true;}
  if(operation==='insert-source'){json(await store.insertSource(siteId,{...options,expectedRevision,signal}));return true;}
  if(operation==='insert-sources'){json(await store.insertSources(siteId,{...options,expectedRevision,signal}));return true;}
  if(operation.startsWith('repository/')){
   // Create this website's GitHub repository, or initialize an empty one, as a
   // durable job that survives restarts and lost provider replies.
   if(!repositoryJobs)throw new AppError('INVALID');
   const step=operation.slice('repository/'.length),setup=fileSiteRepositorySetup({base:workspace,store,siteId,publisher:await publisher(siteId),queue:repositoryJobs.queue()});
   if(step==='review'){json(await setup.review({configEtag:options.configEtag}));return true;}
   if(step==='current'){json({job:jobSummary(await setup.current())});return true;}
   if(step==='initialize'||step==='start'){
    const job=step==='initialize'?await setup.initialize({review:options.review,configEtag:options.configEtag,confirmed:options.confirmed}):await setup.start({config:options.config,etag:options.etag,visibility:options.visibility,confirmed:options.confirmed});
    repositoryJobs.wake();json({job:jobSummary(job)});return true;
   }
   const queue=fileSiteJobQueue(repositoryJobs.queue(),siteId),job=researchId(options.id)?await queue.read(options.id):null;
   if(!job||job.type!=='publication.repository')throw new AppError('NOT_FOUND');await queue.authorize(job);
   if(step==='status'){json({job:jobSummary(job)});return true;}
   if(step==='retry'||step==='cancel'){const next=await queue.control(job.id,step);repositoryJobs[step==='cancel'?'cancel':'wake'](job.id);json({job:jobSummary(next)});return true;}
   throw new AppError('INVALID');
  }
  // What the connected GitHub account can publish to, read live from GitHub:
  // its owners, an owner's repositories, and a check of one repository.
  if(['destination/owners','destination/repositories','destination/check'].includes(operation)){
   const allowed={'destination/owners':[],'destination/repositories':['owner','query'],'destination/check':['owner','repository']}[operation];
   if(expectedRevision!==undefined||Object.keys(options).some(key=>!allowed.includes(key)))throw new AppError('INVALID');
   const target=await publisher(siteId);
   if(operation==='destination/owners'){json(await githubOwners(target));return true;}
   if(operation==='destination/repositories'){json(await githubRepositories(target,{owner:options.owner,query:options.query??''}));return true;}
   json(await checkGithubDestination(target,{owner:options.owner??'',repository:options.repository??''}));return true;
  }
  // Reading the destination is how a running publication is followed, so it never waits for
  // the website writer the publication holds.
  if(operation==='destination'){
   await store.siteVersion(siteId,{signal});
   const target=await publisher(siteId),saved=await target.read();
   json({...saved,transfer:await remoteTransferStatus(target,saved)});return true;
  }
  if(operation==='destination/save'){
   await store.siteVersion(siteId,{signal});const target=await publisher(siteId);
   json(await target.workspace.withLock(async()=>{
    const previous=await target.read(),transfer=await remoteTransferStatus(target,previous);
    if(transfer?.uncertain)throw new AppError('PUBLISH_PENDING');
    const saved=await target.save(options.config,options.etag);
    await rememberPublishTarget(target.workspace,'remote');return saved;
   }));return true;
  }
  if(operation==='plan/page'){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   json(await store.withSite(siteId,expectedRevision,async()=>{
    const target=await publisher(siteId);
    if(options.kind==='included'){
     const saved=await target.read();
     if(!hostKinds.includes(saved.config.kind)||saved.etag!==options.configEtag)throw new AppError('PUBLISH_STALE');
     const review=await sshReview(target.workspace,options.id,expectedRevision,saved.etag);
     const offset=options.offset,rows=await new LocalExportManifest(target.workspace).page(review.inventory,{offset,limit:32});
     return {items:rows.map(row=>row.path),offset,next:offset+rows.length<review.files?offset+rows.length:null};
    }
    const candidate=await websiteEdition(store,siteId,expectedRevision,options.edition);return target.destinationPlanPage(options,candidate.id);
   }));return true;
  }
  if(operation.startsWith('folder/')){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   // Folder publishing holds only this website's publication writer: the reviewed release is read by
   // checksum and its stored files are kept until the request ends, so websites stay editable meanwhile.
   return store.protectUpload(new Map(),async protect=>{
   const metadata=websitePublicationMetadata(await store.publicationWorkspace(siteId));
   const editions=new Map(),edition=name=>{if(!editions.has(name))editions.set(name,websiteEdition(store,siteId,expectedRevision,name,{blockedValues,upload:true}));return editions.get(name);};
   // A plan records only the reviewed release. Resolve the withdrawal notice
   // first: it needs no export and is never mistaken for saved website bytes.
   const reviewedEdition=async reviewId=>{
    const withdrawal=await edition('withdrawal');if(withdrawal.reviewId===reviewId)return withdrawal;
    const website=await edition('website');if(website.reviewId===reviewId)return website;
    throw new AppError('STALE');
   };
   const version=operation==='folder/apply'?await savedVersion(siteId,expectedRevision):null;
   // The lab book records placed in this saved revision, read before the website can change.
   const placed=operation==='folder/apply'?await releaseRecords(siteId,expectedRevision):undefined;
   // Writing a folder keeps the saved release's files from the start, before its plan is opened.
   if(operation==='folder/apply')protect((await edition('website')).files);
   const local=new LocalExport(metadata,{fileOwner:{locked:(_directory,task)=>store.scope(async()=>{await store.checkRevision(siteId,expectedRevision);return task();},{publication:siteId,signal}),
    completed:async plan=>{
     await rememberPublishTarget(metadata,'folder',plan.directory,plan.completedAt);
     const withdrawal=isWithdrawalRelease(plan.releaseId),records=withdrawal?null:placed!==undefined?placed:await releaseRecords(siteId,expectedRevision);
     await recordRelease(metadata,{releaseId:plan.releaseId,revision:expectedRevision,version,edition:withdrawal?'withdrawal':'website',destination:{kind:'folder',directory:plan.directory},completedAt:plan.completedAt},{records});
    },candidate:async(reviewId,{fresh=false}={})=>{
    const value=await reviewedEdition(reviewId);
    if(fresh)await assertPublicationApproval(metadata,value);
    protect(value.files);
    await operationStage('folderVerify',{unit:'files',total:value.files.size},()=>value.verify({signal,onFile:()=>operationAdvance()}));return value;
   }}});
   if(operation==='folder/plan')await observed(()=>operationStage('folderCompare',{unit:'files'},async()=>{
    const value=await edition(options.edition??'website');return {...await local.plan({reviewId:value.reviewId,directory:options.directory}),currentReviewId:value.reviewId,edition:value.edition};
   }));
   else if(operation==='folder/page')json(await local.page({id:options.id,offset:options.offset}));
   else if(operation==='folder/discard')json(await local.discard({id:options.id}));
   else if(operation==='folder/apply')await observed(()=>operationStage('folderWrite',{unit:'files'},()=>local.apply({id:options.id,reviewed:options.reviewed})));
   else throw new AppError('NOT_FOUND');return true;
   });
  }
  if(operation==='publish/settle'){
   if(!revision(expectedRevision)||!researchId(options.id))throw new AppError('INVALID');
   const target=await publisher(siteId),version=await savedVersion(siteId,expectedRevision);
   // Settling holds only this website's publication writer, so websites stay editable meanwhile.
   await observed(()=>operationStage('remoteSettleProgress',{},()=>withPublication(async()=>{
    await store.checkRevision(siteId,expectedRevision);
    const transfer=await settleWebsiteTransfer(target,{...options,signal});await recordRemoteRelease(target,transfer,version,expectedRevision,siteId);return transfer;
   })));return true;
  }
  if(operation==='publish/verify'){
   if(!revision(expectedRevision)||typeof options.configEtag!=='string'||typeof options.commit!=='string')throw new AppError('INVALID');
   await store.checkRevision(siteId,expectedRevision);const target=await publisher(siteId);
   await observed(()=>operationStage('remoteLiveCheck',{unit:'files'},()=>{
    let completed=0,bytes=0,total;return target.verifyLive({configEtag:options.configEtag,commit:options.commit,signal,beforeCommit:()=>store.checkRevision(siteId,expectedRevision),
     progress:value=>{operationAdvance(value.done-completed);completed=value.done;operationWork({bytes:value.bytes-bytes});bytes=value.bytes;if(total===undefined){total=value.total;operationTotal(total);}}});
   }));return true;
  }
  // One saved page published on its own, without waiting for the whole website (website-page-publication.js).
  // plan says what would go; publish sends it, at once when nothing needs a choice.
  if(operation==='page/plan'||operation==='page/publish'){
   const allowed=operation==='page/plan'?['path']:['path','planId','includeShared'];
   if(!revision(expectedRevision)||Object.keys(options).some(key=>!allowed.includes(key)))throw new AppError('INVALID');
   const target=await publisher(siteId),version=operation==='page/publish'?await savedVersion(siteId,expectedRevision):null;
   const pages=websitePagePublication({store,siteId,revision:expectedRevision,path:options.path,target,blockedValues,signal,check,withPublication,version,ownerId:workspace.vault?.id,
    // A page publication an agent started goes on when the agent stops waiting, as a full one does.
    uploadSignal:req.agentCommand?undefined:signal,
    recordRemote:transfer=>recordRemoteRelease(target,transfer,version,expectedRevision,siteId,null),
    // The page's sent files are cleared from Cloudflare's cache before its live check.
    ...(cloudflare?{afterSend:async(paths,versions)=>{const settings=await cloudflareSiteSettings(siteId);return settings?cloudflarePurge(target,siteId,settings,paths,'page',versions):null;}}:{})});
   await observed(()=>operationStage(operation==='page/plan'?'pagePublishPlan':'pagePublishSend',{},()=>operation==='page/plan'?pages.plan():pages.publish({planId:options.planId??null,includeShared:options.includeShared??false})));
   return true;
  }
  if(operation==='plan'||operation==='publish'){
   if(!revision(expectedRevision))throw new AppError('INVALID');
   if(operation==='publish'&&(options.destinationReviewed!==true||!researchId(options.destinationReview)))throw new AppError('PUBLISH_STALE');
   const target=await publisher(siteId),version=operation==='publish'?await savedVersion(siteId,expectedRevision):null;
   await observed(()=>operationStage(operation==='plan'?'remoteReview':'remotePublish',{},async()=>{
    // Resuming a transfer continues the edition it started with.
    let edition=options.edition,prior=null;
    if(operation==='publish'){prior=await remoteTransferStatus(target,await target.read());if(edition===undefined&&prior?.id===options.destinationReview&&isWithdrawalRelease(prior.releaseId))edition='withdrawal';}
    const candidate=await websiteEdition(store,siteId,expectedRevision,edition,{blockedValues,upload:operation==='publish'});await check();
    if(operation==='publish'&&prior?.id!==options.destinationReview)await assertPublicationApproval(target.workspace,candidate);
    const saved=await target.read();if(!saved.configured||saved.etag!==options.configEtag)throw new AppError('PUBLISH_STALE');
    if(operation==='plan'&&hostKinds.includes(saved.config.kind)){
     await operationStage('remoteCheckFiles',{unit:'files',total:candidate.files.size},()=>candidate.verify({signal,onFile:bytes=>{operationAdvance();operationWork({bytes});}}));
     const list=new LocalExportManifest(target.workspace),files=list.builder('files');
     await operationStage('remoteIndexFiles',{unit:'files',total:candidate.files.size},async()=>{for(const [name,content] of candidate.files){signal.throwIfAborted();await files.append({path:name,bytes:contentSize(content),sha256:contentHash(content)});operationAdvance();}});
     const inventory=await files.finish(),count=candidate.files.size;
     const review={id:randomUUID(),kind:saved.config.kind,requiresReview:true,files:count,revision:expectedRevision,configEtag:options.configEtag};
     await store.checkRevision(siteId,expectedRevision);await target.workspace.writeMetadata(sshReviewKey,JSON.stringify({...review,inventory}));
     const rows=await list.page(inventory,{offset:0,limit:32});
     return {...review,counts:{included:count},included:rows.map(row=>row.path),windows:{included:{offset:0,next:count>rows.length?rows.length:null}}};
    }
    if(operation==='plan')return target.reviewDestination(candidate,options.configEtag,{signal,replaceExisting:options.replaceExisting===true,archiveBranch:options.archiveBranch??null,beforeCommit:()=>store.checkRevision(siteId,expectedRevision)});
    const placed=candidate.edition==='website'?await releaseRecords(siteId,expectedRevision):null;
    // What the destination held before, to know which public addresses this publication changes.
    const cloudflareSite=cloudflare&&await cloudflare.connected()?await cloudflareSiteSettings(siteId):null;
    const before=cloudflareSite?await publishedFiles(target.workspace,saved.receipt?.fileInventory).catch(()=>null):null;
    // The upload holds only this website's publication writer, so every website stays editable
    // while it runs. It sends the release as saved when it started, and keeps that release's
    // stored files until it ends.
    const published=await withPublication(()=>store.protectUpload(candidate.files,async()=>{
     await store.checkRevision(siteId,expectedRevision);
     await rememberPublishTarget(target.workspace,'remote');
     // A publication an agent started continues when the agent stops waiting; website-files/destination
     // reports its state. One started in the app's window stops when the window goes away.
     const result=await publishWebsiteTransfer(target,candidate,{configEtag:options.configEtag,id:options.destinationReview,ownerId:workspace.vault?.id,signal:req.agentCommand?undefined:signal,retryPages:options.retryPages===true,validateSSH:()=>sshReview(target.workspace,options.destinationReview,expectedRevision,saved.etag)});
     await recordRemoteRelease(target,result.transfer,version,expectedRevision,siteId,placed);return result;
    }));
    if(!before||!published.receipt?.fileInventory)return published;
    const after=await publishedFiles(target.workspace,published.receipt.fileInventory).catch(()=>null);if(!after)return published;
    const {changed,removed}=changedPaths(before,after),purged=await cloudflarePurge(target,siteId,cloudflareSite,[...changed,...removed],'website',after);
    return purged?{...published,cloudflare:purged}:published;
   }));
   return true;
  }
  throw new AppError('NOT_FOUND');
 }finally{releaseClose();}
}
