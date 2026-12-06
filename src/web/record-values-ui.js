import {recordValueLabel as label,recordValueEditLabel as editLabel} from './record-value-controls.js';
import {lengthCount} from './length-count.js';
// A link, contributor or figure that is not saved yet is being added, not edited.
const newItemHeading=field=>relationValueId(field)?text('addRelation'):contributorValueId(field)?text('addContributor'):figureValueId(field)?text('addFigure'):null;
import {PUBLICATION_PARTS} from './record-publication-privacy.js';
import {publicationPartsFields,updatePublicationPart,figureSharingFields,publicationChoices} from './record-publication-controls.js';
import {recordPreparationUI} from './record-preparation-ui.js';
import {customFieldChoices} from './custom-field-choices-ui.js';
import {recordValueEditor} from './record-value-editor.js';
import {contributorValueId,relationValueId,mediaValueId,figureValueId,figureSharingId} from './record-value-model.js';
import {recordFigureView} from './record-figure-values-ui.js';
import {recordAttemptView} from './record-attempt-values-ui.js';
import {attemptValueField} from './record-attempt-value.js';
import {resultValueId} from './record-result-value.js';
import {recordResultView} from './record-result-values-ui.js';
import {recordMediaView} from './record-media-values-ui.js';
import {recordRelationView} from './record-relations-ui.js';
import {recordDateFields,updateRecordDate} from './record-date-ui.js';
import {recordDateIssue,recordDateLabel} from './record-date.js';
import {templateFieldInput,templateInputValue} from './custom-field-input.js';
import {recordListView,recordListField} from './record-list-values-ui.js';
import {STATUSES,RECORD_TYPES} from './record-types.js';
import {recordTypeLabel} from './record-type-presentation.js';
import messages from './locales/en/recordEditors.json' with {type:'json'};
import {t} from './i18n/index.js';
const text=(key,args)=>t('recordValues',key,args);
const dateIssueLabel=issue=>{const key=Object.keys(messages).find(key=>key.startsWith('date')&&messages[key]===issue);return key?t('recordEditors',key):issue;};

