import {downloadResource} from './session-download.js';
import {researchReference} from './research-reference.js';
import {confirmAction} from './confirm-action.js';
import {browserHash} from './evidence-fingerprint.js';
import {revisionText as commandText} from './revision-model.js';
import './i18n/catalogues/materialEditors.js';
import {figureTypeOptions,figureOperationOptions} from './scientific-editor-text.js';
import {ux} from './experience-ui.js';
import './i18n/catalogues/retainedSources.js';
import './i18n/catalogues/measurementOutput.js';
import './i18n/catalogues/evidenceCorrections.js';
import './i18n/catalogues/localIntake.js';
import './i18n/catalogues/materialFiles.js';
import {datasetCusumUI} from './dataset-cusum-ui.js';
import {cusumText} from './dataset-cusum-context.js';
import {datasetSpectrumUI} from './dataset-spectrum-ui.js';
import {spectrumText} from './dataset-spectrum-context.js';
import {coordinateFrameUI,coordinateFrameText} from './coordinate-frame-ui.js';
import {coordinateFrameColumnControls,readColumnCoordinateFrame,wireCoordinateFrameColumns} from './coordinate-frame-column-ui.js';
import {preserveCoordinateFrameResult} from './coordinate-frame-schema.js';
import {coordinateFrameContextText} from './coordinate-frame-context.js';
import {segmentedClockSynchronizationUI,segmentedClockText} from './clock-segmented-synchronization-ui.js';
import {statisticalUncertaintyUI,uncertaintyText} from './statistical-uncertainty-ui.js';
import {clockSynchronizationUI,clockSynchronizationView,clockSynchronizationStatusDisplay,synchronizationText} from './clock-synchronization-ui.js';
import {wireScalarFields} from './measurement-scalar-ui.js';
import {cellComputationView,computationDisplayLabel as computationLabel} from './measurement-computation-ui.js';
import {scalarPolicyControls,readScalarPolicy,wireScalarPolicies} from './measurement-scalar-ui.js';
import {calculatorRecipeView,calculatorResultActions} from './calculator-result-view.js';
import {defaultDatasetResourcePolicy} from './dataset-resource-policy.js';
import {datasetResourcePolicyControls,readDatasetResourcePolicy,datasetResourcePolicyDescription} from './dataset-resource-policy-ui.js';
import {clockStatusDisplay} from './measurement-clock-operation-ui.js';
import {measurementDomainControls,readMeasurementDomain,wireMeasurementDomains,domainDescription} from './measurement-domain-ui.js';
import {retainedFigureReader} from './retained-figure-reader.js';
import {isRetainedFigure,isSurfaceFigure} from './retained-figure-model.js';
import {measurementTransformControls,readMeasurementTransform,wireMeasurementTransforms,measurementTransformDescription} from './measurement-transform-ui.js';
import {datasetColumnPageOffset,loadDatasetColumnWindow,datasetColumnPager,bindDatasetColumnSearch} from './dataset-column-picker.js';
import {schemaGroupControls,wireSchemaGroup,profileText} from './dataset-schema-group-ui.js';
import {datasetInterpretationProfileUI} from './dataset-interpretation-profile-ui.js';
import {INTERVAL_FIELDS} from './figure-intervals.js';
import {retainedSourceClient} from './retained-source-client.js';
import {materialReference} from './material-reference.js';
import {materialReferenceReader,materialOriginalRoute,inheritMaterialNamespace} from './material-reference-requests.js';
import {materialReferenceElements} from './material-reference-elements.js';
import {projectApiRoute,researchOwner,sameResearchOwner} from './project-context.js';
import {markerControls,markerMapping} from './figure-marker-area-ui.js';
import {defaultMarkerArea} from './figure-marker-area.js';
import {intervalMappingControls,readIntervalMapping} from './figure-intervals-ui.js';
import {mountHeatmap} from './figure-heatmap-ui.js';
import {evidenceUploadUI,uploadText} from './evidence-upload-ui.js';
import {figurePreviews} from './figure-preview.js';
import {createFigure,FIGURE_TYPES} from './figure-model.js';
import {FIGURE_OPERATIONS} from './figure-import-model.js';
import {createRun} from './record-workflow.js';
import {materialSourcePicker} from './material-source-picker.js';
import {selectionSize,selectionBatch} from './material-selection-pages.js';
import {evidenceIntakeUI} from './evidence-intake-ui.js';
import {scientificEditRecovery} from './scientific-edit-recovery.js';
import {analysisFormView,analysisMethodPicker,analysisText} from './material-analysis-form.js';
import {t} from './i18n/index.js';
import {measurementUI} from './measurement-ui.js';
import {measurementText,provenanceFields,readProvenance,wireProvenance} from './measurement-schema-ui.js';
import {REPRESENTATIONS,isScalarRepresentation} from './measurement-model.js';
import {analysisComparisonUI} from './analysis-comparison-ui.js';
import {atext,analysisMethodFields,readAnalysisMethod,wireAnalysisFields,assertAnalysisFieldsReady,analysisChangesView} from './analysis-fields-ui.js';
import {blankAnalysisMethod,validAnalysisMethod} from './analysis-model.js';
import {localIntakeUI} from './local-intake-ui.js';
import {runReadinessUI} from './run-readiness-ui.js';
import {materialFileSummary,materialSourceLocation} from './material-file-summary.js';
import {datasetPreparationUI,preparationText} from './dataset-preparation-ui.js';
import {datasetExchangeUI,exchangeText} from './dataset-exchange-ui.js';
import {datasetTableControls} from './dataset-table-controls.js';
import {datasetCalculationUI,calculationText} from './dataset-calculation-ui.js';
import {datasetAggregationUI,aggregationText,weightedFitDescription} from './dataset-aggregation-ui.js';
import {evidenceReuseUI} from './evidence-reuse-ui.js';
import {evidenceCorrectionsUI} from './evidence-corrections-ui.js';
import {allFigurePlots,withFigureSource} from './figure-provenance.js';
import {retainedRecordUI} from './retained-record-ui.js';
import {evidenceDependencyReview} from './evidence-dependency-review.js';
import {artifactDigestUI} from './artifact-digest-ui.js';
import {researchMaterialsLaunch} from './research-materials-launch.js';
import {language as appLanguage} from './i18n/index.js';

const mt=(key,parameters)=>t('materialEditors',key,parameters);
const materialKind=kind=>({artifact:mt('kindArtifact'),dataset:mt('kindDataset'),analysis:mt('kindAnalysis'),collection:mt('kindCollection'),record:mt('kindRecord')})[kind]??kind;
const draftKind=kind=>({analysis:mt('draftKindAnalysis'),collection:mt('draftKindCollection')})[kind]??kind;
const referenceSlot=slot=>mt(slot==='outputs'?'slotOutputs':'slotInputs');
const materialJobState=state=>({queued:mt('stateQueued'),running:mt('stateRunning'),completed:mt('stateCompleted'),failed:mt('stateFailed'),cancelled:mt('stateCancelled')})[state]??state;
const materialJobStage=stage=>({queued:mt('stateQueued'),preparing:mt('stagePreparing'),completed:mt('stateCompleted'),verifying:mt('verifyingOriginal'),'reading dataset':mt('stageReading'),'validating dataset rows':mt('stageValidating'),'calculating dataset rows':mt('stageCalculating'),'Calculating retained rows':mt('stageCalculating'),'Calculating retained graph rows':mt('stageCalculating'),"Grouping retained rows":t("datasetAggregation","groupingStage"),"Retaining grouped values":t("datasetAggregation","retainingGroupsStage"),"Retaining source positions":t("datasetAggregation","retainingMembersStage"),"Validating covariance model":t("statisticalUncertainty","progressCovariance"),"Validated uncertainty model":t("statisticalUncertainty","progressValidated"),"Reading spectral input":t("datasetSpectrum","progressInput"),"Calculating the declared Fourier transform":t("datasetSpectrum","progressTransform"),"Retaining spectral bins":t("datasetSpectrum","progressOutput"),"Reading CUSUM sources":t("datasetCusum","progressInput"),"Calculating declared CUSUM scores":t("datasetCusum","progressCalculation"),"Retaining CUSUM rows":t("datasetCusum","progressOutput")})[stage]??stage;

