// A 3D surface figure with everything its stored form must keep: a sheet with holes and
// measured lines on a logarithmic height, and a tube with its own going-round colours.
import {createSurface,createSurfaceFigure} from '../src/web/surface-figure-model.js';
export function surfaceFixture({columns=12,rows=9,title='Coil losses'}={}){
 const sheet=createSurface({name:'=Copper "A"'}),tube=createSurface({name:'Wing, upper'}),axis=(n,step)=>Array.from({length:n},(_,i)=>(i+1)*step);
 Object.assign(sheet.x,{label:'Frequency',unit:'kHz',values:axis(columns,.5),measured:[0,2,columns-1],ticks:[{at:1,text:'low'}]});
 Object.assign(sheet.y,{label:'Current',unit:'A',values:axis(rows,2)});
 Object.assign(sheet.z,{label:'Loss',unit:'W',scale:'log',min:.001});
 sheet.heights=sheet.y.values.map((y,r)=>sheet.x.values.map((x,c)=>r===1&&c===2||c===columns-1&&r===0?null:x*y/7));
 sheet.between='Calculated between the measured frequencies.';sheet.points=[{x:1,y:4,z:.25,text:'Repeated reading'},{x:2,y:5,z:1/3,text:''}];
 Object.assign(tube,{form:'tube',basis:'calculated',color:{label:'Phase',unit:'°',min:0,max:360,cyclic:true}});
 Object.assign(tube.x,{label:'Position',unit:'mm',values:axis(columns,1)});Object.assign(tube.y,{label:'Angle',unit:'°',values:Array.from({length:rows},(_,i)=>i*360/rows),period:360});
 tube.z.label='Radius';tube.heights=tube.y.values.map((_,r)=>tube.x.values.map((x,c)=>1+Math.sin(r+c)/3));tube.colors=tube.heights.map((row,r)=>row.map((_,c)=>r===0&&c===0?null:(r*40+c)%360));
 const figure=createSurfaceFigure({title,surfaces:[sheet,tube]});figure.description='Losses of one coil.';return figure;
}
export const surfaceJSON=async reader=>{let text='';for await(const part of reader.json())text+=part;return JSON.parse(text);};
