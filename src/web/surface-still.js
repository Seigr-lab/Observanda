// The still picture of a 3D surface figure: one self-contained SVG, drawn from the
// same geometry, camera, colours and scales as the interactive view. The same
// figure and options always give the same text.
import {arrangeSurfaces,shownSurfaces,surfaceField,surfaceMesh,surfaceSpace,surfaceReadings,looseValues,surfaceGrid} from './surface-geometry.js';
import {surfaceCamera,homeView,surfaceLights,project,clampPitch,FIELD_OF_VIEW,SURFACE_FLOOR,HOME_DIRECTION} from './surface-camera.js';
import {paletteColor} from './surface-colors.js';
import {surfaceFaces,surfaceLineRuns,paintRanks,cutCrossings} from './surface-still-faces.js';
import {surfaceAxes,surfaceNumbers,surfaceColorScale} from './surface-axes.js';
import {surfaceNotes,surfaceDescription,colorName} from './surface-labels.js';
import {measureFigureText,wrapFigureText} from './figure-text-layout.js';
import {FONT_FAMILIES} from './figure-style.js';

export const MAX_STILL_FACES=6000;
const THEMES={
 light:{background:'#ffffff',text:'#17283f',muted:'#51627a',axis:'#51627a',grid:'#17283f',gridOpacity:.16,shadow:'#000000',shadowOpacity:.015,reading:'#17283f',ring:'#ffffff'},
 dark:{background:'#151b26',text:'#eef2f8',muted:'#aab6c8',axis:'#aab6c8',grid:'#dfe7f5',gridOpacity:.17,shadow:'#000000',shadowOpacity:.05,reading:'#f4efe2',ring:'#151b26'}
};
const esc=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const n=value=>{const text=value.toFixed(1);return text.endsWith('.0')?text.slice(0,-2).replace(/^-0$/,'0'):text==='-0.0'?'0':text;};
const at=p=>n(p.x)+' '+n(p.y);
const measure=(text,size,bold)=>measureFigureText(text,size*(bold?.9:.84));

function textBlock(lines,x,y,{size,bold=false,anchor='start',fill='',lead=1.25,halo=''}){
 const attributes=`font-size="${n(size)}"${bold?' font-weight="600"':''}${anchor==='start'?'':` text-anchor="${anchor}"`}${fill?` fill="${fill}"`:''}${halo?` stroke="${halo}" stroke-width="${n(size*.28)}" stroke-linejoin="round" paint-order="stroke"`:''}`;
 return lines.map((line,i)=>`<text x="${n(x)}" y="${n(y+i*size*lead)}" ${attributes}>${esc(line)}</text>`).join('');
}
// Labels are centred on their point; an SVG text stands on its baseline.
const centredLabel=(label,style)=>textBlock(label.lines,label.x,label.y-(label.lines.length-1)*label.size*.6+label.size*.35,{size:label.size,bold:label.bold,anchor:'middle',lead:1.2,...style});
const segments=(lines,attributes)=>lines.length?`<path d="${lines.map(([a,b,c,d])=>'M'+n(a)+' '+n(b)+'L'+n(c)+' '+n(d)).join('')}" ${attributes}/>`:'';

// A few stacked outlines on the floor read as one soft shadow and need no filter.
function floorShadow(space,camera,theme){
 if(camera.basis.back[1]<=.03)return '';
 const box=space.box,half=[(box.x1-box.x0)/2,space.tube?space.radius*.8:(box.z1-box.z0)/2],out=[];
 for(let ring=0;ring<16;ring++){
  const grow=1.06-ring*.042,points=[];
  for(let i=0;i<40;i++){
   const a=i/40*2*Math.PI,c=Math.cos(a),s=Math.sin(a),corner=p=>Math.sign(p)*Math.abs(p)**.35;
   points.push(project(camera,[corner(c)*half[0]*grow+.02,SURFACE_FLOOR,corner(s)*half[1]*grow+.02]));
  }
  out.push(`<path d="M${points.map(at).join('L')}Z"/>`);
 }
 return `<g fill="${theme.shadow}" fill-opacity="${theme.shadowOpacity}">${out.join('')}</g>`;
}
const pairs=(flat,camera)=>{const out=[];for(let i=0;i<flat.length;i+=6){const a=project(camera,flat.slice(i,i+3)),b=project(camera,flat.slice(i+3,i+6));out.push([a.x,a.y,b.x,b.y]);}return out;};

