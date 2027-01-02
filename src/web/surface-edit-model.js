// Edits of a 3D surface figure in memory. Every edit answers with a new figure that
// shares whatever did not change, so undo keeps references and the draft is brought
// up to date by sending only the surfaces that differ. Nothing here reads a page.
import {SURFACE_LIMITS,createSurface,surfaceHeader,surfaceFigureHeader,surfaceHeaderFigureIssues,surfaceValueIssues,packSurface,packSurfaceValues} from './surface-figure-model.js';
const json=JSON.stringify;
const same=(a,b)=>a===b||json(a)===json(b);
const sameList=(a,b)=>a===b||a.length===b.length&&a.every((value,i)=>value===b[i]);
const sameGrid=(a,b)=>a===b||a!==null&&b!==null&&a.length===b.length&&a.every((row,y)=>sameList(row,b[y]));
const holes=(rows,columns)=>Array.from({length:rows},()=>new Array(columns).fill(null));
export const surfaceCells=surface=>surface.x.values.length*surface.y.values.length;
export const findSurface=(figure,id)=>figure.surfaces.find(surface=>surface.id===id)??null;
const shownLimit=arrangement=>arrangement==='side'?SURFACE_LIMITS.side:SURFACE_LIMITS.overlay;

export const editFigure=(figure,patch)=>({...figure,...patch});
export function editSurface(figure,id,change){
 return {...figure,surfaces:figure.surfaces.map(surface=>surface.id===id?change(surface):surface)};
}
// A new surface is shown, beside those already shown while there is room for it.
export function addSurface(figure,surface,position=figure.surfaces.length){
 const {view}=figure,surfaces=[...figure.surfaces];surfaces.splice(position,0,surface);
 const shown=view.shown.length<shownLimit(view.arrangement)?[...view.shown,surface.id]:[...view.shown.slice(1),surface.id];
 return {...figure,surfaces,view:{...view,shown,selected:surface.id}};
}
export function removeSurface(figure,id){
 const at=figure.surfaces.findIndex(surface=>surface.id===id);if(at<0||figure.surfaces.length===1)return figure;
 const surfaces=figure.surfaces.filter(surface=>surface.id!==id);let shown=figure.view.shown.filter(value=>value!==id);if(!shown.length)shown=[surfaces[Math.min(at,surfaces.length-1)].id];
 return {...figure,surfaces,view:{...figure.view,shown,selected:shown.includes(figure.view.selected)?figure.view.selected:shown[0]}};
}
export function duplicateSurface(figure,id,{newId=crypto.randomUUID(),name}={}){
 const at=figure.surfaces.findIndex(surface=>surface.id===id);if(at<0)return figure;
 return addSurface(figure,{...figure.surfaces[at],id:newId,name:name??figure.surfaces[at].name},at+1);
}
export function moveSurface(figure,id,position){
 const from=figure.surfaces.findIndex(surface=>surface.id===id),to=Math.max(0,Math.min(position,figure.surfaces.length-1));if(from<0||from===to)return figure;
 const surfaces=[...figure.surfaces];surfaces.splice(to,0,...surfaces.splice(from,1));return {...figure,surfaces};
}
// Put given values in the place of a surface, which keeps its name and its settings.
export function replaceSurface(figure,id,given){
 return editSurface(figure,id,surface=>({...surface,
  x:{...surface.x,values:given.x.values,measured:null,label:given.x.label||surface.x.label,unit:given.x.unit||surface.x.unit},
  y:{...surface.y,values:given.y.values,measured:null,label:given.y.label||surface.y.label,unit:given.y.unit||surface.y.unit},
  heights:given.heights,color:given.colors===null?null:surface.color??given.color,colors:given.colors}));
}

