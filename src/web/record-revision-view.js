import {recordMediaGallery} from './record-media-gallery.js';
import {recordCaptionTracks} from './record-media-captions.js';
import {mediaCreditLine,mediaMetadataDetails} from './record-media-metadata.js';
// Shared read-only presentation for record history and exact research references.
import {recordDateLabel} from './record-date.js';
import {sectionAnchor} from './record-workflow.js';
import {renderProse} from './prose-model.js';
import {STATUSES} from './record-types.js';
import {recordTypeLabel} from './record-type-presentation.js';
import {language as appLanguage,t} from './i18n/index.js';
// Attempt facts in the reader's language.
const attemptMessage=(key,args)=>t('attempts',key,args);
import {revisionText} from './revision-model.js';
import {attemptView} from './attempt-view.js';
import {resultStatementsView} from './result-statements.js';
import {recordFigure,recordFigureRenderer} from './book-reading.js';
import {placedFigures} from './book-selectors.js';
import {customFieldLabel,customFieldValueText,templateText} from './custom-field-presentation.js';
import {recordListReadingView} from './record-list-reading.js';

const msg=(key,args)=>t('recordEditors',key,args);
const fields=['title','type','status','outcome','occurredOn','body','sections','template','tags','contributors','relations','figures','attachments','notebookId','share','attempt','results'];
const fieldLabel=key=>key==='attempt'?t('attempts','title'):key==='results'?t('analyses','results'):msg(key==='contributors'?'contributors':key==='relations'?'researchLinks':'revision_'+key);
const statusLabel=status=>STATUSES.includes(status)?t('recordValues','status_'+status):status;
const same=(a,b)=>revisionText(a??null)===revisionText(b??null);
export const recordChanges=(previous,current)=>fields.filter(key=>!same(previous[key],current[key])).map(key=>({key,label:fieldLabel(key)}));
const typeName=record=>record.template?.label??recordTypeLabel(record.type);
// When the record was created and last changed, and its ID: what an agent's report or a reference names it by,
// so two records that read alike can be told apart and found again.
const momentText=value=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString(appLanguage(),{dateStyle:'medium',timeStyle:'short'}):'';};
function recordIdentity(record,esc){
 if(typeof record.id!=='string')return '';
 const moment=(key,value)=>{const text=momentText(value);return text?'<span>'+esc(msg(key))+' <time datetime="'+esc(value)+'">'+esc(text)+'</time></span>':'';};
 return '<p class="record-identity">'+moment('recordCreated',record.createdAt)+moment('recordChanged',record.updatedAt)+
  '<span>'+esc(msg('recordId'))+' <code>'+esc(record.id)+'</code> <button type="button" class="text-button" data-action="record-copy-id" data-id="'+esc(record.id)+'">'+esc(msg('copyId'))+'</button></span></p>';
}
const emptyFieldValue=v=>v===undefined||v===null||v===''||Array.isArray(v)&&!v.length;
const value=(v,esc)=>v?.type==='doc'?renderProse(v):esc(typeof v==='object'?JSON.stringify(v):String(v??''));

