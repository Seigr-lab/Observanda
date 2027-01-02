// A 3D surface figure holds one or more measured, calculated or fitted surfaces:
// a height for every pair of x and y values, in rows that follow y. Given values
// are never changed here. A place without a value is null (a hole) and stays one.
// The module runs unchanged in the browser and on the server.
import {modelMessages} from './model-messages.js';
import messages from './locales/en/surfaceFigure.json' with {type:'json'};
import {researchId} from './research-reference.js';
import {csvCell} from './csv-cell.js';
export const SURFACE_LIMITS=Object.freeze({surfaces:24,overlay:6,side:9,axisMinimum:2,axisMaximum:400,cells:160000,figureCells:1000000,points:2000,ticks:100,magnitude:1e100,title:300,label:300,description:5000,heightMinimum:.15,heightMaximum:2.2,opacityMinimum:.15,opacityMaximum:1});
export const SURFACE_ARRANGEMENTS=Object.freeze(['single','overlay','side']);
export const SURFACE_FORMS=Object.freeze(['sheet','tube']);
export const SURFACE_BASES=Object.freeze(['measured','calculated','fitted']);
const FIGURE=['id','title','description','note','view','surfaces'],VIEW=['arrangement','shown','selected','sameScale','height','opacity','measuredLines','camera'],CAMERA=['yaw','pitch','zoom'];
const SURFACE=['id','name','form','basis','x','y','z','color','between'],AXIS=['label','unit','measured','ticks'],HEIGHT=['label','unit','min','max','scale'],COLOR=['label','unit','min','max','cyclic'];
const exact=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const number=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=SURFACE_LIMITS.magnitude;
const within=(value,low,high)=>number(value)&&value>=low&&value<=high;
const line=(value,max=SURFACE_LIMITS.label)=>typeof value==='string'&&value.length<=max&&value.isWellFormed()&&!/[\u0000-\u001f]/u.test(value);
const paragraph=value=>typeof value==='string'&&value.length<=SURFACE_LIMITS.description&&value.isWellFormed()&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value);
const issue=(key,values={})=>({key,values});
const surfaceLabel=(surface,index)=>typeof surface?.name==='string'&&surface.name.trim()?surface.name:String(index+1);
// An issue is a message key with its values, so each reader shows it in its own language.
export const surfaceIssueText=(issue,{translate}={})=>modelMessages('surfaceFigure',messages,translate)(issue.key,issue.values);

export function createSurface({id=crypto.randomUUID(),name,index=0}={}){
 return {id,name:name??modelMessages('surfaceFigure',messages)('defaultSurface',{number:index+1}),form:'sheet',basis:'measured',
  x:{label:'',unit:'',values:[0,1],measured:null,ticks:null},y:{label:'',unit:'',values:[0,1],measured:null,ticks:null,period:null},
  z:{label:'',unit:'',min:null,max:null,scale:'linear'},color:null,between:'',heights:[[null,null],[null,null]],colors:null,points:[]};
}
export function createSurfaceFigure({id=crypto.randomUUID(),title=messages.defaultTitle,surfaces=[createSurface()]}={}){
 return {id,title,description:'',note:'',view:{arrangement:'single',shown:surfaces.slice(0,1).map(surface=>surface.id),selected:surfaces[0]?.id??null,sameScale:true,height:1,opacity:1,measuredLines:true,camera:{yaw:-.62,pitch:.5,zoom:1}},surfaces};
}

