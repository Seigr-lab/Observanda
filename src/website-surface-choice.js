// An author's choice, on one placed record copy, of the 3D figures visitors may open in
// 3D: figure ids on the copy's own element, separated by spaces. Without it every figure
// shows its picture only. What this version does not know is kept and changes nothing.
import {attr} from './website-migration-views.js';

export const surfaceChoiceKey='data-observanda-3d';
const tokens=value=>String(value??'').split(/\s+/).filter(Boolean);
// Those of the known figures that are turned on, in the figures' own order.
export function surfaceChoice(node,known){
 const on=new Set(tokens(attr(node,surfaceChoiceKey)));return known.filter(id=>on.has(id));
}
// The value to save after an author chose among the known figures; '' when nothing is on.
export function changedSurfaceChoice(node,known,chosen){
 const all=new Set(known);return [...new Set([...tokens(attr(node,surfaceChoiceKey)).filter(token=>!all.has(token)),...known.filter(id=>chosen.includes(id))])].join(' ');
}
// The 3D figures of a source copy, with the values of those small enough for a page.
export async function sourceSurfaces(store,source,{signal}={}){
 if(!source?.visible||!source.surfaceValues)return [];
 const value=JSON.parse(await store.readText(source.surfaceValues,{signal}));
 return value?.version===1&&Array.isArray(value.figures)?value.figures.filter(row=>typeof row?.id==='string'&&typeof row.title==='string'):[];
}
