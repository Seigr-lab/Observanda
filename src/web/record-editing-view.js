import {t} from './i18n/index.js';
import {recordTypeLabel as recordLabel} from './record-type-presentation.js';
import {templateText} from './custom-field-presentation.js';
import {recordDateLabel} from './record-date.js';
import {ux} from './experience-ui.js';
import {publicationAvailability} from './record-publication-controls.js';

// Each area contains the existing selected-value controls. No editable record
// snapshot is built from the paged reading projection.
export function recordEditingView({record,book,esc,status,busy,details,summary,sections,fields,activity,evidence,relations}){
 const text=key=>t('recordContent',key);
 const detailText=key=>t('recordValues',key),values=[
  ['type',templateText(record.template?.label)||recordLabel(record.type)],['status',detailText('status_'+record.status)],
  ['outcome',record.outcome||detailText('empty')],['occurredOn',recordDateLabel(record.occurredOn)]
 ];
 const edit=(name)=>'<button class="button subtle" type="button" data-action="record-value-edit" data-value-field="'+name+'" aria-label="'+esc(detailText('edit_'+name))+'">'+esc(detailText('edit_editButton'))+'</button>';
 // The title, date and progress are edited where they are shown at the top: the value itself
 // opens its editor on a click, and a pencil button beside it does the same from the keyboard.
 // Record details lists them too, without a second way to edit them.
 const pencil=name=>'<button class="icon-button record-value-pencil" type="button" data-action="record-value-edit" data-value-field="'+name+'" aria-label="'+esc(detailText('edit_'+name))+'" title="'+esc(detailText('edit_'+name))+'"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg></button>';
 const clickEdit=name=>' class="record-click-edit" data-action="record-value-edit" data-value-field="'+name+'" data-click-edit';
 const atTop=new Set(['status','occurredOn']);
 const summaryDetails='<dl class="record-edit-details">'+values.map(([key,value])=>'<div><dt>'+esc(detailText(key))+'</dt><dd>'+esc(value)+(key==='type'&&record.template||atTop.has(key)?'':edit(key))+'</dd></div>').join('')+'</dl>';
 const areas=[
  ['details',summaryDetails+details+(record.template?fields.template??'':'')],
  ['summary',summary],['sections',sections],
  ['figures',fields.figures],['attachments',fields.attachments],
  ['attempt',fields.attempt],['results',fields.results],
  ['tags',fields.tags],['contributors',fields.contributors],
  ['evidence',evidence],['relations',relations],['activity',activity]
 ].filter(([,html])=>html);
 const groups=[['writing',['summary','sections']],['evidence',['attachments','figures','evidence','results','attempt','relations']],['details',['details','tags','contributors']],['activity',['activity']]];
 const section=([key,html])=>'<section class="record-edit-area" data-record-edit-area="'+key+'" tabindex="-1" '+(key==='relations'||key==='details'?'aria-label="'+esc(text('area_'+key))+'">':'aria-labelledby="record-edit-heading-'+key+'"><h3 id="record-edit-heading-'+key+'">'+esc(text('area_'+key))+'</h3>')+html+'</section>';
 const group=([key,ids])=>{const content=ids.flatMap(id=>areas.filter(([name])=>name===id)).map(section).join('');return key==='writing'?'<section class="record-writing-surface">'+content+'</section>':'<details class="record-edit-group" data-disclosure="record-'+key+'"><summary>'+esc(ux(key))+'</summary>'+content+'</details>';};
 const inWork=new Set(['writing','evidence']);
 // The work in the centre: what the record says and what supports it. Its
 // properties (date, status, visibility, details, history) sit beside it.
 return '<article class="record-reader record-editing record-editor-zones" aria-busy="'+busy+'"><div class="record-editor-work"><div class="record-title-row"><h1'+clickEdit('title')+'>'+esc(record.title)+'</h1>'+pencil('title')+'</div>'+status+
  '<nav class="record-edit-navigation" aria-label="'+esc(text('editingNavigation'))+'">'+groups.map(([key,ids])=>'<button type="button" class="button subtle" data-action="content-edit-area" data-area="'+ids[0]+'">'+esc(ux(key))+'</button>').join('')+'</nav>'+
  groups.filter(([key])=>inWork.has(key)).map(group).join('')+'</div>'+
  '<aside class="record-editor-properties" aria-label="'+esc(text('propertiesLabel'))+'"><div class="record-quick-details"><span class="record-quick-value"><span'+clickEdit('occurredOn')+'>'+esc(recordDateLabel(record.occurredOn))+'</span>'+pencil('occurredOn')+'</span><span class="record-quick-value"><span'+clickEdit('status')+'>'+esc(detailText('status_'+record.status))+'</span>'+pencil('status')+'</span></div>'+
  publicationAvailability(record,book,esc,{editing:true,busy})+groups.filter(([key])=>!inWork.has(key)).map(group).join('')+'</aside></article>';
}
