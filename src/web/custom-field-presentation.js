import {t} from './i18n/index.js';
import {fieldNumberContext,fieldNumberUsesRadix} from './custom-field-numbers.js';
import {profileText} from './laboratory/profile-text.js';
export const customFieldText=(key,args)=>t('customFields',key,args);
export function fieldNumberLabel(field){
 const {representation,radix}=fieldNumberContext(field);
 return customFieldText(fieldNumberUsesRadix(representation)?'context.'+representation:'numbers.'+representation,{radix});
}
// Labels, units and choices copied from a lab book profile display in the
// interface language; stored values and authored text stay as they are.
export const customFieldLabel=field=>profileText(field.label)+(field.unit?' ('+profileText(field.unit)+')':'')+(field.type==='number'&&field.numeric?' · '+fieldNumberLabel(field):'')+(field.type==='number'&&field.uncertainty?' · '+customFieldText('uncertainties.'+field.uncertainty):'')+(field.type==='text'&&field.format?' · '+customFieldText('formats.'+field.format):'')+(field.private?' · '+customFieldText('privateMark'):'');
// A field's name for readers of a published page: a link or an identifier reads for itself, so its
// format is not named; a hash keeps its algorithm and a number how it is written.
export const publishedFieldLabel=field=>customFieldLabel({...field,private:false,...(['uri','identifier'].includes(field.format)?{format:undefined}:{})});
// A list of records reads as its count where its records' titles are not shown.
const listText=value=>value.length===1?t('recordValues','listCountOne'):t('recordValues','listCount',{count:value.length});
export const customFieldValueText=(field,value)=>field?.type==='select'?profileText(value):field?.type==='records'?(Array.isArray(value)&&value.length?listText(value):undefined):value;
export {profileText as templateText};