// The header is everything except the numbers of the grid: what readers need to
// name, list and arrange the surfaces before they ask for any values.
export function surfaceHeader(surface){
 const {x,y,z,color}=surface,axis=value=>({label:value.label,unit:value.unit,measured:value.measured,ticks:value.ticks});
 return structuredClone({id:surface.id,name:surface.name,form:surface.form,basis:surface.basis,x:axis(x),y:{...axis(y),period:y.period},
  z:{label:z.label,unit:z.unit,min:z.min,max:z.max,scale:z.scale},color:color===null?null:{label:color.label,unit:color.unit,min:color.min,max:color.max,cyclic:color.cyclic},between:surface.between});
}
export function surfaceFigureHeader(figure){
 const {view}=figure;
 return {id:figure.id,title:figure.title,description:figure.description,note:figure.note,view:{arrangement:view.arrangement,shown:structuredClone(view.shown),selected:view.selected,sameScale:view.sameScale,height:view.height,opacity:view.opacity,measuredLines:view.measuredLines,camera:{yaw:view.camera.yaw,pitch:view.camera.pitch,zoom:view.camera.zoom}},surfaces:figure.surfaces.map(surfaceHeader)};
}
function axisHeaderIssues(axis,name,surface){
 const {measured,ticks}=axis;
 if(!line(axis.label)||!line(axis.unit))return [issue('textInvalid')];
 if(measured!==null&&(!Array.isArray(measured)||measured.length>SURFACE_LIMITS.axisMaximum||measured.some((value,i)=>!Number.isInteger(value)||value<0||value>=SURFACE_LIMITS.axisMaximum||i>0&&value<=measured[i-1])))return [issue('measuredInvalid',{surface,axis:name})];
 if(ticks!==null&&(!Array.isArray(ticks)||ticks.length>SURFACE_LIMITS.ticks||ticks.some(tick=>!exact(tick,['at','text'])||!number(tick.at)||!line(tick.text))||new Set(ticks.map(tick=>tick.at)).size!==ticks.length))return [issue('ticksInvalid',{surface,axis:name,max:SURFACE_LIMITS.ticks})];
 return [];
}
function surfaceHeaderIssues(surface,index,{draft=false}={}){
 const name=surfaceLabel(surface,index);
 if(!exact(surface,SURFACE)||!exact(surface.x,AXIS)||!exact(surface.y,[...AXIS,'period'])||!exact(surface.z,HEIGHT)||surface.color!==null&&!exact(surface.color,COLOR))return [issue('structure')];
 const {x,y,z,color}=surface;
 if(!researchId(surface.id)||!SURFACE_FORMS.includes(surface.form)||!SURFACE_BASES.includes(surface.basis)||!['linear','log'].includes(z.scale)||color&&typeof color.cyclic!=='boolean')return [issue('surfaceInvalid',{surface:name})];
 if(!line(surface.name)||!paragraph(surface.between)||![z.label,z.unit,...(color?[color.label,color.unit]:[])].every(value=>line(value)))return [issue('textInvalid')];
 const issues=[];
 if(!draft&&!surface.name.trim())issues.push(issue('nameRequired',{number:index+1}));
 issues.push(...axisHeaderIssues(x,'x',name),...axisHeaderIssues(y,'y',name));
 if(y.period!==null&&!(number(y.period)&&y.period>0))issues.push(issue('periodInvalid',{surface:name}));
 const limits=value=>(value.min===null||number(value.min))&&(value.max===null||number(value.max))&&(value.min===null||value.max===null||value.min<value.max);
 if(!limits(z)||z.scale==='log'&&[z.min,z.max].some(value=>value!==null&&value<=0))issues.push(issue('heightRange',{surface:name}));
 if(color&&!limits(color))issues.push(issue('colorRange',{surface:name}));
 return issues;
}
export function surfaceHeaderFigureIssues(header,{draft=false}={}){
 if(!exact(header,FIGURE)||!exact(header.view,VIEW)||!exact(header.view.camera,CAMERA)||!Array.isArray(header.surfaces)||!researchId(header.id))return [issue('structure')];
 const {view,surfaces}=header,issues=[];
 if(!surfaces.length||surfaces.length>SURFACE_LIMITS.surfaces)return [issue('surfaceCount',{max:SURFACE_LIMITS.surfaces})];
 if(!line(header.title,SURFACE_LIMITS.title)||!paragraph(header.description)||!paragraph(header.note))issues.push(issue('textInvalid'));
 else if(!draft&&!header.title.trim())issues.push(issue('titleRequired'));
 surfaces.forEach((surface,index)=>issues.push(...surfaceHeaderIssues(surface,index,{draft})));
 if(issues.some(value=>value.key==='structure')||new Set([header.id,...surfaces.map(surface=>surface.id)]).size!==surfaces.length+1)return [issue('structure')];
 if(!SURFACE_ARRANGEMENTS.includes(view.arrangement)||!Array.isArray(view.shown)||!view.shown.includes(view.selected)||new Set(view.shown).size!==view.shown.length||view.shown.some(id=>!surfaces.some(surface=>surface.id===id))||typeof view.sameScale!=='boolean'||typeof view.measuredLines!=='boolean'||!within(view.height,SURFACE_LIMITS.heightMinimum,SURFACE_LIMITS.heightMaximum)||!within(view.opacity,SURFACE_LIMITS.opacityMinimum,SURFACE_LIMITS.opacityMaximum)||!number(view.camera.yaw)||!number(view.camera.pitch)||!number(view.camera.zoom)||view.camera.zoom<=0)issues.push(issue('viewInvalid'));
 else for(const [arrangement,key] of [['overlay','overlayLimit'],['side','sideLimit']])if(view.arrangement===arrangement&&view.shown.length>SURFACE_LIMITS[arrangement])issues.push(issue(key,{max:SURFACE_LIMITS[arrangement]}));
 return issues;
}
export const validSurfaceHeader=(header,options)=>surfaceHeaderFigureIssues(header,options).length===0;

