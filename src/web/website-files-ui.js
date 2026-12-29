import './i18n/catalogues/websiteFiles.js';
import {confirmAction} from './confirm-action.js';
import {workspaceOwnerPicker} from './workspace-owner-picker.js';
import {t} from './i18n/index.js';
import {websiteHTML,serializeWebsiteHTML,loadWebsiteCanvas,applyCanvasCSS,websiteCanvasValue,canvasSelection,restoreCanvasSelection,editWebsiteCanvas,rebaseWebsitePlacements} from './website-html-document.js';
import {websiteFilesRecovery} from './website-files-recovery.js';
import {websiteFilesFolder} from './website-files-folder.js';
import {websiteAnalysisReview} from './website-analysis-review.js';
import {websiteRecordUpdates} from './website-record-updates.js';
import {markUpdatingPlaces} from './website-files-updating.js';
import {githubConnectionUI} from './github-connection-ui.js';
import {websiteDestination} from './website-destination.js';
import {downloadResource} from './session-download.js';
import {destinationPlanRows,destinationConflictCount} from './publication-review.js';
import {githubAnswerText,remoteAddress,remoteReceiptView,remoteProgressRequest} from './website-remote-receipt.js';
import {createBlock,duplicateBlock} from './website-files-blocks.js';
import {websiteElementLibrary,elementGroups} from './website-element-library.js';
import {createPopupButton,popupCSS,createCopyBlock,copyCSS,removePopup} from './website-popups.js';
import {showCanvasCredit} from './website-credit-canvas.js';
import {websiteEditorSidebar,websiteEditorLayout,panelToggleIcon} from './website-files-sidebar.js';
import {dockedSheet,keepSheet,placeSheet,closeSheet} from './website-side-sheet.js';
import {websiteSiteMenu} from './website-site-menu.js';
import {websitePageStarters} from './website-page-starters.js';
import {sectionTemplates,createSection,sectionCSS} from './website-section-templates.js';
import {websiteFilesGallery} from './website-files-gallery.js';
import {buttonCSS,editActionLink,editLogos,editEmbed} from './website-files-dialogs.js';
import {createForm,outgoingCSS} from './website-forms-embeds.js';
import {openDownloadDialog} from './website-files-downloads.js';
import {openRecordCountDialog} from './website-record-count-dialog.js';
import {showPageAccessibility} from './website-access-review.js';
import {applyAccessRepair} from './website-access-repairs.js';
import {editWebsiteEquation} from './website-files-equation.js';
import {bindSavedLinks,openSavedPreview} from './website-files-navigation.js';
import {enhanceSavedPreview} from './website-files-preview.js';
import {websiteFileViewport} from './website-file-viewport.js';
import {bindWebsiteVisual} from './website-files-visual.js';
import {websiteWithdrawnPlaces} from './website-files-withdrawn.js';
import {websiteHierarchy,websiteLayerAt,movableWebsiteLayer,websiteLayerMove} from './website-files-hierarchy.js';
import {websiteFilesComponents} from './website-files-components.js';
import {websiteFilesRecordings} from './website-files-recordings.js';
import {websiteHistoryMedia} from './website-history-media.js';
import {rebasePageHistory} from './website-history-rebase.js';
import {websiteConflictPanel,websiteConflictReview} from './website-files-conflicts.js';
import {suggestedPagePath,websiteFilesPages} from './website-files-pages.js';
import {websiteFilesLifecycle} from './website-files-lifecycle.js';
import {websiteFilesVersions} from './website-files-versions.js';
import {websiteFilesMedia} from './website-files-media.js';
import {websiteFilesCookies} from './website-files-cookies.js';
import {websiteFilesScripts} from './website-files-scripts.js';
import {websiteFilesCloudflare,cloudflarePurgeLine} from './website-files-cloudflare.js';
import {websiteScriptsModuleOn} from './website-scripts-model.js';
import {websiteFilesReleases} from './website-files-releases.js';
import {websiteFilesDiscovery} from './website-files-discovery.js';
import {websiteFilesReview} from './website-files-review.js';
import {websiteFilesMenu} from './website-files-menu.js';
import {websiteFilesRegions} from './website-files-regions.js';
import {websiteFilesRepository} from './website-files-repository.js';
import {websiteFilesDesignExchange} from './website-files-design-exchange.js';
import {menuCanvasTarget} from './website-menu-canvas.js';
import {websiteFilesPicker} from './website-files-picker.js';
import {websitePlacementDrag} from './website-files-placement-drag.js';
import {websiteSourceGallery} from './website-files-source-gallery.js';
import {presentationBlock,websitePlacementPresentation,placementRevision} from './website-placement-presentation.js';
import {websiteFileFeeds} from './website-file-feeds.js';
import {reviewSavedWebsite} from './website-site-review.js';
import {editWebsiteAppearance} from './website-files-appearance.js';
import {editWebsiteLogo} from './website-files-logo.js';
import {markWebsiteLogos} from './website-logo-place.js';
import {websiteSourcePane} from './website-source-pane.js';
import {editedSourceText} from './website-source-text.js';
import {assignStyleText} from './website-text-style.js';
import {defaultBreakpoints} from './website-breakpoint-model.js';
import {layerPath,managedWebsiteContent} from './website-layer-model.js';
import {placeWebsiteElement,columnsCSS} from './website-element-placement.js';
import {websitePageFinder} from './website-page-finder.js';
import {websiteOutgoingReview} from './website-outgoing-review.js';
import {chooseSitePicture} from './website-picture-chooser.js';
import {galleryGridCSS} from './website-gallery-grid.js';
import {websitePagePublish} from './website-page-publish.js';

const tr=(key,args)=>t('websiteFiles',key,args);

const fileRoute=siteId=>'#/websites/'+siteId+'/editor';
const preparationStages=new Set(['discovering-library']);

function preparationMessage(preparation){
 if(!preparationStages.has(preparation.stage))return tr('preparing');
 const stage=tr(preparation.stage),{completed,stageTotal}=preparation;
 if(!Number.isSafeInteger(completed)||completed<0)return stage;
 if(Number.isSafeInteger(stageTotal)&&stageTotal>=completed)return tr('stageProgress',{stage,completed,total:stageTotal});
 return completed?tr('stageCompleted',{stage,completed}):stage;
}