// One box with its surfaces. layers share the box; lead carries the axis numbers.
function plot({layers,lead,view,overlay,size,sizes,budget,theme,dark,text,names}){
 const opacity=view.opacity>=.995?1:view.opacity,seeThrough=opacity<1&&(overlay||lead.prepared.tube);
 const built=layers.map(layer=>{const field=surfaceField(layer.prepared),mesh=surfaceMesh(layer.prepared,field,view.height);return {layer,field,mesh};});
 const space=surfaceSpace(lead.prepared,view.height),direction={yaw:view.camera.yaw,pitch:clampPitch(view.camera.pitch)};
 const home=homeView(space,size,sizes.margin),camera=surfaceCamera({...direction,zoom:view.camera.zoom,target:home.target},size,home.distance),lights=surfaceLights(direction);
 for(const b of built)b.drawn=surfaceFaces({layer:b.layer,mesh:b.mesh,camera,lights,budget:Math.floor(budget/layers.length),dark,thickness:!seeThrough});
 cutCrossings(built.map(b=>b.drawn),size).forEach((drawn,i)=>{built[i].drawn=drawn;});
 const rankOf=paintRanks(built.map(b=>b.drawn));
 const groups=new Map(),group=(rank,i)=>{const key=rank*100+i;if(!groups.has(key))groups.set(key,{faces:[],lines:[]});return groups.get(key);};
 const alone=seeThrough&&layers.length===1;
 built.forEach((b,i)=>{
  b.drawn.faces.forEach((f,at)=>group(alone?(f.front?1:0):rankOf(i,at),i).faces.push(f));
  if(view.measuredLines)for(const run of surfaceLineRuns({layer:b.layer,mesh:b.mesh,camera,drawn:b.drawn,rank:p=>rankOf(i,b.drawn.depth.around(p).face)}))group(alone?1:run.group,i).lines.push(run);
 });
 let body=floorShadow(space,camera,theme);
 const grid=surfaceGrid(lead.prepared,space,camera),gridLines=[...(direction.pitch<0?[]:pairs(grid.floor,camera)),...pairs(grid.wall,camera)];
 body+=segments(gridLines,`fill="none" stroke="${theme.grid}" stroke-opacity="${theme.gridOpacity}" stroke-width="1"`);
 for(const [,{faces,lines}] of [...groups].sort((a,b)=>a[0]-b[0])){
  body+=`<g stroke-width=".7" stroke-linejoin="round"${seeThrough?` opacity="${opacity}"`:''}>`;
  for(const f of faces)body+=`<path d="M${f.points.map(at).join('L')}Z" fill="${f.color}" stroke="${f.color}"/>`;
  for(const pale of [false,true]){
   const runs=lines.filter(r=>r.pale===pale);
   if(runs.length)body+=`<path d="${runs.map(r=>'M'+r.points.map(at).join('L')).join('')}" fill="none" stroke="${pale?'#ffffff':'#0b1220'}" stroke-opacity=".6" stroke-width="${n(sizes.line)}"/>`;
  }
  body+='</g>';
 }
 body+=spheres(built,camera,{space,theme,size,seeThrough});
 const axes=surfaceAxes({layer:lead,space,camera,measure,text,tick:sizes.tick,name:sizes.name,nameWidth:sizes.nameWidth});
 body+=segments(axes.lines,`fill="none" stroke="${theme.axis}" stroke-width="1.3"`);
 const marks=names?surfaceNumbers(built.map(b=>({number:b.layer.number,mesh:b.mesh})),camera,{radius:sizes.tick*.72,taken:axes.taken}):[];
 for(const mark of marks)body+=numberMark(mark,built.find(b=>b.layer.number===mark.number).layer,sizes.tick,theme);
 body+=`<g fill="${theme.text}">${axes.labels.map(label=>centredLabel(label,{halo:theme.background})).join('')}</g>`;
 // The drawing keeps only the height it uses, and stands in the middle of its width.
 let x0=size.w,x1=0,y0=size.h,y1=0;const reach=(a,b,c,d)=>{x0=Math.min(x0,a,c);x1=Math.max(x1,a,c);y0=Math.min(y0,b,d);y1=Math.max(y1,b,d);};
 for(const box of [...axes.taken,...axes.lines,...gridLines,...marks.map(m=>[m.x-m.radius,m.y-m.radius,m.x+m.radius,m.y+m.radius])])reach(...box);
 for(const b of built)for(const f of b.drawn.faces)for(const p of f.points)reach(p.x,p.y,p.x,p.y);
 const top=Math.max(0,Math.floor(y0-8)),bottom=Math.min(size.h,Math.ceil(y1+10)),left=x0>0&&x1<size.w?(x0+x1-size.w)/2:0;
 return {body,top,left,height:Math.max(40,bottom-top),lines:built.map(b=>b.drawn.lines)};
}
// Single readings, and given values that no patch of surface can hold.
function spheres(built,camera,{space,theme,size,seeThrough}){
 const dots=[],threads=[];let out='';
 for(const {layer,field,mesh} of built){
  const loose=looseValues(layer.prepared,field,mesh);
  for(const ball of loose.balls)dots.push({at:ball.at,r:.011,color:ball.t<-1?'#808080':paletteColor(layer.palette,ball.t)});
  for(const {at} of surfaceReadings(layer.prepared,mesh.space))dots.push({at,r:.019,color:theme.reading});
  threads.push(...pairs(loose.lines,camera));
 }
 out+=segments(threads,`fill="none" stroke="${theme.text}" stroke-width="1.4"`);
 const scale=size.h/(2*Math.tan(FIELD_OF_VIEW/2)),placed=dots.map(d=>{const p=project(camera,d.at);return {...d,p,radius:Math.max(1.6,d.r*scale/p.w)};}).sort((a,b)=>b.p.w-a.p.w);
 const shine=placed.length<=400;
 for(const d of placed){
  // A reading just under the surface still shows, as in the interactive view.
  const hidden=built.some(b=>b.drawn.depth.hides({...d.p,w:d.p.w-d.r},.002));if(hidden&&!seeThrough)continue;
  out+=`<circle cx="${n(d.p.x)}" cy="${n(d.p.y)}" r="${n(d.radius)}" fill="${d.color}" stroke="${theme.ring}" stroke-width=".8"${hidden?' opacity=".4"':''}/>`;
  if(shine&&!hidden)out+=`<circle cx="${n(d.p.x-d.radius*.3)}" cy="${n(d.p.y-d.radius*.35)}" r="${n(d.radius*.28)}" fill="#ffffff" fill-opacity=".6"/>`;
 }
 return out;
}
function numberMark({number,x,y,from,radius},layer,size,theme){
 return `<path d="M${n(from[0])} ${n(from[1])}L${n(x)} ${n(y)}" stroke="${paletteColor(layer.palette,.45)}" stroke-width="1.6"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(radius)}" fill="${theme.background}" stroke="${paletteColor(layer.palette,.45)}" stroke-width="2.4"/>`+
  textBlock([String(number)],x,y+size*.34,{size:size*.92,bold:true,anchor:'middle',fill:theme.text});
}
function scaleBlock(layer,x,y,{language,translate,size,width,theme}){
 const title=wrapFigureText(colorName(layer,translate),Math.max(width,200),size*.9),scale=surfaceColorScale(layer,{language,measure,width,size:size*.94}),top=y+title.length*size*1.25+2;
 const shapes=scale.cells.map(c=>c.d?`<path d="${c.d}" fill="${c.color}"/>`:`<rect x="${n(c.x)}" y="${n(c.y)}" width="${n(c.w)}" height="${n(c.h)}" fill="${c.color}"/>`).join('');
 return {height:top-y+scale.height+4,svg:textBlock(title,x,y+size*.9,{size,bold:true,fill:theme.text})+`<g transform="translate(${n(x)} ${n(top)})">${shapes}${segments(scale.lines,`stroke="${theme.axis}" stroke-width="1"`)}<g fill="${theme.text}">${scale.labels.map(label=>centredLabel(label)).join('')}</g></g>`};
}

