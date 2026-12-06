
import {validFieldNumberContext,validFieldNumber} from './custom-field-numbers.js';
import {validTextFieldFormat,textFieldValueValid} from './custom-field-formats.js';
import {validFieldUncertainty} from './custom-field-uncertainty.js';
import {researchId} from './research-reference.js';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&(!required||!!v.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
const unique=items=>new Set(items).size===items.length;
export const fieldChoiceValid=value=>text(value,160,true);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
// The field types a record type may hold. A `records` field is an ordered list of other records
// (a release's tracks, a build's parts); `recordType` optionally names the record type, by its key
// in the same lab book configuration, that the list is meant to hold.
export const FIELD_TYPES=Object.freeze(['text','number','boolean','date','select','records']);
// A field's optional properties, each kept only where its type uses it.
export const FIELD_OPTIONS=Object.freeze(['numeric','format','uncertainty','private','recordType']);
const recordTypeKey=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,79}$/.test(v);
export const validFields=fields=>Array.isArray(fields)&&unique(fields.map(f=>f?.key))&&fields.every(f=>exact(f,['key','label','type','unit','required','choices',...FIELD_OPTIONS.filter(name=>f&&Object.hasOwn(f,name))])&&(!Object.hasOwn(f,'numeric')||f.type==='number'&&validFieldNumberContext(f.numeric))&&(!Object.hasOwn(f,'format')||f.type==='text'&&validTextFieldFormat(f.format))&&(!Object.hasOwn(f,'uncertainty')||f.type==='number'&&validFieldUncertainty(f.uncertainty))&&(!Object.hasOwn(f,'private')||f.private===true)&&(!Object.hasOwn(f,'recordType')||f.type==='records'&&recordTypeKey(f.recordType))&&/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(f.key)&&!['__proto__','constructor','prototype'].includes(f.key)&&text(f.label,160,true)&&FIELD_TYPES.includes(f.type)&&text(f.unit,80)&&typeof f.required==='boolean'&&Array.isArray(f.choices)&&f.choices.every(fieldChoiceValid)&&unique(f.choices)&&(f.type!=='select'||f.choices.length>0)&&(f.type!=='records'||f.unit===''&&f.choices.length===0));
// A list holds each record once, in the author's order, as a live link (no revision pin): it shows
// the record as it is now. The bound keeps a stored list within one value's size limit.
export const RECORD_LIST_LIMIT=500;
const recordReference=v=>exact(v,['workspaceId','kind','id'])&&v.kind==='record'&&researchId(v.workspaceId)&&researchId(v.id);
export const validRecordList=v=>Array.isArray(v)&&v.length<=RECORD_LIST_LIMIT&&v.every(recordReference)&&unique(v.map(item=>item.workspaceId+'/'+item.id));
export const emptyFieldValue=v=>v===undefined||v===null||v===''||Array.isArray(v)&&v.length===0;
export function fieldValueErrors(fields,values,{draft=false,label=field=>field.label}={}){
 if(!validFields(fields)||!values||typeof values!=='object'||Array.isArray(values))return ['Custom fields'];
 const keys=new Set(fields.map(f=>f.key)),errors=Object.keys(values).filter(k=>!keys.has(k)).map(()=> 'Unknown custom field');
 for(const f of fields){
  const v=values[f.key],empty=emptyFieldValue(v);
  if(empty){if(f.required&&!draft)errors.push(label(f));continue;}
  if(!(f.type==='text'?text(v,10000)&&(!f.format||textFieldValueValid(f.format,v)):f.type==='number'?validFieldNumber(f,v):f.type==='boolean'?typeof v==='boolean':f.type==='date'?date(v):f.type==='records'?validRecordList(v):f.choices.includes(v)))errors.push(label(f));
 }
 return errors;
}
