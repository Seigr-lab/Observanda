// 3D surface figures for programs: a table of heights in, a complete figure saved.
// Each call runs the commands the app's own figure editor runs, on a draft that is
// removed again whatever happens, so a record never holds half a figure.
import {randomUUID} from 'node:crypto';
import {AppError} from './errors.js';
import {surfaceOperation} from './surface-figure-authoring.js';
import {SURFACE_DOCUMENT} from './web/retained-figure-model.js';
import {SURFACE_ARRANGEMENTS,SURFACE_BASES,SURFACE_FORMS,SURFACE_LIMITS,createSurface,packSurface,surfaceHeader,surfaceHeaderFigureIssues,surfaceIssueText,surfaceValueIssues,unpackSurface} from './web/surface-figure-model.js';

const number={type:'number',minimum:-SURFACE_LIMITS.magnitude,maximum:SURFACE_LIMITS.magnitude},numberOrNull={...number,type:['number','null']};
const label={type:'string',maxLength:SURFACE_LIMITS.label},paragraph={type:'string',maxLength:SURFACE_LIMITS.description};
const grid=description=>({type:'array',maxItems:SURFACE_LIMITS.axisMaximum,items:{type:'array',maxItems:SURFACE_LIMITS.axisMaximum,items:numberOrNull},description});
const axis=(more={})=>({type:'object',additionalProperties:false,required:['label','values'],properties:{
 label:{...label,description:'What the axis shows, for example Frequency.'},unit:{...label,description:'Its unit, for example Hz.'},
 values:{type:'array',maxItems:SURFACE_LIMITS.axisMaximum,items:number,description:'The places on this axis in rising order, '+SURFACE_LIMITS.axisMinimum+' to '+SURFACE_LIMITS.axisMaximum+' of them.'},
 measured:{type:['array','null'],maxItems:SURFACE_LIMITS.axisMaximum,items:number,description:'The axis values that were really measured (or calculated), when the others were filled in between them. null or omitted: all of them.'},
 ticks:{type:['array','null'],maxItems:SURFACE_LIMITS.ticks,items:{type:'object',additionalProperties:false,required:['at','text'],properties:{at:number,text:label}},description:'Marks with their own text, instead of numbers.'},...more}});
const range={min:{...numberOrNull,description:'Lowest value of the scale; null follows the values.'},max:{...numberOrNull,description:'Highest value of the scale; null follows the values.'}};
const surface=id=>({type:'object',additionalProperties:false,required:['name','basis','x','y','z','heights'],properties:{
 id:{...id,description:'Names a surface of the figure to replace it whole. With another id, or none, the surface is added.'},
 name:{...label,minLength:1},basis:{type:'string',enum:[...SURFACE_BASES],description:'Where the values come from. A simulation is calculated; readers are told which it is.'},
 form:{type:'string',enum:[...SURFACE_FORMS],description:'sheet (the default), or tube: y goes round, for values that come back to where they began.'},
 x:axis(),y:axis({period:{...numberOrNull,description:'For a tube: how far y runs before it begins again.'}}),
 z:{type:'object',additionalProperties:false,required:['label'],properties:{label:{...label,description:'What the height shows.'},unit:label,scale:{type:'string',enum:['linear','log']},...range}},
 heights:grid('One row for each y value, each with one height for every x value: heights[row][column] stands at y.values[row] and x.values[column]. null is a place without a value; it stays open and is never filled in. Values are kept exactly as given.'),
 color:{type:['object','null'],additionalProperties:false,required:['label','values'],description:'A second quantity shown as colour. Without it, colour shows the height.',
  properties:{label,unit:label,cyclic:{type:'boolean',description:'true when the values go round, like an angle.'},...range,values:grid('A second value for every place, shown as colour; the same shape as heights.')}},
 points:{type:'array',maxItems:SURFACE_LIMITS.points,items:{type:'object',additionalProperties:false,required:['x','y','z'],properties:{x:number,y:number,z:number,text:label}},description:'Single readings shown as points.'},
 between:{...paragraph,description:'How the places between the measured ones were filled in, in words.'}}});
const view=id=>({type:'object',additionalProperties:false,description:'How readers first see the figure; what is left out keeps its value.',properties:{
 arrangement:{type:'string',enum:[...SURFACE_ARRANGEMENTS],description:'single: one surface; overlay: up to '+SURFACE_LIMITS.overlay+' in one space; side: up to '+SURFACE_LIMITS.side+' beside each other.'},
 shown:{type:'array',maxItems:SURFACE_LIMITS.surfaces,items:id,description:'The surfaces shown first. Omitted with an arrangement: as many as it holds, in order.'},selected:id,
 sameScale:{type:'boolean'},measuredLines:{type:'boolean'},height:{type:'number',minimum:SURFACE_LIMITS.heightMinimum,maximum:SURFACE_LIMITS.heightMaximum},opacity:{type:'number',minimum:SURFACE_LIMITS.opacityMinimum,maximum:SURFACE_LIMITS.opacityMaximum},
 camera:{type:'object',additionalProperties:false,required:['yaw','pitch','zoom'],properties:{yaw:{type:'number'},pitch:{type:'number'},zoom:{type:'number'}}}}});