// options: arrangement and selected replace the figure's own; width is the picture's
// width in pixels (text keeps its size relative to a page from 1200 pixels up, and is
// larger in proportion on narrower pictures); translate(key,args) gives the words.
export function surfaceStillSVG(figure,{arrangement=figure.view.arrangement,selected=figure.view.selected,shown:chosen=figure.view.shown,width=2400,language='en',translate,theme:themeName='light'}={}){
 if(typeof translate!=='function')throw new TypeError('A surface picture needs its messages');
 const theme=THEMES[themeName]??THEMES.light,dark=theme===THEMES.dark,W=Math.max(600,Math.min(1200,Math.round(width/2))),pad=W>=900?36:22,inner=W-2*pad;
 const shown=shownSurfaces(figure,{arrangement,selected,shown:chosen}),kind=shown.length<2?'single':arrangement,overlay=kind==='overlay';
 const view={height:1,opacity:1,measuredLines:true,sameScale:true,...figure.view,camera:{...HOME_DIRECTION,zoom:1,...figure.view.camera}};
 const layers=arrangeSurfaces(shown.map(i=>figure.surfaces[i]),{arrangement:kind,sameScale:view.sameScale,indices:shown});
 const lead=layers.find(l=>l.surface.id===selected)??layers[0],text={translate,language},small=17,label=18.5;
 let y=pad,body='';
 const title=wrapFigureText(figure.title,inner,26);
 body+=textBlock(title,pad,y+26,{size:30,bold:true,fill:theme.text,lead:1.2});y+=title.length*36+6;
 let lines=[];
 if(kind==='side'){
  const columns=W<900?Math.min(2,layers.length):layers.length===4?2:Math.min(3,layers.length),gap=20,cell=(inner-gap*(columns-1))/columns,roomy=cell>480;
  const size={w:cell,h:cell*.86},sizes={tick:roomy?15.5:14,name:roomy?16:14.5,nameWidth:cell*.5,line:.9,margin:{x:roomy?76:62,y:roomy?50:44}};
  for(let start=0;start<layers.length;start+=columns){
   const row=layers.slice(start,start+columns),headings=row.map(l=>wrapFigureText(l.number+'  '+l.surface.name,cell,small*.95)),headingLines=Math.max(...headings.map(h=>h.length));let tallest=0;
   row.forEach((layer,i)=>{
    const x=pad+i*(cell+gap),heading=headings[i];
    const drawn=plot({layers:[layer],lead:layer,view:layer.prepared.tube?view:{...view,opacity:1},overlay:false,size,sizes,budget:Math.floor(MAX_STILL_FACES/layers.length),theme,dark,text});
    lines[start+i]=drawn.lines[0];
    let h=small+4;const under=h+(headingLines-1)*small*1.25+6;body+=textBlock(heading,x,y+h,{size:small+1,bold:true,fill:theme.text});
    body+=`<svg x="${n(x)}" y="${n(y+under)}" width="${n(cell)}" height="${n(drawn.height)}" viewBox="${n(drawn.left)} ${n(drawn.top)} ${n(cell)} ${n(drawn.height)}">${drawn.body}</svg>`;h=under+drawn.height+6;
    if(layer.prepared.ownColor){const scale=scaleBlock(layer,x+8,y+h,{...text,size:small*.88,width:Math.min(220,cell*.6),theme});body+=scale.svg;h+=scale.height;}
    tallest=Math.max(tallest,h);
   });
   y+=tallest+18;
  }
 }else{
  if(overlay){
   let kx=pad,tall=1;
   for(const layer of layers){
    const name=wrapFigureText(layer.number+'  '+layer.surface.name,inner-30,small*.9),wide=27+Math.max(...name.map(t=>measure(t,small,layer===lead)));
    if(kx>pad&&kx+wide>W-pad){kx=pad;y+=tall*small*1.25+8;tall=1;}
    const x=kx,top=y+4;kx+=wide+26;tall=Math.max(tall,name.length);
    for(let i=0;i<6;i++)body+=`<rect x="${n(x+i*3)}" y="${n(top)}" width="${i<5?3.4:3}" height="16" fill="${paletteColor(layer.palette,.05+i*.18)}"/>`;
    body+=textBlock(name,x+27,top+14,{size:small,bold:layer===lead&&layers.some(l=>['x','y','z'].some(a=>l.prepared.own[a])),fill:theme.text});
   }
   y+=tall*small*1.25+14;
  }
  const size={w:inner,h:inner*(W<900?.8:.66)},sizes={tick:label,name:label+1,nameWidth:W<900?210:330,line:1.1,margin:W<900?{x:78,y:62}:{x:120,y:74}};
  const drawn=plot({layers,lead,view:kind==='single'&&!lead.prepared.tube?{...view,opacity:1}:view,overlay,size,sizes,budget:MAX_STILL_FACES,theme,dark,text,names:overlay});
  lines=drawn.lines;
  body+=`<svg x="${n(pad)}" y="${n(y)}" width="${n(inner)}" height="${n(drawn.height)}" viewBox="${n(drawn.left)} ${n(drawn.top)} ${n(inner)} ${n(drawn.height)}">${drawn.body}</svg>`;y+=drawn.height+14;
 }
 // Foot: the colour scale, and how to read the picture.
 const notes=surfaceNotes(layers,{arrangement:kind,lead,lines,showLines:view.measuredLines,...text});if(figure.note?.trim())notes.push(figure.note.trim());
 const scale=kind==='single'?scaleBlock(lead,pad,y,{...text,size:small,width:W<900?230:300,theme}):null,beside=scale&&W>=900,x=beside?pad+360:pad,wide=W-pad-x;
 let ny=beside||!scale?y:y+scale.height+6;if(scale)body+=scale.svg;
 for(const note of notes){const rows=wrapFigureText(note,wide,small*.84);body+=textBlock(rows,x,ny+small*.9,{size:small,fill:theme.muted,lead:1.3});ny+=rows.length*small*1.3+5;}
 const height=Math.ceil(Math.max(ny,scale&&beside?y+scale.height:0)+pad*.7),ratio=width/W;
 const summary=surfaceDescription(figure,{...text,shown});
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${Math.round(width)}" height="${Math.round(height*ratio)}" role="img" aria-label="${esc(figure.title)}" lang="${esc(language)}"><title>${esc(figure.title)}</title><desc>${esc(summary)}</desc><rect width="${W}" height="${height}" fill="${theme.background}"/><g font-family="${FONT_FAMILIES.sans}" fill="${theme.text}">${body}</g></svg>`;
}