// As many values as before rename the places and keep what stands there. Another
// number of values keeps what belongs to the values that remain; new places are empty.
export function setAxisValues(surface,axis,values){
 const old=surface[axis].values,{measured}=surface[axis];if(sameList(old,values))return surface;
 if(old.length===values.length)return {...surface,[axis]:{...surface[axis],values}};
 const at=new Map(old.map((value,i)=>[value,i])),from=values.map(value=>at.get(value)??null),pick=row=>from.map(i=>i===null?null:row[i]);
 const grid=rows=>rows===null?null:axis==='x'?rows.map(pick):from.map(i=>i===null?new Array(surface.x.values.length).fill(null):rows[i]);
 const kept=measured===null?null:new Set(measured);
 return {...surface,[axis]:{...surface[axis],values,measured:kept===null?null:from.flatMap((i,next)=>i!==null&&kept.has(i)?[next]:[])},heights:grid(surface.heights),colors:grid(surface.colors)};
}
export function setSurfaceCell(surface,part,row,column,value){
 const grid=surface[part];if(grid===null||grid[row]?.[column]===value)return surface;
 return {...surface,[part]:grid.map((line,y)=>y===row?line.map((old,x)=>x===column?value:old):line)};
}
export function setSurfaceColor(surface,on){
 if(on===(surface.color!==null))return surface;
 return on?{...surface,color:{label:'',unit:'',min:null,max:null,cyclic:false},colors:holes(surface.y.values.length,surface.x.values.length)}:{...surface,color:null,colors:null};
}
export const setMeasured=(surface,axis,values)=>({...surface,[axis]:{...surface[axis],measured:values===null?null:values.map(value=>surface[axis].values.indexOf(value)).sort((a,b)=>a-b)}});

// Numbers typed as a list, separated by spaces, lines or semicolons. A comma inside
// a number may be a decimal mark or a separator, so it is refused and named.
const NUMBER=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
export const typedNumber=text=>{if(!NUMBER.test(text))return null;const value=Number(text);return Number.isFinite(value)&&Math.abs(value)<=SURFACE_LIMITS.magnitude?value:null;};
export function typedNumbers(text){
 const values=[];
 for(const part of text.split(/[\s;]+/u)){
  const token=part.replace(/,$/u,'');if(!token)continue;
  const value=typedNumber(token);if(value===null)return {error:token};values.push(value);
 }
 return {values};
}
export const numbersText=values=>values.join('  ');
export function evenNumbers(first,last,count){
 return Array.from({length:count},(_,i)=>i===count-1?last:Number((first+(last-first)*i/(count-1)).toPrecision(12)));
}
// One mark on each line: the value, an equals sign and the text to show there.
export const ticksText=ticks=>(ticks??[]).map(tick=>tick.at+' = '+tick.text).join('\n');
export function typedTicks(text){
 const ticks=[];
 for(const [i,line] of text.split(/\r?\n/u).entries()){
  if(!line.trim())continue;const cut=line.indexOf('='),at=cut<0?null:typedNumber(line.slice(0,cut).trim()),label=line.slice(cut+1).trim();
  if(at===null||!label||label.length>SURFACE_LIMITS.label||ticks.some(tick=>tick.at===at))return {error:i+1};ticks.push({at,text:label});
 }
 return {ticks:ticks.length?ticks:null};
}
// One reading on each line: x, y and height, then an optional note.
export const pointsText=points=>points.map(({x,y,z,text})=>[x,y,z,...(text?[text]:[])].join('; ')).join('\n');
export function typedPoints(text){
 const points=[];
 for(const [i,line] of text.split(/\r?\n/u).entries()){
  if(!line.trim())continue;const [x,y,z,...note]=line.split(/[;\t]/u),values=[x,y,z].map(value=>typedNumber((value??'').trim())),label=note.join('; ').trim();
  if(values.includes(null)||label.length>SURFACE_LIMITS.label)return {error:i+1};points.push({x:values[0],y:values[1],z:values[2],text:label});
 }
 return points.length>SURFACE_LIMITS.points?{error:SURFACE_LIMITS.points+1}:{points};
}

// Everything that keeps the figure from being finished, with the surface and the
// field each problem belongs to. One surface in trouble does not hide another.
const FIELD={titleRequired:'title',viewInvalid:'view',overlayLimit:'view',sideLimit:'view',surfaceCount:'surfaces',figureCells:'surfaces',nameRequired:'name',heightRange:'z-range',colorRange:'color-range',periodInvalid:'period',periodShort:'period',colorValues:'colors',pointsInvalid:'points',heightsEmpty:'heights',gridShape:'heights',numberInvalid:'heights',logPositive:'scale',structure:'surfaces',surfaceInvalid:'name',textInvalid:'name'};
const AXIS_FIELD={axisLength:'values',axisRising:'values',measuredInvalid:'measured',ticksInvalid:'ticks'};
const field=({key,values})=>AXIS_FIELD[key]?values.axis+'-'+AXIS_FIELD[key]:FIELD[key]??'surfaces';
const known={strict:new WeakMap(),draft:new WeakMap()};
const PLACEHOLDER='00000000-0000-4000-8000-000000000000';
function surfaceProblems(surface,index,draft){
 const cache=known[draft?'draft':'strict'],before=cache.get(surface);if(before&&before.index===index)return before.issues;
 const head={id:PLACEHOLDER,title:'x',description:'',note:'',view:{arrangement:'single',shown:[surface.id],selected:surface.id,sameScale:true,height:1,opacity:1,measuredLines:true,camera:{yaw:0,pitch:0,zoom:1}},surfaces:[surfaceHeader(surface)]};
 let issues=surfaceHeaderFigureIssues(head,{draft}).map(issue=>issue.key==='nameRequired'?{...issue,values:{number:index+1}}:issue);
 if(!issues.some(issue=>['structure','measuredInvalid'].includes(issue.key)))issues=[...issues,...surfaceValueIssues(surface,index,{draft})];
 cache.set(surface,{index,issues});return issues;
}
const figureCells=figure=>figure.surfaces.reduce((sum,surface)=>sum+surfaceCells(surface),0);
const headProblems=(figure,draft)=>{const first=createSurface(),ids=new Set(figure.surfaces.map(surface=>surface.id)),head=surfaceFigureHeader(figure);
 // The figure's own texts and view are judged with plain surfaces of the same identities.
 return surfaceHeaderFigureIssues({...head,surfaces:[...ids].map(id=>surfaceHeader({...first,id,name:'x'}))},{draft});};
