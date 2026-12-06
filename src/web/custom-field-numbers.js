import {exactRational} from './measurement-model.js';
import {NUMBER_REPRESENTATIONS,numeralUsesRadix,validNumeralContext} from './numeral-context.js';
import {validTextFieldFormat} from './custom-field-formats.js';
import {validFieldUncertainty,readFieldUncertainty} from './custom-field-uncertainty.js';

// An omitted context is the historical decimal interpretation. Context belongs
// to each saved field definition, never to a workspace-wide display preference.
export const FIELD_NUMBER_REPRESENTATIONS=NUMBER_REPRESENTATIONS;
export const fieldNumberContext=field=>field.numeric??{version:1,representation:'decimal',radix:10};
export const fieldNumberUsesRadix=numeralUsesRadix;
export const validFieldNumberContext=validNumeralContext;
export function validFieldNumber(field,value){
 const context=fieldNumberContext(field);if(!validFieldNumberContext(context))return false;
 try{if(field.uncertainty)readFieldUncertainty(field.uncertainty,value,context.representation,context.radix);else exactRational(value,context.representation,context.radix);return true;}catch{return false;}
}

// Shared schema editor mutation; only schema controls may change interpretation.
// Record values themselves always remain exactly as entered.
export function setCustomFieldProperty(field,key,value){
 if(!field)return false;
 if(key==='numericRepresentation'){
  if(field.type!=='number'||!FIELD_NUMBER_REPRESENTATIONS.includes(value))return false;
  const before=fieldNumberContext(field);
  field.numeric={version:1,representation:value,radix:fieldNumberUsesRadix(value)?before.radix:10};
 }else if(key==='numericRadix'){
  if(field.type!=='number'||!fieldNumberUsesRadix(fieldNumberContext(field).representation))return false;
  field.numeric={...fieldNumberContext(field),radix:Number(value)};
 }else if(key==='type'){
  if(!['text','number','boolean','date','select','records'].includes(value))return false;
  field.type=value;
  if(value==='number')field.numeric={...fieldNumberContext(field)};else delete field.numeric;
  if(value!=='text')delete field.format;
  if(value!=='number')delete field.uncertainty;
  // A list of records has no unit or choices; only it names the record type it holds. Choices are
  // cleared where this copy holds them (lab book settings keep them apart, and drop them on save).
  if(value==='records'){field.unit='';if(Object.hasOwn(field,'choices'))field.choices=[];}else delete field.recordType;
 }else if(key==='private'){
  // Only true is stored: a field is publishable unless marked never to publish.
  if(typeof value!=='boolean')return false;
  if(value)field.private=true;else delete field.private;
 }else if(key==='uncertainty'){
  // An empty choice means no declared uncertainty; only number fields carry one.
  if(field.type!=='number'||value!==''&&!validFieldUncertainty(value))return false;
  if(value)field.uncertainty=value;else delete field.uncertainty;
 }else if(key==='format'){
  // An empty choice means free text; only text fields carry an exact format.
  if(field.type!=='text'||value!==''&&!validTextFieldFormat(value))return false;
  if(value)field.format=value;else delete field.format;
 }else if(key==='recordType'){
  // An empty choice lets the list hold records of any type.
  if(field.type!=='records'||value!==''&&!(typeof value==='string'&&/^[a-z][a-z0-9-]{0,79}$/.test(value)))return false;
  if(value)field.recordType=value;else delete field.recordType;
 }else if(['label','unit','required','choices'].includes(key))field[key]=value;
 else return false;
 return true;
}