export function researchMaterialsUI({state,api,esc,field,showDialog,notify,render,revisions,create,getRecord=null,editRetainedFigure,returnFigure=null,refreshReader=null,showFigureResults=null,currentRecordRevision=()=>null,access=run=>run()}){
 const retainedRecords=retainedRecordUI({state,api,esc,showDialog});
 let figureReader=null,referenceContext=false,referenceOrigin=false,readingOverview=false,schemaDispose=null,referenceTrail=[],readerRefreshPending=false;
 const previews=figurePreviews();document.getElementById('dialog')?.addEventListener('close',()=>{referenceContext=false;previews.release();stopWatching();uploader.pause();});
 const endpoint='/api/research/materials/',record=getRecord??(()=>state.book?.entries.find(e=>e.id===state.selected));
 let projectOwner=null,readNamespace=null;
 const route=value=>projectApiRoute(value,projectOwner);
 const call=materialReferenceReader({api,local:(name,data,options)=>api(route(endpoint+name),data,{...options,owner:projectOwner}),onOwner:(result,name)=>{
  guard();if(['read','measurement-inspect'].includes(name)){readNamespace=result.namespaceId;referenceContext=referenceOrigin||!sameResearchOwner(result.labBookId?{projectId:result.projectId,labBookId:result.labBookId}:result.projectId,projectOwner);}
 }}),ref=materialReference;
 const dependencies=evidenceDependencyReview({call,esc}),digests=artifactDigestUI({call,esc});
 window.addEventListener('hashchange',()=>dependencies.stop());
 const originalRoute=r=>materialOriginalRoute(r)??route(endpoint+'original/'+r.id+'/'+r.revision);
 const button=(label,action,extra='')=>`<button type="button" class="button" data-action="material-${action}" ${extra}>${label}</button>`;
 const option=(v,label,selected)=>`<option value="${esc(v)}"${String(v)===String(selected)?' selected':''}>${esc(label)}</option>`;
 const value=id=>document.getElementById('material-'+id)?.value??'';
 let calculatorIntent=null;
 // A figure value waiting for a figure made here from a file: {recordId,field,header}.
 let figureTarget=null;document.getElementById('dialog')?.addEventListener('close',()=>{figureTarget=null;});
 let items=[],catalog=[],imports=[],opened=null,selectedRef=null,page=0,controller=null,uploading=false,repeating=false,owner=null,workspaceContext=null,schemaRows=[];
 let heatmapSettings=null,plotIntent=null,plotBase=null,plotDraft=null,datasetIntent=null,previewController=null,jobTimer=null,jobView=0,datasetJobCursor=null,datasetJobPage={items:[],next:null};
 let columnOffset=0,schemaOffset=0,schemaTotal=0,schemaOriginal=[],schemaDraft=new Map(),schemaExclusions=[],schemaInitialExclusions='[]';
 let referenceIntent=null,referenceDraft=null,draftCursor=null,draftPage={items:[],next:null};
 let sourcePickers={},materialCursor=null,materialPage={next:null},importCursor=null,importsNext=null,homeGeneration=0,homeExtrasController=null;
 const recovery=scientificEditRecovery({esc,scope:()=>({workspaceId:state.book.id,recordId:owner,context:state.storage?.contextId}),request:(name,data)=>api(route(endpoint+name),data,{adopt:false,owner:projectOwner})});
 document.getElementById('dialog')?.addEventListener('close',()=>recovery.reset());
 let profiles=null;
 const stopWatching=()=>{profiles?.clean();dependencies.stop();digests.stop();homeExtrasController?.abort();homeExtrasController=null;figureReader?.dispose();figureReader=null;schemaDispose?.();schemaDispose=null;intake.stop();reuse.stop();for(const picker of Object.values(sourcePickers))picker.dispose();sourcePickers={};sourceBusy.clear();homeGeneration++;previewController?.abort();previewController=null;clearTimeout(jobTimer);jobTimer=null;jobView++;};
 const saved=()=>!!record()&&(state.page==='record-reader'||!!revisions()[record().id])&&!state.dirty;
 let cancelSchemaFind;
 document.getElementById('dialog')?.addEventListener('close',()=>cancelSchemaFind?.());
 const frame=(title,body,actions=null)=>{
  cancelSchemaFind?.();
  if(document.querySelector('[data-dataset-table-tools]'))table.suspend();
  recovery.detach();
  stopWatching();previews.release();
  actions??=referenceContext?(referenceTrail.length?button(esc(t('figureProvenance','back')),'reference-back'):readingOverview?button(esc(t("evidenceIntake","back")),'home'):'')+'<button type="button" class="button" data-action="close-dialog">'+esc(t('attempts','close'))+'</button>':button(esc(t("evidenceIntake","back")),'home');
  let n=0;body=body.replace(/<(input|select|textarea)\b(?![^>]*\bname=)/g,(_,tag)=>'<'+tag+' name="material-'+(++n)+'" ');
  showDialog(`<div class="material-workbench"><h2 id="dialog-title">${esc(title)}</h2>${figureTarget?`<section class="material-figure-target" data-material-figure-target><p role="status">${esc(mt("figureTarget"))}</p>${button(esc(mt("figureTargetCancel")),'figure-target-cancel')}</section>`:''}<form id="material-form">${body}</form><div class="dialog-actions">${actions}</div></div>`);
  const form=document.getElementById('material-form'),reference=selectedRef;
  cancelSchemaFind=bindDatasetColumnSearch(form,{call,guard,notify});
  void materialReferenceElements(form,readNamespace??state.book?.id,{resolve:reference?items=>call('reference-addresses',{ref:reference,items}):undefined}).catch(error=>{if(form.isConnected)notify(error.message,true);});
 };
 const choose=(label,id,choices,selected)=>field(label,`<select id="material-${id}">${choices.map(([v,l])=>option(v,l,selected)).join('')}</select>`);
 const sourceBusy=new Set();
 const sourceMount=(id,label,options={})=>{const picker=materialSourcePicker({root:document.getElementById('material-picker-'+id),call,esc,field,label,id:'material-'+id,recordId:owner,guard,onBusy:busy=>{
  if(busy)sourceBusy.add(id);else sourceBusy.delete(id);
  document.querySelectorAll('[data-action="material-analysis-save"],[data-action="material-draft-save-selection"]').forEach(control=>control.disabled=sourceBusy.size>0);
 },...options});sourcePickers[id]=picker;return picker.ready;};
 const transformText=key=>t('measurementTransform',key),numberText=key=>t('measurementOutput',key);
 const titleField=title=>field(esc(t("materialAnalysis","title")),`<input id="material-title" maxlength="300" value="${esc(title)}">`);
 const guard=()=>{if(!sameResearchOwner(projectOwner,researchOwner(state))||workspaceContext!==state.storage?.contextId||owner!==(record()?.id??null))throw Error(mt("workspaceChanged"));};
 const sources=retainedSourceClient({state,api,access,identity:()=>[jobView,owner],active:()=>!!document.getElementById('dialog')?.open});
 const currentView=generation=>{guard();if(generation!==jobView||!document.getElementById('dialog')?.open)throw new DOMException('Evidence view changed','AbortError');};
 const exchange=datasetExchangeUI({call,frame,esc,field,button,guard,queueDataset,owner:()=>owner,scope:()=>state.book.id,watch:watchJob,download:id=>{
  const selection=encodeURIComponent(JSON.stringify({id,recordId:owner}));
  return downloadResource(route(endpoint+'dataset-exchange-download')+'?context='+encodeURIComponent(workspaceContext)+'&selection='+selection);
 }});
 profiles=datasetInterpretationProfileUI({call,frame,esc,field,guard,owner:()=>owner,inspect,watchJob});
 document.getElementById('dialog')?.addEventListener('close',()=>profiles.clean());
 async function authorizeSource(reference){
  if(!reference?.workspaceId)return;
  const generation=jobView;await sources.resolve(reference,{unlock:true});currentView(generation);
 }
 const table=datasetTableControls({call,esc,guard,notify,readOnly:()=>referenceContext,refresh:datasetView});
 document.getElementById('dialog')?.addEventListener('close',()=>table.close());
 const measurements=measurementUI({call,frame,esc,field,guard,owner:()=>owner,readOnly:()=>referenceContext,inspect,notify,origin:()=>({ref:selectedRef,page,comparisonView:opened?.content?.comparison?comparisons.snapshot():null,tableView:opened?.kind==='dataset'?table.snapshot():null}),download:r=>{guard();return downloadResource(originalRoute(r)+'?context='+encodeURIComponent(workspaceContext));}});
 const coordinateFrames=coordinateFrameUI({call,frame,esc,field,guard,owner:()=>owner,readOnly:()=>referenceContext,inspect});
 document.getElementById('dialog')?.addEventListener('close',()=>coordinateFrames.clean());
 const uncertainty=statisticalUncertaintyUI({call,frame,esc,field,guard,owner:()=>owner,readOnly:()=>referenceContext,inspect,watchJob,recovery});
 document.getElementById('dialog')?.addEventListener('close',()=>uncertainty.clean());
 const segmentedSynchronization=segmentedClockSynchronizationUI({call,frame,esc,field,guard,owner:()=>owner,readOnly:()=>referenceContext,inspect});
 document.getElementById('dialog')?.addEventListener('close',()=>segmentedSynchronization.clean());
 const synchronization=clockSynchronizationUI({call,frame,esc,field,guard,owner:()=>owner,inspect});
 document.getElementById('dialog')?.addEventListener('close',()=>synchronization.clean());
 const comparisons=analysisComparisonUI({state,api,call,frame,esc,field,guard,owner:()=>owner,readOnly:()=>referenceContext,inspect:r=>r?inspect(r):referenceContext?document.getElementById('dialog').close():home(),watchJob,measurements,notify,access});
 const calculations=datasetCalculationUI({state,api,call,frame,esc,field,guard,owner:()=>owner,inspect,watchJob,notify,recovery});
 const aggregations=datasetAggregationUI({state,api,call,frame,esc,field,guard,owner:()=>owner,inspect,watchJob,notify});
 const cusums=datasetCusumUI({state,api,call,frame,esc,field,guard,owner:()=>owner,inspect,watchJob,notify,readOnly:()=>referenceContext,recovery});
 document.getElementById('dialog')?.addEventListener('close',()=>cusums.clean());
 const spectra=datasetSpectrumUI({state,api,call,frame,esc,field,guard,owner:()=>owner,inspect,watchJob,notify,readOnly:()=>referenceContext,recovery});
 document.getElementById('dialog')?.addEventListener('close',()=>spectra.clean());
 document.getElementById('dialog')?.addEventListener('close',()=>aggregations.clean());
 document.getElementById('dialog')?.addEventListener('close',()=>calculations.clean());
 document.getElementById('dialog')?.addEventListener('close',()=>comparisons.clean());
 document.getElementById('dialog')?.addEventListener('close',()=>measurements.clean());
 const intake=evidenceIntakeUI({route,call,frame,esc,field,guard,context:()=>workspaceContext,owner:()=>owner,recovery});
 const readiness=runReadinessUI({call:(action,data={})=>api(route('/api/v1/intake/'+action),{version:1,workspaceId:state.book.id,recordId:owner,...data},{adopt:false}),frame,esc,field,guard,notify,back:()=>home()});
 const continuing=localIntakeUI({api:(path,data,options)=>api(route(path),data,{...options,owner:projectOwner}),frame,esc,field,guard,state,owner:()=>owner,workspace:()=>state.book.id,readinessUI:readiness,recovery,reviewFiles:(input,recordId)=>profiles.batch(input.profile,null,{recordId,files:input.files}),refreshRecord:async()=>{guard();if(state.page==='record-reader'){readerRefreshPending=true;return;}const latest=await api('/api/workspace/read/selection',{workspaceId:state.book.id,ids:state.recordScope?.ids??[owner]});guard();state.book=latest.book;state.etag=latest.etag;render();}});
 document.getElementById('dialog')?.addEventListener('close',()=>readiness.stop());
 document.getElementById('dialog')?.addEventListener('close',()=>{continuing.stop();if(readerRefreshPending){readerRefreshPending=false;void refreshReader?.();}});
 const uploader=evidenceUploadUI({route,call,frame,esc,field,button,guard,context:()=>workspaceContext,owner:()=>owner,sourceMount,sources:()=>sourcePickers.parent.values(),watchJob});
 const reuse=evidenceReuseUI({route,call,frame,esc,button,guard,owner:()=>owner,context:()=>workspaceContext,sourceMount,sources:()=>sourcePickers.reuse.snapshot(),home,notify});
 const corrections=evidenceCorrectionsUI({state,api,call,frame,esc,field,button,guard,owner:()=>owner,inspect,notify,readOnly:()=>referenceContext});
 function view(subject=record(),options={}){dependencies.check();return researchMaterialsLaunch(subject,options);}
 function reviewDependencies(){
  const generation=jobView,shownPage=state.page,host=document.getElementById('material-form');
  dependencies.start({host,items,recordId:owner,active:()=>generation===jobView&&shownPage===state.page&&document.getElementById('dialog')?.open&&!state.access?.locked&&!state.storageUnavailable&&workspaceContext===state.storage?.contextId&&sameResearchOwner(projectOwner,researchOwner(state))&&owner===record()?.id});
 }
 async function readingHome(){
  dependencies.action('dependencies-cancel');
  const generation=++homeGeneration,data=await call('overview',{recordId:owner,cursor:materialCursor});guard();if(generation!==homeGeneration)return;
  items=data.items;catalog=items;materialPage=data;
  frame(mt("evidenceAnalysis"),`<p class="workflow-guide">${esc(mt('readingEvidenceHelp'))}</p><p>${esc(record()?.title??'')}</p>${items.length?dependencies.controls()+'<ul class="material-list">'+items.map((item,index)=>'<li><div><strong>'+esc(item.title)+'</strong><p>'+esc(materialKind(item.kind))+' &middot; '+esc(item.revision.slice(0,12))+'</p>'+materialFileSummary(item,{context:workspaceContext,esc,route})+dependencies.row(item,index)+(item.figureState==='edited'?'<p class="material-review">'+esc(mt("figureEdited"))+'</p>':'')+'</div>'+'<span class="material-item-actions">'+button(esc(mt("inspect")),'inspect','data-index="'+index+'"')+button(esc(mt("copyEvidenceLink")),'copy-link','data-index="'+index+'"')+'</span>'+'</li>').join('')+'</ul>':'<p>'+esc(mt("noAssociatedEvidence"))+'</p>'}<div class="inline-actions">${materialCursor?button(esc(mt("latestEvidence")),'heads-first'):''}${materialPage.next?button(esc(mt("olderEvidence")),'heads-next'):''}</div>`,button(esc(t("recordReferences","close")),'close'));
  reviewDependencies();
 }
 async function loadHomeExtras(){
  homeExtrasController?.abort();const request=homeExtrasController=new AbortController(),generation=jobView,host=document.querySelector('[data-material-home-extras]');
  if(!host){homeExtrasController=null;return;}
  const active=()=>!request.signal.aborted&&generation===jobView&&host.isConnected;
  try{
   const [jobs,drafts,pending,scientific]=await Promise.all([call('dataset-jobs',{recordId:owner,cursor:datasetJobCursor},{adopt:false,signal:request.signal}),call('drafts',{recordId:owner,cursor:draftCursor},{adopt:false,signal:request.signal}),reuse.pending({signal:request.signal}),recovery.list()]);
   if(!active())return;guard();datasetJobPage=jobs;draftPage=drafts;
   host.innerHTML='<div data-scientific-drafts>'+scientific+'</div>'+pending+
    (draftPage.items.length?`<details class="material-more" open><summary>${esc(mt("unfinishedHeading"))}</summary><ul>${draftPage.items.map(d=>`<li>${esc(d.title)} · ${esc(mt("receivedInputs",{received:d.received.inputs,total:d.totals.inputs}))} ${button(esc(t("evidenceIntake","continue")),'draft-open',`data-id="${esc(d.id)}" aria-label="${esc(mt("continueDraft",{title:d.title}))}"`)}</li>`).join('')}</ul></details>`:'')+`<div class="inline-actions">${draftCursor?button(esc(mt("recentDrafts")),'drafts-first'):''}${draftPage.next?button(esc(mt("olderDrafts")),'drafts-next'):''}</div>`+
    (datasetJobPage.items.length?`<details class="material-more"><summary>${esc(atext('jobs'))}</summary><ul>${datasetJobPage.items.map(j=>`<li>${esc(j.title??exchangeText('job'))} &middot; ${esc(materialJobState(j.state))} ${button(j.type==='dataset.exchange'?esc(exchangeText('heading')):j.type==='analysis.compare'?atext(j.state==='completed'?'open':'check'):j.state==='completed'?(j.type==='figure.calculate'?esc(mt("openFigure")):esc(mt("openDataset"))):(j.type==='figure.calculate'?esc(mt("checkCalculation")):esc(mt("checkPreparation"))),'dataset-job',`data-job="${esc(j.id)}"`)}</li>`).join('')}</ul><div class="inline-actions">${datasetJobCursor?button(esc(mt("latestPreparations")),'dataset-jobs-first'):''}${datasetJobPage.next?button(esc(mt("olderPreparations")),'dataset-jobs-next'):''}</div></details>`:'');
  }catch(error){if(active())host.innerHTML='<p role="alert">'+esc(t('retainedSources','overviewExtrasFailed'))+'</p>'+button(esc(t('retainedSources','retry')),'home-extras-retry');}
  finally{if(homeExtrasController===request)homeExtrasController=null;}
 }
 async function home({expectedView,fresh=false}={}){
  dependencies.action('dependencies-cancel');homeExtrasController?.abort();homeExtrasController=null;
  if(readingOverview){if(fresh)materialCursor=null;return readingHome();}
  if(fresh){materialCursor=null;importCursor=null;draftCursor=null;}
  const generation=++homeGeneration,data=await call('overview',{recordId:owner,cursor:materialCursor,importCursor});guard();if(generation!==homeGeneration||expectedView!==undefined&&expectedView!==jobView)return;
  items=data.items;catalog=items;imports=data.imports;materialPage=data;importsNext=data.importsNext;
  continuing.stop();readiness.stop();frame(mt("evidenceAnalysis"),`<p class="workflow-guide">${esc(ux('evidenceJourney'))}</p><p>${esc(mt("homeRecord",{title:record().title}))}</p><div class="material-actions evidence-readiness">${button(esc(t('localIntake','open')),'continuing-home')}${button(esc(t('localIntake','readiness')),'readiness-home')}</div>
   <div class="evidence-journey"><section><h3>${esc(ux("originals"))}</h3><p>${esc(ux("originalHelp"))}</p><div class="material-actions">${button(esc(uploadText('heading')),'upload-form')}${button(esc(t('materialFiles','reuse')),'reuse-original-form')}${button(esc(t("evidenceIntake","heading")),'intake-new')}${button(esc(t("evidenceIntake","unfinished")),'intake-list')}</div></section><section><h3>${esc(ux("interpret"))}</h3><p>${esc(ux("interpretHelp"))}</p><div class="material-actions">${button(esc(mt("createDataset")),'dataset-form')}</div></section><section><h3>${esc(ux("analyze"))}</h3><p>${esc(ux("analyzeHelp"))}</p><div class="material-actions">${button(esc(t("materialAnalysis","analysisHeading")),'analysis-form')}${button(esc(atext('create')),'comparison-new')}</div></section></div><details class="material-more"><summary>${esc(mt("moreHeading"))}</summary><div class="material-actions">${button(esc(mt("createCollection")),'collection-form')}${button(esc(mt("verifyEvidence")),'verify')}</div></details>
   <section data-material-home-extras><p role="status">${esc(t('retainedSources','overviewExtrasLoading'))}</p></section>
   ${imports.length?`<h3>${esc(mt("importsHeading"))}</h3><ul>${imports.map((s,i)=>`<li>${esc(s.name)} &middot; ${esc(mt("receivedBytes",{received:s.receivedBytes.toLocaleString(appLanguage()),total:s.size.toLocaleString(appLanguage())}))} &middot; ${esc(s.job?materialJobState(s.job.state):mt("uploadPaused"))} ${button(s.job?esc(mt("checkVerification")):s.receivedBytes===s.size?esc(mt("verifyOriginal")):uploadText('resumeUpload'),s.job?'job-open':s.receivedBytes===s.size?'job-start':'resume-form',`data-index="${i}"`)}</li>`).join('')}</ul>`:''}
   <div class="inline-actions">${importCursor?button(esc(mt("recentImports")),'imports-first'):''}${importsNext?button(esc(mt("olderImports")),'imports-next'):''}</div>
   ${items.length?dependencies.controls()+`<ul class="material-list">${items.map((m,i)=>`<li><div><strong>${esc(m.title)}</strong><p>${esc(mt("kindRevision",{kind:materialKind(m.kind),revision:m.revision.slice(0,12)}))}</p>${materialFileSummary(m,{context:workspaceContext,esc,route})}${dependencies.row(m,i)}${m.figureState==='edited'?'<p class="material-review">'+esc(mt("figureEdited"))+'</p>':''}</div>${'<span class="material-item-actions">'+button(esc(mt("inspect")),'inspect',`data-index="${i}"`)+(m.kind==='artifact'?button(esc(mt("copyEvidenceLink")),'copy-link',`data-index="${i}"`):'')+'</span>'}</li>`).join('')}</ul>`:'<p>'+esc(mt("noEvidence"))+'</p>'}
   <div class="inline-actions">${button(esc(t('evidenceCorrections','history')),'correction-history')}${materialCursor?button(esc(mt("latestEvidence")),'heads-first'):''}${materialPage.next?button(esc(mt("olderEvidence")),'heads-next'):''}</div>${materialPage.changed?'<p role="status">'+esc(mt("evidenceChanged"))+'</p>':''}
   <p class="muted">${esc(mt("hashHelp"))}</p>`,button(esc(t("recordReferences","close")),'close'));
  reviewDependencies();void loadHomeExtras();
 }
 async function watchComparisonJob(job){
  guard();frame(atext('working'),`<p>${esc(atext('jobHelp'))}</p><p data-comparison-progress role="status"></p><div class="inline-actions">${button(esc(atext('cancel')),'job-cancel',`data-job="${job.id}"`)}${button(esc(atext('retry')),'job-retry',`data-job="${job.id}" hidden`)}</div>`);
  const generation=jobView,active=()=>generation===jobView&&document.getElementById('dialog')?.open&&workspaceContext===state.storage?.contextId&&sameResearchOwner(projectOwner,researchOwner(state))&&owner===record()?.id;
  const update=async j=>{if(!active())return;if(j.state==='completed'){await inspect(j.result);return;}document.querySelector('[data-comparison-progress]').textContent=j.message??atext(j.state)+' · '+j.progress.done+' / '+j.progress.total;
   document.querySelector('[data-action="material-job-cancel"]').hidden=['failed','cancelled'].includes(j.state);document.querySelector('[data-action="material-job-retry"]').hidden=!['failed','cancelled'].includes(j.state);
   if(['queued','running'].includes(j.state))jobTimer=setTimeout(()=>{void call('job',{id:j.id},{adopt:false}).then(r=>update(r.job)).catch(e=>{if(active())notify(e.message,true);});},500);
  };await update(job);
 }
 async function watchJob(job){
  guard();
  if(job.type==='analysis.compare')return watchComparisonJob(job);
  if(job.type==='dataset.exchange'){
   frame(exchangeText('heading'),'<div id="material-job" data-job="'+esc(job.id)+'"><p role="status"></p><progress aria-label="'+esc(exchangeText('job'))+'"></progress><div class="inline-actions">'+button(esc(exchangeText('cancel')),'job-cancel','data-job="'+esc(job.id)+'"')+button(esc(exchangeText('retry')),'job-retry','hidden data-job="'+esc(job.id)+'"')+'</div></div>');
   const host=document.getElementById('material-job'),generation=jobView,active=()=>host.isConnected&&document.getElementById('dialog')?.open&&generation===jobView;
   const update=async result=>{
    if(!active())return;guard();
    if(result.state==='completed')return exchange.completed(result,active);
    const terminal=['failed','cancelled','relocated'].includes(result.state),meter=host.querySelector('progress'),status=host.querySelector('[role="status"]');
    if(result.progress.total){meter.max=result.progress.total;meter.value=result.progress.done;}else meter.removeAttribute('value');
    status.textContent=result.state==='failed'?exchangeText('stopped',{message:result.message}):terminal?materialJobState(result.state):result.state==='queued'?exchangeText('queued'):result.progress.total?exchangeText('progress',{done:result.progress.done.toLocaleString(appLanguage()),total:result.progress.total.toLocaleString(appLanguage())}):exchangeText('preparing');
    const cancel=host.querySelector('[data-action="material-job-cancel"]');cancel.hidden=terminal;cancel.disabled=result.cancelRequested;
    host.querySelector('[data-action="material-job-retry"]').hidden=!['failed','cancelled'].includes(result.state);
    if(!terminal)jobTimer=setTimeout(async()=>{try{if(active())await update((await call('job',{id:job.id},{adopt:false})).job);}catch(error){if(active())status.textContent=error.message;}},750);
   };
   return update(job);
  }
  const dataset=job.type==='dataset.prepare',figure=job.type==='figure.calculate',material=dataset||figure;
  const label=figure?mt("figureCalculation"):dataset?mt("datasetPreparation"):mt("verification"),verb=figure?mt("jobVerbFigure"):dataset?mt("jobVerbDataset"):mt("jobVerbVerification");
  frame(figure?mt("calculateFigure"):dataset?mt("prepareDataset"):mt("verifyOriginalFile"),`<div id="material-job" data-job="${esc(job.id)}"><p>${esc(figure?mt("figureJobHelp"):dataset?mt("datasetJobHelp"):mt("uploadedRetained"))} ${esc(mt("backgroundWork"))}</p><p id="material-job-status" role="status" aria-live="polite"></p><progress id="material-job-meter" value="0" max="1" aria-label="${esc(mt("jobProgress",{operation:label}))}"></progress><div class="inline-actions">${button(esc(mt("cancelJob",{operation:verb})),'job-cancel',`data-job="${esc(job.id)}"`)}${button(esc(mt("retryJob",{operation:verb})),'job-retry',`data-job="${esc(job.id)}" hidden`)}${figure?button(esc(transformText('editSettings')),'plot-job-settings',`data-job="${esc(job.id)}" hidden`):''}</div></div>`);
  const generation=jobView,current=()=>generation===jobView&&document.getElementById('dialog')?.open&&document.getElementById('material-job')?.dataset.job===job.id&&workspaceContext===state.storage?.contextId&&sameResearchOwner(projectOwner,researchOwner(state))&&owner===record()?.id;
  const update=async result=>{
   if(!current())return;
   if(result.state==='completed'){stopWatching();if(material){if(figure&&figureTarget&&returnFigure){const target=figureTarget;figureTarget=null;document.getElementById('dialog').close();notify(mt("figureRetained"));returnFigure(target,ref(result.result));return;}await inspect(result.result,{atPage:result.result.id===selectedRef?.id?page:0});notify(figure?mt("figureRetained"):mt("datasetRetained"));}else{await home({expectedView:jobView,fresh:true});notify(mt("originalRetained"));}return;}
   const status=document.getElementById('material-job-status'),meter=document.getElementById('material-job-meter');
   const done=result.progress.done.toLocaleString(appLanguage()),total=result.progress.total.toLocaleString(appLanguage()),unit=figure?(result.progress.stage.includes('median')?mt('unitValues'):t('operationProgress','rows')):dataset&&result.progress.stage==='validating dataset rows'?t('operationProgress','rows'):t('operationProgress','bytes');
   status.textContent=result.state==='failed'?mt("jobStopped",{operation:label,message:result.message??mt("retryWhenResolved")}) : result.state==='cancelled'?mt("jobCancelled",{operation:label,message:material?mt("originalsRetained"):mt("uploadRetry")}):result.cancelRequested?mt("jobCancelling",{operation:verb}):result.state==='queued'?mt("jobWaiting",{operation:verb}):mt("jobCounts",{stage:material?materialJobStage(result.progress.stage):mt("verifyingOriginal"),done,total,unit});
   meter.value=result.progress.total?result.progress.done/result.progress.total:0;
   document.querySelector('[data-action="material-job-cancel"]').hidden=['failed','cancelled'].includes(result.state);
   document.querySelector('[data-action="material-job-cancel"]').disabled=result.cancelRequested;
   document.querySelector('[data-action="material-job-retry"]').hidden=!['failed','cancelled'].includes(result.state);
   const settings=document.querySelector('[data-action="material-plot-job-settings"]');if(settings)settings.hidden=!['failed','cancelled'].includes(result.state);
   if(['queued','running'].includes(result.state))jobTimer=setTimeout(async()=>{
    if(!current())return;
    try{await update((await call('job',{id:job.id},{adopt:false})).job);}catch(error){if(current())status.textContent=mt("progressRetry",{message:error.message??mt("progressUnavailable")});}
   },500);
  };
  await update(job);
 }
 const preparation=datasetPreparationUI({esc,field,button});
 const mappingRow=(name='',path='')=>'<div class="material-json-field"><div class="material-fields">'+field(esc(t("scientificEditors","columnName")),'<input data-map-name maxlength="200" value="'+esc(name)+'">')+preparation.sourceField()+field(esc(mt("fieldPath")),'<input data-map-path maxlength="2048" value="'+esc(path)+'" placeholder="/measurement">')+'</div>'+button(esc(mt("removeColumn")),'mapping-remove')+'</div>';
 async function datasetForm(){
  datasetIntent=null;
  frame(mt("retainDataset"),`<p>${esc(mt("datasetHelp"))}</p>${titleField('Measurements')}<div id="material-picker-source"><input type="hidden" data-value value=""></div>
   ${choose(esc(mt("sourceFormat")),'format',[['delimited',mt("delimitedFormat")],['json',mt("jsonArray")],['jsonl','JSON Lines'],['json-nested',preparationText('format')]],'delimited')}
   <div id="material-delimited">${choose(esc(t("scientificEditors","columnSeparator")),'delimiter',[['auto',mt("detectHeader")],[',',t("scientificEditors","delimiterComma")],['\t',t("scientificEditors","delimiterTab")],[';',t("scientificEditors","delimiterSemicolon")],['|',t("scientificEditors","delimiterPipe")]],'auto')}
   ${field(esc(t("scientificEditors","firstRowNames")),'<input id="material-header" type="checkbox" checked>')}</div>
   <div id="material-json" hidden><div id="material-json-array">${field(esc(mt("rowsPath")),'<input id="material-rows-path" maxlength="2048" placeholder="/measurements">')}<p class="muted">${esc(mt("rootArrayHelp"))}</p></div>
   <p>${esc(mt("jsonMappingHelp"))}</p>
   <label><input type="checkbox" id="material-discover-columns"> ${esc(mt("discoverColumns"))}</label><p class="muted">${esc(mt("structuredValuesHelp"))}</p><input type="hidden" id="material-mapping-structure" value="0">${preparation.controls()}<div id="material-json-fields">${mappingRow('Value','/value')}</div>${button(esc(mt("addColumn")),'mapping-add')}</div>
   <details><summary>${esc(measurementText('nativeMapping'))}</summary><p>${esc(measurementText('nativeMappingHelp'))}</p><div id="material-picker-native"><input type="hidden" data-value value=""></div>${['offsetColumn','lengthColumn','pointerColumn','idColumn'].map(k=>field(esc(measurementText(k)),`<input id="material-native-${k}" type="number" min="1" max="9007199254740991">`)).join('')}</details>
   <div class="inline-actions">${button(esc(mt("previewMapping")),'dataset-preview')}${button(esc(mt("createDataset")),'dataset-create')}</div><div id="material-mapping-preview" role="status"></div>`);
  const update=()=>{const format=value('format');document.getElementById('material-delimited').hidden=format!=='delimited';document.getElementById('material-json').hidden=format==='delimited';document.getElementById('material-json-array').hidden=!['json','json-nested'].includes(format);preparation.refresh();document.getElementById('material-mapping-preview').replaceChildren();};
  document.getElementById('material-format').addEventListener('change',update);
  document.getElementById('material-discover-columns').addEventListener('change',event=>{document.getElementById('material-json-fields').hidden=event.target.checked;document.querySelector('[data-action="material-mapping-add"]').hidden=event.target.checked;});
  document.getElementById('material-form').addEventListener('input',event=>{previewController?.abort();document.getElementById('material-mapping-preview')?.replaceChildren();if(event.target.matches('[data-lookup="name"],[data-lookup="mode"],[data-lookup-packed]'))preparation.refresh();});
  const controls=[...document.querySelectorAll('[data-action="material-dataset-preview"],[data-action="material-dataset-create"]')];controls.forEach(el=>el.disabled=true);
  try{await sourceMount('source',mt("originalFile"),{kind:'artifact'});await sourceMount('native',measurementText('nativeArtifact'),{kind:'artifact',optional:true});}finally{controls.forEach(el=>el.disabled=false);}
 }
 async function queueDataset(command){
  const key=await browserHash(commandText(command));if(datasetIntent?.key!==key)datasetIntent={key,id:crypto.randomUUID()};
  const checkpoint=recovery.isKind('schema')?await recovery.checkpoint():null;
  return call('dataset',{...command,jobId:datasetIntent.id,...(checkpoint?{checkpoint}:{})});
 }
 async function queuePlot(command){
  const key=await browserHash(commandText(command));if(plotIntent?.key!==key)plotIntent={key,id:crypto.randomUUID()};
  const checkpoint=recovery.isKind('plot')?await recovery.checkpoint():null;
  return call('plot',{...command,jobId:plotIntent.id,...(checkpoint?{checkpoint}:{})});
 }
 async function submitPlot(command){
  const form=document.getElementById('material-form'),generation=jobView;
  if(!form||form.dataset.busy)return;
  const controls=[...document.querySelectorAll('#dialog input,#dialog select,#dialog textarea,#dialog button')].map(el=>({el,disabled:el.disabled}));
  form.dataset.busy='true';form.setAttribute('aria-busy','true');for(const {el} of controls)el.disabled=true;
  try{
   const value=await command();guard();if(generation!==jobView||!form.isConnected)return;
   const result=await queuePlot(value);guard();if(generation!==jobView||!form.isConnected)return;
   await recovery.discard(form);
   await watchJob(result.job);
  }finally{
   delete form.dataset.busy;form.removeAttribute('aria-busy');
   for(const {el,disabled} of controls)if(el.isConnected)el.disabled=disabled;
  }
 }
 function datasetCommand(){
  const format=value('format'),sourceMapping=format==='delimited'?{format,delimiter:value('delimiter'),header:document.getElementById('material-header').checked}
   :{format,rowsPath:value('rows-path'),fields:document.getElementById('material-discover-columns').checked?'all':[...document.querySelectorAll('.material-json-field')].map(row=>({name:row.querySelector('[data-map-name]').value,path:row.querySelector('[data-map-path]').value,...(format==='json-nested'?{source:row.querySelector('[data-map-source]').value}:{})})),...(format==='json-nested'?{joins:preparation.read()}:{})};
  const native=sourcePickers.native.values()[0],nativeMapping=native?{artifact:native,...Object.fromEntries(['offsetColumn','lengthColumn','pointerColumn','idColumn'].map(k=>[k,value('native-'+k)===''?null:Number(value('native-'+k))-1]))}:null;
  return {recordId:owner,title:value('title'),artifact:sourcePickers.source.values()[0],sourceMapping,...(nativeMapping?{nativeMapping}:{})};
 }

 const inputCount=(content,slot='inputs')=>content[slot+'Index']?.count??content[slot]?.length??0;
 async function mountReferences(root,{reference,id,slot='inputs'}){
  if(!root)return;
  let offset=0,next=null,request=0;const generation=jobView;
  async function load(){
   const current=++request;root.setAttribute('aria-busy','true');
   if(!root.childElementCount)root.innerHTML='<p role="status">'+esc(mt("loadingReferences",{slot:referenceSlot(slot)}))+'</p>';
   root.querySelectorAll('button').forEach(el=>el.disabled=true);
   try{
    const data=await call(id?'draft-references':'references',{...(id?{id}:{ref:reference}),slot,offset,limit:20});guard();
    if(current!==request||generation!==jobView||!root.isConnected)return;next=data.next;
    root.innerHTML='<p>'+esc(mt("referencePage",{total:data.total,slot:referenceSlot(slot),first:data.items.length?offset+1:0,last:offset+data.items.length}))+'</p><ul>'+data.items.map(item=>'<li>'+button(esc(item.title),'reference','data-ref="'+esc(JSON.stringify(inheritMaterialNamespace(ref(item),reference?.workspaceId??state.book?.id)))+'"')+' · '+esc(materialKind(item.kind))+' · '+item.revision.slice(0,12)+'</li>').join('')+'</ul><div class="inline-actions"><button type="button" class="button" data-ref-prev>'+esc(mt("previousReferences",{slot:referenceSlot(slot)}))+'</button><button type="button" class="button" data-ref-next>'+esc(mt("nextReferences",{slot:referenceSlot(slot)}))+'</button></div>';
    root.querySelector('[data-ref-prev]').disabled=offset===0;root.querySelector('[data-ref-next]').disabled=next===null;
    root.querySelector('[data-ref-prev]').onclick=()=>{offset=Math.max(0,offset-20);void load();};
    root.querySelector('[data-ref-next]').onclick=()=>{offset=next;void load();};
   }catch(error){if(generation===jobView&&root.isConnected){root.replaceChildren();const status=document.createElement('p');status.textContent=error.message??mt("referencesUnavailable");const retry=document.createElement('button');retry.type='button';retry.className='button';retry.textContent=mt("retryReferences");retry.onclick=()=>void load();root.append(status,retry);}}
   finally{if(current===request&&root.isConnected)root.removeAttribute('aria-busy');}
  }
  await load();
 }
 async function draftForm(id){
  const generation=jobView,draft=await call('draft-read',{id});guard();if(generation!==jobView)return;
  if(draft.state!=='open'){await home({fresh:true});return;}
  referenceDraft=draft;
  const complete=['inputs','outputs'].every(slot=>draft.received[slot]===draft.totals[slot]);
  frame(mt("unfinishedKind",{kind:draftKind(draft.kind)}),'<p>'+esc(draft.title)+'</p><p>'+esc(mt("completeSelection"))+'</p><p id="material-draft-status" role="status"></p>'+
   (draft.method?'<details class="material-more"><summary>'+esc(mt("analysisMethod"))+'</summary><dl><dt>'+esc(mt("tool"))+'</dt><dd>'+esc(draft.method.tool)+' · '+esc(draft.method.version)+'</dd><dt>'+esc(mt("parameters"))+'</dt><dd><pre>'+esc(draft.method.parameters)+'</pre></dd></dl></details>':'')+
   ['inputs','outputs'].filter(slot=>draft.totals[slot]||slot==='inputs').map(slot=>'<section><h3>'+esc(referenceSlot(slot))+'</h3><p>'+esc(mt("receivedReferences",{received:draft.received[slot],total:draft.totals[slot]}))+ '</p><div id="material-draft-'+slot+'"></div>'+(draft.received[slot]<draft.totals[slot]?button(esc(mt("chooseRemaining",{slot:referenceSlot(slot)})),'draft-select','data-slot="'+slot+'"'):'')+'</section>').join('')+button(esc(mt("discardUnfinished",{kind:draftKind(draft.kind)})),'draft-cancel'),
   (!complete&&referenceIntent?.id===id?button(esc(mt("retrySavingSelection")),'draft-retry'):'')+button(esc(mt("completeKind",{kind:draftKind(draft.kind)})),'draft-finish',complete?'':'disabled')+button(esc(t("evidenceIntake","back")),'home'));
  for(const slot of ['inputs','outputs']){const root=document.getElementById('material-draft-'+slot);if(root)await mountReferences(root,{id,slot});}
 }
 async function draftSelect(slot){
  const remaining=referenceDraft.totals[slot]-referenceDraft.received[slot];
  frame(mt("chooseRemaining",{slot:referenceSlot(slot)}),'<p>'+esc(mt("remainingHelp",{count:remaining,slot:referenceSlot(slot),title:referenceDraft.title}))+'</p><div id="material-picker-remaining"><input type="hidden" data-value value=""></div>',button(esc(mt("saveSelected",{slot:referenceSlot(slot)})),'draft-save-selection','data-slot="'+slot+'" disabled')+button(esc(mt("backUnfinished",{kind:draftKind(referenceDraft.kind)})),'draft-back')+button(esc(t("evidenceIntake","back")),'home'));
  const control=document.querySelector('[data-action="material-draft-save-selection"]');
  try{await sourceMount('remaining',mt("remainingLabel",{slot:referenceSlot(slot)}),{multiple:true,...(slot==='outputs'?{kind:'artifact'}:{})});}finally{control.disabled=false;}
 }
 async function saveReferenceSelection(){
  const intent=referenceIntent;controller=new AbortController();uploading=true;
  frame(mt("saveKind",{kind:draftKind(intent.kind)}),'<p>'+esc(mt("referenceBatches"))+'</p><p id="material-reference-progress" role="status"></p>',button(esc(mt("pauseSaving")),'pause'));
  let completed=false,error=null;
  try{
   let draft=intent.command?await call('draft-start',{...intent.command,draftId:intent.id},{signal:controller.signal}):await call('draft-read',{id:intent.id},{signal:controller.signal});guard();
   if(draft.state==='completed'){completed=true;}
   else for(const slot of ['inputs','outputs']){
    if(draft.received[slot]<intent.offsets[slot])throw Error(mt("selectionChanged",{kind:draftKind(intent.kind)}));
    // Replaying known batches validates their exact contents, even after another
    // client has continued the draft. A received count alone is not a receipt.
    for(let at=0;at<selectionSize(intent[slot]);at+=64){
     guard();controller.signal.throwIfAborted();
     const items=await selectionBatch(call,intent[slot],at,{signal:controller.signal});guard();
     draft=await call('draft-append',{id:intent.id,slot,offset:intent.offsets[slot]+at,items},{signal:controller.signal});
     document.getElementById('material-reference-progress').textContent=mt("selectionProgress",{inputs:draft.received.inputs,inputTotal:draft.totals.inputs,outputs:draft.received.outputs,outputTotal:draft.totals.outputs});
    }
   }
   if(!completed&&intent.finish){await call('draft-finish',{id:intent.id},{signal:controller.signal});guard();completed=true;}
  }catch(failure){error=failure;}
  finally{uploading=false;controller=null;}
  if(completed){referenceIntent=null;await home({fresh:true});notify(mt("savedKind",{kind:draftKind(intent.kind)}));return;}
  if(!error)referenceIntent=null;
  try{await draftForm(intent.id);}catch{
   frame(mt("saveInterrupted"),'<p role="status">'+esc(mt("selectionRetryHelp"))+'</p>',button(esc(mt("retrySavingSelection")),'draft-retry')+button(esc(t("evidenceIntake","back")),'home'));
  }
  if(error){const message=error.name==='AbortError'?mt("savingPaused"):error.message??mt("savingInterrupted");
   const status=document.getElementById('material-draft-status');if(status)status.textContent=message;else notify(message,error.name!=='AbortError');}
 }

 async function analysisForm(collection=false){
  referenceIntent=null;opened={collection};frame(analysisText(collection?'collectionHeading':'analysisHeading'),analysisFormView({collection,esc,field})+(!collection?analysisMethodFields(blankAnalysisMethod(),{esc,field}):''));
  if(!collection)schemaDispose=wireAnalysisFields(document.getElementById('material-form'),{state,api,call,esc,field,guard,recordId:owner});
  if(!collection)sourcePickers.method=analysisMethodPicker({root:document.getElementById('material-method'),state,api,call,esc,field,guard});
  const generation=jobView,control=document.querySelector('[data-action="material-analysis-save"]');control.disabled=true;
  try{await sourceMount('inputs',analysisText('inputs'),{multiple:true});
   if(generation===jobView&&!collection&&document.getElementById('material-picker-outputs'))await sourceMount('outputs',analysisText('outputs'),{multiple:true,kind:'artifact'});
  }finally{control.disabled=false;}
 }
 function denominatorView(c){
  const d=c.denominator;if(!d)return '';
  const dataset=d.dataset??(c.inputs?.[0]?.kind==='dataset'?c.inputs[0]:null);
  return `<p>${esc(mt("denominator",{rows:d.rows.toLocaleString(appLanguage()),included:d.included.toLocaleString(appLanguage()),excluded:(d.excludedCount??d.excluded?.length??0).toLocaleString(appLanguage())}))}</p><details class="material-more"><summary>${esc(mt("coverage"))}</summary><p>${esc(mt("missingIncluded"))}</p><ul>${(d.missing??[]).map(m=>`<li>${esc(m.name??(mt("columnPosition",{position:m.column+1})))}: ${(m.count??m.rows?.length??0).toLocaleString(appLanguage())}</li>`).join('')}</ul>${dataset?button(esc(mt("inspectSourceRows")),'reference',`data-ref="${esc(JSON.stringify(dataset))}"`):''}</details>`;
 }
 async function inspect(reference,{atPage=0,comparisonView=null,retainedDocument=null,tableView=null}={}){
  frame(mt("loadingEvidence"),'<p role="status">'+esc(mt("openingRevision"))+'</p>');
  const generation=jobView,requested=ref(inheritMaterialNamespace(reference,state.book?.id)),doc=retainedDocument??await call('read',{ref:requested});guard();
  if(generation!==jobView||!document.getElementById('dialog')?.open)return;
  selectedRef=requested;opened=doc;page=Math.min(atPage,Math.max(0,(opened.content.pageIndex?.count??1)-1));columnOffset=0;
  if(opened.kind==='dataset'){table.open(selectedRef,opened,tableView);return datasetView();}
  if(opened.content.comparison)return comparisons.open(selectedRef,{restore:comparisonView});
  const correctionControls=await corrections.controls(opened,selectedRef);
  const status=opened.kind==='analysis'?await call('analysis-status',{ref:selectedRef}):null;guard();if(generation!==jobView)return;const c=opened.content;frame(opened.title,`<p>${esc(materialKind(opened.kind))} · ${selectedRef.revision} · ${esc(opened.createdAt)}</p>${opened.previous?button(esc(mt("previousRevision")),'previous'):''}${correctionControls}
   ${opened.kind==='artifact'?`<dl>${materialSourceLocation(c,esc)}<dt>${esc(mt("originalBytes"))}</dt><dd>${c.size.toLocaleString(appLanguage())}</dd><dt>SHA-256</dt><dd class="material-hash">${c.sha256}</dd><dt>${esc(mt("provenance"))}</dt><dd>${esc(c.provenance)||esc(mt("notSupplied"))}</dd></dl>${button(esc(t("measurements","download")),'download')}${referenceContext?'':digests.controls(selectedRef)}`:''}
   ${opened.kind==='artifact'&&!referenceContext?button(esc(measurementText('heading')),'measurement-from-artifact',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+button(esc(exchangeText('importHeading')),'dataset-exchange-import')+button(esc(profileText('apply')),'dataset-profile-library'):''}
   ${c.tool==='Observanda dataset interpretation profile'&&c.version==='1'&&!referenceContext?button(esc(profileText('revise')),'dataset-profile-revise')+button(esc(profileText('apply')),'dataset-profile-apply'):''}
   ${calculatorRecipeView(c,esc,{button,readOnly:referenceContext})}${analysisChangesView(status,esc)}${c.method&&!['Observanda clock synchronization','Observanda coordinate frame transform'].includes(c.tool)?comparisons.methodView(c.method):''}
   ${['Observanda uncertainty definition','Observanda statistical uncertainty'].includes(c.tool)?'<p>'+esc(uncertaintyText('method'))+'</p><p>'+esc(c.definition?.rationale??'')+'</p><p>'+esc(uncertaintyText('noCoverage'))+'</p>'+button(esc(uncertaintyText(c.tool==='Observanda uncertainty definition'?'edit':'review')),'uncertainty-open',`data-ref="${esc(JSON.stringify(selectedRef))}" ${c.tool==='Observanda uncertainty definition'?'data-existing="true"':'data-result="true"'}`):''}
   ${c.tool==='Observanda clock synchronization'?clockSynchronizationView(c,{esc,button})+(c.version===2?button(esc(segmentedClockText('review')),'clock-segments-open',`data-ref="${esc(JSON.stringify(selectedRef))}" data-existing="true"`):referenceContext?'':button(esc(synchronizationText('revise')),'clock-sync-revise',`data-ref="${esc(JSON.stringify(selectedRef))}"`)):''}
   ${c.tool==='Observanda coordinate frame'?'<p>'+esc(coordinateFrameContextText({namespace:c.namespace,dimension:c.dimension,unit:c.unit}))+'</p>'+button(esc(coordinateFrameText('reviewFrame')),'coordinate-frames-open-frame',`data-ref="${esc(JSON.stringify(selectedRef))}" data-existing="true"`):c.tool==='Observanda coordinate frame transform'?'<p>'+esc(coordinateFrameText('transformHelp'))+'</p>'+button(esc(coordinateFrameText('reviewTransform')),'coordinate-frames-open-transform',`data-ref="${esc(JSON.stringify(selectedRef))}" data-existing="true"`):''}
   ${c.measurement?measurements.view(c.measurement)+(referenceContext?'':button(esc(measurementText('edit')),'measurement-revise',`data-ref="${esc(JSON.stringify(selectedRef))}"`)):''}
   ${c.tool&&!c.mapping&&!c.measurement&&!['Observanda clock synchronization','Observanda uncertainty definition','Observanda statistical uncertainty','Observanda coordinate frame','Observanda coordinate frame transform'].includes(c.tool)?`<dl><dt>${esc(mt("tool"))}</dt><dd>${esc(c.tool)} · ${esc(c.version)}</dd><dt>${esc(mt("parameters"))}</dt><dd><pre>${esc(c.parameters)}</pre></dd></dl>`:''}
   ${c.figure?`<div class="material-figure" id="material-figure"></div>${denominatorView(c)}${c.warnings?.length?`<ul>${c.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`:''}${referenceContext?'':button(esc(mt("attachFigure")),'attach')+(c.mapping?button(esc(mt("recalculateLatest")),'recalculate'):'')}`:''}
   ${c.mapping?`<details class="material-more"><summary>${esc(t("analyses","algorithm"))}</summary><p>${esc(c.tool)} · ${esc(c.version)}</p><pre>${esc(c.parameters)}</pre></details>`:''}
   ${c.numericTransform?'<p>'+esc(measurementText('plotPolicy',{policy:measurementText(c.numericTransform.policy==='approximate'?'approximatePolicy':'safe')}))+'</p>':''}
   ${c.plotPointsIndex||c.tool==='Observanda table mapping'&&['9','10'].includes(c.version)&&c.figure?.kind==='retained'?button(esc(transformText('points')),'plot-points'):''}
   ${c.numericTransform?.reduction?'<p>'+esc(measurementText('plotReduction'))+'</p>':''}
   ${c.tool==='Observanda dataset spectrum'?button(esc(spectrumText('review')),'spectrum-review',`data-ref="${esc(JSON.stringify(selectedRef))}"`):''}
   ${c.tool==='Observanda dataset CUSUM'?button(esc(cusumText('review')),'cusum-review',`data-ref="${esc(JSON.stringify(selectedRef))}"`):''}
   ${[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17].includes(c.graphVersion)&&!referenceContext?button(esc(mt("editGraph")),'calculation-graph-open',`data-ref="${esc(JSON.stringify(selectedRef))}" data-existing="true"`):''}
   ${c.intake&&!referenceContext?button(esc(mt("inspectFileSet")),'intake-open',`data-id="${esc(c.intake.id)}"`):''}
   ${c.acquisition?esc(mt("recordedWith"))+' '+referenceList([c.acquisition]):''}<h3>${esc(mt("exactInputs"))}</h3>${c.inputsIndex?'<div id="material-input-references"></div>':referenceList(c.inputs??[])}${inputCount(c,'outputs')?`<h3>${esc(t("scientificEditors","graphCollection-outputs"))}</h3>${c.outputsIndex?'<div id="material-output-references"></div>':referenceList(c.outputs)}`:''}
   <details><summary>${esc(mt("privateManifest"))}</summary><pre>${esc(JSON.stringify(opened,null,2))}</pre></details>`);
  if(c.tool==='Observanda clock synchronization')schemaDispose=wireScalarFields(document.getElementById('material-form'),{call,reference:()=>({ref:selectedRef}),guard,esc});
  if(c.measurement)schemaDispose=measurements.wireView(document.getElementById('material-form'),selectedRef);
  if(c.inputsIndex)await mountReferences(document.getElementById('material-input-references'),{reference:selectedRef});
  if(c.outputsIndex&&inputCount(c,'outputs'))await mountReferences(document.getElementById('material-output-references'),{reference:selectedRef,slot:'outputs'});
  if(c.figure){if(isRetainedFigure(c.figure))await mountRetainedFigure(document.getElementById('material-figure'),{ref:selectedRef},{surface:isSurfaceFigure(c.figure)});else previews.mount(document.getElementById('material-figure'),c.figure,'material');}
 }
 async function mountRetainedFigure(root,selector,{source=selector.ref?.kind==='analysis'?selector.ref:null,surface=false}={}){
  const generation=jobView,target=selector.ref??{kind:'record',workspaceId:selector.workspaceId,id:selector.recordId,revision:currentRecordRevision()};
  const currentTarget=()=>state.page==='record-reader'&&target.kind==='record'&&target.workspaceId===state.book?.id&&target.id===record()?.id&&typeof target.revision==='string'&&target.revision===currentRecordRevision();
  const inspectResults=showFigureResults&&currentTarget()?async plotId=>{currentView(generation);if(!currentTarget())throw new DOMException('Record figure view changed','AbortError');document.getElementById('dialog').close();await showFigureResults(plotId);}:null;
  const downloadURL=(format,revision,language)=>{guard();const path=selector.ref?.workspaceId?'/api/projects/material-reference/retained-figure-export':route(endpoint+'retained-figure-export');return path+'?context='+encodeURIComponent(workspaceContext)+'&selection='+encodeURIComponent(JSON.stringify({...selector,expectedRevision:revision,format,...(language&&format==='svg'?{language}:{})}));};
  const request=(command,options)=>{guard();return call('retained-figure',{...selector,...command},options);};
  // A 3D figure has its own reading; the plot reader never opens one.
  if(surface){
   const {mountSurfaceReading}=await import('./surface-figure-reading.js');currentView(generation);
   figureReader=mountSurfaceReading(root,{request,downloadURL});await figureReader.ready;return;
  }
  figureReader=retainedFigureReader({root,request,downloadURL,inspectResults,inspectSource:async(selection,expectedRevision)=>{const {origin}=await call('retained-figure',{...selector,expectedRevision,operation:'source',selection});if(!origin)return;await authorizeSource(origin.ref);const sourceDocument=await call('read',{ref:origin.ref});guard();selectedRef=origin.ref;if(sourceDocument.content.tool!=='Observanda table mapping'||!['8','9','10'].includes(sourceDocument.content.version))return inspect(origin.ref,{retainedDocument:sourceDocument});await plotPoint(Number.isSafeInteger(origin.index)?origin.index:{pointId:origin.pointId,seriesId:origin.seriesId});}});
  await figureReader.ready;
 }
 async function openRetainedFigure(control){
  owner=record()?.id??null;workspaceContext=state.storage?.contextId;projectOwner=researchOwner(state);referenceOrigin=true;referenceContext=true;readNamespace=state.book?.id;referenceTrail=[];
  const selector=control.dataset.figureRef?{ref:JSON.parse(control.dataset.figureRef),figureId:control.dataset.figureId}:{workspaceId:state.book.id,recordId:control.dataset.recordId,figureId:control.dataset.figureId};
  const source=control.dataset.figureSource?JSON.parse(control.dataset.figureSource):null;
  frame(t('retainedFigureReader','heading'),'<div id="material-retained-figure"><p role="status">'+esc(t('retainedFigureReader','loading'))+'</p></div>',button(esc(t("recordReferences","close")),'close'));
  const generation=jobView;if(selector.ref)await authorizeSource(selector.ref);currentView(generation);
  await mountRetainedFigure(document.getElementById('material-retained-figure'),selector,{source,surface:Object.hasOwn(control.dataset,'figureSurface')});
 }
 async function plotPoints(offset=0){
  const reference=selectedRef;frame(transformText('points'),'<p role="status">'+esc(mt("loading"))+'</p>');const generation=jobView,data=await call('plot-points',{ref:reference,offset});currentView(generation);
  frame(transformText('points'),'<div class="material-table"><table><thead><tr><th>'+esc(transformText('series'))+'</th><th>'+esc(transformText('point'))+'</th><th>X</th><th>'+esc(transformText('projected'))+'</th><th></th></tr></thead><tbody>'+data.items.map(item=>'<tr><td>'+esc(item.seriesName)+'</td><td>'+(item.point+1)+'</td><td>'+esc(item.x)+'</td><td>'+esc(item.y??mt("gap"))+'</td><td>'+button(esc(transformText('openPoint')),'plot-point','data-index="'+item.index+'"')+'</td></tr>').join('')+'</tbody></table></div>'+(offset?button(esc(transformText('previous')),'plot-points','data-offset="'+Math.max(0,offset-16)+'"'):'')+(data.next!==null?button(esc(transformText('next')),'plot-points','data-offset="'+data.next+'"'):''),button(esc(transformText('back')),'plot-back'));
 }
 async function plotPoint(index,offset=0){
  const pointSelection=typeof index==='object'?index:{index},pointAttributes=typeof index==='object'?'data-point-id="'+esc(index.pointId)+'" data-series-id="'+esc(index.seriesId)+'"':'data-index="'+index+'"';
  const reference=selectedRef;frame(transformText('point'),'<p role="status">'+esc(mt("loading"))+'</p>');const generation=jobView,data=await call('plot-point',{ref:reference,...pointSelection,offset});currentView(generation);
  const fraction=value=>value.numerator+' / '+value.denominator,coordinateLabel=field=>field==='error'?transformText('uncertaintyWidth'):['x','y'].includes(field)?transformText(field):t('figureIntervals',field);
  frame(transformText('point'),'<h3>'+esc(data.seriesName)+' - '+(data.point+1)+'</h3>'+measurementTransformDescription(data.projection,{esc,text:transformText,numberText})+datasetResourcePolicyDescription(data.resourcePolicy,{esc,title:transformText('resourcesSaved')})+'<div class="material-fields measurement-details">'+Object.entries(data.coordinates).map(([field,item])=>'<section><h4>'+esc(coordinateLabel(field))+'</h4><dl><dt>'+esc(transformText('projected'))+'</dt><dd>'+esc(data.coordinate[field])+'</dd><dt>'+esc(transformText('exactValue'))+'</dt><dd><code class="material-hash">'+esc(item.exact)+'</code></dd><dt>'+esc(transformText('error'))+'</dt><dd><code class="material-hash">'+esc(fraction(item.error))+'</code></dd></dl></section>').join('')+'</div><h3>'+esc(transformText(data.operation==='raw'?'sources':'members'))+'</h3><p>'+data.total.toLocaleString(appLanguage())+'</p>'+data.members.map(member=>'<div><p>'+esc(mt("pageRow",{page:member.position.page+1,row:member.position.row+1}))+'</p>'+member.cells.map(cell=>button(esc(mt("fieldColumn",{field:cell.field==='count'?t('figureMarkerArea','count'):INTERVAL_FIELDS.includes(cell.field)||['x','y','error'].includes(cell.field)?coordinateLabel(cell.field):cell.field,column:cell.source.selector.column+1})),'measurement-inspect','data-source="'+esc(JSON.stringify(cell.source))+'"')).join('')+'</div>').join('')+(data.previous!==null?button(esc(transformText('previous')),'plot-point',pointAttributes+' data-offset="'+data.previous+'"'):'')+(data.next!==null?button(esc(transformText('next')),'plot-point',pointAttributes+' data-offset="'+data.next+'"'):''),button(esc(transformText('points')),'plot-points')+button(esc(transformText('back')),'plot-back'));
 }
 const referenceList=refs=>`<ul>${refs.map(r=>`<li>${button(esc(catalog.find(m=>m.id===r.id&&m.revision===r.revision)?.title??analysisText(r.kind==='record'?'retainedRecord':'retainedInput')),'reference',`data-ref="${esc(JSON.stringify(r))}"`)} · ${esc(materialKind(r.kind))} · ${r.revision.slice(0,12)}</li>`).join('')}</ul>`;
 async function datasetView(){
  if(!document.querySelector('[data-dataset-table-tools]'))frame(mt("loadingDataset"),'<p role="status">'+esc(mt("openingRows"))+'</p>');
  table.open(selectedRef,opened);
  const generation=++jobView,result=await table.load(selectedRef);guard();const c=opened.content;
  if(!result)return;
  if(generation!==jobView||!document.getElementById('dialog')?.open)return;
  const data={...result,columns:result.columns.map(item=>item.definition),columnCount:result.width};
  page=data.rows[0]?.page??0;columnOffset=table.current.settings.columnOffset;
  const cellButton=(r,rowIndex,v,i)=>{
   const valueId='dataset-value-'+rowIndex+'-'+i;
   return `<td><button type="button" class="link" data-action="material-measurement-inspect" data-table-row="${rowIndex}" data-table-column="${i}" data-source="${esc(JSON.stringify({ref:selectedRef,selector:{kind:'cell',page:r.page,row:r.index,column:result.columns[i].index}}))}" aria-label="${esc(measurementText('inspect'))}: ${esc(data.columns[i].name)} · ${r.order}" aria-describedby="${valueId}"><span id="${valueId}">${esc(['null','absent'].includes(r.valueKinds?.[i])?t('measurements',r.valueKinds[i]):typeof v==='object'?(v.format==='domain-value'?(clockSynchronizationStatusDisplay(v)??clockStatusDisplay(v)??mt("inspectDomain",{domain:domainDescription(v.definition)})):mt("openCompleteValue",{characters:v.characters.toLocaleString(appLanguage())})):v||t('datasetTable','emptyString'))}</span></button>${cellComputationView(data.columns[i],r,i,{esc})}</td>`;
  };
  const origin=c.exchangeOrigin;
  const imported=origin?`<details class="material-more"><summary>${esc(exchangeText('origin'))}</summary><p>${esc(exchangeText('originAddress',{dataset:origin.ref.datasetId,revision:origin.ref.revision}))}</p><p>${esc(exchangeText('originDigest'))} <code>${esc(origin.sha256)}</code></p>${c.inputs?.[0]?button(esc(exchangeText('originalExchange')),'reference',`data-ref="${esc(JSON.stringify(c.inputs[0]))}"`):''}</details>`:'';
  frame(opened.title,`${table.render()}<p>${esc(table.range(result))}</p>${imported}
   <div class="material-table" role="region" aria-label="${esc(mt("datasetValues"))}"><table data-table-grid role="grid" aria-multiselectable="true" aria-rowcount="${result.total+1}" aria-label="${esc(mt("datasetValues"))}"><thead><tr><th>${esc(t("measurements","surroundingRow"))}</th>${data.columns.map(col=>`<th>${esc(col.name)}<small>${esc(measurementText(col.representation==='radix'?'radixLabel':col.representation))}${col.representation==='radix'?' · '+esc(mt("numeralBase",{base:col.radix})):''}${col.unit?' · '+esc(col.unit):''}</small>${computationLabel(col)?'<small>'+esc(computationLabel(col))+'</small>':''}</th>`).join('')}<th>${esc(t("measurements","exclusion"))}</th></tr></thead><tbody>${data.rows.map((r,rowIndex)=>`<tr aria-rowindex="${result.offset+rowIndex+2}"><th scope="row"><details class="material-row-identity"><summary>${esc(r.order??r.line)}</summary><span>${esc(r.id)}${r.locator?.pointer?'<br>'+esc(r.locator.pointer):''}</span></details></th>${r.cells.map((v,i)=>cellButton(r,rowIndex,v,i)).join('')}<td>${esc(r.excluded??'')}</td></tr>`).join('')}</tbody></table></div>
   ${c.sourceMapping?`<details class="material-more"><summary>${esc(mt("sourceMapping"))}</summary><p>${esc(({delimited:mt('delimitedFormat'),json:mt('jsonArray'),jsonl:'JSON Lines','json-nested':preparationText('format')})[c.sourceMapping.format]??c.sourceMapping.format)}${c.sourceMapping.rowsPath?' · '+esc(mt("rowsAt",{path:c.sourceMapping.rowsPath})):''}</p>${preparation.summary(c.sourceMapping)}${(c.sourceMapping.fieldsInSchema||Array.isArray(c.sourceMapping.fields))?`<ul>${(c.sourceMapping.fieldsInSchema?data.columns.map(col=>col.sourceField).filter(Boolean):c.sourceMapping.fields).map(f=>`<li>${esc(f.name)}: ${esc(f.path)||esc(mt("rowValue"))}</li>`).join('')}</ul><p>${esc(mt("presenceHelp"))}</p>`:''}</details>`:''}
   <div class="inline-actions">${button(esc(t("measurements","sync-previousColumns")),'columns-prev',columnOffset?'':'disabled')}<span>${esc(mt("columnPage",{first:columnOffset+1,last:Math.min(data.columnCount,columnOffset+16),total:data.columnCount}))}</span>${button(esc(t("measurements","sync-nextColumns")),'columns-next',columnOffset+16<data.columnCount?'':'disabled')}${!referenceContext?button(esc(exchangeText('heading')),'dataset-exchange'):''}${!referenceContext&&c.inputs?.[0]?.kind==='artifact'&&c.sourceMapping&&!c.calculation&&!c.aggregation&&!c.exchangeOrigin&&!c.spectrum&&!c.cusum&&!c.calculatorResult&&!c.uncertainty?button(esc(profileText('create')),'dataset-profile-author'):''}</div>
   <div class="inline-actions">${button(esc(t("measurements","sync-previousRows")),'rows-prev',result.offset?'':'disabled')}${button(esc(t("measurements","sync-nextRows")),'rows-next',result.offset+data.rows.length<result.total?'':'disabled')}${calculatorResultActions(c,{esc,button,readOnly:referenceContext})}${c.spectrum?button(esc(spectrumText('review')),'spectrum-review',`data-ref="${esc(JSON.stringify(selectedRef))}"`):''}${c.cusum?button(esc(cusumText('review')),'cusum-review',`data-ref="${esc(JSON.stringify(selectedRef))}"`):''}${c.uncertainty?button(esc(uncertaintyText('review')),'uncertainty-open',`data-ref="${esc(JSON.stringify(selectedRef))}" data-result="true"`):''}${referenceContext?'':(c.calculatorResult||c.spectrum||c.cusum?'':button(esc(mt("editSchema")),'schema'))+button(esc(uncertaintyText('open')),'uncertainty-open',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+button(esc(coordinateFrameText('createFrame')),'coordinate-frames-open-frame',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+button(esc(coordinateFrameText('createTransform')),'coordinate-frames-open-transform',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+button(esc(synchronizationText('title')),'clock-sync-open',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+button(esc(mt("createFigure")),'plot-form')+button(esc(spectrumText('open')),'spectrum-open',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+button(esc(cusumText('open')),'cusum-open',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+(c.spectrum?button(esc(spectrumText('repeat')),'spectrum-repeat',`data-ref="${esc(JSON.stringify(selectedRef))}"`):'')+(c.cusum?button(esc(cusumText('repeat')),'cusum-repeat',`data-ref="${esc(JSON.stringify(selectedRef))}"`):'')+button(esc(aggregationText('open')),'aggregation-open',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+(c.aggregation?button(esc(aggregationText('repeat')),'aggregation-repeat',`data-ref="${esc(JSON.stringify(selectedRef))}"`):'')+button(esc(calculationText('open')),'calculation-open',`data-ref="${esc(JSON.stringify(selectedRef))}"`)+(c.calculation?button(esc(calculationText('repeat')),'calculation-repeat',`data-ref="${esc(JSON.stringify(selectedRef))}"`):'')}${opened.previous?button(esc(mt("previousRevision")),'previous'):''}</div>`);
  table.bind();
 }
 const missingRow=m=>`<div class="material-missing"><div class="material-fields">${field(esc(mt("missingValue")),`<input data-missing="value" name="missing-${crypto.randomUUID()}" value="${esc(m.value)}">`)}${field(esc(mt("meaning")),`<input data-missing="meaning" name="meaning-${crypto.randomUUID()}" value="${esc(m.meaning)}">`)}</div>${button(esc(mt("removeMissing")),'missing-remove')}</div>`;
 const exclusionRow=(row=1,reason='')=>`<div class="material-exclusion"><div class="material-fields">${field(esc(mt("acquisitionRow")),`<input data-exclusion="row" name="row-${crypto.randomUUID()}" type="number" min="1" max="${schemaRows.length}" value="${esc(row)}">`)}${field(esc(mt("exclusionReason")),`<input data-exclusion="reason" name="reason-${crypto.randomUUID()}" value="${esc(reason)}">`)}</div>${button(esc(mt("keepObservation")),'exclusion-remove')}</div>`;
 // Opening the schema editor or another table page is a new view from the moment it is asked
 // for: a view still loading from an earlier click must not draw over it.
 async function openSchema(restored=null){
  // The table's own settings already hold a column page that was asked for but has not drawn yet.
  columnOffset=table.current?.settings.columnOffset??columnOffset;
  const generation=++jobView,data=await call('rows',{ref:selectedRef,page:restored?.rowPage??page,columnOffset});guard();if(generation!==jobView)return;
  schemaRows=data.rows;schemaOffset=restored?.offset??columnOffset;schemaDraft=new Map(restored?.columns);
  const exclusions=schemaRows.flatMap((r,i)=>r.excluded?[{row:String(i+1),reason:r.excluded}]:[]);
  schemaExclusions=restored?.exclusions??exclusions;schemaInitialExclusions=JSON.stringify(exclusions);datasetIntent=restored?.intent??null;await schemaForm();
 }
 async function schemaForm(targetOffset=schemaOffset,applyReviewed=null){
  const form=document.getElementById('material-form'),controls=[...document.querySelectorAll('#dialog input,#dialog select,#dialog textarea,#dialog button')].map(el=>({el,disabled:el.disabled}));
  form.dataset.busy='true';form.setAttribute('aria-busy','true');for(const {el} of controls)el.disabled=true;
  try{
  const generation=jobView,data=await call('schema',{ref:selectedRef,offset:targetOffset});guard();
  if(generation!==jobView||!document.getElementById('dialog')?.open)return;
  // The previous form can still checkpoint while the selected schema page
  // loads. Merge the reviewed change after its timer has been detached.
  recovery.detach();applyReviewed?.();
  schemaOffset=targetOffset;schemaOriginal=data.items;schemaTotal=data.total;
  const columns=data.items.map((col,i)=>schemaDraft.get(schemaOffset+i)??col);frame(mt("schemaTitle"),`<p>${esc(mt("schemaHelp"))}</p>${schemaGroupControls(schemaOffset,columns,{esc,field})}
   ${columns.map((col,i)=>`<details class="material-schema-column"${i===0?' open':''}><summary>${esc(col.name)}</summary>${computationLabel(col)?'<p>'+esc(computationLabel(col))+'</p>':''}<div data-material-column="${schemaOffset+i}" data-scalar-policy-owner="column" class="material-fields">
    ${field(esc(t("retainedFigureEditor","name")),`<input data-schema="name" value="${esc(col.name)}">`)}
    ${field(esc(measurementText('representation')),`<select data-schema="representation">${REPRESENTATIONS.map(v=>option(v,measurementText(v==='radix'?'radixLabel':v),col.representation)).join('')}</select>`)}
    ${measurementDomainControls(col.domain,{esc,field,active:col.representation==='domain'})}
    ${field(esc(t("measurements","radix")),`<input data-schema="radix" type="number" min="2" max="36" value="${esc(col.radix??'')}">`)}
    ${field(esc(t("measurements","unit")),`<input data-schema="unit" value="${esc(col.unit)}">`)}
    <div data-column-policy${isScalarRepresentation(col)?'':' hidden'}>${scalarPolicyControls(col.resourcePolicy,{esc,field,kind:'column'})}</div>
    <div class="material-missing-group"><strong>${esc(mt("missingMeanings"))}</strong><div data-missing-list>${col.missing.map(m=>missingRow(m)).join('')}</div>${button(esc(mt("addMissing")),'missing-add')}</div>
    ${provenanceFields(col,{esc,field})}
    ${coordinateFrameColumnControls(col,{esc,index:schemaOffset+i})}
    ${weightedFitDescription(col.weightedFit,{esc})}
   </div></details>`).join('')}
   <input type="hidden" id="material-schema-structure" value="0"><fieldset><legend>${esc(mt("excludedObservations"))}</legend><p>${esc(mt("exclusionsHelp"))}</p><div id="material-exclusions">${schemaExclusions.map(r=>exclusionRow(r.row,r.reason)).join('')}</div>${button(esc(mt("excludeObservation")),'exclusion-add')}</fieldset>`,`<div class="material-schema-pagination">${button(esc(t("measurementTransform","previous")),'schema-prev','aria-label="'+esc(mt("previousSchema"))+'" '+(schemaOffset?'':'disabled'))}<span>${esc(mt("schemaPage",{first:schemaOffset+1,last:schemaOffset+columns.length,total:schemaTotal}))}</span>${button(esc(t("measurementTransform","next")),'schema-next','aria-label="'+esc(mt("nextSchema"))+'" '+(schemaOffset+columns.length<schemaTotal?'':'disabled'))}</div>`+button(esc(mt("saveDatasetRevision")),'schema-save')+button(esc(t("evidenceIntake","back")),'home'));
  if(schemaDraft.size||JSON.stringify(schemaExclusions)!==schemaInitialExclusions)document.getElementById('material-schema-structure').value='1';
  {const element=document.getElementById('material-form'),reference=structuredClone(selectedRef),provenance=wireProvenance(element,{call,esc,field,recordId:owner,guard,available:()=>element.dataset.busy!=='true',reference:node=>({ref:reference,column:Number(node.closest('[data-material-column]').dataset.materialColumn)})}),domains=wireMeasurementDomains(element),frameColumns=wireCoordinateFrameColumns(element,{call,esc,field,guard,recordId:owner,available:()=>element.dataset.busy!=='true'}),policies=wireScalarPolicies(element,'column'),refresh=event=>{if(event.target.matches('[data-schema=representation]'))event.target.closest('[data-material-column]').querySelector('[data-column-policy]').hidden=!isScalarRepresentation(event.target.value);};element.addEventListener('change',refresh);schemaDispose=()=>{provenance();domains();frameColumns();policies();element.removeEventListener('change',refresh);};schemaDispose.action=frameColumns.action;schemaDispose.ready=async()=>{await frameColumns.ready();await provenance.ready();};}
  const schemaControls=schemaDispose,host=document.getElementById('material-form'),reference=selectedRef;
  const groupDispose=wireSchemaGroup(host,{esc,call,recordId:owner,ref:reference,width:schemaTotal,
   capture:async()=>{await schemaControls.ready();guard();if(!host.isConnected||reference!==selectedRef)throw new DOMException('Dataset changed','AbortError');captureSchema({validate:true});},
   donor:index=>schemaDraft.get(index)??schemaOriginal[index-schemaOffset],
   pending:ranges=>[...schemaDraft].filter(([index])=>ranges.some(range=>index>=range.offset&&index<range.offset+range.count)).map(([index,column])=>({index,column})),
   apply:async pages=>{guard();if(reference!==selectedRef||!host.isConnected)throw new DOMException('Dataset changed','AbortError');await schemaForm(schemaOffset,()=>{for(const items of pages)for(const change of items)schemaDraft.set(change.index,change.column);});}
  });
  schemaDispose=Object.assign(()=>{groupDispose();schemaControls();},{action:schemaControls.action,ready:schemaControls.ready});
  recovery.mount(host,()=>{captureSchema();return {offset:schemaOffset,rowPage:page,columns:[...schemaDraft],exclusions:schemaExclusions,intent:datasetIntent};});
  }finally{delete form.dataset.busy;form.removeAttribute('aria-busy');for(const {el,disabled} of controls)if(el.isConnected)el.disabled=disabled;}
 }
 function captureSchema({validate=false}={}){
  for(const node of document.querySelectorAll('[data-material-column]')){
   const index=Number(node.dataset.materialColumn),get=k=>node.querySelector('[data-schema="'+k+'"]').value;
   const radix=get('radix'),number=Number(radix);
   // Keep partial and noncanonical spellings in the pending edit. The native
   // dataset accepts canonical integer bases only when explicitly submitted.
   const pendingRadix=radix!==''&&String(number)===radix?number:radix;
   const resourcePolicy=isScalarRepresentation(get('representation'))?readScalarPolicy(node,'column',{validate}):undefined;
   const coordinateFrame=readColumnCoordinateFrame(node,{validate}),column=preserveCoordinateFrameResult(schemaOriginal[index-schemaOffset],{...(coordinateFrame?{coordinateFrame}:{}),...(schemaOriginal[index-schemaOffset].weightedFit?{weightedFit:schemaOriginal[index-schemaOffset].weightedFit}:{}),...(schemaOriginal[index-schemaOffset].cusum?{cusum:schemaOriginal[index-schemaOffset].cusum}:{}),...(schemaOriginal[index-schemaOffset].spectrum?{spectrum:schemaOriginal[index-schemaOffset].spectrum}:{}),...(schemaOriginal[index-schemaOffset].statisticalUncertainty?{statisticalUncertainty:schemaOriginal[index-schemaOffset].statisticalUncertainty}:{}),...(schemaOriginal[index-schemaOffset].synchronization?{synchronization:schemaOriginal[index-schemaOffset].synchronization}:{}),...(schemaOriginal[index-schemaOffset].computation?{computation:schemaOriginal[index-schemaOffset].computation}:{}),...(resourcePolicy?{resourcePolicy}:{}),name:get('name'),representation:get('representation'),...(get('representation')==='domain'?{domain:readMeasurementDomain(node,{validate})}:{}),radix:pendingRadix,unit:get('unit'),missing:[...node.querySelectorAll('.material-missing')].map(row=>({value:row.querySelector('[data-missing="value"]').value,meaning:row.querySelector('[data-missing="meaning"]').value})),...readProvenance(node,schemaOriginal[index-schemaOffset],{validate})});
   if(JSON.stringify(column)===JSON.stringify(schemaOriginal[index-schemaOffset]))schemaDraft.delete(index);else schemaDraft.set(index,column);
  }
  schemaExclusions=[...document.querySelectorAll('.material-exclusion')].map(node=>({row:node.querySelector('[data-exclusion="row"]').value,reason:node.querySelector('[data-exclusion="reason"]').value}));
 }
 function capturePlot({validate=false}={}){
   const mapping={numericPolicy:document.getElementById('material-approximate').checked?'approximate':'safe',x:Number(value('x')),xKind:value('x-kind'),values:[...document.querySelectorAll('[data-material-value]:checked')].map(el=>({column:Number(el.dataset.materialValue),...readIntervalMapping(document.querySelector('[data-material-intervals="'+el.dataset.materialValue+'"]')),count:(v=>v===''?null:Number(v))(document.querySelector('[data-material-intervals="'+el.dataset.materialValue+'"] [data-marker-count-column]').value)})),group:value('group')===''?null:Number(value('group')),operation:value('operation'),order:'source',kind:value('chart'),decimal:'.',mode:'replace'},base=plotBase;base.title=value('title');if(mapping.kind==='heatmap')base.heatmap=heatmapSettings.read();if(mapping.values.some(v=>v.count!=null)){const root=document.querySelector('[data-retained-marker]');base.markerArea={...defaultMarkerArea(),label:root.querySelector('[data-marker-area="label"]').value,unitArea:Number(root.querySelector('[data-marker-area="unitArea"]').value)};}
  const retainedOrder=plotDraft?.mapping.values.map(value=>value.column)??[],chosen=new Map(mapping.values.map(value=>[value.column,value]));mapping.values=[...retainedOrder.filter(index=>chosen.has(index)),...mapping.values.map(value=>value.column).filter(index=>!retainedOrder.includes(index))].map(index=>chosen.get(index));
  mapping.resourcePolicy=readDatasetResourcePolicy(document.getElementById('material-form'),{validate});
  const projection=readMeasurementTransform(document.getElementById('material-form'),{xKind:mapping.xKind,validate,resourcePolicy:mapping.resourcePolicy,text:transformText});if(projection)mapping.projection=projection;
  plotDraft={title:value('title'),mapping,revised:plotDraft?.revised===true};return {recordId:owner,title:plotDraft.title,dataset:selectedRef,mapping,base};
 }
 async function plotForm({offset=0,restore=false}={}){
  if(!restore){
   const checkpoint=recovery.begin('plot',selectedRef);
   plotIntent=checkpoint?.intent??null;plotBase=checkpoint?.base??createFigure();plotDraft=checkpoint?.plot??{title:opened.title,mapping:{resourcePolicy:defaultDatasetResourcePolicy(),numericPolicy:'safe',x:0,xKind:'category',group:null,values:[],operation:'raw',kind:'line',order:'source',decimal:'.',mode:'replace'}};offset=checkpoint?.offset??offset;
  }
  const selected=[...new Set([plotDraft.mapping.x,plotDraft.mapping.group,...plotDraft.mapping.values.flatMap(v=>[v.column,v.error,...INTERVAL_FIELDS.map(k=>v[k]),v.count])].filter(i=>i!==null&&i!==undefined))];
  frame(mt("loadingSchema"),'<p role="status">'+esc(mt("openingColumns"))+'</p>');
  const generation=jobView,data=await loadDatasetColumnWindow(call,selectedRef,{offset,selected});guard();
  if(generation!==jobView||!document.getElementById('dialog')?.open)return;
  const c={...opened.content,columns:data.items.map(({column,index})=>({...column,index}))},mapping=plotDraft.mapping;frame(mt("createFigure"),`${titleField(plotDraft.title)}${plotDraft.revised?'<p>'+esc(transformText('revisedSettings'))+'</p>':''}
   <p>${esc(mt("plotSource",{revision:selectedRef.revision.slice(0,12)}))}</p>
   ${datasetColumnPager(data,{esc})}<div class="material-fields">${choose(esc(mt("horizontalColumn")),'x',c.columns.map(col=>[col.index,col.name]),mapping.x)}${choose(esc(mt("horizontalRepresentation")),'x-kind',[['category',mt("preserveLabels")],['number',t("retainedFigureEditor","option_number")],['date',mt("isoDates")]],mapping.xKind)}${choose(esc(mt("chartType")),'chart',figureTypeOptions(FIGURE_TYPES),mapping.kind)}${choose(esc(mt("transformation")),'operation',figureOperationOptions(FIGURE_OPERATIONS),mapping.operation)}${choose(esc(t("scientificEditors","splitSeries")),'group',[['',t("scientificEditors","noGrouping")],...c.columns.map(col=>[col.index,col.name])],mapping.group??'')}</div>
   <fieldset><legend>${esc(mt("numericColumns"))}</legend>${c.columns.map(col=>{const i=col.index,v=mapping.values.find(v=>v.column===i);return `<label class="material-choice"><input type="checkbox" data-material-value="${i}"${v?' checked':''}${['integer','decimal','radix','radix-fraction','rational'].includes(col.representation)?'':' disabled'}>${esc(col.name)} · ${esc(measurementText(col.representation==='radix'?'radixLabel':col.representation))}</label><div data-material-intervals="${i}"${v?'':' hidden'}>${intervalMappingControls(c.columns,{esc,values:v??{}})}${markerMapping(c.columns,esc,v?.count??null)}</div>`;}).join('')}</fieldset>
   <p>${esc(mt("figureHelp"))}</p><details data-plot-resources><summary>${esc(transformText('resourcesTitle'))}</summary>${datasetResourcePolicyControls(mapping.resourcePolicy,{esc,field,help:transformText('resourcesHelp'),legacy:'',footer:transformText('resourcesNotes')})}</details>${field(esc(measurementText('approximate')),'<input id="material-approximate" type="checkbox"'+(mapping.numericPolicy==='approximate'?' checked':'')+'>')}<p>${esc(measurementText('approximateHelp'))}</p>${measurementTransformControls(mapping.projection,{esc,field,xKind:mapping.xKind,resourcePolicy:mapping.resourcePolicy,text:transformText,numberText})}<div data-retained-marker>${markerControls(plotBase,esc)}</div><div data-retained-heatmap hidden></div>${button(esc(mt("calculateRetain")),'plot')}`);
  for(const control of document.querySelectorAll('[data-column-window]'))control.onclick=async()=>{control.disabled=true;try{const next=datasetColumnPageOffset(control);capturePlot();await plotForm({offset:next,restore:true});}catch(error){notify(error.message,true);}finally{if(control.isConnected)control.disabled=false;}};
  const form=document.getElementById('material-form'),transformView=jobView,transforms=wireMeasurementTransforms(form,{xKind:()=>value('x-kind'),resourcePolicy:root=>readDatasetResourcePolicy(root.querySelector('[data-plot-resources]')),guard:()=>currentView(transformView),available:()=>document.getElementById('material-form')===form&&!form.dataset.busy});
  const horizontalKind=document.getElementById('material-x-kind');horizontalKind.addEventListener('change',transforms.refresh);schemaDispose=()=>{horizontalKind.removeEventListener('change',transforms.refresh);transforms.dispose();};
  document.querySelector('[data-retained-marker] [data-marker-area="enabled"]').closest('label').remove();
  for(const el of document.querySelectorAll('[data-material-value]'))el.addEventListener('change',()=>document.querySelector('[data-material-intervals="'+el.dataset.materialValue+'"]').hidden=!el.checked);
  const heatmapHost=document.querySelector('[data-retained-heatmap]');heatmapSettings=mountHeatmap(heatmapHost,{esc,notify,...(plotBase.heatmap?{initial:plotBase.heatmap}:{})});heatmapHost.hidden=mapping.kind!=='heatmap';document.getElementById('material-chart').addEventListener('change',event=>{heatmapHost.hidden=event.target.value!=='heatmap';if(!heatmapHost.hidden)document.getElementById('material-x-kind').value='category';transforms.refresh();});
  recovery.mount(form,()=>{capturePlot();return {offset,plot:plotDraft,base:plotBase,intent:plotIntent};});
 }
 async function openRecovery(summary){
  const requested=summary?.owner,current=researchOwner(state);
  if(summary?.surface!=='science'||!requested||requested.workspaceId!==state.book?.id||requested.recordId!==record()?.id||!sameResearchOwner(requested,current)||!saved())throw Error(t('scientificEditors','recoveryChanged'));
  recovery.reset();owner=requested.recordId;projectOwner=current;workspaceContext=state.storage.contextId;referenceOrigin=false;referenceContext=false;readingOverview=false;readNamespace=state.book.id;referenceTrail=[];
  frame(t('scientificEditors','recoveryHeading'),'<p role="status">'+esc(mt('openingRevision'))+'</p>');
  await recovery.restore(summary,restoreScientific,result=>{
    if(result.archived&&result.job.state!=='completed')return frame(materialJobState(result.job.state),'<p role="status">'+esc(result.job.message??materialJobState(result.job.state))+'</p>');
    if(result.job)return watchJob(result.job);
   if(result.batch)return intake.open(result.batch);
   if(result.proposal)return continuing.show(result.proposal,result.proposalRecordId);
   return inspect(result.result);
  });guard();
 }
 async function restoreScientific(kind,base,value){
  if(kind==='local-intake')return continuing.home({resume:true});
  if(kind==='evidence-intake')return intake.newForm();
  if(kind==='cusum')return cusums.restore(base);
  if(kind==='spectrum')return spectra.restore(base);
  if(kind==='graph-node')return calculations.restoreGraph(base,value);
  if(kind==='uncertainty-input'||kind==='uncertainty-covariance')return uncertainty.restore(base,value,kind);
  if(kind==='schema'||kind==='plot'){
   await inspect(base,{atPage:value.rowPage??0});guard();if(referenceContext)throw Error(t('scientificEditors','recoveryChanged'));
   if(kind==='schema')await openSchema(recovery.begin(kind,base));else await plotForm();
  }
 }
 // A retained figure is added to the record through the record page's figure value editor.
 async function addFigure(figure){guard();document.getElementById('dialog').close();await editRetainedFigure({recordId:owner,figure});}
 async function openRevision(target,options){
  owner=record()?.id??null;workspaceContext=state.storage?.contextId;projectOwner=researchOwner(state);referenceContext=true;
  return retainedRecords.open(target,options);
 }
 async function action(control){
  const name=control.dataset.action;if(!name?.startsWith('material-'))return false;const act=name.slice(9);
  if(act==='recovery-keep'){await recovery.keep();return true;}
  if(act==='figure-target-cancel'){figureTarget=null;document.querySelector('[data-material-figure-target]')?.remove();notify(mt("figureTargetCancelled"));return true;}
  if(act==='recovery-more'){const node=document.querySelector('[data-scientific-drafts]');const markup=await recovery.list({more:true});if(node?.isConnected)node.innerHTML=markup;return true;}
  if(act==='recovery-open'){const summary=recovery.find(control.dataset.id);if(summary)await openRecovery(summary);return true;}
  if(act==='home-extras-retry'){void loadHomeExtras();return true;}
  if(act==='dependencies-cancel'||act==='dependencies-retry'){dependencies.action(act);return true;}
  if(act==='dependencies-refresh'){guard();await home({fresh:true});return true;}
  if(act==='digest-run'||act==='digest-cancel')return digests.action(act);
  dependencies.action('dependencies-cancel');
  if(act.startsWith('correction-'))return corrections.action(act,control);
  if(corrections.isBusy())return true;
  if(act==='plot-points'){await plotPoints(Number(control.dataset.offset??0));return true;}
  if(act==='plot-point'){await plotPoint(control.dataset.pointId?{pointId:control.dataset.pointId,seriesId:control.dataset.seriesId}:Number(control.dataset.index),Number(control.dataset.offset??0));return true;}
  if(act==='plot-back'){await inspect(selectedRef);return true;}
  if(act==='retained-figure'){await openRetainedFigure(control);return true;}
  if(act==='figure-source'){await openReference(JSON.parse(control.dataset.ref));return true;}
  if(act.startsWith('measurement-')){const order=measurements.click();if(act==='measurement-inspect')await authorizeSource(JSON.parse(control.dataset.source).ref);if(act==='measurement-from-artifact')await authorizeSource(JSON.parse(control.dataset.ref));return measurements.action(act,control,order);}
  if(act.startsWith('comparison-'))return comparisons.action(act,control);
  if(act.startsWith('coordinate-frame-column-'))return schemaDispose?.action?schemaDispose.action(act,control):true;
  if(act.startsWith('coordinate-frames-'))return coordinateFrames.action(act,control);
  if(act.startsWith('uncertainty-'))return uncertainty.action(act,control);
  if(act.startsWith('clock-segments-')){if(act==='clock-segments-open')synchronization.clean();return segmentedSynchronization.action(act,control);}
  if(act.startsWith('clock-sync-')){if(act==='clock-sync-open'||act==='clock-sync-revise')segmentedSynchronization.clean();return referenceContext?true:synchronization.action(act,control);}
  if(act.startsWith('calculation-'))return referenceContext?true:calculations.action(act,control);
  if(act.startsWith('cusum-'))return cusums.action(act,control);
  if(act.startsWith('spectrum-'))return spectra.action(act,control);
  if(act.startsWith('aggregation-'))return referenceContext?true:aggregations.action(act,control);
  if(act==='calculator-repeat'||act==='calculator-resume'){
   if(referenceContext||!opened||act==='calculator-repeat'&&!opened.content.calculatorResult||act==='calculator-resume'&&!opened.content.recipe||repeating)return true;guard();const generation=jobView,reference=structuredClone(selectedRef),workspaceId=state.book.id,key=JSON.stringify([workspaceContext,projectOwner,reference]);
   if(calculatorIntent?.key!==key)calculatorIntent={key,jobId:crypto.randomUUID()};const intent=calculatorIntent;repeating=true;control.disabled=true;
   const run=async()=>{currentView(generation);try{const result=await call(act,{workspaceId,ref:reference,...(act==='calculator-repeat'?{jobId:intent.jobId}:{})});currentView(generation);return result;}catch(error){currentView(generation);throw error;}};
   try{const result=await access(run);currentView(generation);calculatorIntent=null;await watchJob(result.job);}finally{repeating=false;if(control.isConnected)control.disabled=false;}return true;
  }
  if(act==='pause'){controller?.abort();uploader.pause();return true;}
  if(control.dataset.action?.startsWith('material-readiness-'))return readiness.action(control);
  if(control.dataset.action?.startsWith('material-intake-'))return intake.action(control);
  if(control.dataset.action?.startsWith('material-continuing-'))return continuing.action(control);
  if(act.startsWith('reuse-original-')){guard();return reuse.action(act,control);}
  if(reuse.isBusy())return true;
  if(uploading||uploader.isBusy()||intake.isBusy()){notify(mt("pauseImport"),true);return true;}
  if(act==='close'){stopWatching();document.getElementById('dialog').close();return true;}
  if(act==='open'){referenceOrigin=control.dataset.readonly==='true';referenceContext=referenceOrigin;readingOverview=referenceOrigin;readNamespace=state.book?.id;referenceTrail=[];if(!saved()){notify(mt("saveBeforeEvidence"),true);return true;}if(owner!==record().id||workspaceContext!==state.storage?.contextId||!sameResearchOwner(projectOwner,researchOwner(state))){referenceIntent=null;referenceDraft=null;draftCursor=null;datasetJobCursor=null;materialCursor=null;importCursor=null;}owner=record().id;workspaceContext=state.storage?.contextId;projectOwner=researchOwner(state);await home();return true;}
  if(act==='repeat'){
   if(!saved()){notify(mt("saveRun"),true);return true;}
   if(repeating)return true;
   const previous=structuredClone(record()),context=state.storage?.contextId,bookId=state.book.id;
   const controls=[...document.querySelectorAll('main input,main textarea,main select,main button')].map(el=>({el,disabled:el.disabled}));
   const main=document.querySelector('main'),wasInert=main.inert;
   repeating=true;main.inert=true;main.setAttribute('aria-busy','true');for(const {el} of controls)el.disabled=true;
   try{
    const pinned=await call('pin',{id:previous.id,expectedRevision:revisions()[previous.id]});
    if(context!==state.storage?.contextId||bookId!==state.book.id||record()?.id!==previous.id)throw Error(mt("runChanged"));
    const next=createRun(state.book,previous,{previous,revision:pinned.revision});
    create(next,previous);notify(mt("newRun"));
   }finally{repeating=false;main.inert=wasInert;main.removeAttribute('aria-busy');for(const {el,disabled} of controls)if(el.isConnected)el.disabled=disabled;}
   document.querySelector('[data-entry="title"]')?.focus();return true;
  }
  guard();
  if(act==='dataset-profile-author'){await profiles.author(selectedRef);return true;}
  if(act==='dataset-profile-revise'){await profiles.author(null,selectedRef);return true;}
  if(act==='dataset-profile-apply'){await profiles.batch(selectedRef);return true;}
  if(act==='dataset-profile-library'){await profiles.library({...selectedRef,title:opened.title});return true;}
  if(act==='dataset-exchange'){exchange.open(opened,selectedRef);return true;}
  if(act==='dataset-exchange-import'){exchange.openImport(opened,selectedRef);return true;}
  if(await exchange.action(act,control))return true;
  if(act==='home'){stopWatching();await home();}
  if(act==='job-open'){const session=imports[Number(control.dataset.index)];await watchJob((await call('job',{id:session.id})).job);}
  if(act==='job-start'){const session=imports[Number(control.dataset.index)];await watchJob((await call('finish',{id:session.id})).job);}
  if(act==='plot-job-settings'){
   const generation=jobView;control.disabled=true;
   try{const {command}=await call('plot-job-settings',{id:control.dataset.job,recordId:owner},{adopt:false});currentView(generation);
    if(command.recordId!==owner)throw Error(mt("recordChanged"));
    const doc=await call('read',{ref:command.dataset},{adopt:false});currentView(generation);
    selectedRef=command.dataset;opened=doc;recovery.begin('plot',selectedRef);plotIntent=null;plotBase={...structuredClone(command.base),id:crypto.randomUUID(),series:[]};
    plotDraft={title:command.title,mapping:{...structuredClone(command.mapping),resourcePolicy:command.mapping.resourcePolicy??defaultDatasetResourcePolicy()},revised:true};await plotForm({restore:true});
   }finally{if(control.isConnected)control.disabled=false;}return true;
  }
  if(act==='job-cancel'||act==='job-retry'){
   const generation=jobView,id=control.dataset.job;control.disabled=true;
   try{
    if(act==='job-retry'){
     const result=await call('job',{id},{adopt:false});currentView(generation);
     if(result.job.type==='analysis.compare')for(const source of result.job.sources??[]){await sources.resolve(inheritMaterialNamespace(source,state.book.id),{unlock:true});currentView(generation);}
    }
    const run=async()=>{currentView(generation);try{const result=await call(act==='job-cancel'?'cancel-job':'retry-job',{id});currentView(generation);return result;}catch(error){currentView(generation);throw error;}};
    const result=await(act==='job-retry'?access(run):run());await watchJob(result.job);
   }finally{if(control.isConnected)control.disabled=false;}
  }
  if(act==='upload-form')await uploader.form();
  if(act==='resume-form')await uploader.form(imports[Number(control.dataset.index)]);
  if(act==='upload')await uploader.upload();
  if(act==='dataset-form')await datasetForm();
  if(['mapping-add','mapping-remove','lookup-add','lookup-remove'].includes(act)){const marker=document.getElementById('material-mapping-structure');marker.value=String(Number(marker.value)+1);previewController?.abort();document.getElementById('material-mapping-preview').replaceChildren();}
  if(act==='mapping-add')document.getElementById('material-json-fields').insertAdjacentHTML('beforeend',mappingRow());
  if(act==='mapping-remove')control.closest('.material-json-field').remove();
  if(act==='lookup-add')document.getElementById('material-lookups').insertAdjacentHTML('beforeend',preparation.joinRow());
  if(act==='lookup-remove')control.closest('.material-lookup').remove();
  if(['mapping-add','lookup-add','lookup-remove'].includes(act))preparation.refresh();
  if(act==='dataset-create'){control.disabled=true;try{await watchJob((await queueDataset(datasetCommand())).job);}finally{control.disabled=false;}}
  if(act==='dataset-preview'){
   previewController?.abort();const preview=previewController=new AbortController();let data;
   try{data=await call('dataset-preview',datasetCommand(),{signal:preview.signal});}catch(error){if(preview.signal.aborted)return true;throw error;}
   guard();if(preview.signal.aborted||!document.getElementById('material-mapping-preview'))return true;
   document.getElementById('material-mapping-preview').innerHTML='<p>'+esc(mt("mappingPreviewHelp",{rows:data.rows.length,columns:data.columns.length,total:data.columnCount}))+'</p><div class="material-table" tabindex="0" role="region" aria-label="'+esc(mt("mappingPreview"))+'"><table><thead><tr>'+data.columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+data.rows.map(r=>'<tr>'+r.cells.map((c,i)=>'<td>'+esc(['null','absent'].includes(r.valueKinds?.[i])?'['+r.valueKinds[i]+']':c)+(r.truncated?.[i]?' ['+esc(mt("previewShortened"))+']':'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  if(act==='dataset-job')await watchJob((await call('job',{id:control.dataset.job})).job);
  if(act==='heads-next'){materialCursor=materialPage.next;await home();}
  if(act==='heads-first'){materialCursor=null;await home();}
  if(act==='imports-next'){importCursor=importsNext;await home();}
  if(act==='imports-first'){importCursor=null;await home();}
  if(act==='dataset-jobs-next'){datasetJobCursor=datasetJobPage.next;await home();}
  if(act==='dataset-jobs-first'){datasetJobCursor=null;await home();}
  if(act==='drafts-first'){draftCursor=null;await home();}
  if(act==='drafts-next'){draftCursor=draftPage.next;await home();}
  if(act==='draft-open')await draftForm(control.dataset.id);
  if(act==='draft-back')await draftForm(referenceDraft.id);
  if(act==='draft-select')await draftSelect(control.dataset.slot);
  if(act==='draft-retry')await saveReferenceSelection();
  if(act==='draft-finish'){
   const id=referenceDraft.id,status=document.getElementById('material-draft-status');uploading=true;control.disabled=true;
   if(status)status.textContent=mt("completing");
   try{await call('draft-finish',{id});guard();referenceIntent=null;await home({fresh:true});}
   catch(error){if(status?.isConnected)status.textContent=mt("completionUnconfirmed",{message:error.message??mt("connectionInterrupted")});}
   finally{uploading=false;if(control.isConnected)control.disabled=false;}
  }
  if(act==='draft-cancel'){if(await confirmAction(mt("discardSelectionConfirm"),{action:'discard'})){await call('draft-cancel',{id:referenceDraft.id});referenceIntent=null;await home({fresh:true});}}
  if(act==='draft-save-selection'){
   const slot=control.dataset.slot,selection=sourcePickers.remaining.snapshot(),draft=referenceDraft;
   if(!selection.count||selection.count>draft.totals[slot]-draft.received[slot])throw Error(mt("selectionRange",{maximum:draft.totals[slot]-draft.received[slot],slot:referenceSlot(slot)}));
   referenceIntent={id:draft.id,kind:draft.kind,inputs:null,outputs:null,[slot]:selection,offsets:{...draft.received},finish:false};await saveReferenceSelection();
  }
  if(act==='analysis-form')await analysisForm();
  if(act==='collection-form')await analysisForm(true);
  if(act==='analysis-save'){
   const inputs=sourcePickers.inputs.snapshot();
   if(!opened.collection)inputs.extra=sourcePickers.method.values();
   const command={recordId:owner,title:value('title'),inputs};
   if(!opened.collection)Object.assign(command,{tool:value('tool'),version:value('version'),parameters:value('parameters'),outputs:sourcePickers.outputs.snapshot()});
   if(!opened.collection){assertAnalysisFieldsReady(document.getElementById('material-form'));command.method=readAnalysisMethod(document.getElementById('material-form'));if(!validAnalysisMethod(command.method))throw Error(atext('invalid'));}
   if(!command.title.trim()||!opened.collection&&(!selectionSize(inputs)||!command.tool.trim()||!command.version.trim()))throw Error(analysisText('required'));
   const {inputs:selectedInputs,outputs=null,...metadata}=command,kind=opened.collection?'collection':'analysis';
   referenceIntent={id:crypto.randomUUID(),kind,command:{...metadata,kind,totals:{inputs:selectionSize(selectedInputs),outputs:selectionSize(outputs)}},inputs:selectedInputs,outputs,offsets:{inputs:0,outputs:0},finish:true};
   await saveReferenceSelection();
  }
  if(act==='inspect')await inspect(items[Number(control.dataset.index)]);
  if(act==='copy-link'){
   // The link names the evidence file by its stable association id on this record.
   const item=items[Number(control.dataset.index)];if(!item||item.recordId!==owner)return true;
   const reference=researchReference({workspaceId:state.book.id,kind:'record',id:owner,selector:{version:1,kind:'evidence',id:item.id}});
   try{await navigator.clipboard.writeText(reference);notify(mt('evidenceLinkCopied'));}catch{notify(mt('copyEvidenceLink')+': '+reference,true);}
  }
  if(act==='reference'){const r=JSON.parse(control.dataset.ref);await authorizeSource(r);if(referenceContext&&selectedRef)referenceTrail.push({ref:selectedRef,page});if(r.kind==='record')await openRevision(r);else await inspect(r);}
  if(act==='reference-back'){const previous=referenceTrail.pop();if(previous)await inspect(previous.ref,{atPage:previous.page});}
  if(act==='previous')await inspect({...selectedRef,revision:opened.previous});
  if(act==='rows-prev'){table.step(-1);await datasetView();}
  if(act==='rows-next'){table.step(1);await datasetView();}
  if(act==='schema'){
   await openSchema(recovery.begin('schema',selectedRef));
  }
  if(['missing-add','missing-remove','exclusion-add','exclusion-remove'].includes(act)){
   const structure=document.getElementById('material-schema-structure');structure.value=String(Number(structure.value)+1);
   if(act==='missing-add')control.closest('.material-missing-group').querySelector('[data-missing-list]').insertAdjacentHTML('beforeend',missingRow({value:'',meaning:''}));
   if(act==='missing-remove')control.closest('.material-missing').remove();
   if(act==='exclusion-add')document.getElementById('material-exclusions').insertAdjacentHTML('beforeend',exclusionRow());
   if(act==='exclusion-remove')control.closest('.material-exclusion').remove();
  }
  if(act==='schema-save'){
   const current=document.getElementById('material-form'),selection=selectedRef;await schemaDispose?.ready?.();guard();if(current!==document.getElementById('material-form')||!current.isConnected||selection!==selectedRef)throw new DOMException('Dataset schema changed','AbortError');captureSchema({validate:true});const columnChanges=[...schemaDraft].map(([index,column])=>({index,column:{...column,radix:column.radix===''?null:Number(column.radix)}}));
   const exclusions={...Object.fromEntries(schemaRows.map(r=>[r.id,null]))};
   const seen=new Set();for(const item of schemaExclusions){const row=Number(item.row);if(!Number.isInteger(row)||!schemaRows[row-1]||!item.reason.trim()||seen.has(row))throw Error(mt("distinctExclusion"));seen.add(row);exclusions[schemaRows[row-1].id]=item.reason;}
   const result=await queueDataset({recordId:owner,title:opened.title,id:opened.id,expectedRevision:selectedRef.revision,artifact:opened.content.inputs[0],baseDataset:selectedRef,sourceMapping:opened.content.sourceMapping,columnChanges,exclusions});await recovery.discard(current);await watchJob(result.job);
  }
  if(act==='columns-prev'||act==='columns-next'){table.pageColumns(act==='columns-next'?1:-1);await datasetView();}
  if(act==='schema-prev'||act==='schema-next'){const current=document.getElementById('material-form'),selection=selectedRef;await schemaDispose?.ready?.();guard();if(current!==document.getElementById('material-form')||!current.isConnected||selection!==selectedRef)throw new DOMException('Dataset schema changed','AbortError');captureSchema();await schemaForm(schemaOffset+(act==='schema-next'?16:-16));}
  if(act==='plot-form')await plotForm();
  if(act==='plot'){await submitPlot(()=>capturePlot({validate:true}));}
  if(act==='attach'){const retained=opened.recordId===owner?{ref:selectedRef,figure:opened.content.figure}:await call('reuse',{recordId:owner,analysis:selectedRef});await addFigure(withFigureSource(retained.figure,retained.ref));}
  if(act==='recalculate'){
   const previous=opened,revision=selectedRef.revision;
   await submitPlot(async()=>{
    const latest=(await call('current',{id:previous.content.inputs[0].id})).item;if(!latest)throw Error(mt("sourceUnavailable"));
    return {recordId:owner,title:previous.title,id:previous.id,expectedRevision:revision,dataset:ref(latest),mapping:previous.content.mapping,base:previous.content.figure};
   });
  }
  if(act==='download'){
   guard();await downloadResource(originalRoute(selectedRef)+'?context='+encodeURIComponent(workspaceContext),opened.content.name);
  }
  if(act==='verify'){notify(mt("verifying"));const result=await call('verify');notify(mt("verifiedCounts",{revisions:result.revisions,bytes:result.originalBytes.toLocaleString(appLanguage())}));}
  return true;
 }
 // Start at adding an original file for a figure value; the made figure returns to that value.
 async function openForFigure(target){
  if(!saved()){notify(mt("saveBeforeEvidence"),true);return false;}
  if(record()?.id!==target.recordId)throw Error(mt("workspaceChanged"));
  referenceOrigin=false;referenceContext=false;readingOverview=false;readNamespace=state.book?.id;referenceTrail=[];
  if(owner!==record().id||workspaceContext!==state.storage?.contextId||!sameResearchOwner(projectOwner,researchOwner(state))){referenceIntent=null;referenceDraft=null;draftCursor=null;datasetJobCursor=null;materialCursor=null;importCursor=null;}
  owner=record().id;workspaceContext=state.storage?.contextId;projectOwner=researchOwner(state);figureTarget=target;
  await uploader.form();return true;
 }
 async function openReference(target){
  referenceOrigin=true;readingOverview=false;owner=record()?.id??null;workspaceContext=state.storage?.contextId;projectOwner=researchOwner(state);referenceContext=true;readNamespace=state.book?.id;referenceTrail=[];selectedRef=null;
  if(target.kind==='record')return openRevision(target);
  return inspect(target);
 }
 // A link in record text to one evidence file opens that file's current
 // association on the record now shown, read-only, with Back to its evidence.
 async function openEvidence(id){
  const recordId=record()?.id??null;
  if(owner!==recordId||workspaceContext!==state.storage?.contextId||!sameResearchOwner(projectOwner,researchOwner(state))){referenceIntent=null;referenceDraft=null;draftCursor=null;datasetJobCursor=null;materialCursor=null;importCursor=null;}
  referenceOrigin=true;referenceContext=true;readingOverview=true;readNamespace=state.book?.id;referenceTrail=[];
  owner=recordId;workspaceContext=state.storage?.contextId;projectOwner=researchOwner(state);
  const {item}=await call('current',{id});guard();
  if(!item||item.recordId!==owner){notify(t('book','unavailable'),true);return false;}
  await inspect({kind:item.kind,id:item.id,revision:item.revision});return true;
 }
 async function pinFigureSources(figures){
  const recordId=record()?.id,context=state.storage?.contextId,project=researchOwner(state),before=JSON.stringify(figures);
  if(!revisions()[recordId])return;
  const result=await api(projectApiRoute(endpoint+'figure-sources',project),{recordId,figures},{adopt:false,owner:project});
  if(record()?.id!==recordId||state.storage?.contextId!==context||!sameResearchOwner(project,researchOwner(state))||JSON.stringify(figures)!==before)throw Error(t('figureProvenance','changed'));
  const byId=new Map(result.sources.map(s=>[s.figureId,s.ref]));for(const figure of allFigurePlots(figures))if(byId.has(figure.id))figure.source=byId.get(figure.id);
 }
 return {view,action,openRevision,openReference,openEvidence,openForFigure,openRecovery,pinFigureSources,discardRecovery:form=>recovery.discard(form),recoveryForm:()=>recovery.pendingForm(),canKeepRecovery:form=>recovery.owns(form),keepRecovery:()=>recovery.keep(),isReadingReference:()=>referenceContext,isBusy:()=>uploading||repeating||corrections.isBusy()||reuse.isBusy()||intake.isBusy()||measurements.isBusy()||comparisons.isBusy()||calculations.isBusy()||aggregations.isBusy()||synchronization.isBusy()};
}
