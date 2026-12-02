import './i18n/catalogues/recordEditors.js';
import {t} from './i18n/index.js';
import {RECORD_TYPES} from './record-types.js';

// Shared record definitions remain English: they seed authored content and
// participate in server-side revision identities. Translate only presentation.
const known=new Set(RECORD_TYPES.map(type=>type.id));
export const recordTypeLabel=(id,fallback=id)=>known.has(id)?t('recordEditors','type_'+id+'_label'):fallback;
export const recordTypeDescription=(id,fallback='')=>known.has(id)?t('recordEditors','type_'+id+'_description'):fallback;
export const recordTypePresentation=type=>({...type,label:recordTypeLabel(type.id,type.label),description:recordTypeDescription(type.id,type.description)});
// The section titles a new record of a built-in type starts with, in the author's
// language. They are written into the new record only; saved records keep their titles.
export const recordTypeSections=id=>{
 const type=RECORD_TYPES.find(item=>item.id===id);if(!type)return [];
 return type.sections.map((title,index)=>['concept','decision'].includes(id)?t('book',id+'Section'+(index+1)):t('recordTypes','section_'+id+'_'+(index+1)));
};