// A picture placed on its own keeps to the width it is given; the site's own rules can change it.
const pictureCSS='.website-picture{margin:1.5rem 0}.website-picture img{display:block;max-width:100%;height:auto}.website-picture figcaption{margin-top:.5rem;font-size:.9em}';
// Each docked tool's own close: what it holds is kept or discarded as that close decides.
const DOCK_CLOSE={menu:'menu-cancel',regions:'regions-close',exchange:'exchange-close',pages:'pages-close',versions:'versions-close',releases:'releases-close',discovery:'discovery-close',review:'review-close',gallery:'gallery-close'};
export function websiteFilesUI({api,esc,render,notify:appNotify=()=>{},onDirty=()=>{},onSite=()=>{},onSession=()=>{},state=null,field:formField=null,access=operation=>operation(),address=hash=>history.replaceState(history.state,'',hash)}){
 let session=null,sites=[],opened=null,html='',css='',mode='visual',dirty=false,busy=false,error='',stale=false,generation=0,controller=null;
 let destination=null,destinationDirty=false,plan=null,form=null,timer=null,checkBusy=false;
 // Each destination as read from the website, so an edit put back the way it was is no longer a change to save.
 const savedDestination=new WeakMap();
 const destinationChanged=()=>!!destination&&savedDestination.get(destination)!==JSON.stringify(destination.config);
 // The reviewed plan the person confirmed; any new plan needs its own confirmation, and a redraw keeps it.
 let confirmedPlan=null;
 let remoteEdition='website';
 // Record copies the open website shows that are being updated from their lab books.
 let updating=new Set();
 // The left sidebar's open sections and both side panels' collapsed state, as each viewer last left them.
 const layout=websiteEditorLayout();let shownTool=null;
 let visual=null,selected=null,anchor='',trail=[],step=-1;
 const viewport=websiteFileViewport({esc,t:tr,getRanges:()=>opened?.site.breakpoints??defaultBreakpoints(),changed:()=>visual?.viewportChanged()});
 let awaitingAccess=false,conflictingPage=null;
 const conflicts=websiteConflictPanel(tr,esc);
 let waitingView=null,openingAfterFence=false;
 let locatedPlacement=null,editPlacement=false;
 let pendingCanvas=null,canvasTimer=null;
 // The loaded page in the editing canvas: its address, the page text and styles it shows, and
 // whether it was opened beside a site tool. While these still hold, a redraw of the editor keeps
 // the canvas and its Edit section as they are instead of loading the page again.
 let canvasLoaded=null,keptCanvas=null,shownWindow=null;
 let undo=[],redo=[],lastCheckpoint=0,historyBytes=0,historyKey;
 let pendingHistoryFocus=null;
 let recoveringSource=false;
 // A website whose records are still being copied after a save refuses to be read until the copies
 // are made. An action the author started waits for them, says so, and continues by itself.
 const COPY_WAIT_MS=10*60*1000;
 const request=async(operation,data,options={})=>{
  const started=Date.now(),action=busy;
  try{
   for(;;){
    try{return await api('/api/website-files/'+operation,data,{...options,owner:null,adopt:false});}
    catch(reason){
     if(reason?.code!=='WEBSITE_SOURCES_UPDATING'||!action||![action,'waitingForCopies'].includes(busy)||Date.now()-started>COPY_WAIT_MS)throw reason;
     if(busy!=='waitingForCopies'){busy='waitingForCopies';paintStatus();}
     await new Promise((resolve,reject)=>{const signal=options.signal,timer=setTimeout(done,2000);function done(){signal?.removeEventListener('abort',stop);resolve();}function stop(){clearTimeout(timer);reject(signal.reason??new DOMException('Aborted','AbortError'));}signal?.addEventListener('abort',stop,{once:true});});
    }
   }
  }finally{if(busy==='waitingForCopies'){busy=action;paintStatus();}}
 };
 const siteId=()=>opened?.site.id;
 // The checks of placed records redraw the panel while a review or transfer runs: its progress stays.
 let remoteProgress=null,uploading=null;
 const remoteRequest=(operation,data,options={})=>remoteProgressRequest(request,operation,data,{signal:controller?.signal,t,tr,shown:element=>{remoteProgress=element;},...options});
 function keepRemoteProgress(){if(remoteProgress&&!remoteProgress.isConnected)document.querySelector('.website-files-publish > h2')?.after(remoteProgress);}
 // A publication's file review; the checks of placed lab book records run alongside it.
 const planRemote=data=>{publishReview.prepare();return remoteRequest('plan',data);};
 const draftPage=()=>opened?.site.pages.find(page=>page.path===opened.path)?.draft===true;
 let nextSite=null,preparationTimer=null,missingSite=false;
 let requestedSite=null,openPublishing=false,running=null,lookSaves=Promise.resolve();
 let publication=null,publicationKey='';
 const connectionState={get storage(){return session?{contextId:session.contextId}:null;},publishing:{}};
 const github=githubConnectionUI({state:connectionState,api:(route,data)=>api(route,data,{owner:null,adopt:false,signal:controller?.signal}),endpoint:'/api/website-files/connection/',esc,field:(label,control)=>'<label>'+esc(label)+' '+control+'</label>',notify,temporaryCredentials:false,check:()=>destinationForm.check(),onConnectionChange:()=>{plan=null;destinationForm.reloadOwners();document.querySelector('[data-website-files-review]')?.remove();}});
 // The destination form: refused fields, tidied input, and the account's owners and repositories.
 const destinationForm=websiteDestination({request,serverApi:(route,data)=>api(route,data,{owner:null,adopt:false,signal:controller?.signal}),siteId:()=>siteId(),destination:()=>destination,esc,tr,notify,render:()=>render(),showCheck:result=>github.show(result),connected:()=>connectionState.publishing.connected,
  changed:()=>{destinationDirty=destinationChanged();onDirty(dirty||destinationDirty||menu.dirty());plan=null;document.querySelector('[data-website-files-review]')?.remove();repository.paint();}});
 async function showDestination(){await save();remoteEdition='website';destinationForm.reset();destination=await request('destination',{siteId:siteId()});destinationDirty=false;form=null;mode='destination';render();if(destination.config.kind==='github'){await github.refresh();await repository.refresh();render();}}
 async function showPublishUpdate(){
  await save();if(!opened||stale||dirty)throw Error(tr('changed'));
  const target=await request('publish-target',{siteId:siteId()},{signal:controller.signal});
  plan=null;form=null;remoteEdition='website';
  if(target.kind==='folder'){
   folder.reset(target.directory);mode='folder';render();
   await folder.action('plan');await folder.loadChooser();return;
  }
  if(target.kind==='remote'){
   destination=target.destination;destinationDirty=false;mode='publish-review';render();
   const prior=destination.transfer;
   // One page published on its own does not publish its revision: the review of the whole website still runs.
   if(prior&&(['running','failed'].includes(prior.state)||prior.scope!=='page'&&prior.revision===opened.site.revision&&prior.configEtag===destination.etag))return;
   // An empty repository needs a first commit; open the destination ready to give it one.
   try{plan=await planRemote({siteId:siteId(),expectedRevision:opened.site.revision,configEtag:destination.etag});}
   catch(error){if(error.code!=='PUBLISH_EMPTY_REPO')throw error;repository.markEmpty();mode='destination';render();await repository.refresh();return;}
   render();return;
  }
  mode='publish-choose';render();
 }
 
 const analysis=websiteAnalysisReview({api,esc,site:()=>opened,render,onChange:()=>paintStatus()});
 // Forms and embeds that reach other websites are reviewed before every publication.
 const outgoing=websiteOutgoingReview({api,esc,site:()=>opened,render,onChange:()=>paintStatus()});
 // Placed lab book records changed since this website took its copies; never a publishing gate.
 // Updating records changes the website, so a review open for publishing is made again for the
 // updated website: the author stays in the review, ready to publish what was just updated.
 async function reopenAfterRecordUpdates(){
  await open(opened.site.id,opened.path);
  if(mode==='publish-review'&&destination&&remoteEdition==='website'&&!stale&&!dirty){plan=await planRemote({siteId:siteId(),expectedRevision:opened.site.revision,configEtag:destination.etag});render();}
  else if(mode==='folder')await folder.action('plan');
 }
 const recordUpdates=websiteRecordUpdates({api,esc,site:()=>opened,render,reopen:reopenAfterRecordUpdates});
 // The checks of placed lab book records start with the file check, so both run at once
 // instead of the record checks starting only when the file review is drawn.
 const publishReview={view:()=>recordUpdates.view()+analysis.view()+outgoing.view(),ready:()=>analysis.ready()&&outgoing.ready(),prepare:()=>{recordUpdates.ensure();analysis.ensure();}};
 const folder=websiteFilesFolder({request,site:()=>opened,esc,render,current:()=>!stale&&!dirty,gate:publishReview});
 // The open page published on its own, beside Save: it saves first, and other changes wait for the full publication.
 const pagePublish=websitePagePublish({request,tr,esc,notify,site:()=>opened,publishWhole:()=>showPublishUpdate(),
  save:async()=>{await saveAuthoring();return opened&&!stale&&!dirty?opened:null;},
  // Nothing can go before the whole website was published once, nor while another publication runs.
  reason:()=>{const state=publicationState();if(uploading)return 'pagePublishBusy';if(state&&(!state.published||state.withdrawn))return 'pagePublishFirst';if(draftPage())return 'pagePublishDraft';return '';},
  // What is live changed: the editor bar reads the publication state again.
  finished:()=>{publicationKey='';paintStatus();}});
 const directory=(stamp=opened.site.revision,route='preview')=>new URL('/api/website-files/'+route+'/'+siteId()+'/'+stamp+'/',location.origin);
 const baseURL=(path=opened.path)=>new URL(path,directory()).href;
 const canvasURL=(path=opened.path)=>new URL(path,directory(opened.historyAssetStamp??opened.assetStamp)).href;
 const sourcePane=websiteSourcePane({t:tr,escape:esc,state:()=>({html,css,site:opened?.site,path:opened?.path}),
  validate:(edit,signal)=>request('source/check',{siteId:edit.site.id,expectedRevision:edit.site.revision,path:edit.path,html:edit.html,css:edit.css},{signal:AbortSignal.any([signal,controller.signal])}),
  locate:(query,signal)=>request('source/locate',{siteId:siteId(),expectedRevision:opened.site.revision,path:opened.path,html,query},{signal:AbortSignal.any([signal,controller.signal])}),
  select:path=>{selected=path;if(mode!=='visual'){mode='visual';render();}else selectSourcePath(path);},
  change:(kind,value)=>{
   const field=document.querySelector('[data-source-input]');if(!field||field.dataset.sourceInput!==kind)return;
   checkpoint(true);if(kind==='html')html=editedSourceText(html,value);else css=editedSourceText(css,value);field.value=value;sourcePane.queue();sourcePane.bind();changed();
  },
  repaint:onlyCSS=>{const frame=document.getElementById('website-files-canvas');if(!frame)return;
   const style=frame.contentDocument?.querySelector('style[data-observanda-editor="css"]');
   if(onlyCSS&&style){applyCanvasCSS(style,css,canvasSheet(style.ownerDocument),recoveredResource);return;}
   visual?.destroy();visual=null;frame.inert=true;frame.src=canvasURL()+'?canvas=1';},
  onAccess:()=>hideUnverifiedPage(true)});
 const previewPages=()=>[...opened.site.pages,...(opened.site.feedPages??[])];
 const recovery=websiteFilesRecovery({request,tr,esc,signal:()=>controller?.signal,
  documentState:()=>{
   if(!opened||stale)return null;const recording=mode==='media'?recordings.draft():null;
   if(!dirty&&!recording)return null;flushCanvas();
   return {workspaceId:session.workspaceId,siteId:siteId(),path:opened.path,baseRevision:opened.site.revision,historyKey,html,css,recording,sourceKind:['html','css'].includes(mode)?mode:document.querySelector('[data-split-code]')?.dataset.splitCode,bookmark:canvasSelection(document.getElementById('website-files-canvas')?.contentDocument)};
  },
  upload:(data,held)=>gallery.body(data,data.path,websiteHTML(data.html),held),
  restore:async value=>{
   checkpoint(true);html=value.html;css=value.css;recoveringSource=Boolean(value.sourceOnly);mode=value.sourceOnly??'visual';
   if(value.recordingForm){await recordings.restore(value.recordingForm);mode='media';}else pendingHistoryFocus={selection:value.bookmark};
   changed();if(mode==='media')onDirty(true);render();
  }
 });
 // The page shown for editing stays through saves, and may load files only from the edition it was opened with;
 // pictures named in its stylesheet are asked for there, as the pictures in the page are.
 const canvasSheet=doc=>doc?.location.protocol.startsWith('http')?new URL('../'.repeat(opened.path.split('/').length-1)+opened.site.cssPath,doc.location.href).href:canvasURL(opened.site.cssPath);
 const recoveredPicture=name=>opened?recovery.restoreURL(name,directory(opened.assetStamp)):null;
 const recoveredResource=url=>{
  const doc=document.getElementById('website-files-canvas')?.contentDocument,shown=doc?.location.protocol.startsWith('http')&&opened?new URL('../'.repeat(opened.path.split('/').length-1)||'.',doc.location.href).href:null;
  const base=[directory(opened.historyAssetStamp??opened.assetStamp).href,shown].find(prefix=>prefix&&url.startsWith(prefix));if(!base)return null;
  const name=url.slice(base.length);return recoveredPicture(name)??gallery.pendingURL(name);
 };
 const gallery=websiteFilesGallery({t:tr,esc,recoveredPicture,path:()=>opened.path,url:canvasURL,// The gallery tool changes the page shown in the canvas when it shows the current text.
  read:()=>liveCanvas()??websiteHTML(html),update:doc=>{if(doc===liveCanvas()){pendingCanvas=doc;flushCanvas();}else{html=authoredHTML(doc);changed();}},checkpoint:(force=true)=>checkpoint(force),render,run,notify,getCSS:()=>css,setCSS:value=>{css=value;changed();}});
 const pagesPanel=websiteFilesPages({revised:revision=>{if(opened)opened={...opened,site:{...opened.site,revision}};},addNotFound:()=>addNotFoundPage(),site:()=>opened,esc,tr,render,request,adopt:adoptRelated,openPage:async path=>{if(await beforeLeave(true)){mode='visual';await open(siteId(),path);}},edit:documentChange,save,changed:()=>onDirty(dirty||pagesPanel.dirty()),close:()=>{mode='visual';render();},notify,addPicture:file=>gallery.addPicture(file),choosePicture:()=>choosePicture(),pictureURL:name=>gallery.pendingURL(name)??recoveredPicture(name)??canvasURL(name)});
 // The page finder in the bar: the open page's name, and a search over all of the site's pages.
 const pageFinder=websitePageFinder({t:tr,esc,pages:()=>opened?.site.pages??[],current:()=>mode==='preview'?trail[step]?.path??opened?.path:opened?.path,
  open:path=>{const id=siteId();void run(async()=>{if(await beforeLeave(true)){if(mode==='preview'){navigatePreview({path,hash:''});return;}mode='visual';await open(id,path);}else render();}).catch(()=>{});}});
 const lifecycle=websiteFilesLifecycle({active:()=>opened,esc,tr,render,request,close:()=>{mode='visual';render();},updated:async value=>{
  mode='visual';
  if(value.archived){
   sites=sites.filter(s=>s.id!==value.siteId);opened=null;requestedSite=null;recovery.reset();onDirty(false);
   if(!sites.length&&nextSite){const list=await request('list',{after:nextSite,limit:100});sites=list.items;nextSite=list.next;}
   if(sites.length)await open(sites[0].id);else{address('#/websites');render();}
  }else{adoptRelated(value);address(fileRoute(value.site.id));render();}
 }});
 const releases=websiteFilesReleases({request,site:()=>opened,esc,tr,t,signal:()=>controller?.signal});
 const review=websiteFilesReview({request,site:()=>opened,esc,tr,signal:()=>controller?.signal,document:()=>websiteHTML(html),selection:()=>selected,
  locate:path=>{review.reset();locatedPlacement=path;mode='visual';render();}});
 const discovery=websiteFilesDiscovery({request,site:()=>opened,esc,tr,signal:()=>controller?.signal,adopt:value=>adoptRelated(value),pictureURL:name=>canvasURL(name)});
 // The media organizer opens pages and takes in the new revision its removals give the website.
 const mediaFiles=websiteFilesMedia({site:()=>opened,request,signal:()=>controller?.signal,tr,esc,previewURL:name=>canvasURL(name),render,notify,
  openPage:async path=>{const id=siteId();mediaFiles.reset();mode='visual';await open(id,path);},
  adopt:revision=>{if(opened)opened={...opened,site:{...opened.site,revision}};},
  // A rename or replacement changes the pages that use the file: the open page is saved first and read again after.
  prepare:()=>beforeLeave(true),reload:async()=>{await open(siteId(),opened?.path??'index.html');}});
 // The cookie check writes the notice page and keeps the page shown as it is after each change.
 // The website's own scripts, offered while the Website scripts module is on: the Settings choice
 // when the app has read it, otherwise what the editor's service said as the editor opened.
 const scripts=websiteFilesScripts({site:()=>opened,request,signal:()=>controller?.signal,tr,esc,render,notify,adopt:value=>adoptRelated(value),
  openPage:async path=>{const id=siteId();scripts.reset();mode='visual';await open(id,path);},prepare:()=>beforeLeave(true)});
 const scriptsModule=()=>state?.dashboardSettings?websiteScriptsModuleOn(state.dashboardSettings):session?.scriptsModule===true;
 // Cloudflare: the website's Cloudflare settings, visitors, DNS records and page rewrites.
 const cloudflare=websiteFilesCloudflare({site:()=>opened,request,signal:()=>controller?.signal,tr,esc,render,notify,adopt:value=>adoptRelated(value),prepare:()=>beforeLeave(true)});
 const cookies=websiteFilesCookies({site:()=>opened,request,signal:()=>controller?.signal,tr,esc,render,notify,adopt:value=>adoptRelated(value),
  openPage:async path=>{const id=siteId();cookies.reset();mode='visual';await open(id,path);},prepare:()=>beforeLeave(true)});
 const versions=websiteFilesVersions({site:()=>opened,esc,tr,request,signal:()=>controller?.signal,render,run,adopt:adoptRelated,close:()=>{mode='visual';render();}});
 const menu=websiteFilesMenu({request,site:()=>opened,esc,tr,render,adopt:adoptRelated,baseURL,run,close:()=>{mode='visual';render();},changed:()=>{onDirty(dirty||destinationDirty||menu.dirty());paintStatus();}});
 const repository=websiteFilesRepository({request,siteId:()=>siteId(),destination:()=>destination,reload:async()=>{destination=await request('destination',{siteId:siteId()});destinationDirty=false;render();},esc,tr,render});
 const regions=websiteFilesRegions({request,site:()=>opened,esc,tr,render,adopt:adoptRelated,close:()=>{mode='visual';render();}});
 const exchange=websiteFilesDesignExchange({request,site:()=>opened,esc,tr,render,adopt:adoptRelated,close:()=>{mode='visual';render();}});
 async function openMenu(id=null){if(await beforeLeave(true,{question:'saveBeforeMenu',action:'saveFirst'})){await menu.open(id,false);mode='menu';render();}}
 const library=websiteElementLibrary({t:tr,esc}),sidebar=websiteEditorSidebar({t:tr,esc,layout}),siteMenu=websiteSiteMenu({esc}),sizeMenu=websiteSiteMenu({esc,name:'size'}),pageStarters=websitePageStarters({t:tr,esc});
 const components=websiteFilesComponents({choosePicture:options=>choosePicture(options),request,t,tr,esc,site:()=>opened,selected:()=>selected,save,adopt:adoptRelated,render,run,notify,
  async showInstance({path,instance},expectedRevision){
   await checkPlacementRevision(expectedRevision);
   const target=opened.path===path?opened:await request('open',{siteId:siteId(),path},{signal:controller.signal});
   const node=websiteHTML(target.html).querySelector('[data-website-instance="'+CSS.escape(instance)+'"]');
   if(target.site.revision!==expectedRevision||!node)throw Error(tr('changed'));
   adopt(target);locatedPlacement=layerPath(node);mode='visual';render();
  }});
 const recordings=websiteFilesRecordings({t:tr,esc,request,read:()=>websiteHTML(html),css:()=>css,path:()=>opened.path,site:()=>opened.site,url:name=>recoveredPicture(name)??canvasURL(name),historyKey:()=>historyKey,
  edited:()=>{onDirty(true);recovery.edited();paintStatus();},settle:recovery.settled,forget:recovery.forget,recoveryRef:recovery.currentRef,
  adopt:value=>{checkpoint(true);adopt(value,{savedCheckpoint:true});},render,run,notify,close:path=>{mode='visual';if(path){locatedPlacement=path;editPlacement=true;}render();}});
 const figures=websiteSourceGallery({request,site:()=>opened,t:tr,esc,render,adopt:adoptRelated,notify,signal:()=>controller.signal,
  changed:value=>{onDirty(value||dirty);paintStatus();},leave:()=>{mode='visual';render();}});
 async function startFigures(id=null,entry=null){
  const pin=generation,currentId=siteId(),path=opened.path;
  if(mode!=='source-gallery'){
   await save();
   if(pin!==generation||currentId!==siteId()||path!==opened?.path||!await figures.open(id))return;
  }
  if(entry&&!await figures.load(entry))return;
  mode='source-gallery';render();
 }
 async function insertContent(operation,selection){
  await save();
  adoptRelated(await request(operation,{siteId:siteId(),expectedRevision:opened.site.revision,path:opened.path,...selection}));
  render();
 }
 async function checkPlacementRevision(revision){
  await save();
  if(opened.site.revision!==revision)throw Error(tr('changed'));
 }
 // Moves or removes one saved place of a lab book record, on this website or another.
 async function changePlacement(operation,data){
  const targetSite=data.siteId??siteId(),currentSite=siteId();
  if(targetSite===currentSite)await checkPlacementRevision(data.expectedRevision);
  const currentPath=opened.path;
  const result=await request('library/'+operation+'-placement',{...data,siteId:targetSite});
  if(targetSite!==currentSite)return;
  adoptRelated(result.path===currentPath?result:await request('open',{siteId:currentSite,path:currentPath}));
  render();
 }
 // The empty place of a record whose website copy was withdrawn is removed by the service, as the
 // content picker removes a shared record's place: page edits cannot remove protected places.
 const withdrawn=websiteWithdrawnPlaces({request,t:tr,remove:place=>void run(()=>removeWithdrawnPlace(place),'saving').catch(reason=>notify(reason.message,true))});
 async function removeWithdrawnPlace(place){
  await save();if(stale)throw Error(tr('changed'));
  await changePlacement('remove',{...place,path:opened.path,expectedRevision:opened.site.revision});
  notify(tr('withdrawnRemoved'));
 }
 const placementDrag=websitePlacementDrag({site:()=>opened,available:()=>mode==='visual'&&!busy&&!stale,t:tr,
  place:selection=>void run(()=>insertContent('insert-source',selection)).catch(reason=>notify(reason.message,true))});
 const presentation=websitePlacementPresentation({t:tr,request,
  page:()=>{const page=new URL(opened.path,directory());page.searchParams.set('canvas','1');return {page:page.href,css,stylesheet:canvasURL(opened.site.cssPath),url:name=>canvasURL(name)};},
  onApplied:change=>{undo.push({presentation:change,html:'',css:'',sourceStamp:opened.sourceStamp});redo=[];lastCheckpoint=0;render();},
  refresh:value=>{adoptRelated(value);render();document.querySelector('[data-action="website-files-presentation"]')?.focus();},
  onError:reason=>{if(['ACCESS_LOCKED','AUTH','CONFLICT','NOT_FOUND','WEBSITE_CHANGED','PUBLICATION_PERMISSIONS_CHANGED'].includes(reason.code))hideUnverifiedPage(true);else notify(reason.message||tr('failed'),true);}});
 const feeds=websiteFileFeeds({t:tr,request,refresh:value=>{adoptRelated(value);render();document.querySelector('[data-action="website-files-feeds"]')?.focus();},report:reason=>notify(reason.message||tr('failed'),true)});
 async function openFeed(trigger,newFeed=false,where='after'){
  await save();const doc=websiteHTML(opened.html),blocks=structure(doc);
  const id=newFeed?null:blockAt(doc,selected)?.closest('[data-website-feed]')?.dataset.websiteFeed;
  // A new list goes where it was dropped, or after the selected part, like every other element.
  const at=newFeed&&selected!=null?blockAt(doc,selected):null,index=at?blocks.findIndex(block=>block===at||block.contains(at)):-1;
  const place=index<0?'end':where==='before'?String(index):index+1<blocks.length?String(index+1):'end';
  await feeds.open({site:opened.site,page:opened.path,blocks:blocks.map(label),feedId:id,trigger,place});
 }
 function checkSavedSite(trigger){
  const site=opened.site;
  reviewSavedWebsite({site,directory:directory(site.revision,'edition'),request,signal:controller.signal,t:tr,trigger,
   // A check of a website that changed since closes; the page reopens in the page editor, not in the Publish panel.
   onError:reason=>{if(['ACCESS_LOCKED','AUTH','WEBSITE_CHANGED','CONFLICT','PUBLICATION_PERMISSIONS_CHANGED'].includes(reason.code)){if(mode==='publish')mode='visual';hideUnverifiedPage(true);}else notify(reason.message||tr('failed'),true);},
   edit:(path,issue,repair)=>run(async()=>{
    if(siteId()!==site.id||stale||opened.site.revision!==site.revision)throw Object.assign(Error(tr('changed')),{code:'CONFLICT'});
    if(!await beforeLeave(true))return;
    const owner=site.feedPages?.find(p=>p.path===path)?.ownerPage;
    const page=await request('open',{siteId:site.id,path:owner??(path===site.cssPath?'index.html':path)},{signal:controller.signal});
    if(page.site.revision!==site.revision)throw Object.assign(Error(tr('changed')),{code:'CONFLICT'});
    adopt(page);address(fileRoute(site.id));mode='visual';
    if(repair){
     documentChange(doc=>{
      const node=websiteLayerAt(doc,issue.elementPath);
      if(!node||node.closest(managedWebsiteContent))throw Error(tr('changed'));
      if(['missingAlt','accessImageText'].includes(issue.key)&&node.localName==='img'&&!node.getAttribute('alt')?.trim()){
       node.alt=repair.value;if(!repair.value)node.setAttribute('role','presentation');
      }
      else if(['brokenLink','ambiguousLink','draftLink'].includes(issue.key)&&node.matches('a[href]')&&node.getAttribute('href')===issue.href)node.setAttribute('href',repair.value);
      else if(issue.key==='emptyLink'&&node.matches('a[href]'))node.setAttribute('aria-label',repair.value);
      else throw Error(tr('changed'));
     });
     locatedPlacement=issue.blockPath??issue.elementPath;render();return;
    }
    if(issue.feedId){render();await feeds.open({site:page.site,page:page.path,blocks:structure(websiteHTML(page.html)).map(label),feedId:issue.feedId});return;}
    if(owner){resetPreview();mode='preview';navigatePreview({path,hash:''});return;}
    if(path===site.cssPath)mode='css';
    if(['missingTitle','missingLang'].includes(issue.key)){mode='pages';pagesPanel.open();return;}
    locatedPlacement=issue.blockPath??null;render();
   })
  });
 }
 // The workspace's projects and lab books, each listed with its lock state. A
 // locked owner is unlocked through its own access dialog; an opened owner's
 // shared records then join the library through the workspace's discovery.
 const owners=state&&formField?workspaceOwnerPicker({state,api,esc,field:formField,access,workspace:()=>({workspaceId:null,owner:null})}):null;
 const workspaceOwners=owners?()=>new Promise(resolve=>{
  const resumed=new Set();
  owners.open({title:t('workspaceReach','sourcesTitle'),help:t('workspaceReach','sourcesHelp'),row:()=>'',act:async()=>false,
   loaded:async page=>{if(resumed.has(page.sourceId))return;resumed.add(page.sourceId);await request('preparation/resume',{});},
   onClose:()=>resolve(resumed.size>0)});
 }):null;
 const picker=websiteFilesPicker({request,esc,site:()=>opened,blocks:()=>structure().map(label),workspaceOwners,
  onPickerPaint:placementDrag.paint,onPickerClose:placementDrag.reset,
  onSourceGallery:entry=>startFigures(null,entry),choosingGallerySource:()=>mode==='source-gallery',
  libraryStatus:async()=> (await request('preparation',undefined,{signal:controller?.signal})).preparation?.library,
  insert:selection=>insertContent('insert-source',selection),
  insertMany:selection=>insertContent('insert-sources',selection),
  saveListing:summary=>insertContent('listing-summary/save',summary),
  mutatePlacement:changePlacement,
  async jumpPlacement({siteId:targetSite=siteId(),path,blockPath,expectedRevision,sourceId,kind,feedId,ownerPage}){
   if(targetSite===siteId())await checkPlacementRevision(expectedRevision);
   else if(!await beforeLeave(true))return false;
   const page=await request('open',{siteId:targetSite,path:kind==='feed'?ownerPage:path});
   if(page.site.revision!==expectedRevision)throw Error(tr('changed'));
   if(kind==='feed'){
    const feed=websiteHTML(page.html).querySelector('section[data-website-feed="'+CSS.escape(feedId)+'"]');
    const onPage=path===ownerPage?feed?.querySelector('[data-website-feed-source="'+CSS.escape(sourceId)+'"]'):page.site.feedPages?.some(p=>p.path===path&&p.ownerPage===ownerPage);
    if(!feed||!onPage)throw Error(tr('changed'));
    adopt(page);selected=null;resetPreview();mode='preview';address(fileRoute(targetSite));
    navigatePreview({path,hash:'#website-feed-'+feedId,feedId,sourceId});return true;
   }
   if(blockPath!==null){
    const node=blockAt(websiteHTML(page.html),blockPath);
    if(!node||node.dataset.observandaSource!==sourceId&&node.dataset.observandaLink!==sourceId)throw Error(tr('changed'));
   }
   adopt(page);mode='visual';selected=null;locatedPlacement=blockPath;
   address(fileRoute(targetSite));render();
   if(blockPath===null)notify(tr('pickerHeadUse',{page:page.path}));
  }
 });
 const hierarchy=websiteHierarchy({t:tr,site:()=>opened,enabled:()=>!!opened&&!stale&&!form,available:()=>!busy,
  snapshot:()=>{flushCanvas();return html;},read:()=>websiteHTML(html),edit:documentChange,button,escape:esc,
  elements:()=>elementGroups.flatMap(([,keys])=>keys).map(key=>({name:tr('element_'+key),run:()=>void action({dataset:{action:'website-files-add-block',block:key}})})),
  // Found by name from any panel: each opens its panel, then itself.
  panelTools:()=>[['railAdd','add',null],['railLayers','layers',null],['railContent','content',null],['componentLibrary','add','component-browse'],['pickerBrowse','content','picker-open']].map(([key,panel,operation])=>({name:tr(key),run:()=>void(async()=>{
   if(mode!=='visual'||layout.collapsed||!layout.isOpen(panel))await action({dataset:{action:'website-files-left-'+panel}});
   if(operation)await action({dataset:{action:'website-files-'+operation}});
  })()})),
  openPage:path=>run(async()=>{if(await beforeLeave(true)){mode='visual';await open(siteId(),path);}}),
  selectLayer:path=>{if(mode==='visual'&&visual){visual.select(path);return;}void run(async()=>{if(await beforeLeave(true)){mode='visual';selected=path;render();}});},
  retainSelection:path=>{selected=path;},notify:()=>notify(tr('layerMoveUnavailable'),true)});
 function forgetSelection(){visual?.destroy();visual=null;selected=locatedPlacement=null;hierarchy.reset();}
 const previewMemory=new Map();
 function resetPreview(){trail=[];step=-1;anchor='';previewMemory.clear();}
 function navigatePreview(page,remember=true){
  if(remember){
   if(trail[step]?.path===page.path&&trail[step]?.hash===page.hash&&(trail[step]?.search??'')===(page.search??''))return;
   trail.splice(step+1);trail.push(page);if(trail.length>100)trail.shift();step=trail.length-1;
  }
  render();
 }
 function scrollToAnchor(doc,hash){if(!hash)return;let id;try{id=decodeURIComponent(hash.slice(1));}catch{return;}doc.getElementById(id)?.scrollIntoView();}
 function bindNavigation(doc,path,preview,base=directory(),pages=previewPages()){
  bindSavedLinks(doc,{url:new URL(path,base).href,directory:base,pages,unavailable:()=>notify(tr('outsidePreview')),
   external:preview?href=>window.open(href,'_blank','noopener,noreferrer'):null,download:preview?(url,name)=>void downloadResource(url,name).catch(e=>notify(e.message,true)):null,navigate:(page,event)=>{
   if(busy||stale)return;
   if(preview){navigatePreview(page);return;}
   // While editing, a click on a link places the cursor in its text; Ctrl+click (or Open linked page) follows it.
   if(!event?.ctrlKey&&!event?.metaKey)return;
   if(opened.site.feedPages?.some(member=>member.path===page.path)){
    void run(async()=>{await save();resetPreview();mode='preview';navigatePreview(page);}).catch(reason=>notify(reason.message,true));return;
   }
   if(page.path===opened.path){scrollToAnchor(doc,page.hash);return;}
   void run(async()=>{if(await beforeLeave(true)){anchor=page.hash;await open(siteId(),page.path);}}).catch(e=>notify(e.message,true));
  }});
 }
 function status(){
  if(error)return error;
  if(stale)return tr('changed');
  if(busy)return tr(busy);
  if(!opened)return '';
  return tr(dirty||figures.dirty()||recordings.dirty()?'unsaved':'saved');
 }
 function button(key,action,extra=''){return '<button type="button" class="button" data-action="website-files-'+action+'" '+extra+'>'+esc(tr(key))+'</button>';}
 // The editor bar shows short words; each button's name and tooltip keep the full label, which contains them.
 function brief(key,shortKey,action,extra=''){const full=esc(tr(key));return '<button type="button" class="button" data-action="website-files-'+action+'" aria-label="'+full+'" title="'+full+'" '+extra+'>'+esc(tr(shortKey))+'</button>';}
 const HISTORY_ICONS={addPage:'<path d="M12 5v14M5 12h14"/>',undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'};
 function iconButton(key,action,extra=''){const full=esc(tr(key));return '<button type="button" class="button website-icon-button" data-action="website-files-'+action+'" aria-label="'+full+'" title="'+full+'" '+extra+'><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+HISTORY_ICONS[key]+'</svg></button>';}
 const field=(key,value,extra='')=>'<label>'+esc(tr(key))+'<input data-website-file-field="'+key+'" value="'+esc(value)+'" '+extra+'></label>';
 function flushCanvas(){
  clearTimeout(canvasTimer);canvasTimer=null;if(!pendingCanvas)return;
  const document=pendingCanvas;pendingCanvas=null;html=websiteCanvasValue(document,html,()=>sourceNote());
  if(canvasLoaded&&canvasLoaded.frame.contentDocument===document)canvasLoaded.html=html;
  changed();
 }
 function canvasInput(document){pendingCanvas=document;dirty=true;recovery.edited();plan=null;onDirty(true);paintStatus();clearTimeout(canvasTimer);canvasTimer=setTimeout(flushCanvas,180);}
 function changed(){dirty=html!==opened?.html||css!==opened?.css;if(dirty)recovery.edited();plan=null;onDirty(dirty||destinationDirty);paintStatus();sourcePane.sync();for(const op of ['undo','redo']){const node=document.querySelector('[data-action="website-files-'+op+'"]');if(node)node.disabled=!(op==='undo'?undo:redo).length;}}
 // The editor's notes and errors show with its other messages, beside Save: a note goes away
 // by itself, an error stays until it is dismissed. Away from the editor, the app shows them.
 let notice=null,noticeTimer=0;
 function notify(message,isError=false){
  if(!message)return;
  if(!document.querySelector('[data-website-files-notice]')){appNotify(message,isError);return;}
  clearTimeout(noticeTimer);notice={message:String(message),error:Boolean(isError)};paintNotice();
  if(!notice.error)noticeTimer=setTimeout(()=>{notice=null;paintNotice();},6000);
 }
 function paintNotice(){
  const host=document.querySelector('[data-website-files-notice]');if(!host)return;
  host.replaceChildren();host.hidden=!notice;if(!notice)return;
  const text=document.createElement('span');text.textContent=notice.message;host.append(text);
  host.setAttribute('role',notice.error?'alert':'status');host.classList.toggle('website-files-error',notice.error);
  if(notice.error){const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='text-button';dismiss.dataset.action='website-files-notice-dismiss';dismiss.textContent=tr('noticeDismiss');host.append(' ',dismiss);}
 }
 // That the HTML was tidied matters only to someone reading or writing the page's code.
 function sourceNote(){if(sourcePane.active||mode==='html'||mode==='css')notify(tr('sourceNormalized'));}
 function paintStatus(){
  paintNotice();
  const resume=document.querySelector('[data-website-files-reopen]');
  if(resume)resume.hidden=!stale||awaitingAccess||Boolean(conflictingPage);
  const host=document.querySelector('[data-website-files-status]');
  if(host){
   host.textContent=status();host.hidden=!host.textContent;host.title=host.textContent;
   host.setAttribute('role',error||stale?'alert':'status');
   host.classList.toggle('website-files-error',!!error||stale);
  }
  const controls=document.querySelector('[data-website-file-controls]');
  // Only a screen that is loading leaves the controls usable; their clicks wait for it (action()).
  if(controls){controls.disabled=!!busy&&!onlyOpening();controls.setAttribute('aria-busy',String(!!busy));}
  const canvas=document.querySelector('#website-files-canvas');
  // With a site tool open the page still scrolls; referenceOnly keeps it from changing.
  if(canvas)canvas.inert=!!busy||stale||sourcePane.pending;
  const back=document.querySelector('[data-action="website-files-back"]');
  if(back)back.disabled=!!busy;
  for(const node of document.querySelectorAll('[data-website-file-requires-clean]'))node.disabled=stale;
  const transfer=document.querySelector('[data-action="website-files-publish"]');
  if(transfer)transfer.disabled=stale||dirty||destinationDirty||!plan||confirmedPlan!==plan||!publishReview.ready()||Boolean(uploading);
  pagePublish.paint();
  const folderWrite=document.querySelector('[data-action="website-files-folder-apply"]');
  if(folderWrite)folderWrite.disabled=!folder.canApply();
  const saveButton=document.querySelector('[data-action="website-files-save"]');
  if(saveButton)saveButton.disabled=!(dirty||pagesPanel.dirty()||menu.dirty())||stale;
  const discardButton=document.querySelector('[data-action="website-files-discard"]');
  if(discardButton)discardButton.disabled=!(dirty||destinationDirty||menu.dirty()||pagesPanel.dirty())||stale;
 }
 function adopt(value,{savedCheckpoint=false}={}){
  if(!value?.site?.id||typeof value.site.revision!=='string'||!Array.isArray(value.site.pages)||typeof value.html!=='string'||typeof value.css!=='string'||typeof value.path!=='string')throw Error(tr('failed'));
  updating=new Set(Array.isArray(value.updating)?value.updating:[]);
  conflicts.select(null);
  const switched=value.path!==opened?.path||value.site.id!==siteId();
  if(switched){rememberPage(value.site.id,value.path);sourcePane.reset();forgetSelection();picker.reset();components.pageChange(value.site.id===siteId());recordings.reset();gallery.reset();figures.reset();}
  if(!savedCheckpoint||value.path!==opened?.path||value.site.id!==siteId()||value.sourceStamp!==opened.sourceStamp){
   undo=[];redo=[];historyBytes=0;historyKey=crypto.randomUUID();
  }
  lastCheckpoint=0;recoveringSource=false;
  opened=value;html=value.html;css=value.css;dirty=stale=awaitingAccess=false;conflictingPage=null;error='';plan=null;onDirty(menu.dirty());onSite(value.site);const at=sites.findIndex(site=>site.id===value.site.id);if(at<0)sites.push(value.site);else sites[at]=value.site;
  if(switched)void recovery.select(value.site.id,value.path);
  if(sourcePane.active)sourcePane.open();
 }
 function adoptRelated(value){
  if(!opened||value.path!==opened.path||value.site.id!==siteId())return adopt(value);
  if(value.html===html&&value.css===css&&value.sourceStamp===opened.sourceStamp)return adopt(value,{savedCheckpoint:true});
  const key=historyKey,from={html,css,sourceStamp:opened.sourceStamp},past=rebasePageHistory(undo,from,value),future=rebasePageHistory(redo,from,value);
  adopt(value);historyKey=key;undo=past.entries;redo=future.entries;
  historyBytes=undo.reduce((n,entry)=>n+entry.html.length+entry.css.length,0);
  if(past.skipped||future.skipped)notify(tr('historySharedChanged'));
 }
 function hideUnverifiedPage(retry,saved=null,message='changed'){
  document.querySelector('dialog[data-style-library]')?.close();
  document.querySelector('dialog[data-website-ranges]')?.close();
  if(stale&&awaitingAccess&&retry&&!saved&&!conflictingPage)return;
  if(mode==='versions'){versions.reset();mode='visual';}
  if(mode==='mediaFiles'){mediaFiles.reset();mode='visual';}
  if(mode==='cookies'){cookies.reset();mode='visual';}
  if(mode==='scripts'){scripts.reset();mode='visual';}
  if(mode==='cloudflare'){cloudflare.reset();mode='visual';}
  if(mode==='releases'){releases.reset();mode='visual';}
  if(mode==='discovery'){discovery.reset();mode='visual';}
  if(mode==='review'){review.reset();mode='visual';}
  if(sourcePane.pending)mode=sourcePane.kind;
  sourcePane.reset();
  if(!stale&&retry&&mode==='visual'){
   const frame=document.getElementById('website-files-canvas'),doc=frame?.contentDocument;
   if(doc?.body)waitingView={page:opened.path,revision:opened.site.revision,selection:document.activeElement===frame?canvasSelection(doc):null,scroll:doc.scrollingElement?.scrollTop??0};
  }
  feeds.suspend();
  if(mode==='source-gallery')figures.suspend();
  conflictingPage=saved;if(!saved)conflicts.select(null);
  awaitingAccess=retry;
  stale=true;plan=null;error=tr(awaitingAccess?'checkingPageAccess':message);
  components.reset();picker.reset();
  for(const dialog of document.querySelectorAll('dialog.website-author-dialog[open]'))dialog.close();
  render();
 }
 async function run(operation,progress='working'){
  if(busy)return;
  const epoch=generation;busy=progress;error='';paintStatus();
  const task=(async()=>operation())();running=task;
  try{return await task;}
  catch(reason){
   if(reason.name==='AbortError'||epoch!==generation)return;
   if(reason.code==='ACCESS_LOCKED'||reason.code==='AUTH'){if(opened)hideUnverifiedPage(true);throw reason;}
   if(['CONFLICT','WEBSITE_CHANGED','PUBLICATION_PERMISSIONS_CHANGED'].includes(reason.code)&&opened){
    hideUnverifiedPage(reason.code==='PUBLICATION_PERMISSIONS_CHANGED');return;
   }
   if(reason.code==='PUBLISH_STALE')plan=null;
   error=stale?tr('changed'):reason.message||tr('failed');
   if(stale||reason.code==='PUBLISH_STALE')render();
  }
  finally{if(running===task)running=null;if(epoch===generation){busy=false;paintStatus();}}
 }
 async function open(id,path='index.html'){
  const epoch=generation,value=await request('open',{siteId:id,path},{signal:controller?.signal});
  if(epoch!==generation)return;
  missingSite=false;adopt(value);address(fileRoute(value.site.id));render();
 }
 // The page last opened in each website, kept for this viewer only; storage can be absent or refuse.
 const LAST_PAGES='observanda.website.editor.pages';
 function lastPages(){try{const value=JSON.parse(localStorage.getItem(LAST_PAGES)??'null');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
 function lastPage(id){const path=lastPages()[id];return typeof path==='string'?path:null;}
 function rememberPage(id,path){
  if(typeof path!=='string')return;
  const pages=lastPages();delete pages[id];pages[id]=path;
  const ids=Object.keys(pages);for(const old of ids.slice(0,Math.max(0,ids.length-50)))delete pages[old];
  try{localStorage.setItem(LAST_PAGES,JSON.stringify(pages));}catch{}
 }
 async function initialPage(){
  const epoch=generation;
  const id=requestedSite??session.preparation?.defaultSiteId??session.defaultSiteId??sites[0]?.id;
  if(!id){render();return;}
  try{
   // The editor reopens on the page last edited in this website; a page since removed opens the home page.
   const last=lastPage(id);
   if(last&&last!=='index.html'){try{await open(id,last);}catch(reason){if(reason.code!=='NOT_FOUND')throw reason;await open(id);}}
   else await open(id);
  }
  catch(reason){
   const listed=sites.find(site=>site.id===id);
   if(['CONFLICT','WEBSITE_SOURCES_UPDATING'].includes(reason.code)&&listed&&epoch===generation){
    opened={site:listed,path:'index.html'};openingAfterFence=true;hideUnverifiedPage(true);return;
   }
   if(reason.code!=='NOT_FOUND')throw reason;
   if(!requestedSite&&sites[0]?.id&&sites[0].id!==id)await open(sites[0].id);
   else{missingSite=true;render();return;}
  }
  if(epoch===generation&&openPublishing&&opened)await run(showDestination,'loading');
 }
 function waitForPreparation(){
  if(preparationTimer!==null||session?.preparation?.state!=='preparing')return;
  const epoch=generation;
  preparationTimer=setTimeout(async()=>{
   preparationTimer=null;
   try{
    if(document.hidden||busy)return;
    const result=await request('preparation',undefined,{signal:controller.signal});
    if(epoch!==generation)return;
    if(result.preparation?.state==='preparing'){
     session.preparation=result.preparation;
     const status=document.querySelector('[data-website-preparation]');
     if(status){const message=preparationMessage(session.preparation);if(status.textContent!==message)status.textContent=message;}
     return;
    }
    if(result.preparation?.state!=='ready'){
     session.preparation=result.preparation;render();return;
    }
    // Only the workspace produces saved files. This view checks its receipt,
    // then refreshes the file list once when preparation finishes.
    const page=await request('list',{limit:100},{signal:controller.signal});
    if(epoch!==generation)return;
    session.preparation=result.preparation;sites=page.items;nextSite=page.next;error='';
    if(!opened)await initialPage();
    else if(!form&&!dirty&&!destinationDirty)render();
   }catch(reason){
    if(epoch===generation&&reason.name!=='AbortError'){
     session.preparation={state:'failed'};error=reason.message||tr('failed');render();
    }
   }finally{if(epoch===generation)waitForPreparation();}
  },2000);
 }
 async function load({id=null,publishing=false}={}){
  clear();const epoch=generation;controller=new AbortController();
  const result=await request('session',undefined,{signal:controller.signal});
  if(epoch!==generation)return;
  session=result;onSession(session);sites=session.sites??[];nextSite=session.next??null;
  requestedSite=id??/^#\/websites\/([a-f0-9-]{36})\//.exec(location.hash)?.[1]??null;openPublishing=publishing;
  await initialPage();waitForPreparation();
 }
 function clear(){
  recovery.reset();sourcePane.reset();versions.reset();mediaFiles.reset();cookies.reset();scripts.reset();cloudflare.reset();releases.reset();discovery.reset();review.reset();lifecycle.reset();
  waitingView=null;openingAfterFence=false;
  presentation.close();
  viewport.reset();
  feeds.clear();
  figures.reset();
  conflictingPage=null;awaitingAccess=false;conflicts.select(null);
  clearTimeout(preparationTimer);preparationTimer=null;missingSite=false;requestedSite=null;openPublishing=false;pendingCanvas=null;clearTimeout(canvasTimer);canvasTimer=null;generation++;folder.reset();menu.reset();siteMenu.reset();sizeMenu.reset();components.reset();recordings.reset();pagesPanel.reset();gallery.reset();picker.reset();destinationForm.reset();forgetSelection();resetPreview();controller?.abort();controller=null;clearInterval(timer);timer=null;mode='visual';session=null;opened=null;sites=[];nextSite=null;destination=null;destinationDirty=false;plan=null;form=null;dirty=busy=stale=false;html=css=error='';undo=[];redo=[];historyBytes=0;onDirty(false);
 }
 function historyEntry(){return {html,css,sourceStamp:opened?.sourceStamp,selection:canvasSelection(document.getElementById('website-files-canvas')?.contentDocument)};}
 function checkpoint(force=false){const now=Date.now();if(force||now-lastCheckpoint>350||!undo.length){flushCanvas();undo.push(historyEntry());historyBytes+=html.length+css.length;while(undo.length>50||historyBytes>8*1024*1024&&undo.length>1){const oldest=undo.shift();historyBytes-=oldest.html.length+oldest.css.length;}lastCheckpoint=now;}redo=[];gallery.trimHistory(html,undo.toReversed());}
 const authoredHTML=doc=>serializeWebsiteHTML(doc,html,()=>sourceNote());
 // A change to the page's parts is made in the page shown in the canvas when it shows the current text:
 // the canvas is not loaded again. Otherwise it is made in the page text and the canvas follows.
 // What a link can go to: the website's pages, from the page being edited.
 function linkContext(){return {pages:opened.site.pages.map(page=>({path:page.path,title:page.title})),path:opened.path,base:baseURL()};}
 function documentChange(operation){
  flushCanvas();checkpoint(true);
  const live=liveCanvas();
  if(live){operation(live);pendingCanvas=live;flushCanvas();render();return;}
  const document=websiteHTML(html);operation(document);html=authoredHTML(document);changed();render();
 }
 function liveCanvas(){
  const frame=document.getElementById('website-files-canvas');
  return canvasLoaded&&canvasLoaded.frame===frame&&mode==='visual'&&!docked()&&!stale&&canvasLoaded.html===html&&canvasLoaded.url===canvasURL()?frame.contentDocument:null;
 }
 // Before the editor is drawn again its live canvas and Edit section are set aside, moved (not
 // copied) so the page in the canvas is not loaded again; bind() puts them back when they still fit.
 function keepCanvas(){
  // A canvas set aside by a drawing that never reached bind() is let go.
  if(keptCanvas){keptCanvas.holder.remove();keptCanvas=null;visual?.destroy();visual=null;canvasLoaded=null;}
  const frame=document.getElementById('website-files-canvas'),body=document.getElementById('website-inspector-body');
  if(frame&&canvasLoaded?.frame===frame)shownWindow={path:opened?.path,id:windowShown(frame.contentDocument)};
  if(!frame||!body||canvasLoaded?.frame!==frame||typeof frame.parentNode.moveBefore!=='function')return;
  const holder=document.createElement('div');holder.hidden=true;holder.dataset.websiteKeptCanvas='';document.documentElement.append(holder);
  holder.moveBefore(frame,null);const parts=[...body.childNodes];for(const part of parts)holder.moveBefore(part,null);
  keptCanvas={holder,frame,parts};
 }
 // Every picture of the website is chosen in the same dialog: one it already has, or a new file.
 const choosePicture=options=>chooseSitePicture({...options,request,t:tr,pin:()=>({siteId:siteId(),expectedRevision:opened.site.revision}),previewURL:name=>canvasURL(name),
  // The chooser closes first; the organizer opens once the step that opened the chooser has finished.
  organize:()=>void (async()=>{await Promise.resolve();while(busy&&running)await running.catch(()=>{});await command('media-files');})()});
 // The page's content in the canvas, made editable with its tools. It runs when the canvas loads and
 // again when an undo or redo step replaces the content in the same document.
 function bindCanvasContent(doc){
  editWebsiteCanvas(doc);components.bindCanvas(doc);
  const inspector=document.querySelector('[data-website-visual-inspector]');
  visual=bindWebsiteVisual({linkContext,choosePicture,document:doc,inspector,t:tr,layerDrag:hierarchy.canvasDrag,pictures:opened.site.pictures??[],stylesheetPath:opened.site.cssPath,uploadPicture:file=>gallery.addPicture(file),galleryPictures:{add:(doc,files)=>gallery.newFigures(doc,files),use:(doc,items)=>gallery.siteFigures(doc,items),prepare:(doc,grid)=>gallery.prepare(doc,grid),
   // A lab book gallery's look is saved by the service, which writes its markup; the page then follows.
   // Quick changes wait for each other: a save starting while another task runs would otherwise be skipped.
   saveLook:body=>{lookSaves=lookSaves.then(async()=>{while(busy&&running)await running.catch(()=>{});await run(async()=>{adoptRelated(await request('gallery/source-look',{siteId:siteId(),expectedRevision:opened.site.revision,path:opened.path,...body},{signal:controller?.signal}));render();});}).catch(()=>{});return lookSaves;}},resource:recoveredResource,revealInspector:()=>{if(layout.inspector)showInspector(true);},
   menuTarget:menuCanvasTarget,openMenu:nav=>void run(()=>openMenu(nav.dataset.websiteMenuId??null)),
  getWidth:viewport.width,previewWidth:viewport.previewWidth,getRanges:()=>opened.site.breakpoints??defaultBreakpoints(),manageRanges:()=>void run(manageBreakpoints).catch(()=>{}),
  beforeChange:()=>checkpoint(true),change:()=>canvasInput(doc),getCSS:()=>css,setCSS:value=>{css=value;changed();},stylesheet:canvasSheet(doc),getViewport:viewport.breakpoint,onSelect:item=>{
   selected=item?.path??null;hierarchy.selection(selected);components.selection();sourcePane.fromCanvas(selected);
   const control=inspector.parentElement.querySelector('[data-placement-context]');
   if(control)control.hidden=!presentationBlock(blockAt(doc,selected));
   const feedControl=inspector.parentElement.querySelector('[data-feed-context]');
   if(feedControl)feedControl.hidden=!blockAt(doc,selected)?.closest('[data-website-feed]');
   const nav=menuCanvasTarget(blockAt(doc,selected)),menuControl=inspector.parentElement.querySelector('[data-menu-context]');
   if(menuControl){menuControl.hidden=!nav;menuControl.dataset.menuId=nav?.dataset.websiteMenuId??'';inspector.hidden=Boolean(nav);}
  }});
  inspector.parentElement.querySelector('[data-menu-context]')?.remove();
  inspector.insertAdjacentHTML('beforebegin',button('menuEdit','menu','data-menu-context hidden'));
  inspector.parentElement.querySelector('[data-placement-context]')?.remove();
  inspector.insertAdjacentHTML('beforebegin',button('placementTitle','presentation','data-placement-context hidden'));
  inspector.parentElement.querySelector('[data-feed-context]')?.remove();
  inspector.insertAdjacentHTML('beforebegin',button('feedEdit','feeds','data-feed-context hidden'));
  doc.body.addEventListener('beforeinput',()=>checkpoint());doc.body.addEventListener('input',()=>canvasInput(doc));
  void withdrawn.mark(doc,{signal:controller?.signal});
  markUpdatingPlaces(doc,updating,tr);
  showLogos(doc);
 }
 // The logos the page will publish with, where it will show them; never saved.
 function showLogos(doc){markWebsiteLogos(doc,{home:opened?.websiteLogos??[],homeOptions:opened?.websiteLogoOptions,page:opened?.path??'index.html'});}
 // An undo or redo step is shown in the page already in the canvas: nothing is loaded, and the
 // page's pictures and stylesheet are not fetched again (the document keeps what it has loaded).
 // The page ends, as when published, with the line Observanda adds; it is never saved.
 const canvasCredit=source=>showCanvasCredit(source,opened?.credit,tr('canvasCredit'));
 // A pop-up window open for editing stays open when the page is shown again, after an undo step or a save.
 const windowShown=doc=>doc?.querySelector('[popover][id]:popover-open')?.id??null;
 function showWindow(doc,id){const popup=id&&doc.getElementById(id);if(popup?.matches('[popover]')&&!popup.matches(':popover-open'))popup.showPopover();}
 function refillCanvas(){
  const frame=canvasLoaded?.frame,doc=frame?.contentDocument;
  if(!doc||!frame.isConnected||mode!=='visual'||docked()||stale||canvasLoaded.docked||canvasLoaded.url!==canvasURL())return;
  const draft=sourcePane.accepted(),key=img=>img.getAttribute('src')+'\n'+(img.getAttribute('srcset')??''),shown=new Map();
  for(const img of doc.querySelectorAll('img')){if(!shown.has(key(img)))shown.set(key(img),[]);shown.get(key(img)).push(img);}
  const windowId=windowShown(doc);visual?.destroy();visual=null;
  // A picture already shown keeps its element, which holds the loaded picture: in the parsed page it
  // stands in as a mark (a new element would start loading the picture), then takes the mark's place
  // with only the attributes that differ changed.
  const kept=[];
  loadWebsiteCanvas(doc,draft.html,draft.css,canvasSheet(doc),recoveredResource,source=>{
   for(const img of [...source.querySelectorAll('img')]){
    const prior=shown.get(key(img))?.shift();if(!prior)continue;
    const mark=source.createElement('template');mark.dataset.observandaKeptImage=String(kept.length);
    kept.push({prior,attributes:[...img.attributes].map(({name,value})=>[name,value])});img.replaceWith(mark);
   }
   canvasCredit(source);
  });
  for(const mark of [...doc.querySelectorAll('template[data-observanda-kept-image]')]){
   const {prior,attributes}=kept[Number(mark.dataset.observandaKeptImage)],names=new Set(attributes.map(([name])=>name));
   for(const {name} of [...prior.attributes])if(!names.has(name))prior.removeAttribute(name);
   for(const [name,value] of attributes)if(prior.getAttribute(name)!==value)prior.setAttribute(name,value);
   mark.replaceWith(prior);
  }
  showWindow(doc,windowId);
  canvasLoaded={...canvasLoaded,html:draft.html,css:draft.css};
 }
 function restoreCanvas(){
  const kept=keptCanvas;keptCanvas=null;if(!kept)return false;
  const slot=document.getElementById('website-files-canvas'),body=document.getElementById('website-inspector-body');
  const fits=slot&&body&&slot!==kept.frame&&mode==='visual'&&!stale&&canvasLoaded?.frame===kept.frame&&canvasLoaded.url===canvasURL()&&canvasLoaded.docked===docked()&&canvasLoaded.html===sourcePane.accepted().html;
  if(!fits){visual?.destroy();visual=null;if(canvasLoaded?.frame===kept.frame)canvasLoaded=null;kept.holder.remove();return false;}
  slot.parentNode.moveBefore(kept.frame,slot);slot.remove();
  body.replaceChildren();for(const part of kept.parts)body.moveBefore(part,null);kept.holder.remove();
  return true;
 }
 // The shared button styles are in when their own rule is: a section's rule naming .website-button is not them.
 const buttonRule=buttonCSS.trim().slice(0,buttonCSS.trim().indexOf('}')),hasButtonStyles=()=>css.includes(buttonRule);
 function ensureStyle(doc){const url=baseURL(opened.site.cssPath);if(![...doc.querySelectorAll('link[rel="stylesheet"]')].some(link=>{const href=link.dataset.observandaEditorStylesheet??link.getAttribute('href');return href!==null&&new URL(href,baseURL()).href===url;})){const link=doc.createElement('link');link.rel='stylesheet';link.href='../'.repeat(opened.path.split('/').length-1)+opened.site.cssPath;doc.head.append(link);}}
 function downloadDialog(place=null){
  flushCanvas();const doc=websiteHTML(html),site=opened,original=html;
  const current=()=>opened===site&&html===original&&!stale;
  openDownloadDialog({doc,at:place?null:blockAt(doc,selected),place:place&&(node=>place(doc,node)),t:tr,path:site.path,site:site.site,request,notify,
   // Removing an unused file gives the site a new revision; the open page keeps working on it.
   removed:revision=>{if(opened===site)opened={...opened,site:{...opened.site,revision}};},
   apply:value=>{if(!current()){notify(tr('changed'),true);return;}checkpoint(true);html=authoredHTML(value);changed();render();},
   upload:async(value,file)=>{
    if(!current())throw Error(tr('changed'));
    const header=new TextEncoder().encode(JSON.stringify({siteId:site.site.id,expectedRevision:site.site.revision,path:site.path,historyKey,html:serializeWebsiteHTML(value),css,name:file.name})),size=new Uint8Array(4);
    new DataView(size.buffer).setUint32(0,header.length);
    const result=await request('downloads/save',new Blob([size,header,file],{type:'application/octet-stream'}));
    await recovery.forget({saved:true});checkpoint(true);adopt(result,{savedCheckpoint:true});render();
   }});
 }
 // The number of records of a list or saved search, kept current in the preview and the published website.
 function recordCountDialog(place=null){
  flushCanvas();const doc=websiteHTML(html),site=opened,original=html;
  const current=()=>opened===site&&html===original&&!stale;
  openRecordCountDialog({doc,at:place?null:blockAt(doc,selected),place:place&&(node=>place(doc,node)),t:tr,site:site.site,request,
   apply:value=>{if(!current()){notify(tr('changed'),true);return;}checkpoint(true);html=authoredHTML(value);changed();render();}});
 }
 // place, when given, puts a new element at the spot it was dropped (see addElement).
 // A dialog works on the page as it is now: edits still on their way from the canvas are written first.
 function blockDialog(edit,style='',place=null){
  flushCanvas();const doc=websiteHTML(html),site=opened,original=html;
  const current=()=>opened===site&&html===original&&!stale;
  return edit({doc,at:place?null:blockAt(doc,selected),place:place&&(node=>place(doc,node)),t:tr,path:site.path,directory:directory(),pages:site.site.pages,current,apply:value=>{
   if(!current()){notify(tr('changed'),true);return;}
   checkpoint(true);if(style){ensureStyle(value);if(!css.includes(style))css+=style;}html=authoredHTML(value);changed();render();
  }});
 }
 async function save(){
  if(sourcePane.pending&&!await sourcePane.check())throw Error(tr('sourceCorrect'));
  flushCanvas();if(!opened||!dirty)return opened;if(stale)throw Error(tr('changed'));
  await recovery.settled();
  const submitted={html,css},epoch=generation,data={siteId:siteId(),expectedRevision:opened.site.revision,path:opened.path,historyKey,recovery:recovery.ref(),...submitted};
  // The pictures to send are found in the page text being saved, where they have their own names.
  const upload=gallery.body(data,data.path,websiteHTML(submitted.html));let value;
  try{value=await request(upload?'save-pictures':'save',upload??data,{signal:controller?.signal});}
  catch(reason){
   if(epoch===generation&&dirty)recovery.edited();
   // A refused save is not always a newer website: the page may have removed or changed lab book
   // content, which only its own controls can do. The draft stays on screen to be put right.
   if(reason.code==='CONFLICT'&&await protectedChange(data))throw Object.assign(Error(tr('protectedSave')),{code:'WEBSITE_PROTECTED_CONTENT'});
   throw reason;
  }
  if(epoch!==generation||data.siteId!==siteId()||data.path!==opened?.path)return;
  if(upload)gallery.acknowledged(websiteHTML(submitted.html),data.path);
  await recovery.forget({saved:true});
  flushCanvas();
  const newer=html!==submitted.html||css!==submitted.css;
  if(newer&&opened.sourceStamp!==value.sourceStamp)updateFromSaved(value);
  else if(newer){opened=value;stale=false;error='';changed();}
  else{
   const shown=canvasLoaded?.html===submitted.html&&canvasLoaded.url===canvasURL();
   adopt(value,{savedCheckpoint:true});
   // The canvas already shows what was saved; the service only writes the same page in its own form. A save that
   // changes the site's styles gives a new address stamp, and the canvas keeps the one it has (the service goes on
   // serving the current files there), so it is not loaded again.
   if(shown&&!upload){canvasLoaded.html=html;canvasLoaded.css=css;canvasLoaded.url=canvasURL();}
  }
  return value;
 }
 // The service checks the refused page against the saved website it was opened from: a newer website
 // is refused there too, so only a page that changed protected content gets this answer.
 async function protectedChange(data){
  try{
   const result=await request('source/check',{siteId:data.siteId,expectedRevision:data.expectedRevision,path:data.path,html:data.html,css:data.css},{signal:controller?.signal});
   return result.diagnostic?.kind==='html'&&result.diagnostic.reason==='protectedStructure';
  }catch{return false;}
 }
 async function saveAuthoring(){
  if(figures.dirty())await figures.action('apply');
  if(menu.dirty())await menu.save();
  if(pagesPanel.dirty())await pagesPanel.save();
  await save();
 }
 async function manageBreakpoints(){
  if(!await beforeLeave(true))return;
  const base=opened,trigger=document.activeElement,{editWebsiteBreakpoints}=await import('./website-breakpoint-editor.js');
  const current=()=>opened===base&&!stale;
  const command=async(operation,ranges,reviewId)=>{
   if(!current())throw Error(tr('changed'));
   const result=await request('breakpoints/'+operation,{siteId:base.site.id,path:base.path,expectedRevision:base.site.revision,ranges,reviewId},{signal:controller.signal});
   if(!current())throw Error(tr('changed'));return result;
  };
  editWebsiteBreakpoints({site:base.site,t:tr,current,trigger,signal:controller.signal,review:ranges=>command('review',ranges),
   apply:async(ranges,reviewId)=>{const result=await command('apply',ranges,reviewId);adoptRelated(result);render();}});
 }
 // A step that needs the saved pages (the website menu, written into every page) asks to save first, in its own words.
 // A step inside the editor (another page, a site tool) continues after saving; only leaving the editor leaves.
 async function beforeLeave(fromAction=false,{question=fromAction?'saveBeforeContinue':'saveBeforeLeave',action=fromAction?'saveFirst':'save'}={}){
  // Back waits for a change being made, but not for a screen that is only loading: leaving stops it.
  if(busy&&!onlyOpening()&&!fromAction)return false;
  if(recordings.dirty()){if(!await confirmAction(tr('recordingDiscard'),{action:'discard'}))return false;await recovery.forget();recordings.reset();}
  if(figures.dirty()&&!figures.canSave()){if(!await confirmAction(tr('discardConfirm'),{action:'discard'}))return false;figures.reset();onDirty(dirty);}
  if(!dirty&&!destinationDirty&&!menu.dirty()&&!pagesPanel.dirty()&&!figures.dirty())return true;
  if(!await confirmAction(tr(question),{action}))return false;
  if(figures.dirty())await figures.action('apply');
  if(dirty)await save();if(destinationDirty)await saveDestination();if(menu.dirty())await menu.save();if(pagesPanel.dirty())await pagesPanel.save();return true;
 }
 async function discard(){
  if(figures.dirty()&&!await confirmAction(tr('discardConfirm'),{action:'discard'}))return false;
  if((dirty||menu.dirty()||pagesPanel.dirty()||recordings.dirty()||destinationDirty)&&!await confirmAction(tr('discardConfirm'),{action:'discard'}))return false;
  if(!opened)return true;
  // Read the replacement first. A failed read leaves the editable draft intact.
  const current=opened,replacement=await request('open',{siteId:siteId(),path:opened.path},{signal:controller?.signal});if(opened!==current)return false;
  await recovery.forget();
  menu.reset();pagesPanel.reset();components.reset();picker.reset();gallery.reset();recordings.reset();forgetSelection();resetPreview();
  figures.reset();repository.reset();destinationForm.reset();destinationDirty=false;destination=null;mode='visual';adopt(replacement);render();return true;
 }
 function updateFromSaved(value){
  flushCanvas();
  awaitingAccess=false;
  components.reset();picker.reset();
  for(const dialog of document.querySelectorAll('dialog.website-author-dialog'))dialog.close();
  if(mode==='media'){recordings.reset();mode='visual';}
  if(!dirty){adopt(value);render();return;}
  if(opened.pageId&&opened.pageId!==value.pageId){hideUnverifiedPage(false,null,'changedPageAccess');return;}
  const protectedMedia=Boolean(opened.protectedFiles?.length||value.protectedFiles?.length);
  const simple=protectedMedia&&opened.sourceStamp!==value.sourceStamp?null:rebaseWebsitePlacements(opened.html,html,value.html);
  const style=css===opened.css?value.css:value.css===opened.css||css===value.css?css:null;
  let result=simple===null||style===null?null:{html:simple,css:style};
  if(!result){
   const review=websiteConflictReview(opened,{html,css},value);
   if(!review){hideUnverifiedPage(false,null,'changedPageAccess');return;}
   if(review.rows.length){conflicts.select(review);hideUnverifiedPage(false,value);return;}
   result=review.result();if(!result){hideUnverifiedPage(false,null,'changedPageAccess');return;}
  }
  adoptMerge(value,result);render();
 }
 function adoptMerge(value,result){
  adopt(value);
  if(value.html!==result.html||value.css!==result.css){
   checkpoint(true);html=result.html;css=result.css;changed();
   // The writing carried onto the newer page is the draft now: its recovery copy is made again on that page,
   // in place of the copy made on the earlier one, which the service keeps from being overwritten.
   void recovery.forget().then(()=>recovery.edited(),reason=>notify(reason.message,true));
  }
 }
 async function poll(){
  if(checkBusy||busy||!opened||document.hidden)return;const epoch=generation,id=siteId(),revision=opened.site.revision;checkBusy=true;
  const samePage=()=>epoch===generation&&id===siteId()&&revision===opened?.site.revision;
  try{
   const observed=opened,path=observed.path;
   const current=await request('version',{siteId:id,path,expectedRevision:revision},{signal:controller.signal});
   if(!samePage())return;
   // Copies still updating are marked where the page shows them; the marks go as the copies arrive.
   updating=new Set(Array.isArray(current.updating)?current.updating:[]);markUpdatingPlaces(document.getElementById('website-files-canvas')?.contentDocument,updating,tr);
   if(opened!==observed||busy)return;
   if(openingAfterFence){
    const value=await request('open',{siteId:id,path},{signal:controller.signal});
    if(!samePage()||busy)return;openingAfterFence=false;adopt(value);render();
    if(openPublishing)await run(showDestination,'loading');return;
   }
   if(current.revision===conflictingPage?.site.revision)return;
   if(current.revision!==revision){
    if(!stale&&mode==='visual'&&!sourcePane.pending&&!form&&!document.querySelector('dialog[open]')&&opened.surfaceStamp&&opened.surfaceStamp===current.surfaceStamp&&current.site?.revision===current.revision){
     opened={...opened,site:current.site};plan=null;onSite(current.site);
     const at=sites.findIndex(site=>site.id===id);if(at>=0)sites[at]=current.site;
     pageFinder.refresh();
     const heading=document.querySelector('.website-workspace-heading h1');if(heading)heading.textContent=current.site.name;
     const option=document.querySelector('[data-website-file-site]')?.selectedOptions[0];if(option)option.textContent=current.site.name;
     paintStatus();return;
    }
    if(!stale||conflictingPage)hideUnverifiedPage(true);
    const page=opened.path,value=await request('open',{siteId:id,path:page},{signal:controller.signal});
    if(samePage()&&opened.path===page){
     if(mode==='source-gallery')await figures.recover(value);
     if(samePage()&&opened.path===page)updateFromSaved(value);
    }
   }else if(awaitingAccess){
    if(mode==='source-gallery')await figures.recover(opened);
    awaitingAccess=stale=false;error='';render();
   }else{await picker.revalidate({signal:controller.signal});await presentation.revalidate(controller.signal);if(mode==='source-gallery')await figures.revalidate();}
  }catch(reason){
   if(reason.name==='AbortError'||!samePage())return;
   if(mode==='source-gallery'&&['GALLERY_EDIT_CONFLICT','NOT_FOUND'].includes(reason.code)){
    hideUnverifiedPage(false);awaitingAccess=false;error=tr('galleryConcurrent');paintStatus();
   }else if(mode==='source-gallery'||['CONFLICT','PUBLICATION_PERMISSIONS_CHANGED','WEBSITE_CHANGED','ACCESS_LOCKED','AUTH'].includes(reason.code))hideUnverifiedPage(true);
   else{error=reason.message||tr('failed');paintStatus();}
  }
  finally{checkBusy=false;}
 }
 function siteSelector(inGroup=false){
  if(!sites.length)return '';
  const choose=opened?'':'<option value="" selected disabled>'+esc(tr('chooseSite'))+'</option>';
  const options=sites.map(site=>'<option value="'+esc(site.id)+'" '+(site.id===siteId()?'selected':'')+'>'+esc(site.name+(site.publication?.pending?' · '+tr('publicationPendingShort'):''))+'</option>').join('');
  const select='<select class="website-file-select" data-website-file-site aria-label="'+esc(tr('site'))+'">'+choose+options+'</select>';
  // In the editor bar each place shows its own short name, so the website and its page never read as one choice.
  return (inGroup?'<label class="website-place"><span class="website-place-name" aria-hidden="true">'+esc(tr('site'))+'</span>'+select+'</label>':'<label>'+esc(tr('site'))+' '+select+'</label>')+(nextSite?button('more','sites-more'):'');
 }
 // The places in the bar: which website and which page is open.
 function siteToolbar(){
  return '<div class="website-bar-places">'+siteSelector(true)+siteMenuView()+pageFinder.button()+iconButton('addPage','new-page')+'</div>';
 }
 // Creating and managing websites; publishing has its own panel.
 function siteMenuView(){
  const dots='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
  return siteMenu.view({label:tr('sitesMenu'),summary:dots,icon:true,className:'website-sites-menu',groups:[{label:tr('site'),items:button('create','new')+button('lifeManageSite','manage-site')}]});
 }
 // Every publishing step in one docked panel, in the order they are taken.
 // Whether the open website has changes its last publication does not show. Saving a lab book record
 // changes the website's draft by itself, so the author is told here, beside Save, on the Publish button and in the
 // list of websites. Read again whenever the saved website changes.
 function publicationState(){
  const site=opened?.site;if(!site)return null;
  const key=site.id+'@'+site.revision;
  if(publicationKey!==key){
   publicationKey=key;publication=null;
   request('release/pending',{siteId:site.id}).then(value=>{
    if(publicationKey!==key)return;publication=value;
    const listed=sites.find(item=>item.id===site.id);if(listed)listed.publication=value;render();
   }).catch(()=>{});
  }
  return publication;
 }
 // The publication state in words: the full sentence for the Publish panel, or a few words for the editor bar.
 function publicationText(state,brief=false){
  const date=state.publishedAt?new Intl.DateTimeFormat(document.documentElement.lang||undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(state.publishedAt)):'';
  const [full,short]=state.withdrawn?['publicationWithdrawn','publicationBarWithdrawn']:!state.published?['publicationNever','publicationBarNever']:state.pending?['publicationPending','publicationBarPending']:['publicationCurrent','publicationBarCurrent'];
  return tr(brief?short:full,{date}).trim();
 }
 function publicationNotice(){
  const state=publicationState();if(!state)return '';
  const records=state.pending&&state.records?'<p>'+esc(tr('publicationPendingRecords',{count:state.records}))+'</p>':'';
  return '<div class="website-publication-state" role="status"'+(state.pending?' data-pending':'')+'><p>'+esc(publicationText(state))+'</p>'+records+'</div>';
 }
 // Beside the save state, the editor bar always says whether the saved website is published and whether the
 // published copy shows it, so a published website never looks unpublished. The full sentence is its tooltip.
 function publicationStatus(){
  const state=publicationState();if(!state)return '';
  return '<p class="website-publication-status" id="website-publication-status" data-website-publication-status'+(state.pending?' data-pending':'')+' title="'+esc(publicationText(state))+'">'+esc(publicationText(state,true))+'</p>';
 }
 function publishButton(){
  const state=publicationState();
  // The button keeps its name; the publication state shown beside Save is its description.
  return '<button type="button" class="button" data-action="website-files-publish-panel" aria-pressed="'+(mode==='publish')+'"'+(state?.pending?' data-publication-pending':'')+(state?' aria-describedby="website-publication-status"':'')+'>'+esc(tr('publishOpen'))+'</button>';
 }
 // The website's own scripts that run once it is published, named before it is sent anywhere.
 function scriptsPublished(){
  const value=opened?.site?.scripts;if(!value?.enabled||!value.files.length&&!value.origins.length)return '';
  const rows=(value.files.length?'<li>'+esc(tr('scriptsPublishFiles',{names:value.files.join(', ')}))+'</li>':'')+(value.origins.length?'<li>'+esc(tr('scriptsPublishOrigins',{origins:value.origins.join(', ')}))+'</li>':'');
  return '<section class="website-publish-group" data-website-publish-scripts><h3>'+esc(tr('scriptsPublishTitle'))+'</h3><p class="hint">'+esc(tr('scriptsPublishHelp'))+'</p><ul>'+rows+'</ul></section>';
 }
 // Page security: whether each published page carries a policy that lets it load only what it uses.
 // Its confirmation is shown in its own group, as side panels do, never in the editor bar.
 let pageSecurityMessage='';
 function pageSecurityView(){
  if(!opened)return '';const on=opened.site.pageSecurity===true;
  return '<section class="website-publish-group" data-website-page-security-group><h3>'+esc(tr('pageSecurityTitle'))+'</h3>'+
   '<label class="website-scripts-switch"><input type="checkbox" role="switch" data-website-page-security aria-describedby="website-page-security-help"'+(on?' checked':'')+'> '+esc(tr('pageSecurityEnable'))+'</label>'+
   '<p class="hint" id="website-page-security-help">'+esc(tr(on?'pageSecurityOnHelp':'pageSecurityOffHelp'))+'</p>'+
   '<p role="status" data-website-page-security-status>'+esc(pageSecurityMessage)+'</p></section>';
 }
 function publishPanelView(){
  const step=(key,operation,text,extra='')=>'<li>'+button(key,operation,extra)+'<p class="hint">'+esc(tr(text))+'</p></li>';
  const group=(title,rows)=>'<section class="website-publish-group"><h3>'+esc(tr(title))+'</h3><ul>'+rows+'</ul></section>';
  return '<section class="panel website-publish-panel"><h2>'+esc(tr('publishOpen'))+'</h2><p class="hint">'+esc(tr('publishPanelHelp'))+'</p>'+publicationNotice()+
   // The open page on its own comes first, in view as the panel opens: the quick way to put one saved change online.
   group('publishGroupPage','<li>'+pagePublish.button()+pagePublish.hintView()+'</li>')+
   group('publishGroupWhere',step('destination','destination','destinationText'))+
   group('publishGroupCheck',step('checkWebsite','check-website','checkWebsiteText')+step('reviewTitle','review','reviewText')+step('discoveryTitle','discovery','discoveryText'))+
   scriptsPublished()+pageSecurityView()+
   group('publishGroupSend',step('publishUpdate','publish-update','publishUpdateText','data-website-file-requires-clean')+step('folderPublish','folder','folderPublishText')+step('download','download','downloadText','data-website-file-requires-clean'))+
   group('publishGroupHistory',step('releasesTitle','releases','releasesText'))+'</section>';
 }
 // Before a website is open: what to do next, with archived websites in the same panel.
 function unopenedView(){
  const state=session.preparation?.state,archived=button('lifeArchivedSites','archived-sites');
  if(state==='preparing')return '<p role="status" data-website-preparation>'+esc(preparationMessage(session.preparation))+'</p>'+archived;
  if(state==='cancelled')return '<section class="panel"><p role="status">'+esc(tr('preparationCancelled'))+'</p><div class="inline-actions">'+button('resumePreparation','resume-preparation')+archived+'</div></section>';
  if(missingSite||state!=='ready'){
   const message=missingSite?'unavailable':state==='failed'?'preparationFailed':'workspaceCheck';
   return '<section class="panel">'+(error?'':'<p>'+esc(tr(message))+'</p>')+'<div class="inline-actions">'+button('create','new')+button('retry','retry')+archived+'</div></section>';
  }
  return '<section class="panel"><p>'+esc(tr('noWebsite'))+'</p><div class="inline-actions">'+button('create','new')+archived+'</div></section>';
 }
 // The name of the task on screen, for the heading and an open tool panel.
 function taskLabel(){return ({publish:'publishOpen',menu:'menu',regions:'regions',exchange:'designExchange',preview:'preview',pages:'pagePanel',media:'recordings',mediaFiles:'mediaFiles',cookies:'cookies',scripts:'scripts',cloudflare:'cloudflare',destination:'destination',folder:'folderPublish','source-gallery':'galleryFromEntries','publish-review':remoteEdition==='withdrawal'?'releaseWithdraw':'publishUpdate','publish-choose':'publishUpdate',releases:'releasesTitle',discovery:'discoveryTitle',review:'reviewTitle'})[mode]??'title';}
 function view({leave=false}={}){
  flushCanvas();keepCanvas();keepSheet();keepPanelScroll();
  // Without the application's title bar (the editor opened on its own), the bar holds the way back.
  const back=leave?'<button type="button" class="button subtle website-leave" data-action="website-files-back" aria-label="'+esc(tr('workspace'))+'" title="'+esc(tr('workspace'))+'"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>':'';
  if(!session)return back+'<p role="status">'+esc(tr('loading'))+'</p>';
  const title=opened?.site.name??tr('title');
  const composing=mode==='source-gallery';
  const choosingTarget=mode==='publish-choose'||mode==='publish-review';
  const authoring=opened&&!form&&!stale&&!composing&&!choosingTarget&&!['menu','regions','exchange','destination','folder'].includes(mode);
  const currentTask=taskLabel();
  // Save, preview and one way to publish: the Publish panel holds every publishing step.
  // While the saved website is previewed, the same button takes the author back to editing, in the same place.
  const headerActions=authoring?'<div class="website-primary-actions">'+brief('save','saveShort','save','data-website-file-requires-clean')+(mode==='preview'?brief('previewLeave','previewLeaveShort','visual','aria-pressed="true"'):brief('preview','previewShort','preview','data-website-file-requires-clean'))+publishButton()+'</div>':'';
  // Inside the application the title bar holds Help with this task; the editor on its own, before a workspace
  // is open, keeps the same control in its own bar.
  const utilities=leave?'<div class="website-workspace-utilities"><button type="button" class="button subtle website-icon-button" data-action="context-help" aria-haspopup="dialog" aria-label="'+esc(t('experience','contextHelp'))+'" title="'+esc(t('experience','contextHelp'))+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8"/><path d="M12 17.2h.01"/></svg></button></div>':'';
  let body,tools='';
  if(stale)body=conflictingPage?conflicts.view():awaitingAccess?'<section class="panel"><h2>'+esc(tr('savedPageWaiting'))+'</h2><p>'+esc(tr('savedPageWaitingDetail'))+'</p>'+button('retry','check-access')+'</section>':'';
  else if(form)body=formView();
  else if(mode==='lifecycle')body=lifecycle.view();
  else if(!opened)body=unopenedView();
  else if(mode==='folder')body=button('closePreview','visual')+folder.view();
  else if(choosingTarget)body=publishUpdateView();
  else if(mode==='destination')body=destinationView();
  else if(docked()){body=editorView(panelView());tools=editorTools(true);}
  else if(composing)body=figures.view(picker.view());
  else if(mode==='preview')body='<div class="website-files-toolbar">'+button('prevPage','preview-back',step>0?'':'disabled')+button('nextPage','preview-forward',step<trail.length-1?'':'disabled')+viewport.controls()+'</div>'+viewport.frame('website-files-preview',tr('preview'));
  else{body=editorView();tools=editorTools(false);}
  // While authoring, one bar holds the website and page, the page tools, the save
  // state, search and help, and saving, preview and publishing.
  const places=authoring?'<nav class="website-page-controls" aria-label="'+esc(tr('site'))+'">'+siteToolbar()+'</nav>':'';
  const toolbar=!authoring&&!opened&&!form?siteSelector():'';
  // With no website open the editor is an ordinary page: the application's page frame and title, and
  // no task label repeating that title. So are the publishing steps, which are forms rather than the
  // page being edited. The editor's own full-width frame holds the page and the tools docked beside it.
  const unopened=!opened&&!stale,label=unopened&&currentTask==='title'?'':'<span class="website-task-label">'+esc(tr(currentTask))+'</span>';
  const ordinary=unopened||Boolean(opened)&&!stale&&!form&&(choosingTarget||mode==='destination'||mode==='folder');
  return (ordinary?'<div class="page-frame" data-page-width="column">':'')+'<fieldset class="website-file-controls" data-website-file-controls'+(ordinary?' data-website-page':'')+'><header class="website-workspace-heading'+(authoring||tools?' website-editor-bar':'')+'">'+back+'<div class="website-workspace-identity'+(authoring?' website-hidden-identity':'')+'">'+label+'<h1>'+esc(title)+'</h1></div>'+places+tools+(authoring||tools?'<div class="website-status-slot">':'')+'<p class="website-files-status" role="status" data-website-files-status></p>'+(authoring?publicationStatus()+pagePublish.statusView():'')+'<p class="website-files-message" data-website-recovery-status hidden></p><p class="website-files-message" data-website-files-notice hidden></p>'+(authoring||tools?'</div>':'')+utilities+headerActions+'</header>'+
   (toolbar?'<nav class="website-files-toolbar website-page-controls" aria-label="'+esc(tr('site'))+'">'+toolbar+'</nav>':'')+
   (opened&&!stale&&!form?'<div data-website-recovery></div>':'')+
   (!form&&draftPage()?'<p class="hint">'+esc(tr('draftNotice'))+'</p>':'')+
   button('reopen','reopen','data-website-files-reopen '+(stale&&!awaitingAccess&&!conflictingPage?'':'hidden'))+body+'</fieldset>'+(ordinary?'</div>':'');
 }
 function importIssues(){
  const result=form.issues;if(!result)return '';
  const rows=result.issues.map(item=>'<li>'+(item.file?'<code>'+esc(item.line?tr('importIssueLine',{file:item.file,line:item.line}):item.file)+'</code> ':'')+esc(tr(item.reason))+'</li>').join('');
  const more=result.issueCount>result.issues.length?'<p>'+esc(tr('importMore',{count:result.issueCount-result.issues.length}))+'</p>':'';
  return '<div class="website-import-issues" role="alert"><h3>'+esc(tr('importIssuesTitle'))+'</h3><p>'+esc(tr('importIssuesHelp'))+'</p><ul>'+rows+'</ul>'+more+'</div>';
 }
 function newWebsiteForm(){
  const source=form.source??'blank',choice=value=>'<label><input type="radio" name="website-import-source" data-website-import-source value="'+value+'"'+(source===value?' checked':'')+'>'+esc(tr('importSource_'+value))+'</label>';
  const folderField=source==='folder'?'<label>'+esc(tr('importFolder'))+'<input data-website-import-folder value="'+esc(form.folder??'')+'" required></label>'+(form.native?button('importChooseFolder','import-choose'):''):'';
  const zipField=source==='zip'?'<label>'+esc(tr('importZip'))+'<input type="file" data-website-import-zip accept=".zip,application/zip"'+(form.zipFile?'':' required')+'></label>'+(form.zipFile?'<p>'+esc(tr('importSelected',{name:form.zipFile.name}))+'</p>':''):'';
  const label=source==='blank'?'createSubmit':'importSubmit';
  return '<section class="panel website-page-form"><form data-website-files-form><h2>'+esc(tr('create'))+'</h2><div class="website-page-form-fields">'+field('name',form.name??'','required maxlength="160"')+'</div>'+
   '<fieldset class="website-import-choices"><legend>'+esc(tr('importStart'))+'</legend>'+choice('blank')+choice('folder')+choice('zip')+'</fieldset>'+(source==='blank'?starterChoice():'')+folderField+zipField+
   (source==='blank'?'':'<p>'+esc(tr('importHelp'))+'</p>')+importIssues()+
   '<div class="inline-actions"><button class="button primary" type="submit">'+esc(tr(label))+'</button>'+button('cancel','form-cancel')+'</div></form></section>';
 }
 async function loadImportChooser(){
  try{const capability=await request('import/chooser',{});if(form?.type==='new'){form.native=capability?.mode==='native';render();}}
  catch(error){if(['ACCESS_LOCKED','AUTH'].includes(error.code))throw error;if(form?.type==='new')form.native=false;}
 }
 function formView(){
  if(form.type==='design'){
   const name=field('designName',form.name,'required maxlength="160"');
   const remove=form.local?button('designKeep','design-keep')+button('designForget','design-forget'):'';
   return '<section class="panel website-page-form"><form data-website-files-form><h2>'+esc(tr('designManage'))+'</h2><code>'+esc(opened.path)+'</code><p>'+esc(tr('designHelp'))+'</p>'+name+'<div class="inline-actions"><button type="submit" class="button primary">'+esc(tr('designSave'))+'</button>'+remove+button('cancel','form-cancel')+'</div></form></section>';
  }
  if(form.type==='new')return newWebsiteForm();
  const isPage=form.type==='page',label=isPage?'addPage':'create';
  const name=field(isPage?'pageTitle':'name',isPage?form.title:'','required maxlength="160"');
  const path=isPage?field('pagePath',form.path,'required pattern="[a-zA-Z0-9_.\\/\\-]+[.]html"'):'';
  const inclusion=isPage?'<label>'+esc(tr('pageInclusion'))+'<select data-website-file-field="inclusion"><option value="private">'+esc(tr('pagePrivate'))+'</option><option value="included"'+(form.inclusion==='included'?' selected':'')+'>'+esc(tr('pageIncludeNext'))+'</option></select></label>':'';
  return '<section class="panel website-page-form"><form data-website-files-form><h2>'+esc(tr(label))+'</h2><div class="website-page-form-fields">'+name+path+inclusion+'</div>'+(isPage?pageStarters.view(form.pageStarter)+pageDesignChoice():starterChoice())+
   '<div class="inline-actions"><button class="button primary" type="submit">'+esc(tr(label))+'</button>'+button('cancel','form-cancel')+'</div></form></section>';
 }
 // A new website starts from a purpose: its pages, menu, regions and record lists.
 function starterChoice(){
  const starters=['blank','journal','portfolio','handbook','course','laboratory'],key=id=>'starter'+id[0].toUpperCase()+id.slice(1);
  // Each starter shows the home page it creates, in a sandboxed frame.
  const preview=id=>'<span class="website-starter-preview" aria-hidden="true"><iframe sandbox="" tabindex="-1" title="" data-starter-preview="'+id+'"></iframe></span>';
  return '<fieldset class="website-starters"><legend>'+esc(tr('starterChoose'))+'</legend>'+starters.map(id=>'<label class="website-starter">'+preview(id)+'<span class="website-starter-choice"><input type="radio" name="website-starter" data-website-file-field="starter" value="'+id+'"'+(id==='blank'?' checked':'')+'><span><strong>'+esc(tr(key(id)))+'</strong><span class="hint">'+esc(tr(key(id)+'Text'))+'</span></span></span></label>').join('')+'</fieldset>';
 }
 let starterTimer=null;
 // Starter and page layout previews are pages that do not exist yet. Each is kept briefly by
 // the server and shown from there, so its own styles apply in the frame (a frame written
 // from the app would inherit the app's style policy and lose them). Addresses are reused
 // for five minutes, well within the server's ten.
 const previewAddresses=new Map(),framePreviews=new WeakMap();
 function previewAddress(key,load){
  const hit=previewAddresses.get(key);if(hit&&Date.now()-hit.at<5*60*1000)return hit.address;
  if(previewAddresses.size>60)previewAddresses.clear();
  const address=load().catch(()=>{previewAddresses.delete(key);return null;});previewAddresses.set(key,{at:Date.now(),address});return address;
 }
 function showPreview(frame,key,load){
  const epoch=generation;framePreviews.set(frame,key);
  void previewAddress(key,load).then(url=>{if(url&&frame.isConnected&&epoch===generation&&framePreviews.get(frame)===key&&frame.getAttribute('src')!==url)frame.src=url;});
 }
 // Page layouts preview the new page in this website's own stylesheet.
 function paintPageStarters(){if(form?.type!=='page'||!opened)return;pageStarters.paint(document,{title:document.querySelector('[data-website-files-form] [data-website-file-field="pageTitle"]')?.value.trim()||tr('pageTitle'),css,show:(frame,html)=>showPreview(frame,'page:'+html,()=>request('sandbox-preview',{html}).then(result=>result.url))});}
 function paintStarterPreviews(){
  const frames=[...document.querySelectorAll('[data-starter-preview]')];if(!frames.length)return;
  const language=document.documentElement.lang||'en',name=document.querySelector('[data-website-files-form] [data-website-file-field="name"]')?.value.trim()||tr('site');
  for(const frame of frames){
   const starter=frame.dataset.starterPreview;
   showPreview(frame,JSON.stringify(['starter',starter,language,name]),()=>request('starters/preview',{starter,name,language}).then(result=>result.url));
  }
 }
 function pageDesignChoice(){
  if(!form.designs)return button('designChoose','design-choose')+'<p class="hint">'+esc(tr('designDiscover'))+'</p>';
  const {items,total,next,previous}=form.designs;
  const options='<option value="">'+esc(tr('designBlank'))+'</option>'+items.map(item=>'<option value="'+esc(item.id)+'"'+(item.id===form.designId?' selected':'')+'>'+esc(item.stored?tr('designStoredName',{name:item.name}):item.name)+'</option>').join('');
  const filter=total>8||form.designQuery?'<div class="website-page-design-search">'+field('designSearch',form.designQuery??'','maxlength="160"')+button('pickerFind','design-search')+'</div>':'';
  return '<fieldset><legend>'+esc(tr('designChoose'))+'</legend>'+filter+
   '<label>'+esc(tr('designSelect'))+' <select data-website-file-field="designId">'+options+'</select></label>'+(items.find(item=>item.id===form.designId)?.stored?button('designForgetStored','design-forget-stored'):'')+
   '<p class="hint">'+esc(tr('designHelp'))+'</p>'+
   (total>items.length?'<p>'+esc(tr('componentResults',{first:form.designOffset+1,last:form.designOffset+items.length,total}))+'</p>':(!total?'<p>'+esc(tr('designDiscover'))+'</p>':''))+
   (form.designOffset?button('pickerPrevious','design-previous','data-offset="'+previous+'"'):'')+(next!==null?button('pickerNext','design-next','data-offset="'+next+'"'):'')+'</fieldset>';
 }
 function designs(action,options={}){
  return request('page-designs',{siteId:siteId(),expectedRevision:opened.site.revision,path:opened.path,action,...options},{signal:controller.signal});
 }
 // Site tools open in a panel beside the page instead of replacing it, so the
 // author never loses the page they are building. The page is shown read-only
 // while a tool is open, because tools such as the menu and pages write into it.
 const DOCKED=new Set(['menu','regions','exchange','pages','publish','versions','releases','discovery','review','media','mediaFiles','cookies','scripts','cloudflare']);
 function docked(){return DOCKED.has(mode)&&!!opened&&!form&&!stale;}
 // The editor's screens, for history: the editor itself and each screen that replaces it.
 // A tool docked beside the page, like switching between visual, HTML and CSS editing,
 // stays on the editor's screen, so Back never only closes a panel.
 const SCREENS=new Set(['destination','folder','publish-review','publish-choose','lifecycle','preview','source-gallery']);
 const SCREEN_OPENERS={destination:'destination',preview:'preview'};
 function screen(){if(!session||stale)return null;if(form)return 'form';if(!opened)return mode==='lifecycle'?'lifecycle':'sites';return SCREENS.has(mode)?mode:'editor';}
 const command=operation=>action({dataset:{action:'website-files-'+operation}});
 // Back and Forward within one website: close the current screen, then open the requested one.
 // A screen that needs a choice made on another screen (a publishing step) is not reopened.
 async function showScreen(target){
  if(target===screen())return true;
  // Back is never dropped: a screen still loading finishes first, then the editor moves.
  while(busy&&running)await running.catch(()=>{});
  if(!opened||busy)return false;
  if(mode==='destination'&&destinationDirty){if(!await confirmAction(tr('saveBeforeLeave'),{action:'save'}))return false;await saveDestination();}
  if(form){form=null;render();}
  if(screen()!=='editor')await command('visual');
  if(target==='editor'||screen()!=='editor')return screen()===target;
  const opener=SCREEN_OPENERS[target];if(!opener)return false;
  await command(opener);return screen()===target;
 }
 function panelView(){
  if(mode==='menu')return menu.view();
  else if(mode==='regions')return regions.view();
  else if(mode==='exchange')return exchange.view();
  else if(mode==='pages')return pagesPanel.view();
  else if(mode==='publish')return publishPanelView();
  else if(mode==='versions')return versions.view();
  else if(mode==='releases')return releases.view();
  else if(mode==='discovery')return discovery.view();
  else if(mode==='review')return review.view();
  else if(mode==='media')return recordings.view();
  else if(mode==='mediaFiles')return mediaFiles.view();
  else if(mode==='cookies')return cookies.view();
  else if(mode==='scripts')return scripts.view();
  else if(mode==='cloudflare')return cloudflare.view();
  return '';
 }
 // Adds an element after the selected part of the page, or at the spot it was
 // dropped. Elements made in a tool (pictures, recordings, feeds...) open that tool there.
 async function addElement(type,element,{node=null,where=null}={}){
  if(node)selected=layerPath(node);else if(where==='end')selected=null;
  // A dropped element goes exactly where it was dropped: before or after a part, or as a column beside a section's content.
  const place=node&&where?(doc,created)=>{if(placeWebsiteElement(doc,blockAt(doc,selected),created,where).columns&&!css.includes('.website-columns{')){ensureStyle(doc);css+=columnsCSS;}}:null;
  // A picture or gallery added by a click goes after the selected part, like every other element.
  const placeTool=place??((doc,created)=>{placeWebsiteElement(doc,blockAt(doc,selected),created,selected==null?'end':'after');});
  if(type==='feed'){await openFeed(element,true,where??'after');return;}
  // Images and graphs chosen from lab book records, kept up to date with them.
  if(type==='labBookFigures'){await startFigures(null);return;}
  if(type==='download'){downloadDialog(place);return;}
  if(type==='recordCount'){recordCountDialog(place);return;}
  if(type==='actionLink'){blockDialog(editActionLink,buttonCSS,place);return;}
  // A video or map from another website, loaded on published pages only when a visitor asks.
  if(type==='embed'){blockDialog(editEmbed,outgoingCSS,place);return;}
  // A form, ready to be told where its answers are sent.
  if(type==='form'){documentChange(doc=>{if(!css.includes(outgoingCSS)){ensureStyle(doc);css+='\n'+outgoingCSS;}if(!hasButtonStyles()){ensureStyle(doc);css+=buttonCSS;}const created=createForm(doc,tr);placeTool(doc,created);mode='visual';locatedPlacement=layerPath(created);editPlacement=true;});return;}
  // A button with its pop-up window: the button goes where it was asked for, the pop-up at the end of the page; both open in Edit section.
  if(type==='popupButton'){
   documentChange(doc=>{
    if(!hasButtonStyles()){ensureStyle(doc);css+=buttonCSS;}if(!css.includes(popupCSS)){ensureStyle(doc);css+='\n'+popupCSS;}
    const {holder}=createPopupButton(doc,tr);placeTool(doc,holder);mode='visual';locatedPlacement=layerPath(holder);editPlacement=true;
   });return;
  }
  // A text visitors copy with one click; Observanda publishes the script that copies it.
  if(type==='copyText'){
   documentChange(doc=>{if(!css.includes(copyCSS)){ensureStyle(doc);css+='\n'+copyCSS;}const created=createCopyBlock(doc,tr);placeTool(doc,created);mode='visual';locatedPlacement=layerPath(created);editPlacement=true;});return;
  }
  if(type==='logos'){blockDialog(options=>editLogos({...options,choices:logoChoices(),websiteLogos:opened?.websiteLogos??[],previewURL:name=>canvasURL(name),chooseLogo:()=>void (async()=>{
   // The block just placed is saved first, so choosing the logo asks nothing more.
   await Promise.resolve();while(busy&&running)await running.catch(()=>{});if(dirty)await save();await command('website-logo');
  })()}),'',place);return;}
  if(type==='equationEdit'){await blockDialog(editWebsiteEquation,'',place);return;}
  // A picture is chosen first and then stands in the page like any other picture there, with a caption under it.
  if(type==='image'){
   const page=opened.path,chosen=await choosePicture();if(!chosen||opened?.path!==page)return;
   const [made]=chosen.file?await gallery.newFigures(document,[chosen.file]):gallery.siteFigures(document,[chosen]);if(opened?.path!==page)return;
   documentChange(doc=>{
    const figure=doc.createElement('figure'),caption=doc.createElement('figcaption'),image=doc.importNode(made.querySelector('img'),true);
    figure.className='website-picture';caption.textContent=tr('elementImageCaption');figure.append(image,caption);placeTool(doc,figure);
    if(!css.includes(pictureCSS)){ensureStyle(doc);css+='\n'+pictureCSS;}
    mode='visual';locatedPlacement=layerPath(image);editPlacement=true;
   });return;
  }
  // A gallery goes into the page and opens in its properties, where its pictures are added.
  if(type==='gallery'){
   documentChange(doc=>{
    const section=doc.createElement('section'),grid=doc.createElement('div');
    const heading=doc.createElement('h2');heading.textContent=tr('gallery');section.append(heading);
    grid.className='site-gallery gallery-columns-3';section.append(grid);placeTool(doc,section);gallery.prepare(doc,grid);
    if(!css.includes(galleryGridCSS.trim())){ensureStyle(doc);css+=galleryGridCSS;}
    mode='visual';locatedPlacement=layerPath(section);editPlacement=true;
   });return;
  }
  if(type==='video'){await save();await recordings.open(null,placeTool);mode='media';render();return;}
  documentChange(doc=>{if(type==='columns'&&!css.includes('.website-columns{')){ensureStyle(doc);css+=columnsCSS;}
   // Ready-made sections bring their shared styles into the site once, like columns.
   if(sectionTemplates.includes(type)){if(!css.includes('.ow-hero,')){ensureStyle(doc);css+=sectionCSS;}if(!hasButtonStyles()){ensureStyle(doc);css+=buttonCSS;}}
   const created=sectionTemplates.includes(type)?createSection(doc,type,tr):createBlock(doc,type,tr),at=blockAt(doc,selected);
   if(place)place(doc,created);else if(movable(at)&&main(doc).contains(at))at.after(created);else main(doc).append(created);
   // The new part is chosen and opened in its Edit section, ready to write in, like a new picture or gallery.
   mode='visual';locatedPlacement=layerPath(created);editPlacement=true;});
 }
 // A Logos block shows this page's logos or the website's (the home page's).
 function logoChoices(){return [['auto',tr('logosAuto')],['home',tr('logosHome')]];}
 // The page tools in the editor bar: how the page is shown, undo and redo, and the screen size.
 function editorTools(panel){
  const shortKey={visual:'viewVisualShort',html:'viewHtmlShort',css:'viewCssShort'};
  const tools='<span class="website-editor-modes">'+['visual','html','css'].map(key=>brief(key,shortKey[key],key,'aria-pressed="'+String(mode===key&&(key!=='visual'||!sourcePane.active))+'"')).join('')+brief('splitSource','viewSplitShort','split-source','aria-pressed="'+(mode==='visual'&&sourcePane.active)+'"')+'</span>';
  const history=iconButton('undo','undo',undo.length?'':'disabled')+iconButton('redo','redo',redo.length?'':'disabled')+brief('discard','discardShort','discard');
  // Screen width, zoom, screen sizes and the page check open from one control that names the screen.
  const size=mode==='visual'||panel?sizeMenu.view({label:tr('screenSize'),className:'website-size-control',summary:'<span class="website-hidden-label">'+esc(tr('screenSize'))+' </span><span data-viewport-readout></span>',body:'<div class="website-size-panel">'+viewport.controls({readout:false,alignment:mode==='visual'})+button('breakpointManage','breakpoints')+button('checkPage','check-page')+'</div>'}):button('checkPage','check-page');
  return '<div class="website-authoring-tools" role="group" aria-label="'+esc(tr('title'))+'">'+tools+'<div class="website-command-set">'+history+'</div><div class="website-canvas-tools">'+size+'</div></div>';
 }
 function editorView(panel=''){
  // One sidebar on the left: the page panels (adding, layers, lab book content), and an open site
  // tool inside its own section while the page stays in view beside it. One way back from a docked
  // tool: its own close, which keeps or discards what it holds.
  const visual=mode==='visual'&&!panel;
  // A tool that opens shows itself: a collapsed sidebar expands for it.
  if(panel&&mode!==shownTool&&layout.collapsed)layout.collapsed=false;shownTool=panel?mode:null;
  const bodies=visual?{add:library.view()+components.opener()+components.view(),layers:'<ol class="website-files-structure" data-website-files-structure></ol>',content:library.labBookView()+picker.view()}:{};
  const left=sidebar.view({mode,visual,panel,close:DOCK_CLOSE[mode]??'visual',bodies,sheet:dockedSheet()?.section??null,hidden:scriptsModule()?[]:['scripts']});
  const collapsed=layout.collapsed?' data-sidebar-collapsed':'';
  if(mode!=='visual'&&!panel)return '<div class="website-files-code-layout"'+collapsed+'>'+left+'<div>'+sourcePane.view(mode)+'</div></div>';
  return '<div class="website-files-editor"'+(sourcePane.active?' data-source-open':'')+(panel?' data-panel-open':'')+collapsed+(layout.inspector?' data-inspector-collapsed':'')+'>'+left+'<section class="website-files-stage">'+viewport.frame('website-files-canvas',tr('visual'),{alignment:true})+'<nav class="website-selection-trail" data-layer-trail aria-label="'+esc(tr('selectionTrail'))+'"></nav></section>'+(sourcePane.active?sourcePane.view():'')+inspectorView(Boolean(panel))+'</div>';
 }
 // The selected part's properties, on the right. While a site tool is open the page is for reference only, and
 // the column stays and says so. It collapses to a slim strip with the way to open it again.
 function inspectorView(tool=false){
  const collapsed=layout.inspector;
  return '<aside class="website-files-inspection" tabindex="0" aria-label="'+esc(tr('sectionAppearance'))+'"'+(collapsed?' data-collapsed':'')+'><div class="website-inspector-head">'+inspectorToggle(collapsed)+'</div><div class="website-inspector-body" id="website-inspector-body"'+(collapsed?' hidden':'')+'>'+(tool?'<section class="website-inspector-note"><h3>'+esc(tr('sectionAppearance'))+'</h3><p class="hint">'+esc(tr('sectionWhileTool'))+'</p></section>':'<section data-website-visual-inspector></section>')+'</div></aside>';
 }
 function inspectorToggle(collapsed){
  const label=esc(tr(collapsed?'inspectorExpand':'inspectorCollapse'));
  return '<button type="button" class="website-panel-toggle" data-action="website-files-inspector-toggle" aria-expanded="'+!collapsed+'" aria-controls="website-inspector-body" aria-label="'+label+'" title="'+label+'">'+panelToggleIcon('end',!collapsed)+'</button>';
 }
 // Collapsing or expanding a side panel changes the screen in place: the page stays loaded and the canvas takes the room.
 function showInspector(open){
  layout.inspector=!open;
  const aside=document.querySelector('.website-files-inspection');if(!aside)return;
  aside.toggleAttribute('data-collapsed',!open);aside.closest('.website-files-editor')?.toggleAttribute('data-inspector-collapsed',!open);
  aside.querySelector('.website-inspector-body').hidden=!open;
  const head=aside.querySelector('.website-inspector-head'),focused=head.contains(document.activeElement);head.innerHTML=inspectorToggle(!open);
  if(focused)head.querySelector('button').focus();
 }
 function showSidebar(open,focus=true){
  layout.collapsed=!open;sidebar.paint(document);
  if(focus)document.querySelector(open?'[data-action="website-files-sidebar-collapse"]':'[data-action="website-files-sidebar-expand"]')?.focus();
 }
 const main=doc=>doc.querySelector('main:not([hidden])')??doc.body;
 function structure(doc=websiteHTML(html)){return [...main(doc).children].filter(node=>!['SCRIPT','STYLE','LINK'].includes(node.tagName));}
 function label(node){return (node.querySelector('h1,h2,h3')?.textContent||node.textContent).trim().slice(0,70)||node.localName;}
 // The outline follows the loaded canvas document; a reloading canvas paints
 // it again when the new document is ready.
 function paintStructure(doc){
  if(!doc)return;
  hierarchy.paint(document.querySelector('[data-website-files-structure]'),doc);
  if(panelScroll){restorePanelScroll(false);}
 }
 function bindStructure(list){
  hierarchy.bindList(list);
 }
 function blockAt(doc,path){return websiteLayerAt(doc,path);}
 // A page shown for reference beside a site tool can be scrolled and read, but clicks,
 // links, forms and drops do nothing there until the tool is closed.
 function referenceOnly(doc){
  const stop=e=>{e.preventDefault();e.stopPropagation();};
  for(const type of ['click','auxclick','dblclick','submit','dragstart','drop'])doc.addEventListener(type,stop,true);
  doc.addEventListener('keydown',e=>{if(e.key==='Enter')stop(e);},true);
 }
 function selectSourcePath(path){
  while(path){if(visual?.select(path))return;const end=path.lastIndexOf('/');if(end<0)break;path=path.slice(0,end);}
 }
 function movable(node){return movableWebsiteLayer(node);}
 // A redrawing of the same screen (a part moved in Layers, a change saved) keeps both side
 // panels where the author had scrolled them; another screen starts at its top.
 let panelScroll=null,drawnMode=null;
 const PANEL_SCROLLERS=['.website-sidebar','.website-files-inspection'];
 function keepPanelScroll(){
  panelScroll=drawnMode?{mode:drawnMode,top:PANEL_SCROLLERS.map(selector=>document.querySelector(selector)?.scrollTop??0)}:null;
 }
 // A page view that reloads paints its Layers outline when it is ready, so the position waits for it.
 function restorePanelScroll(waitForOutline){
  if(panelScroll&&panelScroll.mode!==mode)panelScroll=null;
  if(panelScroll)PANEL_SCROLLERS.forEach((selector,i)=>{const panel=document.querySelector(selector);if(panel)panel.scrollTop=panelScroll.top[i];});
  if(!waitForOutline)panelScroll=null;
  drawnMode=mode;
 }
 function bind(){
  keepRemoteProgress();
  recovery.paint();
  pageFinder.bind(document);
  viewport.bind();
  sidebar.bind(document);
  sourcePane.bind();
  const reused=restoreCanvas();placeSheet();markWaiting();
  restorePanelScroll(!reused&&mode==='visual');
  if(!reused){visual?.destroy();visual=null;}
  const designFilter=document.querySelector('[data-website-file-field="designSearch"]');
  // Enter in a page's new title or address goes on, as the button beside it does.
  for(const lifeField of document.querySelectorAll('input[data-lifecycle-field="title"],input[data-lifecycle-field="destination"]'))lifeField.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();document.querySelector('[data-action="website-files-life-review"]')?.click();}};
  if(designFilter)designFilter.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();designFilter.form.querySelector('[data-action="website-files-design-search"]').click();}};
  for(const name of ['website-files','website-files-visual','website-files-hierarchy','website-files-menu','website-files-regions','website-files-starters']){
   if(!document.querySelector('link[data-sheet="'+name+'"]')){const link=document.createElement('link');link.rel='stylesheet';link.href='/'+name+'.css';link.dataset.sheet=name;document.head.append(link);}
  }
  siteMenu.bind(document);sizeMenu.bind(document);paintStarterPreviews();paintPageStarters();hierarchy.bindHost(document);library.bind(document);picker.bind();figures.bind();components.bind();recordings.bind();
  if(mode==='menu')menu.bind();
  if(mode==='regions')regions.bind();
  if(mode==='exchange')exchange.bind();
  if(mode==='destination')destinationForm.bind(document,run);
  const preview=document.getElementById('website-files-preview');
  if(preview){
   const entry=trail[step]??{path:opened.path,hash:''};
   const all=previewPages(),privatePage=all.find(p=>p.path===entry.path)?.draft;
   const base=directory(opened.site.revision,privatePage?'preview':'edition'),members=privatePage?all:all.filter(p=>!p.draft);
   openSavedPreview(preview,new URL(entry.path,base).href+(entry.search??'')+entry.hash,doc=>{
    hierarchy.bindKeys(doc);enhanceSavedPreview(doc,{directory:base,pages:members,memory:previewMemory,navigate:navigatePreview,failed:()=>notify(tr('failed'),true),copyMessages:{en:{copied:t('publication','copySuccess'),fallback:t('publication','copyFallback')}}});
    bindNavigation(doc,entry.path,true,base,members);
    if(entry.feedId&&entry.sourceId){
     const item=doc.querySelector('section[data-website-feed="'+CSS.escape(entry.feedId)+'"] [data-website-feed-source="'+CSS.escape(entry.sourceId)+'"]');
     if(!item){notify(tr('changed'),true);return;}
     // The preview remains inert until its binding callback returns.
     requestAnimationFrame(()=>{
      if(!preview.isConnected||preview.contentDocument!==doc)return;
      item.tabIndex=-1;item.focus({preventScroll:true});item.scrollIntoView({block:'center'});
     });
    }else scrollToAnchor(doc,entry.hash);
   },()=>notify(tr('failed'),true));
  }
  const frame=document.getElementById('website-files-canvas'),historyFocus=pendingHistoryFocus;pendingHistoryFocus=null;
  if(frame&&reused){
   // The kept canvas shows the current page: only its styles, its state and the outline are brought up to date.
   const doc=frame.contentDocument,draft=sourcePane.accepted(),style=doc.querySelector('style[data-observanda-editor="css"]');
   if(style&&canvasLoaded.css!==draft.css){applyCanvasCSS(style,draft.css,canvasSheet(style.ownerDocument),recoveredResource);canvasLoaded.css=draft.css;}
   // The layer list's listeners on the page (drops onto it, the finder key) end with each drawing of the editor.
   frame.inert=!!busy||stale||sourcePane.pending;if(!visual)bindCanvasContent(doc);gallery.paint(doc);hierarchy.bindCanvas(doc);paintStructure(doc);
   // A part just added is chosen once the editor is drawn, so its Edit section keeps the focus.
   if(locatedPlacement!==null){const path=locatedPlacement,edit=editPlacement;editPlacement=false;locatedPlacement=null;requestAnimationFrame(()=>{if(frame.contentDocument!==doc)return;const target=blockAt(doc,path);if(target&&!visual?.select(path,{edit}))target.scrollIntoView({block:'center',inline:'nearest'});});}
   else if(selected!==null)selectSourcePath(selected);
   if(historyFocus&&(document.activeElement===document.body||document.activeElement===frame))restoreCanvasSelection(doc,historyFocus.selection);
  }
  if(frame&&!reused){frame.onload=()=>{
   const doc=frame.contentDocument;if(!doc||!frame.isConnected||!opened)return;
   const draft=sourcePane.accepted();loadWebsiteCanvas(doc,draft.html,draft.css,canvasURL(opened.site.cssPath),recoveredResource,canvasCredit);
   canvasLoaded={frame,url:canvasURL(),html:draft.html,css:draft.css,docked:docked()};frame.inert=!!busy||stale||sourcePane.pending;gallery.paint(doc);
   // With a site tool open the page is shown for reference only; editing binds when it closes.
   if(docked()){referenceOnly(doc);showLogos(doc);return;}
   if(shownWindow?.path===opened.path)showWindow(doc,shownWindow.id);shownWindow=null;
   bindCanvasContent(doc);
   library.bindCanvas(doc,{main,place:(type,node,where)=>void run(()=>addElement(type,document.querySelector('.element-card[data-block="'+type+'"]'),{node,where}))});bindNavigation(doc,opened.path,false);
   hierarchy.bindCanvas(doc);paintStructure(doc);placementDrag.bindCanvas(doc,frame);
   if(locatedPlacement!==null){
    const target=blockAt(doc,locatedPlacement);
    const edit=editPlacement;editPlacement=false;
    if(target&&!visual.select(locatedPlacement,{edit})){
     target.scrollIntoView({block:'center',inline:'nearest'});
     target.animate([{outline:'3px solid Highlight'},{outline:'3px solid Highlight'}],1800);
    }
    locatedPlacement=null;
   }else if(selected!==null)selectSourcePath(selected);
   doc.addEventListener('keydown',event=>{
    if(!(event.ctrlKey||event.metaKey)||event.altKey)return;
    const op=({s:'save',y:'redo',z:event.shiftKey?'redo':'undo'})[event.key.toLowerCase()];if(!op)return;
    event.preventDefault();void action({dataset:{action:'website-files-'+op},fromCanvas:true}).catch(e=>notify(e.message,true));
   });
   scrollToAnchor(doc,anchor);anchor='';
   if(waitingView){
    const held=waitingView;waitingView=null;
    if(held.page===opened.path&&held.revision===opened.site.revision){
     if(held.selection&&(document.activeElement===document.body||document.activeElement===frame))restoreCanvasSelection(doc,held.selection);
     if(doc.scrollingElement)doc.scrollingElement.scrollTop=held.scroll;
    }
   }
   if(historyFocus&&(document.activeElement===document.body||document.activeElement===frame))restoreCanvasSelection(doc,historyFocus.selection);
  };frame.src=canvasURL()+'?canvas=1';}
  const list=document.querySelector('[data-website-files-structure]');if(list)bindStructure(list);
  paintStatus();if(opened&&!timer)timer=setInterval(()=>void poll(),5000);
 }
 function publishUpdateView(){
  const title='<h2>'+esc(tr('publishUpdate'))+'</h2>';
  if(mode==='publish-choose')return '<section class="panel website-files-publish">'+title+'<p>'+esc(tr('choosePublishTarget'))+'</p><div class="inline-actions">'+button('folderPublish','folder')+button('destination','destination')+button('checkWebsite','check-website')+button('closePreview','visual')+'</div></section>';
  return '<section class="panel website-files-publish">'+title+'<p>'+esc(opened.site.name)+' · '+esc({github:'GitHub',ssh:'SSH',sftp:'SFTP',ftp:'FTP'}[destination.config.kind]??'')+'</p>'+(!plan?'<p>'+esc(remoteAddress(destination.config,destination.server))+'</p>':'')+transferView()+reviewView()+
   '<div class="inline-actions">'+(plan||destination.transfer?.uncertain?'':button('review','plan'))+button('destination','destination')+button('checkWebsite','check-website')+button('closePreview','visual')+'</div></section>';
 }
 function transferView(){return remoteReceiptView(destination,opened.site.revision,{esc,t,tr,button});}
 function destinationView(){if(!destination)return '<p role="status">'+esc(tr('loading'))+'</p>';if(!savedDestination.has(destination))savedDestination.set(destination,JSON.stringify(destination.config));const config=destination.config;
  return '<section class="panel website-files-publish"><h2>'+esc(tr('destination'))+'</h2><label>'+esc(tr('destination'))+'<select data-website-file-field="kind"><option value="github" '+(config.kind==='github'?'selected':'')+'>GitHub</option><option value="ssh" '+(config.kind==='ssh'?'selected':'')+'>'+esc(tr('kindSsh'))+'</option><option value="sftp" '+(config.kind==='sftp'?'selected':'')+'>'+esc(tr('kindSftp'))+'</option><option value="ftp" '+(config.kind==='ftp'?'selected':'')+'>'+esc(tr('kindFtp'))+'</option></select></label>'+(config.kind!=='github'?hostView(config):github.view()+destinationForm.githubFields()+'<label><input type="checkbox" data-website-file-field="pages" data-destination-group="github" '+(config.github.pages?'checked':'')+'>'+esc(tr('pages'))+'</label>')+destinationForm.input('publicUrl',null,config.publicUrl)+
   // The same address is set for search engines and language links in Search and sharing, one step away.
   '<p class="hint" data-destination-public-help>'+esc(tr('publicUrlHelp'))+'</p>'+button('discoveryTitle','discovery')+repository.view()+'<div class="inline-actions">'+button('saveDestination','save-destination')+button('review','plan','data-website-file-requires-clean')+button('closePreview','visual')+'</div>'+(destinationDirty?'':transferView())+reviewView()+'</section>';
 }
 function reviewView(){
  if(!plan)return '';
  const review=plan.plan??plan,address=remoteAddress(destination.config,destination.server);
  const lists=['included','added','replaced','removed','unchanged','preserved','conflicts'].filter(key=>Array.isArray(review[key])).map(key=>{
   const count=review.counts?.[key]??review[key].length;
   const label=key==='included'?t('localExport','files')+' ('+count+')':t('publication',key,{count});
   return '<details class="website-files-diff"><summary>'+esc(label)+'</summary><div data-file-plan-rows>'+destinationPlanRows(review,key,{esc,action:'website-files-plan-page'})+'</div></details>';
  });
  // Replacing an existing site can first keep it on a branch of its own.
  const archive='<details class="website-files-replacement"><summary>'+esc(t('publication','replacementOptions'))+'</summary><p>'+esc(t('publication','replacementGuidance'))+'</p><label for="website-replacement-archive">'+esc(t('publication','replacementArchiveLabel'))+'</label><input id="website-replacement-archive" data-replacement-archive maxlength="100" placeholder="before-observanda" value="'+esc(review.replacement?.archiveBranch??'')+'"><p>'+esc(t('publication','replacementArchiveGuidance'))+'</p></details>';
  const archived=review.replacement?.archiveBranch?'<p data-replacement-archived>'+esc(t('publication','replacementArchive',{branch:review.replacement.archiveBranch,commit:review.head}))+'</p>':'';
  const confirm=destinationConflictCount(review)?'<p role="alert">'+esc(tr('conflicts'))+'</p>'+archive+button('replacement','replacement-plan')
   :publishReview.view()+'<label><input type="checkbox" data-website-files-confirm'+(confirmedPlan===plan?' checked':'')+'>'+esc(tr('confirm'))+'</label>'+button('publish','publish','data-website-file-requires-clean disabled');
  const withdrawal=remoteEdition==='withdrawal'?'<p role="note" data-release-withdrawal>'+esc(tr('releaseWithdrawRemoteIntro'))+'</p>':'';
  return '<section data-website-files-review><h3>'+esc(tr(remoteEdition==='withdrawal'?'releaseWithdrawReview':'review'))+'</h3>'+withdrawal+'<p>'+esc(address)+'</p>'+archived+lists.join('')+confirm+'</section>';
 }
 // A server destination: one of the workspace's server logins, set up once in
 // Preferences → Integrations, and this website's own folder on that server.
 let serverLogins=null;
 async function loadServerLogins(){serverLogins=(await api('/api/server-logins/list',{},{owner:null,adopt:false,signal:controller?.signal})).logins;render();}
 function hostView(config){
  const kind=config.kind,v=config[kind];
  if(!serverLogins)void loadServerLogins().catch(reason=>notify(reason.message,true));
  const usable=(serverLogins??[]).filter(login=>login.protocol===kind),chosen=usable.find(login=>login.id===v.login);
  const select='<label>'+esc(tr('serverLogin'))+'<select data-website-file-field="login" data-destination-group="'+kind+'"'+destinationForm.marks(kind+'.login')+'><option value="">'+esc(tr('serverLoginNone'))+'</option>'+usable.map(login=>'<option value="'+esc(login.id)+'" '+(login.id===v.login?'selected':'')+'>'+esc(login.name+' · '+login.user+'@'+login.host)+'</option>').join('')+'</select></label>'+destinationForm.message(kind+'.login');
  const notes=(v.login&&serverLogins&&!chosen?'<p role="alert">'+esc(tr('serverLoginMissing'))+'</p>':'')+(chosen?.protocol==='ftp'&&!chosen.password?.saved?'<p role="note">'+esc(tr('serverNoPassword'))+'</p>':'')+'<p class="muted">'+esc(tr('serverLoginSetup'))+'</p>';
  const folder='<label>'+esc(tr('serverFolder'))+'<input data-website-file-field="directory" data-destination-group="'+kind+'" value="'+esc(v.directory??'')+'"'+destinationForm.marks(kind+'.directory')+'></label>'+destinationForm.message(kind+'.directory')+'<p class="muted">'+esc(tr('serverFolderHelp'))+'</p>';
  return select+notes+destinationForm.serverCheckView(chosen)+folder+(kind==='ssh'?'':'<label class="checkbox"><input type="checkbox" data-website-file-field="allowExisting" data-destination-group="'+kind+'" '+(v.allowExisting?'checked':'')+'> '+esc(tr('allowExisting'))+'</label><p class="muted">'+esc(tr('allowExistingHelp'))+'</p>');
 }
 async function saveDestination(){if(!destination)return;destination=await destinationForm.save();destinationDirty=false;onDirty(dirty);plan=null;render();}
 // The publishing steps: choosing where, reviewing what goes there, and the destination itself.
 const publishingPage=()=>['publish-choose','publish-review','destination'].includes(mode);
 async function remoteAction(operation){
  if(stale||dirty||destinationDirty||!destination)throw Error(tr('changed'));
  const id=siteId(),transfer=destination.transfer,epoch=generation,signal=controller?.signal;
  const data={siteId:id,expectedRevision:opened.site.revision,configEtag:destination.etag,...(remoteEdition==='withdrawal'&&operation==='publish'?{edition:'withdrawal'}:{})};
  const active=()=>epoch===generation&&id===opened?.site.id&&!signal?.aborted&&!stale;
  const refresh=async()=>{const latest=await request('destination',{siteId:id},{signal});if(active())destination=latest;};
  const upload=operation==='publish'||operation==='publish-retry'||operation==='publish-pages';
  const finish=async task=>{
   try{return await task();}
   catch(reason){
    // A refused upload names the file it stopped at and how far it went.
    const stopped=Array.isArray(reason?.details)?reason.details.find(item=>typeof item?.file==='string'&&Number.isSafeInteger(item.uploaded)&&Number.isSafeInteger(item.total)):null;
    if(stopped)reason.message=[reason.message,tr('remoteStoppedAt',{file:stopped.file,uploaded:stopped.uploaded,total:stopped.total})].filter(Boolean).join(' ');
    const answer=Array.isArray(reason?.details)?reason.details.find(item=>item?.github)?.github:null;
    if(answer)reason.message=[reason.message,githubAnswerText(answer,tr)].filter(Boolean).join(' ');
    if(active()&&!['ACCESS_LOCKED','AUTH','CONFLICT','WEBSITE_CHANGED','PUBLICATION_PERMISSIONS_CHANGED'].includes(reason.code)){
     try{await refresh();}catch{/* Retain the last authenticated destination if disconnected. */}
    }
    throw reason;
   }finally{
    // A publication changes the release record, not the website's revision: read its state again.
    // An upload that ends while pages are being edited redraws only the publishing page.
    if(active()){plan=null;publicationKey='';if(!upload||publishingPage())render();else paintStatus();}
   }
  };
  if(upload){
   const retry=operation!=='publish';
   if(retry?(!transfer||transfer.revision!==data.expectedRevision||transfer.configEtag!==data.configEtag):(!plan||confirmedPlan!==plan||!publishReview.ready()))throw Error(tr('confirm'));
   if(uploading)throw Error(tr('remoteUploading'));
   // The upload runs on its own, so the editor stays free: pages can be edited and saved while it
   // runs. Its progress stays on the publishing page, and the Activity panel shows it elsewhere.
   const edition=remoteEdition;
   const task=finish(async()=>{
    const result=await remoteRequest('publish',{...data,destinationReview:retry?transfer.id:(plan.plan??plan).id,destinationReviewed:true,...(operation==='publish-pages'?{retryPages:true}:{})},{signal});
    if(!active())return;
    destination={...destination,receipt:result.receipt,transfer:result.transfer};
    if(edition==='withdrawal'&&operation==='publish')remoteEdition='website';
    // Clearing Cloudflare's cache never fails the publication; its line is added to the one notice, so the
    // notice that the live website is still updating stays on screen with it.
    const published=edition==='withdrawal'&&operation==='publish'?tr('releaseWithdrawn'):t('publication','livePending');
    notify(result.cloudflare?published+' '+cloudflarePurgeLine(result.cloudflare,tr):published,result.cloudflare?.state==='failed');
   });
   uploading=task;
   task.catch(reason=>{
    if(reason?.name==='AbortError'||!active())return;
    if(publishingPage()){error=reason.message||tr('failed');paintStatus();}else notify(reason.message||tr('failed'),true);
   }).finally(()=>{if(uploading===task)uploading=null;paintStatus();});
   paintStatus();return;
  }
  return finish(async()=>{
   if(operation==='publish-settle'){
    if(!transfer)throw Error(tr('changed'));
    await remoteRequest('publish/settle',{...data,id:transfer.id},{signal});if(active())await refresh();
   }else{
    await remoteRequest('publish/verify',{...data,commit:destination.receipt.commit},{signal});if(active())await refresh();
   }
  });
 }
 async function releaseAction(operation,element){
  if(operation==='close'){releases.reset();mode='visual';render();return;}
  if(operation==='refresh'){await releases.open();render();releases.focus();return;}
  if(operation==='update'){releases.reset();await showPublishUpdate();return;}
  if(operation==='version'){
   const entry=releases.entry(element.dataset.index);if(!entry?.versionAvailable)throw Error(tr('releaseVersionGone'));
   releases.reset();mode='versions';await versions.open(entry.version);return;
  }
  if(operation!=='withdraw')return;
  await save();if(!opened||stale||dirty)throw Error(tr('changed'));
  const target=releases.destination();releases.reset();plan=null;form=null;
  if(target?.kind==='folder'){folder.reset(target.directory,{withdrawal:true});mode='folder';render();await folder.action('plan');await folder.loadChooser();return;}
  if(!['github','ssh','sftp','ftp'].includes(target?.kind))throw Error(tr('releaseManualRemediation'));
  destination=await request('destination',{siteId:siteId()},{signal:controller.signal});destinationDirty=false;
  if(destination.config.kind!==target.kind)throw Error(tr('changed'));
  remoteEdition='withdrawal';mode='publish-review';render();
  plan=await planRemote({siteId:siteId(),expectedRevision:opened.site.revision,configEtag:destination.etag,edition:'withdrawal'});render();
 }
 // Leaving a docked tool from elsewhere presses its own close, so it does exactly what that button does.
 async function closeDocked(){const close=document.createElement('button');close.type='button';close.dataset.action='website-files-'+(DOCK_CLOSE[mode]??'visual');await action(close);}
 let waitingChoice=null;
 // A screen or tool that is only being opened changes nothing yet: the editor stays usable meanwhile.
 function onlyOpening(){return busy==='loading'||busy==='opening';}
 // The entry waiting to open says so, also after the sidebar is drawn again.
 function markWaiting(){for(const node of document.querySelectorAll('.website-sidebar [aria-busy]'))node.removeAttribute('aria-busy');if(waitingChoice)for(const node of document.querySelectorAll('.website-sidebar [data-action="'+waitingChoice.action+'"]'))node.setAttribute('aria-busy','true');}
 async function action(element){const name=element.dataset.action;if(name?.startsWith('github-')&&mode==='destination'){await run(()=>github.action(element));return true;}if(!name?.startsWith('website-files-'))return false;const operation=name.slice('website-files-'.length);
  // While a tool only loads, the editor stays usable: a click is not lost but waits, marked as waiting, then
  // runs; of several such clicks the last one wins. While something is written the controls are disabled.
  // Calls from the editor itself (not a click on the screen) never wait, so a task never waits for itself.
  if(busy){
   if(!(element instanceof HTMLElement&&element.isConnected))return true;
   const mine=waitingChoice={action:name};markWaiting();
   try{while(busy&&running)await running.catch(()=>{});}finally{if(waitingChoice===mine)waitingChoice=null;markWaiting();}
   if(busy||waitingChoice!==null&&waitingChoice!==mine)return true;
  }
  flushCanvas();
  // A setting open in Site tools closes first, as its own Cancel would (it may ask about unapplied changes);
  // its own entry only closes it. What is done inside the setting leaves it open.
  const sheet=dockedSheet();
  if(sheet&&!element.closest?.('.website-side-sheet')){
   const own=sidebar.sheetAction(sheet.section)===operation&&element.closest?.('.website-sidebar');
   if(!await closeSheet())return true;if(own)return true;
  }
  if(recoveringSource&&!['html','css','discard','reopen','undo','redo'].includes(operation)){
   try{await request('recovery/validate',{siteId:siteId(),path:opened.path,expectedRevision:opened.site.revision,html,css},{signal:controller.signal});recoveringSource=false;}
   catch(reason){if(['AUTH','ACCESS_LOCKED','CONFLICT'].includes(reason.code))hideUnverifiedPage(true);else notify(tr('recoverySourceCorrect'),true);return true;}
  }
  // The side panels collapse and expand in place.
  if(operation==='sidebar-collapse'||operation==='sidebar-expand'){showSidebar(operation==='sidebar-expand');return true;}
  if(operation==='inspector-toggle'){showInspector(layout.inspector);return true;}
  // A picture in the collapsed sidebar expands it with that section open; a tool that opens beside the page just opens.
  const reveal=element.dataset?.sidebarReveal&&element.closest?.('.website-sidebar-strip');
  if(reveal)showSidebar(true,false);
  // Add, Layers and Lab book content: their heading opens or closes the section in place. Opened from
  // elsewhere (a picture, the finder), the section opens; an open docked tool closes the way its own close does first.
  if(operation.startsWith('left-')){
   const next=operation.slice(5);if(!sidebar.pageSections.includes(next))return true;
   if(layout.collapsed)showSidebar(true,false);
   const heading=element.closest?.('.website-sidebar-heading');
   if(mode==='visual'&&heading&&layout.isOpen(next)){layout.setOpen(next,false);sidebar.paintSection(next,false);return true;}
   if(mode!=='visual'){await closeDocked();if(mode!=='visual')return true;layout.setOpen(next,true);render();}
   else{layout.setOpen(next,true);sidebar.paintSection(next,true);}
   const section=document.querySelector('.website-sidebar [data-sidebar-section="'+next+'"]');
   sidebar.reveal(next);if(reveal||!heading)section?.querySelector('.website-sidebar-toggle')?.focus({preventScroll:true});
   return true;
  }
  // An open tool's section heading closes it, exactly as the tool's own close does; its picture in the strip only shows it.
  const toolMode=sidebar.toolMode(operation);
  if(toolMode&&toolMode===mode&&element.closest?.('.website-sidebar')){if(!reveal)await closeDocked();return true;}
  if(operation==='check-access'){await poll();return true;}
  if(operation==='resume-preparation'){const result=await request('preparation/resume',{},{signal:controller.signal});session.preparation=result.preparation?.state==='cancelled'?{...result.preparation,state:'preparing'}:result.preparation;render();waitForPreparation();return true;}
  // A pending source check holds the editor busy, so a second click waits visibly
  // instead of being accepted and then silently dropped.
  if(sourcePane.pending&&!['discard','reopen','undo','redo','html','css'].includes(operation)){busy='sourceChecking';paintStatus();let accepted=false;try{accepted=await sourcePane.check();}finally{busy=null;paintStatus();}if(!accepted)return true;}
  // Opening an entry of Site tools only loads it: the editor stays usable meanwhile.
  const opening=Boolean(element.closest?.('.website-sidebar-heading,.website-sidebar-strip'));
  await run(async()=>{
   if(mode==='media'&&recordings.dirty()&&!operation.startsWith('recovery-')&&!['save','reopen'].includes(operation)){if(!await confirmAction(tr('recordingDiscard'),{action:'discard'}))return;await recovery.forget();recordings.reset();mode='visual';}
   if(mode==='pages'&&pagesPanel.dirty()&&!operation.startsWith('pages-')&&operation!=='discard')await pagesPanel.save();
   if(mode==='menu'&&menu.dirty()&&!operation.startsWith('menu-')&&operation!=='discard')await menu.save();

   if(operation==='notice-dismiss'){notice=null;paintNotice();return;}
   if(operation.startsWith('recovery-'))await recovery.action(operation.slice(9),element.dataset.recoveryId);
   else if((operation==='manage-site'||operation==='manage-page')&&opened&&await beforeLeave(true)){mode='lifecycle';lifecycle.open(operation==='manage-site'?'site':'page');}
   else if(operation==='pages-life'&&opened&&await beforeLeave(true)){mode='lifecycle';lifecycle.open('page',{page:element.dataset.savedPage,choice:element.dataset.lifeChoice});}
   else if(operation==='archived-sites'){mode='lifecycle';await lifecycle.archivedSites();}
   else if(mode==='lifecycle'&&operation.startsWith('life-'))await lifecycle.action(operation.slice(5),element);
   else if(operation==='versions'&&await beforeLeave(true)){mode='versions';await versions.open();}
   else if(operation==='media-files'&&await beforeLeave(true)){mode='mediaFiles';await mediaFiles.open();}
   else if(operation.startsWith('media-files-')&&mode==='mediaFiles'){await mediaFiles.action(operation.slice(12),element);render();mediaFiles.focus();}
   else if(operation==='cookies'&&await beforeLeave(true)){mode='cookies';await cookies.open();}
   else if(operation.startsWith('cookies-')&&mode==='cookies'){await cookies.action(operation.slice(8),element);render();cookies.focus();}
   else if(operation==='scripts'&&scriptsModule()&&await beforeLeave(true)){mode='scripts';await scripts.open();}
   else if(operation.startsWith('scripts-')&&mode==='scripts'){await scripts.action(operation.slice(8),element);render();scripts.focus();}
   else if(operation==='cloudflare'&&await beforeLeave(true)){mode='cloudflare';await cloudflare.open();}
   else if(operation.startsWith('cloudflare-')&&mode==='cloudflare'){await cloudflare.action(operation.slice(11),element);render();cloudflare.focus();}
   else if(operation==='releases'&&await beforeLeave(true)){mode='releases';releases.reset();render();await releases.open();render();releases.focus();}
   else if(operation.startsWith('releases-')&&mode==='releases')await releaseAction(operation.slice(9),element);
   else if(operation==='review'&&await beforeLeave(true)){mode='review';review.reset();render();await review.open();render();review.focus();}
   else if(operation==='review-close'&&mode==='review'){review.reset();mode='visual';render();}
   else if(operation.startsWith('review-')&&mode==='review'){if(await review.action(operation.slice(7),element)!=='left'){render();}}
   else if(operation==='discovery'&&await beforeLeave(true)){mode='discovery';discovery.reset();render();await discovery.open();render();discovery.focus();}
   else if(operation==='discovery-close'&&mode==='discovery'){discovery.reset();mode='visual';render();}
   else if(operation.startsWith('discovery-')&&mode==='discovery'){await discovery.action(operation.slice(10));render();discovery.focus();}
   else if(operation.startsWith('versions-')&&mode==='versions')await versions.action(operation.slice(9));
   else if(operation==='save'){await saveAuthoring();render();}
   else if(operation==='publish-page'){await pagePublish.start();render();}
   else if((operation==='undo'||operation==='redo')&&(operation==='undo'?undo:redo).at(-1)?.presentation){
    // A presentation step is undone and redone by the server, since placed
    // copies are protected from hand edits.
    await save();const stack=operation==='undo'?undo:redo,entry=stack.at(-1),change=entry.presentation;
    const sourceRevision=placementRevision(websiteHTML(html),change.sourceId,change.ordinal);
    if(!sourceRevision){stack.pop();error=tr('historyPresentationUnavailable');paintStatus();render();return;}
    const result=await request('library/present-placement',{siteId:siteId(),expectedRevision:opened.site.revision,path:opened.path,sourceId:change.sourceId,sourceRevision,ordinal:change.ordinal,...(operation==='undo'?change.before:change.after)},{signal:controller.signal});
    stack.pop();adoptRelated(result);(operation==='undo'?redo:undo).push(entry);render();
   }
   else if(operation==='undo'||operation==='redo'){
    const from=operation==='undo'?undo:redo,to=operation==='undo'?redo:undo;
    if(from.length){
     const prior=from.at(-1),base=opened,beforeHTML=html,beforeCSS=css;
     const media=websiteHistoryMedia(prior.html,prior.css,base.path,base.site.cssPath,name=>gallery.hasPending(name)||recovery.held(name));
     let verified;
     try{verified=await request('version',{siteId:siteId(),path:base.path,expectedRevision:base.site.revision,...(media.length?{media,historyKey}:{})},{signal:controller.signal});}
     catch(reason){if(!['CONFLICT','WEBSITE_SOURCES_UPDATING'].includes(reason.code))throw reason;hideUnverifiedPage(true);return;}
     if(base!==opened)return;
     if(verified.revision!==base.site.revision||prior.sourceStamp!==base.sourceStamp){hideUnverifiedPage(true);return;}
     if(verified.mediaAvailable===false){error=tr('historyMediaUnavailable',{operation:tr(operation)});paintStatus();return;}
     flushCanvas();
     if(from.at(-1)!==prior||html!==beforeHTML||css!==beforeCSS)return;
     if(verified.historyAssetStamp)opened={...opened,historyAssetStamp:verified.historyAssetStamp};
     to.push(historyEntry());from.pop();({html,css}=prior);
     gallery.trimHistory(html,[...undo.toReversed(),...redo.toReversed()]);
     if(element.fromCanvas)pendingHistoryFocus={selection:prior.selection};
     historyBytes=undo.reduce((n,item)=>n+item.html.length+item.css.length,0);lastCheckpoint=0;if(sourcePane.active)sourcePane.queue();changed();refillCanvas();render();}
   }
   else if(operation.startsWith('merge-')&&conflictingPage){
    const op=operation.slice(6);
    if(op!=='apply'){if(conflicts.action(op)){render();document.querySelector('[data-action="website-files-merge-'+op+'"]:not([disabled])')?.focus({preventScroll:true});}return;}
    const reviewed=conflictingPage,base=opened,value=await request('open',{siteId:siteId(),path:base.path},{signal:controller.signal});
    if(opened!==base||conflictingPage!==reviewed)return;
    if(value.site.revision!==reviewed.site.revision||value.sourceStamp!==reviewed.sourceStamp){updateFromSaved(value);return;}
    const result=conflicts.result();if(!result){hideUnverifiedPage(false,null,'changedPageAccess');return;}
    adoptMerge(value,result);await save();render();
   }
   else if(operation==='discard'||operation==='reopen')await discard();
   else if(operation==='new'){if(await beforeLeave(true)){form={type:'new',source:'blank'};render();}}
   else if(operation==='import-choose'&&form?.type==='new'){
    const result=await request('import/choose',{path:form.folder??''});
    if(form?.type==='new'&&!result?.cancelled&&result?.folder){form.folder=result.folder;form.issues=null;if(!form.name)form.name=result.folder.split(/[\\/]/).filter(Boolean).at(-1)??'';render();}
   }
   else if(operation==='new-page'){if(await beforeLeave(true)){
    form={type:'page',title:'',path:'',customPath:false,designId:'',designQuery:'',designOffset:0,taken:new Set(opened.site.pages.map(page=>page.path.toLowerCase()))};render();
   }}
   else if(operation==='design-manage'&&await beforeLeave(true)){
    const {local,revision}=await designs('list');form={type:'design',local,revision,name:local?.name??''};render();
   }
   else if(['design-choose','design-search','design-next','design-previous'].includes(operation)&&form?.type==='page'){
    const offset=Number(element.dataset.offset??0);form.designs=await designs('list',{offset,query:form.designQuery});form.designOffset=offset;
    if(!form.designs.items.some(item=>item.id===form.designId))form.designId='';render();
   }
   else if(operation==='design-keep'&&form?.type==='design'&&form.local){
    const result=await designs('keep',{expectedRevision:form.revision,design:form.local.id,labels:{heading:tr('heading'),text:tr('paragraph'),image:tr('altText')}});adoptRelated(result);form=null;mode='pages';pagesPanel.open();notify(tr('designKept'));
   }
   else if(operation==='design-forget-stored'&&form?.type==='page'&&form.designId){
    await designs('forget',{expectedRevision:form.designs.revision,design:form.designId});form.designId='';form.designs=await designs('list',{offset:0,query:form.designQuery});form.designOffset=0;render();
   }
   else if(operation==='design-forget'&&form?.type==='design'&&form.local){
    const result=await designs('forget',{expectedRevision:form.revision});adoptRelated(result);form=null;mode='pages';pagesPanel.open();
   }
   else if(operation==='sites-more'){const result=await request('list',{limit:100,after:nextSite});sites.push(...result.items.filter(item=>!sites.some(site=>site.id===item.id)));nextSite=result.next;render();}

   else if(operation==='form-cancel'){form=null;render();}
   else if(operation==='pages'){if(await beforeLeave(true)){mode='pages';pagesPanel.open();}}
   else if(operation==='publish-panel'){pageSecurityMessage='';if(mode==='publish')mode='visual';else if(await beforeLeave(true))mode='publish';render();}
   else if(operation.startsWith('pages-'))await pagesPanel.handle(operation,element);
   else if(operation==='regions'){if(await beforeLeave(true)){await regions.open();mode='regions';render();}}
   else if(operation.startsWith('regions-'))await regions.handle(operation,element);
   else if(operation==='exchange'){if(await beforeLeave(true)){await exchange.open();mode='exchange';render();}}
   else if(operation.startsWith('exchange-'))await exchange.handle(operation,element);
   else if(operation==='menu')await openMenu(element.dataset.menuId||null);
   else if(operation.startsWith('menu-'))await menu.handle(operation,element);
   else if(operation.startsWith('picker-'))await picker.action(operation,element);
   else if(operation.startsWith('component-'))await components.action(operation,element);
   else if(operation==='presentation'){
    await save();const doc=websiteHTML(opened.html);
    await presentation.open({site:opened.site,page:opened.path,document:doc,selected:blockAt(doc,selected),trigger:element});
   }
   else if(operation==='media'){await save();await recordings.open(selected);mode='media';render();}
   else if(operation==='feeds')await openFeed(element);
   else if(operation==='instance-edit')await components.openInstance(element.dataset.instance);
   else if(operation==='figures-new'||operation==='figures-edit')await startFigures(element.dataset.gallery);
   else if(operation.startsWith('figures-'))await figures.action(operation.slice(8),element);
   else if(operation==='gallery-close'){mode='visual';render();}
   else if(['visual','html','css','split-source'].includes(operation)){
    if(mode==='menu'&&!await beforeLeave(true))return;
    // Closing a docked tool clears what it held, as its own close does.
    if(mode==='versions')versions.reset();else if(mode==='mediaFiles')mediaFiles.reset();else if(mode==='cookies')cookies.reset();else if(mode==='scripts')scripts.reset();else if(mode==='cloudflare')cloudflare.reset();else if(mode==='releases')releases.reset();else if(mode==='discovery')discovery.reset();else if(mode==='review')review.reset();
    if(sourcePane.pending&&['html','css'].includes(operation)){mode=operation;render();void sourcePane.check();return;}
    if(sourcePane.pending&&!await sourcePane.check())return;
    const next=mode==='preview'?trail[step]:null;
    if(operation==='split-source'){
     sourcePane.open();mode='visual';
    }else{sourcePane.reset();mode=operation;if(['html','css'].includes(mode))sourcePane.open(mode);}
    form=null;
    const owner=opened.site.feedPages?.find(member=>member.path===next?.path)?.ownerPage;
    if(next&&(owner??next.path)!==opened.path){anchor=owner?'':next.hash;await open(siteId(),owner??next.path);}else render();
   }
   else if(operation==='preview'){if(menu.dirty())await menu.save();await save();if(stale)throw Error(tr('changed'));resetPreview();mode='preview';navigatePreview({path:opened.path,hash:''});}
   else if(operation==='preview-back'||operation==='preview-forward'){const next=step+(operation==='preview-back'?-1:1);if(trail[next]){step=next;navigatePreview(trail[next],false);}}
   else if(operation==='download'){await save();if(stale)throw Error(tr('changed'));await request('export/check',{siteId:siteId(),revision:opened.site.revision},{signal:controller.signal});await downloadResource('/api/website-files/export?siteId='+siteId()+'&revision='+opened.site.revision,'observanda-site.zip');}
   else if(operation==='add-block'||operation==='paragraph'||operation==='heading')await addElement(operation==='add-block'?element.dataset.block:operation,element);
   else if(operation==='edit-block'){visual?.select(element.dataset.path,{edit:true});}
   // The place asks to confirm once this action ends: the canvas takes focus only when no longer busy.
   else if(operation==='remove-withdrawn'){const doc=document.getElementById('website-files-canvas')?.contentDocument,node=doc&&blockAt(doc,element.dataset.path);if(node)setTimeout(()=>withdrawn.confirm(node));}
   else if(operation==='check-page'){
    const checked=opened,original=html,sheet=css;
    showPageAccessibility({html,css,path:checked.path,directory:directory(),pages:previewPages(),t:tr,width:viewport.width(),signal:controller.signal,
     frameURL:canvasURL(checked.path)+'?canvas=1',styleURL:canvasURL(checked.site.cssPath),resource:recoveredResource,
     current:()=>opened===checked&&html===original&&css===sheet&&!stale,
     select:path=>{locatedPlacement=path;mode='visual';render();},
     apply:(issue,values)=>documentChange(doc=>{const next=applyAccessRepair(doc,issue,values,tr,css);if(next!==null){ensureStyle(doc);css=next;}})
    });
   }
   else if(operation==='check-website'){if(await beforeLeave(true))checkSavedSite(element);}
   else if(operation==='styles'){
    const text=visual?.textStyleSelection(),blockPath=selected;
    if(!await beforeLeave(true))return;
    const {editWebsiteStyles}=await import('./website-files-styles.js');
    let base=opened;
    const current=()=>opened===base&&!stale,options=values=>({siteId:base.site.id,path:base.path,expectedRevision:base.site.revision,...values});
    const read=async values=>{
     if(!current())throw Error(tr('changed'));const result=await request('styles/read',options(values),{signal:controller.signal});
     if(!current()||result.revision!==base.site.revision)throw Error(tr('changed'));return result;
    };
    const write=async values=>{
     if(!current())throw Error(tr('changed'));const result=await request('styles/change',options(values),{signal:controller.signal});
     if(!current())throw Error(tr('changed'));adoptRelated(result);base=opened;render();return result;
    };
    await editWebsiteStyles({t:tr,opened:base,blockPath,selection:text,target:()=>visual?.styleTarget()??document.getElementById('website-files-canvas')?.contentDocument?.body,
     instance:blockPath&&blockAt(websiteHTML(base.html),blockPath)?.closest('[data-website-instance]')?.dataset.websiteInstance,read,write,current,trigger:element,signal:controller.signal,
     assignText:async(pin,id,group,ids)=>{
      if(!current())return false;
      const doc=websiteHTML(html);if(!assignStyleText(doc,pin,id,group,ids))return false;
      checkpoint(true);html=authoredHTML(doc);changed();render();await save();base=opened;return true;
     }});
   }
   else if(operation==='breakpoints')await manageBreakpoints();
   else if(operation==='website-logo'&&await beforeLeave(true)){
    const base=opened,current=()=>opened===base&&!stale;
    editWebsiteLogo({t:tr,trigger:element,logos:base.websiteLogos??[],options:base.websiteLogoOptions??{},choose:()=>choosePicture(),addFile:file=>gallery.addPicture(file),
     previewURL:name=>gallery.pendingURL(name)??canvasURL(name),
     save:values=>run(async()=>{
      if(!current())throw Object.assign(Error(tr('changed')),{code:'WEBSITE_CHANGED'});
      const data={siteId:base.site.id,path:base.path,expectedRevision:base.site.revision,...values};
      // A picture added from this computer travels with the choice, as it does with a page save.
      const pictures=new DOMParser().parseFromString('<body></body>','text/html');
      for(const logo of values.logos){const image=pictures.createElement('img');image.setAttribute('src',logo.name);pictures.body.append(image);}
      const upload=gallery.body(data,'index.html',pictures);
      const saved=await request(upload?'logos/save-pictures':'logos/save',upload??data,{signal:controller.signal});
      // The page itself is unchanged, so its canvas stays: only the logos shown in it are drawn again.
      adoptRelated(saved);render();showLogos(document.getElementById('website-files-canvas')?.contentDocument);return true;
     },'saving')});
   }
   else if(['appearance','themes'].includes(operation)&&await beforeLeave(true)){
    const base=opened,current=()=>opened===base&&!stale;
    const themes=operation==='themes',chosen=themes&&selected!=null?blockAt(websiteHTML(base.html),selected):null;
    // A theme colours a whole section: with a text, picture or button chosen, it is the section around it.
    const node=chosen&&(chosen.closest('section,article,aside,header,footer,div,figure,table')??chosen);
    await editWebsiteAppearance({opened:base,directory:directory(),request,t:tr,signal:controller.signal,current,trigger:element,themes,canvas:document.getElementById('website-files-canvas')?.contentDocument??null,blockPath:node?layerPath(node):null,sectionTitle:node?label(node):'',
     apply:values=>run(async()=>{
      if(!current())throw Object.assign(Error(tr('changed')),{code:'WEBSITE_CHANGED'});
      const saved=await request(themes?'themes/change':'appearance/save',{siteId:base.site.id,path:base.path,expectedRevision:base.site.revision,...(themes?values:{values})},{signal:controller.signal});
      adoptRelated(saved);render();return true;
     },'saving')});
   }
   else if(['duplicate','remove','move-up','move-down'].includes(operation)){
    documentChange(doc=>{const node=blockAt(doc,element.dataset.path);if(!node)return;
     if(operation==='duplicate'){if(movable(node))duplicateBlock(node);}else if(operation==='remove'){if(!movable(node))return;if(node.matches('[popover][id]'))removePopup(node);else node.remove();}
     else{const up=operation==='move-up',move=websiteLayerMove(node,up?node.previousElementSibling:node.nextElementSibling,up?'before':'after');if(move)selected=move();}
    });
   }
   else if(operation==='folder'){await save();folder.reset();mode='folder';render();await folder.loadChooser();}
   else if(operation.startsWith('folder-')){
    // Writing a reviewed edition to a folder records a publication (or a withdrawal); the bar reads it again.
    try{await folder.action(operation.slice(7));}finally{if(operation==='folder-apply')publicationKey='';}
   }
   else if(operation==='analysis-check')await analysis.check();
   else if(operation==='outgoing-check')await outgoing.check();
   else if(operation==='record-updates-check')await recordUpdates.check();
   else if(operation==='record-updates-apply'){if(!dirty)await recordUpdates.apply();}
   else if(operation==='publish-update')await showPublishUpdate();
   else if(operation==='destination')await showDestination();
   else if(operation==='plan-page'){if(!plan||stale||dirty||destinationDirty)throw Error(tr('changed'));const result=await request('plan/page',{siteId:siteId(),expectedRevision:opened.site.revision,configEtag:destination.etag,...(remoteEdition==='withdrawal'?{edition:'withdrawal'}:{}),id:(plan.plan??plan).id,kind:element.dataset.kind,offset:Number(element.dataset.offset)});const current=plan.plan??plan,kind=element.dataset.kind;current[kind]=result.items;current.windows[kind]={offset:result.offset,next:result.next};const host=element.closest('details');if(host)host.querySelector('[data-file-plan-rows]').innerHTML=destinationPlanRows(current,kind,{esc,action:'website-files-plan-page'});}
   else if(operation==='save-destination')await saveDestination();
   else if(operation==='server-check')await destinationForm.checkServer();
   else if(operation.startsWith('repository-'))await repository.action(operation.slice('repository-'.length));
   else if(operation==='plan'||operation==='replacement-plan'){const archiveBranch=operation==='replacement-plan'?document.querySelector('[data-replacement-archive]')?.value.trim()||null:null;await save();if(destinationDirty)await saveDestination();plan=await planRemote({siteId:siteId(),expectedRevision:opened.site.revision,configEtag:destination.etag,...(remoteEdition==='withdrawal'?{edition:'withdrawal'}:{}),...(operation==='replacement-plan'?{replaceExisting:true,archiveBranch}:{})});render();}
   else if(['publish','publish-retry','publish-pages','publish-settle','publish-verify'].includes(operation))await remoteAction(operation);
  },operation==='save'||operation==='save-destination'||operation==='publish-page'?'saving':operation==='publish'?'publishing':opening?'opening':'working');return true;
 }
 function input(element){
  if(mode==='destination'&&repository.input(element))return true;
  // Starter previews show the website's name as it is typed.
  if(element.matches('[data-website-file-field="name"]')&&document.querySelector('[data-starter-preview]')){clearTimeout(starterTimer);starterTimer=setTimeout(paintStarterPreviews,400);}
  if(form?.type==='page'&&element.matches('[data-website-file-field="pageStarter"]'))form.pageStarter=element.value;
  if(form?.type==='page'&&element.matches('[data-website-file-field="pageTitle"]')){clearTimeout(starterTimer);starterTimer=setTimeout(paintPageStarters,300);}
  if(mode==='versions'&&versions.input(element))return true;
  if(mode==='mediaFiles'&&mediaFiles.input(element))return true;
  if(mode==='cookies'&&cookies.input(element))return true;
  if(mode==='scripts'&&scripts.input(element))return true;
  if(mode==='publish'&&opened&&element.matches('[data-website-page-security]')){
   const enabled=element.checked,{site,path}=opened;
   // The panel is drawn again once the editor is no longer busy, so the switch keeps the keyboard focus.
   void (async()=>{
    let saved=false;
    await run(async()=>{adoptRelated(await request('page-security/save',{siteId:site.id,expectedRevision:site.revision,path,enabled},{signal:controller?.signal}));saved=true;});
    pageSecurityMessage=saved?tr(enabled?'pageSecurityTurnedOn':'pageSecurityTurnedOff'):'';
    render();document.querySelector('[data-website-page-security]')?.focus();
   })();
   return true;
  }
  if(mode==='cloudflare'&&cloudflare.input(element))return true;
  if(mode==='review'){
   const handled=review.input(element);
   if(handled?.then){void run(async()=>{await handled;render();});return true;}
   if(handled)return true;
  }
  if(mode==='discovery'){
   const handled=discovery.input(element);
   if(handled==='rerender'&&(element.type==='checkbox'||element.localName==='select')){
    const field=element.dataset.discoveryField;render();document.querySelector('[data-discovery-field="'+field+'"]')?.focus();
   }
   if(handled)return true;
  }
  if(element.matches('[data-source-language]')){sourcePane.language(element.value);return true;}
  if(element.matches('[data-source-input]')){
   if(!sourcePane.active)sourcePane.open(element.dataset.sourceInput);
   checkpoint();if(element.dataset.sourceInput==='html')html=editedSourceText(html,element.value);else css=editedSourceText(css,element.value);
   sourcePane.queue();changed();return true;
  }
  if(element.matches('[data-website-files-confirm]')){confirmedPlan=element.checked?plan:null;paintStatus();return true;}
  if(analysis.input(element))return true;
  if(outgoing.input(element))return true;
  if(recordUpdates.input(element))return true;
  if(form?.type==='new'&&element.closest('[data-website-files-form]')){
   if(element.dataset.websiteFileField==='name')form.name=element.value;
   else if(element.matches('[data-website-import-source]')){form.source=element.value;form.issues=null;render();if(form.source==='folder'&&form.native===undefined)void run(loadImportChooser);}
   else if(element.matches('[data-website-import-folder]')){form.folder=element.value;form.issues=null;}
   else if(element.matches('[data-website-import-zip]')){form.zipFile=element.files?.[0]??null;form.issues=null;}
   return true;
  }
  if(form?.type==='page'&&element.closest('[data-website-files-form]')){
   if(element.dataset.websiteFileField==='pageTitle'){
    form.title=element.value;
    if(!form.customPath){
     form.path=suggestedPagePath(form.title,form.taken);
     element.form.querySelector('[data-website-file-field="pagePath"]').value=form.path;
    }
   }else if(element.dataset.websiteFileField==='pagePath'){form.path=element.value;form.customPath=Boolean(form.path);}
   else if(element.dataset.websiteFileField==='designId'){
    const stored=id=>Boolean(form.designs?.items.find(item=>item.id===id)?.stored),before=stored(form.designId);
    form.designId=element.value;if(stored(form.designId)!==before)render();
   }
   else if(element.dataset.websiteFileField==='inclusion')form.inclusion=element.value;
   else if(element.dataset.websiteFileField==='designSearch')form.designQuery=element.value;
   return true;
  }
  if(lifecycle.input(element)||components.input(element)||pagesPanel.input(element)||folder.input(element)||picker.input(element)||menu.input(element)||figures.input(element))return true;
  if(viewport.change(element))return true;
  if(element.matches('[data-website-file-site]')){
   const id=element.value,path='index.html';void run(async()=>{if(await beforeLeave(true)){if(mode==='preview'&&id===siteId()){navigatePreview({path,hash:''});return;}mode='visual';await open(id,path);}else render();}).catch(()=>{});return true;
  }
  if(element.dataset.websiteFileField&&destination&&mode==='destination'){
   if(element.dataset.websiteFileField==='kind'&&element.value!=='github')destination.config[element.value]??=element.value==='ssh'?{login:'',directory:''}:{login:'',directory:'',allowExisting:false};
   const key=element.dataset.websiteFileField==='identity'?'identityFile':element.dataset.websiteFileField,target=element.dataset.destinationGroup?destination.config[element.dataset.destinationGroup]:destination.config;destinationForm.edited(element.dataset.destinationGroup?element.dataset.destinationGroup+'.'+key:key);target[key]=element.type==='checkbox'?element.checked:key==='port'?Number(element.value):element.value;destinationDirty=destinationChanged();onDirty(dirty||destinationDirty||menu.dirty());plan=null;if(key==='kind'||key==='login'){render();if(element.value==='github')void github.refresh().catch(reason=>notify(reason.message,true));}else{document.querySelector('[data-website-files-review]')?.remove();repository.paint();}return true;
  }
  return element.closest('[data-website-files-form]')!==null;
 }
 async function submit(element){if(!element.matches('[data-website-files-form]'))return false;if(!element.reportValidity())return true;await run(async()=>{
  const value=key=>element.querySelector('[data-website-file-field="'+key+'"]')?.value.trim();let result,starter=null;
  if(form.type==='new'){
   const name=value('name'),source=form.source??'blank';
   if(source==='folder')result=await request('import/folder',{name,directory:form.folder??''});
   else if(source==='zip'){
    if(!form.zipFile)return;
    const header=new TextEncoder().encode(JSON.stringify({name})),size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,header.length);
    result=await request('import/zip',new Blob([size,header,form.zipFile],{type:'application/octet-stream'}));
   }
   else result=await request('create',{name,language:document.documentElement.lang||'en',starter:element.querySelector('[data-website-file-field="starter"]:checked')?.value??'blank'});
   if(result?.issues){if(form?.type==='new'){form.name=name;form.issues=result;render();}return;}
   if(result?.skipped)notify(tr('importSkipped',{count:result.skipped}));
   if(result?.scripts?.enabled)notify(tr('importScriptsOn',{count:result.scripts.files.length+result.scripts.origins.length}));
  }
  else if(form.type==='design'){
   result=await designs('name',{expectedRevision:form.revision,name:value('designName')});adoptRelated(result);form=null;mode='pages';pagesPanel.open();return;
  }
  else if(form.type==='page'){
   const title=value('pageTitle'),path=value('pagePath');
   if(form.taken.has(path.toLowerCase()))throw Error(tr('duplicatePage'));
   const inclusion=value('inclusion'),language=websiteHTML(opened.html).documentElement.lang||document.documentElement.lang||'en';
   if(form.designId)result=await designs('use',{expectedRevision:form.designs.revision,design:form.designId,destination:path,title,language,inclusion,labels:{heading:tr('heading'),text:tr('paragraph'),image:tr('altText')}});
   else{result=await request('page/create',{siteId:siteId(),expectedRevision:opened.site.revision,path,title,language,inclusion});starter=element.querySelector('[data-website-file-field="pageStarter"]:checked')?.value;}
  }
  else return;
  form=null;mode='visual';adopt(result);address(fileRoute(result.site.id));
  // A page layout adds its sections to the new page before it is first drawn, so the
  // canvas loads once, with the finished page; the page is then saved.
  if(starter&&starter!=='blank'){
   documentChange(doc=>{if(pageStarters.apply(starter,doc,main(doc))){if(!css.includes('.ow-hero,')){ensureStyle(doc);css+=sectionCSS;}if(!hasButtonStyles()){ensureStyle(doc);css+=buttonCSS;}}});
   await save();render();
  }else render();
 });return true;}
 // The page shown for addresses that do not exist, made like any new page with its own starter.
 async function addNotFoundPage(){
  if(!opened||!await beforeLeave(true))return;
  const language=websiteHTML(opened.html).documentElement.lang||document.documentElement.lang||'en';
  const result=await request('page/create',{siteId:siteId(),expectedRevision:opened.site.revision,path:'404.html',title:tr('notFoundPageName'),language,inclusion:'included'});
  // Its text is added before the page is first drawn, so the canvas loads once.
  mode='visual';adopt(result);address(fileRoute(result.site.id));
  documentChange(doc=>{if(pageStarters.notFound(doc,main(doc))&&!hasButtonStyles()){ensureStyle(doc);css+=buttonCSS;}});
  await save();render();
 }
 async function openRecovery(row){
  if(!row||row.surface!=='website'||row.owner?.workspaceId!==session?.workspaceId)throw Error(tr('changed'));
  if(!await beforeLeave())return;mode='visual';
  if(siteId()!==row.owner.websiteId||opened?.path!==row.documentKey)await open(row.owner.websiteId,row.documentKey);
  await recovery.select(row.owner.websiteId,row.documentKey,row.id);
 }
 return {load,clear,view,bind,find:()=>hierarchy.find(),screen,showScreen,route:()=>opened?fileRoute(opened.site.id):null,openRecovery,checkVersion:poll,action,input,submit,save:()=>run(saveAuthoring,'saving'),discard:()=>run(discard),beforeLeave,isDirty:()=>dirty||destinationDirty||menu.dirty()||pagesPanel.dirty()||recordings.dirty()||figures.dirty(),current:()=>opened,session:()=>session};
}
