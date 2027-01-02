// Bring surfaces into a 3D figure: from pasted text, a file, a dataset or a stored file
// of the lab book, or another 3D figure of the same record. What a table holds is
// guessed, shown and confirmed before anything changes, and the person is told what
// was missing or put in order.
import {surfaceTable,surfaceTableShape,surfaceTableHasHeadings,surfaceTableColumns,readSurfaceTable,importedSurface,looksLikeSurfaceJSON,readSurfaceJSON,withNewIdentity,SurfaceImportError} from './surface-import-model.js';
import {SURFACE_LIMITS,surfaceIssueText,unpackSurface} from './surface-figure-model.js';
import {materialSourcePicker} from './material-source-picker.js';
import {materialReferenceReader,materialOriginalRoute} from './material-reference-requests.js';
import {recordFigureCopyPicker} from './record-figure-copy-picker.js';
import {projectApiRoute,researchOwner} from './project-context.js';
import {sessionHeaders} from './session-store.js';
import {MAX_TABLE_TEXT,TABLE_DELIMITERS} from './tabular-data.js';
import {t} from './i18n/index.js';
const text=(key,args)=>t('surfaceEditor',key,args);
const SOURCES=['paste','file','dataset','stored','figure'],MAX_JSON=128*1024*1024,DATASET_COLUMNS=32,PREVIEW_ROWS=6,PREVIEW_COLUMNS=8;
const DELIMITERS={auto:'delimiterAuto',',':'delimiterComma','\t':'delimiterTab',';':'delimiterSemicolon','|':'delimiterPipe'};
const plainNumbers=column=>['text','decimal'].includes(column.representation)||column.representation==='integer'&&column.radix===10;
export function surfaceImportPanel(root,{state,api,esc,base,context,busyChanged=()=>{},target,add,replace}){
 const token=context(),owner=researchOwner(state),life=new AbortController(),help='se-import-help';
 let source='paste',picker=null,copier=null,table=null,tableName='',raw=null,settings=null,result=null,choices=null,busy=false,disposed=false;
 const guard=()=>{if(disposed||context()!==token||!root.isConnected)throw new DOMException('Import closed','AbortError');};
 const call=materialReferenceReader({api,local:(name,body,options)=>api('/api/research/materials/'+name,body,{...options,owner,adopt:false})});
 const node=selector=>root.querySelector(selector),field=(label,control)=>'<label class="se-field"><span>'+esc(label)+'</span>'+control+'</label>';
 const select=(name,label,options,current)=>field(label,'<select data-import="'+name+'">'+options.map(([id,title])=>'<option value="'+esc(id)+'"'+(String(id)===String(current)?' selected':'')+'>'+esc(title)+'</option>').join('')+'</select>');
 const say=(message='',bad=false)=>{const place=node('[data-import-status]');place.textContent=message;place.classList.toggle('error',bad);};
 const setBusy=next=>{busy=next;root.setAttribute('aria-busy',String(next));for(const control of root.querySelectorAll('[data-import-do]'))control.disabled=next;busyChanged();};
 const problemText=({key,values,issue})=>key===null?surfaceIssueText(issue,{translate:t}):text(key,values);
 const reset=()=>{table=null;raw=null;settings=null;result=null;choices=null;node('[data-import-options]').replaceChildren();node('[data-import-result]').replaceChildren();say();};
 function failed(error){
  if(disposed||error?.name==='AbortError')return;
  if(error instanceof SurfaceImportError){say(text('importRefused'),true);node('[data-import-result]').innerHTML='<ul class="se-refused">'+error.problems.map(problem=>'<li>'+esc(problemText(problem))+'</li>').join('')+'</ul>';}
  else say(error?.message||text('importFailed'),true);
 }
 function renderSource(){
  picker?.dispose();picker=null;reset();
  const host=node('[data-import-source]'),read=(label='readTable')=>'<button type="button" class="button" data-import-do="read">'+esc(text(label))+'</button>';
  if(source==='paste')host.innerHTML=field(text('pasteLabel'),'<textarea rows="6" spellcheck="false" data-import="paste"></textarea>')+read();
  else if(source==='file')host.innerHTML=field(text('fileLabel'),'<input type="file" data-import="file" accept=".csv,.tsv,.tab,.txt,.json,text/csv,text/tab-separated-values,text/plain,application/json">');
  else if(source==='figure')host.innerHTML='<p class="se-help">'+esc(text('figureHelp'))+'</p><button type="button" class="button" data-import-do="figure">'+esc(text('chooseFigure'))+'</button>';
  else{
   host.innerHTML='<div data-import-picker><input type="hidden" data-value value=""></div>'+read(source==='dataset'?'readDataset':'readStored');
   picker=materialSourcePicker({root:host.querySelector('[data-import-picker]'),call:async(name,body,options)=>{guard();const answer=await call(name,body,options);guard();return answer;},esc,field:(label,control)=>'<label class="field">'+label+control+'</label>',label:text(source==='dataset'?'datasetLabel':'storedLabel'),id:'surface-import-'+source,recordId:base.recordId,kind:source==='dataset'?'dataset':'artifact',guard});
   void picker.ready?.catch?.(failed);
  }
 }
 function useText(given,name=''){
  tableName=name;
  if(looksLikeSurfaceJSON(given)){const found=readSurfaceJSON(given);offer(found.surfaces);return;}
  if(given.length>MAX_TABLE_TEXT)throw Error(text('fileLarge',{max:MAX_TABLE_TEXT/1048576}));
  raw=given;settings={delimiter:'auto',decimal:'.'};open(surfaceTable(given,{translate:t}));
 }
 // The guess is made again only when the way the text is read changes.
 function open(next){
  table=next;const {decimal}=settings;settings={...settings,shape:surfaceTableShape(table,{decimal}),headings:table.named?true:surfaceTableHasHeadings(table,{decimal})};
  settings.columns=surfaceTableColumns(table,{headings:settings.headings});renderOptions();check();
 }
 function renderOptions(){
  const first=table.rows[0].cells,names=first.map((cell,i)=>[i,settings.headings&&cell.trim()?cell.trim().slice(0,80):text('columnNumber',{number:i+1})]),long=settings.shape==='long',host=node('[data-import-options]'),focused=host.contains(document.activeElement)?document.activeElement.dataset.import:null;
  host.innerHTML='<div class="se-row">'+select('shape',text('shape'),[['long',text('shapeLong')],['matrix',text('shapeMatrix')]],settings.shape)+(raw===null?'':select('delimiter',text('delimiter'),TABLE_DELIMITERS.map(([id])=>[id,text(DELIMITERS[id])]),settings.delimiter))+select('decimal',text('decimal'),[['.',text('decimalPoint')],[',',text('decimalComma')]],settings.decimal)+'</div>'+
   (long&&!table.named?'<label class="se-check"><input type="checkbox" data-import="headings"'+(settings.headings?' checked':'')+'><span>'+esc(text('headings'))+'</span></label>':'')+
   (long?'<div class="se-row">'+['x','y','height'].map(role=>select('column-'+role,text('column_'+role),settings.columns[role]===null?[['',text('choose')],...names]:names,settings.columns[role]??'')).join('')+select('column-color',text('column_color'),[['',text('noColour')],...names],settings.columns.color??'')+'</div>':'<p class="se-help">'+esc(text('matrixHelp'))+'</p>')+
   '<div class="se-grid-scroll"><table class="se-preview"><caption>'+esc(text('preview',{rows:table.rows.length}))+'</caption><tbody>'+table.rows.slice(0,PREVIEW_ROWS).map(row=>'<tr>'+row.cells.slice(0,PREVIEW_COLUMNS).map(cell=>'<td>'+esc(cell.length>24?cell.slice(0,24)+'\u2026':cell)+'</td>').join('')+(row.cells.length>PREVIEW_COLUMNS?'<td>\u2026</td>':'')+'</tr>').join('')+'</tbody></table></div>';
  if(focused)host.querySelector('[data-import="'+focused+'"]')?.focus();
 }
 function check(){
  result=null;choices=null;node('[data-import-result]').replaceChildren();say();
  try{
   const used=settings.shape==='matrix'?table.rows[0].cells.keys():Object.values(settings.columns).filter(at=>at!==null);
   for(const at of used)if(table.unusable?.has(at))throw new SurfaceImportError([{key:'importColumnKind',values:{column:at+1,name:table.rows[0].cells[at].slice(0,80)}}]);
   result=readSurfaceTable(table,settings);
  }catch(error){failed(error);return;}
  const {report}=result,{name,room}=target(),notes=[text('found',{columns:report.columns,rows:report.rows})];
  if(report.holes)notes.push(text('holes',{count:report.holes}));if(report.colorHoles)notes.push(text('colourHoles',{count:report.colorHoles}));
  for(const axis of ['X','Y'])if(report['sorted'+axis])notes.push(text('sorted',{axis:axis.toLowerCase()}));if(report.inexact)notes.push(text('longNumbers',{count:report.inexact}));if(table.left)notes.push(text('leftOut',{count:table.left}));
  node('[data-import-result]').innerHTML='<ul>'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>'+field(text('name'),'<input type="text" maxlength="'+SURFACE_LIMITS.label+'" data-import="name" value="'+esc(tableName.slice(0,SURFACE_LIMITS.label))+'">')+select('basis',text('basis'),['measured','calculated','fitted'].map(id=>[id,text('basis_'+id)]),'measured')+
   '<div class="inline-actions"><button type="button" class="button primary" data-import-do="add"'+(room?'':' disabled')+'>'+esc(text('addSurface'))+'</button><button type="button" class="button" data-import-do="replace">'+esc(text('replaceSurface',{name}))+'</button></div>';
  say(text('importReady'));
 }
 // Complete surfaces, from a download or from another figure, keep all their settings.
 function offer(surfaces){
  choices=surfaces;result=null;const {name,room}=target();node('[data-import-options]').replaceChildren();
  node('[data-import-result]').innerHTML='<fieldset><legend>'+esc(text('chooseSurfaces'))+'</legend>'+surfaces.map((surface,i)=>'<label class="se-check"><input type="checkbox" data-import-choice="'+i+'"'+(i<room?' checked':'')+'><span>'+esc(surface.name)+' \u00b7 '+esc(text('size',{columns:surface.x.values.length,rows:surface.y.values.length}))+'</span></label>').join('')+'</fieldset><div class="inline-actions"><button type="button" class="button primary" data-import-do="add">'+esc(text('addChosen'))+'</button><button type="button" class="button" data-import-do="replace">'+esc(text('replaceSurface',{name}))+'</button></div>';
  say(text('importReady'));
 }
 const chosen=()=>choices.filter((_,i)=>node('[data-import-choice="'+i+'"]').checked);
 async function readDataset(ref){
  const rows=[],columns=[];let page=0,pages=1,total=0,left=0;
  for(;page<pages;page++){
   const parts=[];
   for(let offset=0;offset===0||offset<total;offset+=DATASET_COLUMNS){
    guard();const answer=await call('rows',{ref,page,columnOffset:offset,columnLimit:DATASET_COLUMNS},{signal:life.signal});guard();total=answer.columnCount;pages=answer.pages;
    if(total>SURFACE_LIMITS.axisMaximum+1)throw Error(text('datasetWide',{max:SURFACE_LIMITS.axisMaximum+1}));if(answer.rowCount>SURFACE_LIMITS.cells)throw Error(text('datasetLong',{max:SURFACE_LIMITS.cells}));
    if(page===0)columns.push(...answer.columns);parts.push(answer.rows);
   }
   for(const [i,row] of (parts[0]??[]).entries()){
    if(row.excluded){left++;continue;}const line=rows.length+left+2;
    const cells=parts.flatMap((part,at)=>part[i].cells.map((cell,j)=>{const column=columns[at*DATASET_COLUMNS+j],kind=part[i].valueKinds?.[j];return ['null','absent','missing'].includes(kind)||column.missing?.some(item=>item.value===cell)?'':typeof cell==='string'||typeof cell==='number'?String(cell):'?';}));rows.push({line,cells});
   }
   say(text('readingRows',{count:rows.length}));
  }
  if(!rows.length)throw new SurfaceImportError([{key:'importNoRows',values:{}}]);
  if(columns.length<2)throw new SurfaceImportError([{key:'importColumns',values:{}}]);
  return {named:true,left,unusable:new Set(columns.flatMap((column,i)=>plainNumbers(column)?[]:[i])),rows:[{line:1,cells:columns.map(column=>(column.name||column.label||'')+(column.unit?' ('+column.unit+')':''))},...rows]};
 }
 async function readStored(ref){
  const {content}=await call('read',{ref},{signal:life.signal});guard();if(!Number.isSafeInteger(content?.size)||content.size>MAX_JSON)throw Error(text('fileLarge',{max:MAX_JSON/1048576}));
  const route=materialOriginalRoute(ref)??projectApiRoute('/api/research/materials/original/'+ref.id+'/'+ref.revision,owner),response=await fetch(route+'?context='+encodeURIComponent(state.storage?.contextId??''),{headers:await sessionHeaders(),signal:life.signal});guard();
  if(!response.ok)throw Error(text('importFailed'));const given=decode(await response.arrayBuffer());guard();useText(given,content.name.replace(/\.[^.]{1,8}$/,''));
 }
 const decode=bytes=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error(text('fileText'));}};
 async function readFigure(){
  copier??=recordFigureCopyPicker({state,api,esc,context,selectionOnly:true});const picked=await copier.open(base);guard();if(!picked)return;
  const selector={ref:{kind:picked.source.kind,id:picked.source.id,revision:picked.source.revision},figureId:picked.figureId},header=await call('retained-figure',{...selector,operation:'header'},{signal:life.signal}).catch(error=>{if(error.name==='AbortError')throw error;throw Error(text('notSurface'));});guard();
  if(header.surface!==true)throw Error(text('notSurface'));const surfaces=[];
  for(const [i,item] of header.header.surfaces.entries()){say(text('loading',{number:i+1,total:header.header.surfaces.length}));const answer=await call('retained-figure',{...selector,operation:'surface',selection:{id:item.id}},{signal:life.signal});guard();surfaces.push(unpackSurface(item,answer.surface));}
  offer(surfaces);
 }
 async function act(action){
  if(action==='read'){
   reset();if(source==='paste'){useText(node('[data-import="paste"]').value);return;}
   await picker.ready;const [ref]=picker.values();if(!ref)throw Error(text('chooseFirst'));
   if(source==='dataset'){say(text('readingRows',{count:0}));settings={decimal:'.'};raw=null;const found=await readDataset(ref);guard();tableName='';open(found);}else await readStored(ref);return;
  }
  if(action==='figure'){reset();await readFigure();return;}
  if(!['add','replace'].includes(action)||!result&&!choices)return;
  let surfaces;
  if(choices){surfaces=chosen().map(withNewIdentity);if(!surfaces.length)throw Error(text('chooseSurface'));if(action==='replace'&&surfaces.length!==1)throw Error(text('chooseOne'));if(action==='add'&&surfaces.length>target().room)throw Error(text('tooMany',{max:SURFACE_LIMITS.surfaces}));}
  else if(action==='add'&&target().room<1)throw Error(text('tooMany',{max:SURFACE_LIMITS.surfaces}));
  else surfaces=[importedSurface(result.surface,{name:node('[data-import="name"]').value.trim()||text('newSurface',{number:SURFACE_LIMITS.surfaces-target().room+1}),basis:node('[data-import="basis"]').value})];
  if(action==='add')add(surfaces);else replace(surfaces[0]);say(text(action==='add'?'added':'replaced',{count:surfaces.length}));node('[data-import-result]').replaceChildren();node('[data-import-options]').replaceChildren();result=null;choices=null;
 }
 const run=async work=>{if(busy||disposed)return;setBusy(true);try{await work();}catch(error){failed(error);}finally{if(!disposed)setBusy(false);}};
 const click=event=>{const control=event.target.closest?.('[data-import-do]');if(!control||!root.contains(control)||control.disabled)return;event.preventDefault();event.stopPropagation();void run(()=>act(control.dataset.importDo));};
 const change=event=>{
  const key=event.target.dataset?.import;if(!key||busy)return;const {value}=event.target;
  if(key==='source'){source=value;renderSource();return;}
  if(key==='file'){const [file]=event.target.files;reset();if(file)void run(async()=>{if(file.size>MAX_JSON)throw Error(text('fileLarge',{max:MAX_JSON/1048576}));const bytes=await file.arrayBuffer();guard();useText(decode(bytes),file.name.replace(/\.[^.]{1,8}$/,''));});return;}
  if(!settings||!table)return;
  if(key==='delimiter'||key==='decimal'){settings[key]=value;void run(async()=>open(raw===null?table:surfaceTable(raw,{delimiter:settings.delimiter,translate:t})));return;}
  if(key==='headings'){settings.headings=event.target.checked;settings.columns=surfaceTableColumns(table,{headings:settings.headings});}
  else if(key==='shape')settings.shape=value;else if(key.startsWith('column-'))settings.columns={...settings.columns,[key.slice(7)]:value===''?null:Number(value)};else return;
  renderOptions();check();
 };
 root.innerHTML='<h4>'+esc(text('import'))+'</h4><p class="se-help" id="'+help+'">'+esc(text('importHelp'))+'</p>'+select('source',text('importFrom'),SOURCES.map(id=>[id,text('source_'+id)]),source)+'<div data-import-source></div><p role="status" data-import-status></p><div data-import-options></div><div data-import-result></div>';
 root.addEventListener('click',click);root.addEventListener('change',change);renderSource();
 return {isBusy:()=>busy,dispose(){disposed=true;life.abort();picker?.dispose();copier?.destroy();root.removeEventListener('click',click);root.removeEventListener('change',change);root.replaceChildren();}};
}
