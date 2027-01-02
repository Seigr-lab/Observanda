// Invented surfaces for the geometry, still picture and viewer tests. It is also
// served to the browser, so it imports nothing.
const range=(n,a,b)=>Array.from({length:n},(_,i)=>a+(b-a)*i/(n-1));
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const surfaceIds=Array.from({length:12},(_,i)=>id(i+1));
export function exampleSurface(n,name,columns,rows,height,extra={}){
 const {x={},y={},z={},...rest}=extra,xs=x.values??range(columns,0,10),ys=y.values??range(rows,0,5);
 return {id:id(n),name,form:'sheet',basis:'measured',x:{label:'Distance',unit:'m',measured:null,ticks:null,...x,values:xs},y:{label:'Depth',unit:'cm',measured:null,ticks:null,period:null,...y,values:ys},
  z:{label:'Warmth',unit:'°C',min:null,max:null,scale:'linear',...z},color:null,between:'',heights:ys.map((b,j)=>xs.map((a,i)=>height(a,b,i,j))),colors:null,points:[],...rest};
}
export const exampleFigure=(title,surfaces,view={})=>({id:id(900),title,description:'',note:'',view:{arrangement:'single',selected:surfaces[0].id,shown:surfaces.map(s=>s.id),sameScale:true,height:1,opacity:1,measuredLines:true,camera:{yaw:-.62,pitch:.5,zoom:1},...view},surfaces});
export const plainSheet=()=>exampleSurface(1,'Compost heap',7,5,(x,y)=>20+2*x+Math.sin(y));
export const holedSheet=()=>exampleSurface(2,'Greenhouse bench',8,6,(x,y,i,j)=>i>=3&&i<=4&&j>=2&&j<=3?null:15+x*.5+y);
export const roundTube=()=>exampleSurface(3,'Hollow log',6,12,(x,y)=>30+4*Math.cos(y*Math.PI/90)+x*.3,{form:'tube',x:{label:'Along',unit:'cm'},y:{label:'Angle',unit:'°',values:range(12,0,330),measured:[0,2,4,6,8,10]},z:{label:'Radius',unit:'cm'},
 color:{label:'Fibre direction',unit:'°',min:0,max:360,cyclic:true},colors:range(12,0,330).map(a=>range(6,0,10).map(x=>(a+x*12+340)%360))});
export const logSheet=()=>exampleSurface(4,'Dye in a tank',6,4,(x,y)=>10**(3-x*.4-y*.1),{basis:'calculated',z:{label:'Dye',unit:'mg/L',scale:'log'}});
// Three surfaces over the same ground, each on a grid of its own.
export const threeRooms=(view={})=>exampleFigure('Warmth in three rooms',[
 exampleSurface(5,'Cellar',6,5,(x,y)=>8+x*.4+y*.3),exampleSurface(6,'Kitchen with the oven on',9,7,(x,y)=>18+6*Math.exp(-((x-4)**2)/6)+y*.2),exampleSurface(7,'Attic',5,8,(x,y)=>27-x*.9+Math.sin(y))
],{arrangement:'overlay',opacity:.7,...view});