export function surfaceProblemList(figure,{draft=false}={}){
 const result=headProblems(figure,draft).map(issue=>({surface:null,field:issue.key==='textInvalid'?'description':field(issue),issue}));
 for(const [index,surface] of figure.surfaces.entries())for(const issue of surfaceProblems(surface,index,draft))result.push({surface:surface.id,field:field(issue),issue});
 if(figureCells(figure)>SURFACE_LIMITS.figureCells)result.push({surface:null,field:'surfaces',issue:{key:'figureCells',values:{max:SURFACE_LIMITS.figureCells}}});
 return result;
}

// What a live view can draw now: the surfaces that are usable and hold a height.
export function drawableFigure(figure){
 const surfaces=figure.surfaces.filter((surface,index)=>{const problems=surfaceProblems(surface,index,false).filter(issue=>issue.key!=='nameRequired');return !problems.length;}).map(surface=>surface.name.trim()?surface:{...surface,name:String(figure.surfaces.indexOf(surface)+1)});
 if(!surfaces.length||surfaces.reduce((sum,surface)=>sum+surfaceCells(surface),0)>SURFACE_LIMITS.figureCells)return null;
 const ids=new Set(surfaces.map(surface=>surface.id)),shown=figure.view.shown.filter(id=>ids.has(id)),selected=shown.includes(figure.view.selected)?figure.view.selected:shown[0]??surfaces[0].id;
 return {...figure,title:figure.title.trim()||'-',view:{...figure.view,shown:shown.length?shown:[selected],selected},surfaces};
}
// The view a reader arranged, without losing the choice of surfaces that could not be drawn.
export function adoptView(figure,view,drawn){
 const visible=new Set(drawn.surfaces.map(surface=>surface.id)),hidden=figure.view.shown.filter(id=>!visible.has(id)),room=shownLimit(view.arrangement)-view.shown.length;
 const given={...view,shown:[...view.shown,...hidden.slice(0,Math.max(0,room))]},next=Object.fromEntries(Object.keys(figure.view).map(key=>[key,given[key]]));return same(next,figure.view)?figure:{...figure,view:next};
}