export function recordValuesUI(options){
 const preparation=recordPreparationUI(options),ordinary=recordValueEditor({...options,adapter:{route:'values',baseName:'selection',messages:'recordValues',conflictCodes:['ATTEMPT_CONFLICT'],target:value=>({field:value.field}),view:lifecycle=>recordValuesView(options,lifecycle)}});
 return {open:input=>attemptValueField(input.field)?.kind==='preparation'?preparation.open(input):ordinary.open(input),recover:(header,input)=>attemptValueField(header.draft.selection?.field)?.kind==='preparation'?preparation.recover(header):ordinary.recover(header,input),locked(){preparation.locked();ordinary.locked();}};
}
export function recordValuesView(options,lifecycle){
 const {esc,field}=options,option=(value,name,current)=>'<option value="'+esc(value)+'"'+(value===current?' selected':'')+'>'+esc(name)+'</option>',helpers={esc,field,option};
 let retainedContributor=null;const media=recordMediaView(options),choices=customFieldChoices({api:options.api,esc,lifecycle});
 const display=base=>base.field==='type'?recordTypeLabel(base.value.value):base.field==='occurredOn'?recordDateLabel(base.value.value):base.field==='status'?text('status_'+base.value.value):base.value.value===null?text('empty'):typeof base.value.value==='boolean'?text(base.value.value?'yes':'no'):base.value.value;
 const lists=recordListView(options,lifecycle),relations=recordRelationView(options,lifecycle),figures=recordFigureView(options,lifecycle),attempts=recordAttemptView(options,lifecycle),results=recordResultView(options,lifecycle);return {
  prepare:(base,value,input)=>attemptValueField(base.field)?attempts.prepare(base,value,input):figureValueId(base.field)?figures.prepare(base,value,input):mediaValueId(base.field)?media.prepare(base):undefined,
  initialize(base,value,input,changed){if(resultValueId(base.field))results.initialize(base,value,input,changed);else if(attemptValueField(base.field))attempts.initialize(base,value,input,changed);else if(figureValueId(base.field))figures.initialize(base,value,input,changed);else if(relationValueId(base.field))relations.initialize(base,value,input);},
  checkpoint:options=>figures.checkpoint(options),
  rebase(base,value){if(attemptValueField(base.field))attempts.rebase(base,value);},
  bind:dialog=>{choices.bind(dialog);lists.bind(dialog);relations.bind(dialog);figures.bind(dialog);attempts.bind(dialog);results.bind(dialog);},release:()=>{choices.release();lists.release();relations.release();figures.release();attempts.release();results.release();},busy:()=>lists.busy()||relations.busy()||figures.busy()||attempts.busy()||results.busy(),
  heading:base=>base?(base.value?.value==null&&newItemHeading(base.field)||editLabel(base.field,base.definition)):text('edit'),focus:'[data-writing-fields] input,[data-writing-fields] select,[data-writing-fields] textarea',
  fields(base,value,changed){
   const name=base.field,item=value.value;
   if(figureSharingId(name))return figureSharingFields(item,base.definition.title,esc);
   if(resultValueId(name))return results.fields(base,value,changed);
   if(attemptValueField(name))return attempts.fields(base,value,changed);
   if(figureValueId(name))return figures.fields(base,value,changed);
   if(mediaValueId(name))return media.fields(base,value);
   if(relationValueId(name))return relations.fields(base,value,changed);
   if(contributorValueId(name)){
    retainedContributor=item??base.definition?.original??{name:'',role:''};
    const removable=!!base.definition?.original,removed=removable&&item===null,disabled=removed?' disabled':'';
    return field(esc(text('contributorName')),'<input data-contributor-value="name" required value="'+esc(retainedContributor.name)+'"'+disabled+'>')+field(esc(text('contributorRole')),'<input data-contributor-value="role" value="'+esc(retainedContributor.role)+'"'+disabled+'>')+(removable?'<label><input type="checkbox" data-contributor-remove'+(removed?' checked':'')+'> '+esc(text('removeContributor'))+'</label><p class="muted">'+esc(text('removeContributorHelp'))+'</p>':'');
   }
   if(name==='occurredOn')return recordDateFields(item,helpers);
   if(name==='publication')return '<p>'+esc(text('publicationHelp'))+'</p>'+publicationPartsFields(item,esc);
   if(recordListField(base.definition))return lists.fields(base,value,changed);
   let control;
   if(choices.supported(base.definition))control=choices.fields(base,value,changed);
   else if(base.definition)control=templateFieldInput(base.definition,item,{esc,attrs:'data-record-value'});
   else if(name==='type')control='<select data-record-value>'+RECORD_TYPES.map(type=>option(type.id,recordTypeLabel(type.id),item)).join('')+'</select><p class="muted">'+esc(text('typeHelp'))+'</p>';
   else if(name==='status')control='<select data-record-value>'+STATUSES.map(id=>option(id,text('status_'+id),item)).join('')+'</select>';
   else if(name==='share'||name==='sharePdf')control='<select data-record-value>'+option('false',text('private'),String(item===true))+option('true',text('public'),String(item===true))+'</select>';
   else if(name==='outcome')control='<textarea data-record-value data-length-limit="500" rows="3">'+esc(item??'')+'</textarea>'+lengthCount(item,500,esc);
   else control='<input data-record-value required maxlength="180" value="'+esc(item??'')+'">';
   return field(esc(label(name,base.definition)),control);
  },
  preview:base=>recordListField(base.definition)?lists.preview(base):figureSharingId(base.field)?publicationChoices(base.value.value.website,base.value.value.pdf,esc):base.field==='publication'?'<ul>'+['website','pdf'].map(target=>'<li>'+esc(text('publication_'+target))+': '+PUBLICATION_PARTS.filter(key=>base.value.value?.[target]?.[key]!==false).map(key=>esc(text('publication_'+key))).join(', ')+'</li>').join('')+'</ul>':resultValueId(base.field)?results.preview(base):attemptValueField(base.field)?attempts.preview(base):figureValueId(base.field)?figures.preview(base):mediaValueId(base.field)?media.preview(base):relationValueId(base.field)?relations.preview(base):contributorValueId(base.field)?'<p>'+esc(base.value.value?base.value.value.name+(base.value.value.role?' · '+base.value.value.role:''):text('contributorAbsent'))+'</p>':'<p>'+esc(display(base))+'</p>',
  input(element,base,value){
   if(figureSharingId(base?.field)&&['website','pdf'].includes(element.dataset.figureSharing)){value.value[element.dataset.figureSharing]=element.checked;return true;}
   if(base?.field==='publication'&&element.hasAttribute('data-publication-part')){value.value=updatePublicationPart(value.value,element);return true;}
   if(resultValueId(base?.field))return results.input(element);
   if(attemptValueField(base?.field))return attempts.input(element);
   if(figureValueId(base?.field))return figures.input(element);
   if(mediaValueId(base?.field))return media.input(element,base,value);
   if(relationValueId(base?.field)){element.setCustomValidity?.('');return relations.input(element,base,value);}
   if(recordListField(base?.definition))return lists.input(element);
   if(contributorValueId(base?.field)){
    if(element.hasAttribute('data-contributor-remove')){
     if(element.checked){retainedContributor=value.value;value.value=null;}else value.value=structuredClone(retainedContributor);
     for(const control of element.closest('[data-writing-fields]').querySelectorAll('[data-contributor-value]'))control.disabled=element.checked;
     return true;
    }
    if(!element.hasAttribute('data-contributor-value'))return false;
    value.value??={name:'',role:''};value.value[element.dataset.contributorValue]=element.value;return true;
   }
   if(base.field==='occurredOn'){const record={occurredOn:value.value};if(!updateRecordDate(element,record,helpers))return false;value.value=record.occurredOn;return true;}
   if(!element.hasAttribute('data-record-value'))return false;
   value.value=base.definition?templateInputValue(base.definition,element.value):(base.field==='share'||base.field==='sharePdf')?element.value==='true':base.field==='outcome'&&!element.value?null:element.value;return true;
  },
  validate(dialog,base,value){if(recordListField(base.definition))return lists.validate();if(mediaValueId(base.field))return media.validate(dialog,value);if(resultValueId(base.field))return results.validate();if(attemptValueField(base.field))return attempts.validate();if(figureValueId(base.field))return figures.validate();if(relationValueId(base.field))return relations.validate(dialog,base,value);if(base.field!=='occurredOn')return true;const issue=recordDateIssue(value.value);if(issue){dialog.querySelector('[data-record-date-error]').textContent=dateIssueLabel(issue);return false;}return true;}
 };
}