const summary=id=>({type:'array',items:{type:'object',properties:{id,name:{type:'string'},columns:{type:'integer'},rows:{type:'integer'}}}});

// Each figure of a record as records/get lists it.
export const agentFigureOutput=id=>({type:'array',description:'The record\'s figures. kind is plot, panels or surface; a 3D surface figure lists its surfaces, which records/surfaces adds and replaces and records/surfaces/get reads.',
 items:{type:'object',properties:{figureId:id,title:{type:'string'},kind:{type:'string',enum:['plot','panels','surface']},surfaces:summary(id)}}});
export const agentSurfaceOperations=({id,book})=>[
 {name:'records/surfaces',method:'POST',access:'write',summary:'Add a 3D surface figure to a record, or add and replace surfaces in one it has.',
  description:'Without figureId a new figure is made, which needs a title and at least one surface. With figureId the surfaces are added to that figure, or replace those of the same id, and only the texts you send change. '+
   'One call may hold several surfaces as long as it stays under 2 MB; send a larger figure in several calls with the figureId from the first. A figure holds up to '+SURFACE_LIMITS.surfaces+' surfaces and '+SURFACE_LIMITS.figureCells+' values. '+
   'Each call is saved complete or not at all; a refusal names the field and the reason. Once a lab book holds a 3D figure, versions of Observanda without 3D figures refuse to open that lab book. '+
   'expectedRevision must be the revision you last read. Read a surface back with records/surfaces/get.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},figureId:{...id,description:'A 3D figure of this record, from records/get.'},
   title:{type:'string',minLength:1,maxLength:SURFACE_LIMITS.title},description:{...paragraph,description:'What the figure shows, for people who cannot see it.'},note:paragraph,surfaces:{type:'array',maxItems:SURFACE_LIMITS.surfaces,items:surface(id)},view:view(id)}},
  output:{type:'object',properties:{id,revision:{type:'string'},title:{type:'string'},figureId:id,surfaces:summary(id)}}},
 {name:'records/surfaces/get',method:'POST',access:'read',summary:'Read one surface of a 3D figure with all its values, in the form records/surfaces takes.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','figureId','surfaceId'],properties:{...book,recordId:id,figureId:id,surfaceId:id}},
  output:{type:'object',properties:{figureId:id,title:{type:'string'},surface:surface(id)}}}
];

const refuse=(field,issue)=>{throw new AppError('INVALID',[{field,reason:surfaceIssueText(issue)}]);};
const isSurface=figure=>figure.document?.format===SURFACE_DOCUMENT;
// The surface as the app keeps it: everything left out gets the app's own default,
// and measured places are named by their position on the axis.
function keptSurface(given,at){
 const field='input.surfaces['+at+']',base=createSurface({id:given.id??randomUUID(),name:given.name});
 const axis=name=>{
  const {measured=null,...rest}=given[name];if(!measured)return {...base[name],...rest};
  const places=[...new Set(measured.map(value=>rest.values.indexOf(value)))].sort((a,b)=>a-b);
  if(places[0]===-1)throw new AppError('INVALID',[{field:field+'.'+name+'.measured',reason:'Every measured value must be one of the axis values.'}]);
  return {...base[name],...rest,measured:places};
 };
 const {values:colors=null,...color}=given.color??{};
 const surface={...base,basis:given.basis,form:given.form??'sheet',between:given.between??'',x:axis('x'),y:axis('y'),z:{...base.z,...given.z},heights:given.heights,
  color:given.color?{label:'',unit:'',min:null,max:null,cyclic:false,...color}:null,colors,points:(given.points??[]).map(point=>({text:'',...point}))};
 // Settings are judged before the values that depend on them.
 const alone={id:randomUUID(),title:'-',description:'',note:'',view:{arrangement:'single',shown:[surface.id],selected:surface.id,sameScale:true,height:1,opacity:1,measuredLines:true,camera:{yaw:0,pitch:0,zoom:1}},surfaces:[surfaceHeader(surface)]};
 const [issue=surfaceValueIssues(surface,at)[0]]=surfaceHeaderFigureIssues(alone);if(issue)refuse(field,issue);
 return surface;
}
function givenSurface({id,name,basis,form,x,y,z,heights,color,colors,points,between}){
 const axis=value=>({...value,measured:value.measured===null?null:value.measured.map(at=>value.values[at])});
 return {id,name,basis,form,x:axis(x),y:axis(y),z,heights,color:color===null?null:{...color,values:colors},points,between};
}
function arranged(header,wanted){
 const view={...header.view,...wanted};
 if(wanted.arrangement&&!wanted.shown)view.shown=wanted.arrangement==='single'?[view.selected]:header.surfaces.slice(0,SURFACE_LIMITS[wanted.arrangement]).map(item=>item.id);
 if(!wanted.selected&&!view.shown.includes(view.selected))view.selected=view.shown[0];
 const [issue]=surfaceHeaderFigureIssues({...header,view});if(issue)refuse('input.view',issue);return view;
}