export function recordRevisionField(key,record,esc,{anchors=false,captionReference=null,assetUrl=id=>'/api/media/'+id,figureSources=true,figureActions,figureResults=null,figureReference=null,retainedFigureAction=null,templateFieldAction=null,listEntry=undefined,emptyFields=true,figure=recordFigureRenderer(record,esc,{translate:t,assetUrl,figureSources,figureActions,figureResults,figureReference,retainedFigureAction})}={}){
 const prose=v=>renderProse(v,{figure});
 if(key==='results')return resultStatementsView(record.results,esc);
 if(key==='attempt')return attemptView(record.attempt,esc,{message:attemptMessage});
 const v=record[key],list=items=>items.length?'<ul>'+items.map(item=>'<li>'+item+'</li>').join('')+'</ul>':'<p class="muted">'+esc(msg('revisionNone'))+'</p>';
 if(key==='body')return prose(v);
 if(key==='sections')return v.map(s=>'<section'+(anchors?' id="'+esc(sectionAnchor(s))+'"':'')+'><h2>'+esc(s.title)+'</h2>'+prose(s.body)+'</section>').join('')||'<p>'+esc(msg('revisionNoSections'))+'</p>';
 if(key==='figures')return v.filter(f=>!placedFigures(record).has(f.id)).map(f=>recordFigure(record,f.id,esc,{translate:t,assetUrl,figureSources,figureActions,figureResults,figureReference,retainedFigureAction})).join('');
 if(key==='occurredOn')return esc(recordDateLabel(v));
 if(key==='type')return esc(typeName(record));
 if(key==='status')return esc(statusLabel(v));
 if(key==='share')return esc(msg(record.share?'revisionIncluded':'revisionPrivate'));
 if(key==='tags')return v.length?'<ul class="record-tag-list">'+v.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>':list([]);
 if(key==='contributors')return list(v.map(p=>esc(p.name)+(p.role?' &middot; '+esc(p.role):'')));
 if(key==='relations')return list(v.map(r=>esc(r.type)+' &middot; '+esc(msg(r.target.revision?'revisionExactLink':'revisionCurrentLink',{label:r.label||msg('linkedItem'),...(r.target.revision?{revision:r.target.revision.slice(0,12)}:{})}))));
 if(key==='attachments')return recordMediaGallery(v.filter(a=>['image','audio','video'].includes(a.kind)&&!placedFigures(record).has(a.id)),esc,{assetUrl,player:a=>'<figure><'+(a.kind==='audio'?'audio':'video')+' src="'+esc(assetUrl(a.id))+'" controls preload="none" aria-label="'+esc(a.alt||a.caption||msg('media_'+a.kind))+'">'+recordCaptionTracks(a,{recordId:record.id,assetUrl,esc,reference:captionReference})+'</'+(a.kind==='audio'?'audio':'video')+'><figcaption>'+esc(a.caption)+mediaCreditLine(a.metadata,esc)+'</figcaption><div class="result-statement-text">'+esc(a.transcript)+'</div>'+mediaMetadataDetails(a.metadata,esc)+'</figure>'});
 // A reading view leaves out fields that hold nothing; editing and comparisons list every field.
 const shownFields=fields=>emptyFields?fields:fields.filter(f=>!emptyFieldValue(v.values[f.key]));
 if(key==='template')return v?'<p>'+esc(templateText(v.label))+'</p>'+(shownFields(v.fields).length?'<dl>'+shownFields(v.fields).map(f=>'<dt>'+esc(customFieldLabel(f))+'</dt><dd>'+(f.type==='records'&&listEntry?recordListReadingView(v.values[f.key],esc,listEntry):value(customFieldValueText(f,v.values[f.key]),esc))+(templateFieldAction?templateFieldAction(f):'')+'</dd>').join('')+'</dl>':list([])):'<p>'+esc(msg('revisionNoFields'))+'</p>';
 return value(v,esc);
}
// title: the record read as a page; its header carries the type, status and date, the title, the tags
// and headExtra (such as where the record may be published).
export function recordRevisionView(record,esc,{title=null,headExtra='',captionReference=null,relations=true,anchors=false,sectionsHtml=null,fieldsHtml={},inlineRecord=record,attemptReference=null,attemptWindow=null,resultReference=null,assetUrl=id=>'/api/media/'+id,figureSources=true,figureActions,figureResults=null,figureReference=null,retainedFigureAction=null}={}){
 const figure=recordFigureRenderer(inlineRecord,esc,{translate:t,assetUrl,figureSources,figureActions,figureResults,figureReference,retainedFigureAction});
 const fieldView=key=>Object.hasOwn(fieldsHtml,key)?fieldsHtml[key]:recordRevisionField(key,record,esc,{captionReference,assetUrl,figureSources,figureActions,figureResults,figureReference,retainedFigureAction});
 const figures=fieldView('figures'),details=[...(title===null?['tags']:[]),'contributors',...(relations?['relations']:[]),'attachments'].filter(k=>record[k]?.length||fieldsHtml[k]).map(k=>({key:k,html:fieldView(k)})).filter(v=>v.html);
 const facts=[['type',typeName(record)],['status',statusLabel(record.status)],['date',recordDateLabel(record.occurredOn)]].filter(([,text])=>text);
 const head=title===null?'<p class="scope-kicker">'+esc(typeName(record))+' &middot; '+esc(statusLabel(record.status))+' &middot; '+esc(recordDateLabel(record.occurredOn))+'</p>'
  :'<header class="record-document-head"><ul class="record-meta">'+facts.map(([key,text])=>'<li class="record-meta-'+key+'">'+esc(text)+'</li>').join('')+'</ul><h1>'+esc(title)+'</h1>'+(record.tags?.length?recordRevisionField('tags',record,esc):'')+recordIdentity(record,esc)+headExtra+'</header>';
 return '<article class="record-revision">'+head+
  (record.outcome?'<p><strong>'+esc(msg('revisionOutcomeCaption'))+'</strong> '+esc(record.outcome)+'</p>':'')+'<div class="prose">'+recordRevisionField('body',record,esc,{anchors,figure})+(record.sections.length?(sectionsHtml?sectionsHtml(figure):recordRevisionField('sections',record,esc,{anchors,figure})):'' )+'</div>'+
  (fieldsHtml.attempt??attemptView(record.attempt,esc,{message:attemptMessage,reference:attemptReference,window:attemptWindow}))+(fieldsHtml.results??resultStatementsView(record.results,esc,{reference:resultReference}))+(record.template?'<section><h3>'+esc(fieldLabel('template'))+'</h3>'+fieldView('template')+'</section>':'')+
  (figures?'<section><h3>'+esc(fieldLabel('figures'))+'</h3>'+figures+'</section>':'')+
  details.map(({key,html})=>'<section><h3>'+esc(fieldLabel(key))+'</h3>'+html+'</section>').join('')+'</article>';
}
export function recordRevisionComparison(previous,current,esc,options={}){
 const changes=recordChanges(previous,current);
 return changes.length?changes.map(({key,label})=>'<section class="record-revision-change"><h3>'+esc(label)+'</h3><div class="record-revision-columns"><div><h4>'+esc(msg('revisionEarlier'))+'</h4>'+recordRevisionField(key,previous,esc,{...options,figureReference:options.previousFigureReference??options.figureReference})+'</div><div><h4>'+esc(msg('revisionCurrent'))+'</h4>'+recordRevisionField(key,current,esc,{...options,figureReference:options.currentFigureReference??null})+'</div></div></section>').join(''):'<p>'+esc(msg('revisionUnchanged'))+'</p>';
}