function gridIssues(rows,columns,height,name,{positive=false}={}){
 if(!Array.isArray(rows)||rows.length!==height||rows.some(row=>!Array.isArray(row)||row.length!==columns))return [issue('gridShape',{surface:name,rows:height,columns})];
 for(let y=0;y<height;y++)for(let x=0;x<columns;x++){const value=rows[y][x];if(value===null)continue;if(!number(value))return [issue('numberInvalid',{surface:name,row:y+1,column:x+1})];if(positive&&value<=0)return [issue('logPositive',{surface:name})];}
 return [];
}
// The values of one surface whose header is already known to be valid: its axes,
// its grid, its colours and its readings.
export function surfaceValueIssues(surface,index=0,{draft=false}={}){
 const name=surfaceLabel(surface,index),{x,y,z}=surface,positive=!draft&&z.scale==='log';
 for(const [axis,{values,measured}] of [['x',x],['y',y]]){
  if(!Array.isArray(values)||values.length<SURFACE_LIMITS.axisMinimum||values.length>SURFACE_LIMITS.axisMaximum)return [issue('axisLength',{surface:name,axis,min:SURFACE_LIMITS.axisMinimum,max:SURFACE_LIMITS.axisMaximum})];
  for(let i=0;i<values.length;i++)if(!number(values[i])||i>0&&values[i]<=values[i-1])return [issue('axisRising',{surface:name,axis})];
  if(measured?.some(value=>value>=values.length))return [issue('measuredInvalid',{surface:name,axis})];
 }
 if(surface.form==='tube'&&y.period!==null&&y.values.at(-1)-y.values[0]>y.period*(1+1e-6))return [issue('periodShort',{surface:name})];
 const grid=gridIssues(surface.heights,x.values.length,y.values.length,name,{positive});if(grid.length)return grid;
 if(!draft&&surface.heights.every(row=>row.every(value=>value===null)))return [issue('heightsEmpty',{surface:name})];
 if((surface.color===null)!==(surface.colors===null))return [issue('colorValues',{surface:name})];
 if(surface.colors!==null){const colors=gridIssues(surface.colors,x.values.length,y.values.length,name);if(colors.length)return colors[0].key==='gridShape'?[issue('colorValues',{surface:name})]:colors;}
 if(!Array.isArray(surface.points)||surface.points.length>SURFACE_LIMITS.points||surface.points.some(point=>!exact(point,['x','y','z','text'])||![point.x,point.y,point.z].every(number)||!line(point.text)))return [issue('pointsInvalid',{surface:name,max:SURFACE_LIMITS.points})];
 return positive&&surface.points.some(point=>point.z<=0)?[issue('logPositive',{surface:name})]:[];
}
// A draft may leave out texts and heights; everything that is given must be usable.
export function surfaceFigureIssues(figure,{draft=false}={}){
 if(!exact(figure,FIGURE)||!exact(figure.view,VIEW)||!exact(figure.view.camera,CAMERA)||!Array.isArray(figure.surfaces))return [issue('structure')];
 if(!figure.surfaces.length||figure.surfaces.length>SURFACE_LIMITS.surfaces)return [issue('surfaceCount',{max:SURFACE_LIMITS.surfaces})];
 const axis=[...AXIS,'values'];
 if(figure.surfaces.some(surface=>!exact(surface,[...SURFACE,'heights','colors','points'])||!exact(surface.x,axis)||!exact(surface.y,[...axis,'period'])||!exact(surface.z,HEIGHT)||surface.color!==null&&!exact(surface.color,COLOR)))return [issue('structure')];
 // Each part has exactly its known keys here, so the header holds everything but the values.
 const issues=surfaceHeaderFigureIssues(surfaceFigureHeader(figure),{draft});if(issues.length)return issues;
 let cells=0;
 for(const [index,surface] of figure.surfaces.entries()){issues.push(...surfaceValueIssues(surface,index,{draft}));cells+=(surface.x.values?.length??0)*(surface.y.values?.length??0);}
 if(!issues.length&&cells>SURFACE_LIMITS.figureCells)issues.push(issue('figureCells',{max:SURFACE_LIMITS.figureCells}));
 return issues;
}