export function agentSurfaceReads({run,prefix,workspaceId}){
 const read=(recordId,figureId,command)=>run(prefix+'/research/materials/retained-figure',{workspaceId,recordId,figureId,...command});
 // The surfaces of a figure by its header; their values stay where they are.
 const surfaces=async(recordId,figureId)=>{const {header,summary}=await read(recordId,figureId,{operation:'header'});return summary.surfaces.map((item,at)=>({id:item.id,name:header.surfaces[at].name,columns:item.columns,rows:item.rows}));};
 return {surfaces,
  async figures(record){
   const list=[];for(const figure of record.figures??[])list.push({figureId:figure.id,title:figure.title,kind:isSurface(figure)?'surface':figure.kind==='panels'||figure.document?.counts?.panels>1?'panels':'plot',...(isSurface(figure)?{surfaces:await surfaces(record.id,figure.id)}:{})});
   return list;
  },
  async surface(record,figureId,surfaceId){
   const figure=(record.figures??[]).find(item=>item.id===figureId);if(!figure||!isSurface(figure))throw new AppError('NOT_FOUND');
   const {header,revision}=await read(record.id,figureId,{operation:'header'}),settings=header.surfaces.find(item=>item.id===surfaceId);if(!settings)throw new AppError('NOT_FOUND');
   const {surface}=await read(record.id,figureId,{operation:'surface',selection:{id:surfaceId},expectedRevision:revision});
   return {figureId,title:header.title,surface:givenSurface(unpackSurface(settings,surface))};
  }
 };
}

export async function saveAgentSurfaces(input,{run,prefix,workspaceId,record,read}){
 const fresh=!input.figureId,missing=(field,reason)=>{throw new AppError('INVALID',[{field,...(reason?{reason}:{})}]);};
 if(!fresh){const figure=(record.figures??[]).find(item=>item.id===input.figureId);if(!figure)throw new AppError('NOT_FOUND');if(!isSurface(figure))missing('input.figureId','This figure is not a 3D surface figure.');}
 if(fresh&&!input.title)missing('input.title');if(fresh&&!input.surfaces?.length)missing('input.surfaces');
 const surfaces=(input.surfaces??[]).map(keptSurface);if(new Set(surfaces.map(item=>item.id)).size!==surfaces.length)missing('input.surfaces','Two surfaces have the same id.');
 const texts=Object.fromEntries(['title','description','note'].filter(key=>Object.hasOwn(input,key)).map(key=>[key,input[key]]));
 if(!surfaces.length&&!Object.keys(texts).length&&!input.view)missing('input');
 const figureId=input.figureId??randomUUID(),field='figure:'+figureId,base=await run(prefix+'/research/records/values/read',{workspaceId,recordId:record.id,field});
 const id=randomUUID(),selection={field,revision:base.revision,storageRevision:base.storageRevision};let draft=null;
 const act=async(action,more={})=>{draft=await run(prefix+'/research/drafts/figures/'+action,{id,workspaceId,recordId:record.id,selection,expectedRevision:draft?.revision??null,operationId:randomUUID(),...more});};
 const change=operation=>act('change',{operation}),header=async()=>(await run(prefix+'/research/drafts/figures/read',{id,workspaceId,expectedRevision:draft.revision,operation:'header',selection:{}})).header;
 try{
  await act('start',{create:fresh?'surface':null});
  // A new figure starts with one empty surface, which makes way for the first given one.
  let blank=fresh?(await header()).surfaces[0].id:null;
  for(const surface of surfaces){
   await change(surfaceOperation(surface));
   if(surface.colors)await change({type:'surface-colors',id:surface.id,colors:packSurface(surface).colors});
   if(surface.points.length||!fresh)await change({type:'surface-points',id:surface.id,points:surface.points});
   if(blank){await change({type:'surface-remove',id:blank});blank=null;}
  }
  const patch={...texts,...(input.view?{view:arranged({...await header(),...texts},input.view)}:{})};
  if(Object.keys(patch).length)await change({type:'figure',patch});
  await act('finish');
  await run(prefix+'/research/records/values/save',{workspaceId,recordId:record.id,field,expectedRevision:base.revision,value:draft.value});
 }finally{
  if(draft)await run(prefix+'/research/drafts/remove',{id,workspaceId,expectedRevision:draft.revision}).catch(()=>{});
 }
 const saved=await read(record.id);
 return {id:record.id,revision:saved.revision,title:saved.record.title,figureId,surfaces:await agentSurfaceReads({run,prefix,workspaceId}).surfaces(record.id,figureId)};
}
