// Words and numbers of 3D surface figures. Every sentence comes from the
// surfaceViewer messages through translate(key,args); numbers follow the reader's language.
import {typographicExponent,numberSymbols} from './figure-number-notation.js';
import {finite} from './surface-interpolation.js';
import {axisTicks,heightTicks,colorTicks,isMeasured,shownSurfaces} from './surface-geometry.js';

export function surfaceNumber(value,language='en',digits=5){
 if(value===0)return '0';
 const locale=numberSymbols(language).locale,size=Math.abs(value);
 if(size>=1e6||size<1e-4)return typographicExponent(value.toExponential(digits-1).replace(/\.?0+e/,'e'),locale);
 // Whole digits are never rounded away: 12345.6 reads 12346, not 12300.
 const places=Math.max(digits,size>=1?Math.floor(Math.log10(size))+1:digits);
 return Number(value.toPrecision(places)).toLocaleString(locale,{maximumSignificantDigits:places,useGrouping:size>=1e4});
}
const attached=unit=>unit==='%'||unit==='°';
export const withUnit=(value,unit,language,translate)=>!finite(value)?translate('noValue'):surfaceNumber(value,language)+(unit?(attached(unit)?'':'\u00a0')+unit:'');
export const quantity=part=>part.unit?part.label+' ('+part.unit+')':part.label;
// Labels of neighbouring ticks gain digits until they can be told apart.
function numberLabels(values,language){
 let labels=[];
 for(let digits=5;digits<=17;digits++){labels=values.map(v=>surfaceNumber(v,language,digits));if(new Set(labels).size===new Set(values).size)break;}
 return labels;
}
const labelled=(ticks,value,language)=>{const labels=numberLabels(ticks.map(value),language);return ticks.map((t,i)=>({...t,text:t.text??labels[i]}));};
export const axisLabels=(axis,a,b,count,language)=>labelled(axisTicks(axis,a,b,count),t=>t.at,language);
export const heightLabels=(P,count,language)=>labelled(heightTicks(P,count),t=>t.value,language);
export const colorLabels=(P,count,language)=>labelled(colorTicks(P,count).map(at=>({at,text:null})),t=>t.at,language);

// The name of one axis. Where its numbers hold for one surface only, it says which.
export function axisName(layer,axis,translate){
 const P=layer.prepared;let name=quantity(layer.surface[axis]);
 if(axis==='z'&&P.log)name=translate('logScale',{name});
 if(P.tube&&axis==='y')name=translate('around',{name});
 return name;
}
// An axis without a name is called by its letter there, as in the editor.
export const ownAxisName=(layer,axis,translate)=>layer.prepared.own[axis]?translate('onlyFor',{name:axisName(layer,axis,translate).trim()||axis,number:layer.number}):axisName(layer,axis,translate);
export function colorName(layer,translate){
 const P=layer.prepared,{surface}=layer;
 return P.ownColor?quantity(surface.color??{label:translate('paintedValue')}):P.log?translate('logScale',{name:quantity(surface.z)}):quantity(surface.z);
}
export function linesNote(layer,lines,translate){
 const kind=layer.surface.basis;
 if(!lines.u.length&&!lines.v.length)return kind==='fitted'?translate('fittedNote'):'';
 return translate((lines.thinned?'someLines_':'lines_')+kind);
}
const hasHoles=surface=>surface.heights.some(row=>row.some(v=>!finite(v)));
const joined=(axes,translate,language)=>new Intl.ListFormat(language,{type:'conjunction'}).format(axes.map(axis=>translate('axis_'+axis)));
// Short sentences that tell a reader how to read the picture.
// lines[i] are the measured lines of layers[i]; lead is the layer whose numbers are on the axes.
export function surfaceNotes(layers,{arrangement,lead=layers[0],lines,showLines=true,translate,language='en'}){
 const notes=[],P=lead.prepared,several=layers.length>1,between=[...new Set(layers.map(l=>l.surface.between?.trim()).filter(Boolean))];
 if(arrangement==='overlay'&&several){
  notes.push(translate('overlayColors'));
  const own=['x','y','z'].filter(axis=>P.own[axis]);
  notes.push(own.length?translate('overlayOwn',{number:lead.number,axes:joined(own,translate,language)}):translate('overlayShared'));
  const mixed=['x','y','z'].filter(axis=>!P.own[axis]&&layers.some(l=>l.surface[axis].label!==layers[0].surface[axis].label));
  if(mixed.length)notes.push(translate('overlayMixed',{axes:joined(mixed,translate,language)}));
  if(layers.some(l=>l.opened))notes.push(translate('openedTube'));
 }else if(several){
  const own=['x','y','z'].filter(axis=>P.own[axis]);
  notes.push(own.length===3?translate('sideOwn'):own.length?translate('sideSome',{axes:joined(own,translate,language)}):translate('sideShared'));
 }else notes.push(P.ownColor?translate(P.tube?'radiusShows':'heightShows',{name:quantity(lead.surface.z)}):translate(P.tube?'radiusAndColor':'heightAndColor'));
 if(showLines)for(const note of new Set(layers.map((l,i)=>linesNote(l,lines[i],translate))))if(note)notes.push(note);
 if(layers.some(l=>l.surface.points?.length))notes.push(translate('spheres'));
 if(layers.some(l=>hasHoles(l.surface)))notes.push(translate('openings'));
 return [...notes,...between];
}
// How a value under the pointer came to be. origin is 'given', 'listed' (in the data
// but filled in there), 'line' (on a line through given values) or 'between'.
export const originText=(layer,origin,translate)=>translate(origin==='given'?'originGiven_'+layer.surface.basis:origin==='line'?'originLine_'+layer.surface.basis:origin==='listed'?'originListed':'originBetween');
export const givenAt=(surface,i,j)=>isMeasured(surface.x,i)&&isMeasured(surface.y,j);
// The figure in one paragraph for readers who cannot see it: the author's own
// description first, then what each surface is and the range it covers.
export function surfaceDescription(figure,{translate,language='en',shown=shownSurfaces(figure)}){
 const parts=figure.description?.trim()?[figure.description.trim()]:[];
 parts.push(translate('surfaceCount',{count:shown.length}));
 for(const i of shown){
  const s=figure.surfaces[i];let low=Infinity,high=-Infinity;
  for(const row of s.heights??[])for(const v of row)if(finite(v)){low=Math.min(low,v);high=Math.max(high,v);}
  parts.push(translate('surfaceSummary',{number:i+1,name:s.name,x:quantity(s.x),y:quantity(s.y),z:quantity(s.z),
   low:low===Infinity?translate('noValue'):withUnit(low,s.z.unit,language,translate),high:high===-Infinity?translate('noValue'):withUnit(high,s.z.unit,language,translate)}));
 }
 return parts.join(' ');
}