// Values travel and are stored as base64 text of little-endian 64-bit numbers, row
// by row. A hole is the one canonical "not a number", so equal grids have equal text.
const HOLE=0x7ff80000,ENCODE_BYTES=0x6000;
export function packSurfaceValues(rows){
 const columns=rows[0]?.length??0,bytes=new Uint8Array(rows.length*columns*8),view=new DataView(bytes.buffer);let at=0;
 for(const row of rows){
  if(row.length!==columns)throw new RangeError('Uneven surface rows');
  for(let i=0;i<columns;i++,at+=8){const value=row[i];if(value===null)view.setUint32(at+4,HOLE,true);else if(number(value))view.setFloat64(at,value,true);else throw new TypeError('Invalid surface value');}
 }
 let text='';for(let from=0;from<bytes.length;from+=ENCODE_BYTES)text+=btoa(String.fromCharCode(...bytes.subarray(from,from+ENCODE_BYTES)));return text;
}
export function unpackSurfaceValues(text,rows,columns){
 if(!Number.isInteger(rows)||!Number.isInteger(columns)||rows<1||columns<1||rows*columns>SURFACE_LIMITS.cells)throw new RangeError('Invalid surface size');
 const length=rows*columns*8;
 if(typeof text!=='string'||text.length!==Math.ceil(length/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(text))throw new TypeError('Invalid packed surface values');
 const binary=atob(text);if(binary.length!==length||length%3&&btoa(binary.slice(length-length%3))!==text.slice(-4))throw new TypeError('Invalid packed surface values');
 const bytes=new Uint8Array(length),view=new DataView(bytes.buffer),result=[];for(let i=0;i<length;i++)bytes[i]=binary.charCodeAt(i);
 for(let y=0,at=0;y<rows;y++){
  const row=new Array(columns);
  for(let x=0;x<columns;x++,at+=8){const value=view.getFloat64(at,true);if(Number.isNaN(value)){if(view.getUint32(at,true)!==0||view.getUint32(at+4,true)!==HOLE)throw new TypeError('Invalid packed surface hole');row[x]=null;}else if(number(value))row[x]=value;else throw new TypeError('Invalid packed surface value');}
  result.push(row);
 }
 return result;
}
const PACKED=['id','x','y','columns','rows','heights','colors','points'];
const axisLength=value=>Number.isInteger(value)&&value>=SURFACE_LIMITS.axisMinimum&&value<=SURFACE_LIMITS.axisMaximum;
export function packSurface(surface){
 return {id:surface.id,x:packSurfaceValues([surface.x.values]),y:packSurfaceValues([surface.y.values]),columns:surface.x.values.length,rows:surface.y.values.length,heights:packSurfaceValues(surface.heights),colors:surface.colors===null?null:packSurfaceValues(surface.colors),points:surface.points.map(({x,y,z,text})=>({x,y,z,text}))};
}
export const validPackedSurface=value=>exact(value,PACKED)&&researchId(value.id)&&axisLength(value.columns)&&axisLength(value.rows)&&[value.x,value.y,value.heights].every(text=>typeof text==='string')&&(value.colors===null||typeof value.colors==='string')&&Array.isArray(value.points);
// Join one surface's header with its packed values into the complete surface.
export function unpackSurface(header,packed){
 if(!validPackedSurface(packed)||packed.id!==header.id)throw new TypeError('Invalid packed surface');
 const {columns,rows}=packed,{id,name,form,basis,x,y,...settings}=header,axis=({label,unit,...rest},text,length)=>({label,unit,values:unpackSurfaceValues(text,1,length)[0],...rest});
 return structuredClone({id,name,form,basis,x:axis(x,packed.x,columns),y:axis(y,packed.y,rows),...settings,heights:unpackSurfaceValues(packed.heights,rows,columns),colors:packed.colors===null?null:unpackSurfaceValues(packed.colors,rows,columns),points:packed.points});
}
// What a reader may know of a surface's values before loading them.
export function surfaceSummary(surface){
 let holes=0,colorExtent=null;const extent={min:null,max:null,positiveMin:null};
 for(const row of surface.heights)for(const value of row){if(value===null){holes++;continue;}if(extent.min===null||value<extent.min)extent.min=value;if(extent.max===null||value>extent.max)extent.max=value;if(value>0&&(extent.positiveMin===null||value<extent.positiveMin))extent.positiveMin=value;}
 for(const row of surface.colors??[])for(const value of row)if(value!==null){colorExtent??={min:value,max:value};if(value<colorExtent.min)colorExtent.min=value;if(value>colorExtent.max)colorExtent.max=value;}
 return {id:surface.id,columns:surface.x.values.length,rows:surface.y.values.length,holes,extent,colorExtent};
}
// One row for each place of each grid, then one for each separate reading. A height
// counts as measured only on the measured lines of a measured surface.
export function* surfaceCSV(figure,{header=true}={}){
 if(header)yield 'surface,x,y,height,colour,measured\r\n';
 for(const surface of figure.surfaces){
  const name=csvCell(surface.name),lines=axis=>axis.measured===null?null:new Set(axis.measured),columns=lines(surface.x),rows=lines(surface.y),measured=surface.basis==='measured';
  for(const [y,row] of surface.heights.entries()){
   let text='';const given=measured&&(rows===null||rows.has(y));
   for(const [x,value] of row.entries())text+=name+','+surface.x.values[x]+','+surface.y.values[y]+','+(value??'')+','+(surface.colors?.[y][x]??'')+','+(given&&value!==null&&(columns===null||columns.has(x)))+'\r\n';
   yield text;
  }
  for(const point of surface.points)yield name+','+point.x+','+point.y+','+point.z+',,true\r\n';
 }
}