// The next step that brings the kept draft (`held`) closer to the figure on screen,
// and the draft as it stands after that step; null when they agree. Surfaces that
// shrink go before those that grow, so the total never passes its limit in between.
const CELL_EDITS=500;
function surfaceStep(held,surface){
 const grid=held&&sameList(held.x.values,surface.x.values)&&sameList(held.y.values,surface.y.values);
 const header=!held||!same(surfaceHeader(held),surfaceHeader(surface));
 const changedCells=part=>{const cells=[];for(const [row,line] of surface[part].entries())if(line!==held[part][row])for(const [column,value] of line.entries())if(value!==held[part][row][column]){if(cells.length===CELL_EDITS)return null;cells.push({column,row,value});}return cells;};
 if(!grid||header){
  const values=grid&&sameGrid(held.heights,surface.heights)?null:packSurface({...surface,colors:null,points:[]});
  const colors=surface.color===null?null:held?.colors&&held.y.values.length===surface.y.values.length&&held.x.values.length===surface.x.values.length?held.colors:holes(surface.y.values.length,surface.x.values.length);
  return {operation:{type:'surface',surface:surfaceHeader(surface),...(values?{values:{x:values.x,y:values.y,columns:values.columns,rows:values.rows,heights:values.heights}}:{})},next:{...surface,colors,points:held?.points??[]}};
 }
 for(const part of ['heights','colors'])if(!sameGrid(held[part],surface[part])){
  const cells=changedCells(part);if(cells?.length)return {operation:{type:'surface-cells',id:surface.id,part,cells},next:{...held,[part]:surface[part]}};
  if(part==='colors')return {operation:{type:'surface-colors',id:surface.id,colors:packSurfaceValues(surface.colors)},next:{...held,colors:surface.colors}};
  const {x,y,columns,rows,heights}=packSurface({...surface,colors:null,points:[]});return {operation:{type:'surface',surface:surfaceHeader(surface),values:{x,y,columns,rows,heights}},next:{...held,heights:surface.heights}};
 }
 if(!same(held.points,surface.points))return {operation:{type:'surface-points',id:surface.id,points:surface.points},next:{...held,points:surface.points}};
 return null;
}
export function nextSurfaceStep(held,figure){
 const wanted=new Set(figure.surfaces.map(surface=>surface.id)),gone=held.surfaces.length>1?held.surfaces.find(surface=>!wanted.has(surface.id)):null;
 if(gone)return {operation:{type:'surface-remove',id:gone.id},held:removeSurface(held,gone.id)};
 const changed=[];
 for(const [position,surface] of figure.surfaces.entries()){
  const before=findSurface(held,surface.id);if(before===surface)continue;
  const step=surfaceStep(before,surface);if(step)changed.push({step,before,position,growth:surfaceCells(surface)-(before?surfaceCells(before):0)});
 }
 if(changed.length){
  const {step,before,position}=changed.sort((a,b)=>a.growth-b.growth)[0];
  if(before)return {operation:step.operation,held:editSurface(held,before.id,()=>step.next)};
  const at=Math.min(position,held.surfaces.length),surfaces=[...held.surfaces];surfaces.splice(at,0,step.next);return {operation:{...step.operation,position:at},held:{...held,surfaces}};
 }
 for(const [position,surface] of figure.surfaces.entries())if(held.surfaces[position]?.id!==surface.id)return {operation:{type:'surface-move',id:surface.id,position},held:moveSurface(held,surface.id,position)};
 const patch={};for(const key of ['title','description','note','view'])if(!same(held[key],figure[key]))patch[key]=structuredClone(figure[key]);
 return Object.keys(patch).length?{operation:{type:'figure',patch},held:{...held,...patch}}:null;
}
// The part of the figure a draft can keep now. A surface whose settings cannot be
// kept yet stays as it was kept before; the rest is not held up by it.
export function keepableFigure(held,figure){
 const problems=surfaceProblemList(figure,{draft:true});if(!problems.length)return {figure,problems};
 if(problems.some(({issue})=>issue.key==='figureCells'))return {figure:held,problems};
 const broken=new Set(problems.map(problem=>problem.surface)),surfaces=figure.surfaces.flatMap(surface=>broken.has(surface.id)?[findSurface(held,surface.id)].filter(Boolean):[surface]);
 if(!surfaces.length||surfaces.reduce((sum,surface)=>sum+surfaceCells(surface),0)>SURFACE_LIMITS.figureCells)return {figure:held,problems};
 const ids=new Set(surfaces.map(surface=>surface.id)),head=broken.has(null)?held:figure;let shown=head.view.shown.filter(id=>ids.has(id));if(!shown.length)shown=[surfaces[0].id];
 return {figure:{...figure,title:head.title,description:head.description,note:head.note,surfaces,view:{...head.view,shown,selected:shown.includes(head.view.selected)?head.view.selected:shown[0]}},problems};
}

// Undo and redo. Edits with the same `key` in a row, such as typing in one field,
// are one step. Turning the view is kept but is not a step of its own.
export function surfaceHistory(figure,{limit=50}={}){
 let current=figure,past=[],future=[],last=null;
 return {
  get figure(){return current;},get canUndo(){return past.length>0;},get canRedo(){return future.length>0;},
  commit(next,key=null){if(next===current)return false;if(key===null||key!==last){past.push(current);if(past.length>limit)past.shift();}last=key;future=[];current=next;return true;},
  look(next){if(next===current)return false;current=next;return true;},
  settle(){last=null;},
  undo(){if(!past.length)return false;future.push(current);current=past.pop();last=null;return true;},
  redo(){if(!future.length)return false;past.push(current);current=future.pop();last=null;return true;}
 };
}
