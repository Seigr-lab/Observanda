// Read a surface from a table or from a 3D figure's own JSON. A table has one of two
// shapes: one row for each place (x, y, height and perhaps a colour value), or a grid
// whose first row holds the x values and whose first column holds the y values.
// What is given is never averaged, rounded, dropped or filled in: what cannot be used
// stops the import and names its place; what is missing becomes an open place and is
// counted. Axis values are put in rising order, and the answer says when that was needed.
import {SURFACE_LIMITS,createSurface,surfaceFigureIssues} from './surface-figure-model.js';
import {readDelimitedTable,tableNumberText} from './tabular-data.js';
export const SURFACE_TABLE_SHAPES=Object.freeze(['long','matrix']);
export const SURFACE_IMPORT_PROBLEMS=8;
// `problems` are message keys of the surfaceEditor catalogue with their values.
export class SurfaceImportError extends Error{
 constructor(problems){super('Surface import refused: '+problems.map(problem=>problem.key).join(', '));this.name='SurfaceImportError';this.problems=problems;}
}
const stop=(key,values={})=>{throw new SurfaceImportError([{key,values}]);};
const clip=value=>{const text=String(value);return text.length>40?text.slice(0,40)+'\u2026':text;};
// The table as it was written: every row with its line in the source, headings included.
export function surfaceTable(source,{delimiter='auto',translate}={}){
 const {rows}=readDelimitedTable(source,{delimiter,header:false,translate});return {rows:rows.map(({line,cells})=>({line,cells}))};
}
// Digits a number has once leading and trailing zeros are left out, and whether a
// stored number holds them all.
function exactlyKept(text,value){
 const digits=source=>source.replace(/e.*$/i,'').replace(/[+\-.]/g,'').replace(/^0+/,''),given=digits(text).replace(/0+$/,'');
 if(given.length<=15)return true;if(given.length>100)return false;
 return digits(value.toPrecision(given.length)).replace(/0+$/,'')===given;
}
function number(cell,decimal){
 const text=tableNumberText(cell,decimal);if(text===null)return null;if(text===undefined)return NaN;
 const value=Number(text);return Number.isFinite(value)&&Math.abs(value)<=SURFACE_LIMITS.magnitude?{value,exact:exactlyKept(text,value)}:NaN;
}
const numeric=(cell,decimal)=>{const value=number(cell,decimal);return value!==null&&!Number.isNaN(value);};
// A first opinion of the shape, which the person confirms or changes.
export function surfaceTableShape(table,{decimal='.'}={}){
 const [first]=table.rows,rest=first.cells.slice(1),grid=rest.length>1&&rest.every(cell=>numeric(cell,decimal));
 return grid&&(!numeric(first.cells[0],decimal)||first.cells.length>4)?'matrix':'long';
}
export const surfaceTableHasHeadings=(table,{decimal='.'}={})=>!table.rows[0].cells.some(cell=>numeric(cell,decimal));
const NAMES={x:/^x\b/i,y:/^y\b/i,height:/^(?:z|height|value)\b/i,color:/^colou?r\b/i};
// Which columns hold x, y, height and colour: by their headings, otherwise in order.
export function surfaceTableColumns(table,{headings=surfaceTableHasHeadings(table)}={}){
 const width=table.rows[0].cells.length,found={x:null,y:null,height:null,color:null},free=()=>{for(let i=0;i<width;i++)if(!Object.values(found).includes(i))return i;return null;};
 if(headings)for(const [role,pattern] of Object.entries(NAMES)){const at=table.rows[0].cells.findIndex((cell,i)=>pattern.test(cell.trim())&&!Object.values(found).includes(i));if(at>=0)found[role]=at;}
 for(const role of ['x','y','height'])found[role]??=free();
 if(!headings&&width===4)found.color=free();return found;
}
const heading=text=>{const match=/^(.*\S)\s*[([]([^()[\]]{1,40})[)\]]$/u.exec(text.trim()),label=match?match[1]:text.trim(),unit=match?match[2].trim():'',usable=value=>value.slice(0,SURFACE_LIMITS.label).replace(/[\u0000-\u001f]/gu,' ');return {label:usable(label),unit:usable(unit)};};
const plain={label:'',unit:''};
function axis(values,name){
 if(values.length<SURFACE_LIMITS.axisMinimum||values.length>SURFACE_LIMITS.axisMaximum)stop('importAxisSize',{axis:name,count:values.length,min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum});
 const sorted=values.every((value,i)=>i===0||value>values[i-1]);return {values:sorted?values:[...values].sort((a,b)=>a-b),sorted:!sorted};
}
const grid=(rows,columns)=>Array.from({length:rows},()=>new Array(columns).fill(null));
const holes=rows=>rows.reduce((sum,row)=>sum+row.reduce((count,value)=>count+(value===null),0),0);
function result({x,y,z,heights,colors,color,inexact}){
 const empty=holes(heights);if(empty===heights.length*heights[0].length)stop('importNoHeights');
 return {surface:{x:{...x.heading,values:x.values},y:{...y.heading,values:y.values},z,heights,colors,color:colors===null?null:{...color,min:null,max:null,cyclic:false}},
  report:{columns:x.values.length,rows:y.values.length,holes:empty,colorHoles:colors===null?0:holes(colors),sortedX:x.sorted,sortedY:y.sorted,inexact}};
}
function collector(){
 const problems=[];return {add(key,values){problems.push({key,values});if(problems.length>=SURFACE_IMPORT_PROBLEMS)throw new SurfaceImportError(problems);},check(){if(problems.length)throw new SurfaceImportError(problems);}};
}
function readLong(table,{decimal,headings,columns}){
 const chosen=[columns.x,columns.y,columns.height,...(columns.color===null||columns.color===undefined?[]:[columns.color])],width=table.rows[0].cells.length;
 if(chosen.some(at=>!Number.isInteger(at)||at<0||at>=width)||new Set(chosen).size!==chosen.length)stop('importColumns');
 const rows=headings?table.rows.slice(1):table.rows,found=collector(),seen=new Map(),places=[],xs=new Set(),ys=new Set();let inexact=0;
 if(!rows.length)stop('importNoRows');
 for(const {line,cells} of rows){
  const read=at=>{const value=number(cells[at],decimal);if(Number.isNaN(value)){found.add('importNumber',{line,column:at+1,value:clip(cells[at])});return undefined;}if(value!==null&&!value.exact)inexact++;return value===null?null:value.value;};
  const x=read(columns.x),y=read(columns.y),z=read(columns.height),color=chosen.length===4?read(columns.color):null;
  if(x===null)found.add('importPlaceMissing',{line,axis:'x'});if(y===null)found.add('importPlaceMissing',{line,axis:'y'});
  if([x,y].some(value=>value===null||value===undefined))continue;
  // Minus zero and zero are the same place.
  const at=(x+0)+' '+(y+0),before=seen.get(at);if(before!==undefined){found.add('importDuplicate',{x,y,line,before});continue;}
  seen.set(at,line);xs.add(x+0);ys.add(y+0);places.push([x+0,y+0,z??null,color??null]);
  if(xs.size>SURFACE_LIMITS.axisMaximum)stop('importAxisLimit',{axis:'x',line,max:SURFACE_LIMITS.axisMaximum});if(ys.size>SURFACE_LIMITS.axisMaximum)stop('importAxisLimit',{axis:'y',line,max:SURFACE_LIMITS.axisMaximum});
 }
 found.check();
 const label=at=>headings&&at!==undefined&&at!==null?heading(table.rows[0].cells[at]):plain,x=axis([...xs],'x'),y=axis([...ys],'y'),xAt=new Map(x.values.map((value,i)=>[value,i])),yAt=new Map(y.values.map((value,i)=>[value,i]));
 const heights=grid(y.values.length,x.values.length),colors=chosen.length===4?grid(y.values.length,x.values.length):null;
 for(const [px,py,z,color] of places){heights[yAt.get(py)][xAt.get(px)]=z;if(colors)colors[yAt.get(py)][xAt.get(px)]=color;}
 return result({x:{...x,heading:label(columns.x)},y:{...y,heading:label(columns.y)},z:label(columns.height),heights,colors,color:label(columns.color),inexact});
}
function readMatrix(table,{decimal}){
 const [first,...rows]=table.rows,found=collector();let inexact=0;if(!rows.length)stop('importNoRows');
 if(first.cells.length-1>SURFACE_LIMITS.axisMaximum)stop('importAxisSize',{axis:'x',count:first.cells.length-1,min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum});
 if(rows.length>SURFACE_LIMITS.axisMaximum)stop('importAxisSize',{axis:'y',count:rows.length,min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum});
 const read=(cell,line,column)=>{const value=number(cell,decimal);if(Number.isNaN(value)){found.add('importNumber',{line,column,value:clip(cell)});return undefined;}if(value!==null&&!value.exact)inexact++;return value===null?null:value.value+0;};
 const places=(cells,name)=>{const values=[],seen=new Map();for(const {cell,line,column} of cells){const value=read(cell,line,column);if(value===null)found.add('importHeadingMissing',{axis:name,line,column});else if(value!==undefined&&seen.has(value))found.add('importRepeated',{axis:name,value,line,column});else if(value!==undefined)seen.set(value,true);values.push(value);}return values;};
 const xs=places(first.cells.slice(1).map((cell,i)=>({cell,line:first.line,column:i+2})),'x'),ys=places(rows.map(({line,cells})=>({cell:cells[0],line,column:1})),'y');
 const given=rows.map(({line,cells})=>cells.slice(1).map((cell,i)=>read(cell,line,i+2)));found.check();
 const x=axis(xs,'x'),y=axis(ys,'y'),xFrom=x.values.map(value=>xs.indexOf(value)),yFrom=y.values.map(value=>ys.indexOf(value));
 return result({x:{...x,heading:plain},y:{...y,heading:plain},z:plain,heights:yFrom.map(row=>xFrom.map(column=>given[row][column])),colors:null,color:null,inexact});
}
// One surface's values, and what the person should know about them.
export function readSurfaceTable(table,{shape,decimal='.',headings=surfaceTableHasHeadings(table,{decimal}),columns=surfaceTableColumns(table,{headings})}={}){
 if(!SURFACE_TABLE_SHAPES.includes(shape))throw new TypeError('Unknown table shape');
 return shape==='matrix'?readMatrix(table,{decimal}):readLong(table,{decimal,headings,columns});
}
export function importedSurface({x,y,z,heights,colors,color},{id=crypto.randomUUID(),name='',basis='measured'}={}){
 const base=createSurface({id,name});return {...base,basis,x:{...base.x,...x},y:{...base.y,...y},z:{...base.z,...z},color,heights,colors};
}
// The JSON a 3D figure is downloaded as holds complete surfaces. They get new
// identities here, because the same surface may be brought in more than once.
export const looksLikeSurfaceJSON=source=>/^\uFEFF?\s*\{/.test(source);
export function readSurfaceJSON(source){
 let figure;try{figure=JSON.parse(source.replace(/^\uFEFF/,''));}catch{stop('importJSON');}
 const issues=surfaceFigureIssues(figure);if(issues.some(issue=>issue.key==='structure'))stop('importJSON');
 if(issues.length)throw new SurfaceImportError(issues.slice(0,SURFACE_IMPORT_PROBLEMS).map(issue=>({key:null,issue})));
 return {title:figure.title,surfaces:figure.surfaces};
}
export const withNewIdentity=surface=>({...surface,id:crypto.randomUUID()});
