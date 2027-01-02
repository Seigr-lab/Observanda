// Draws surfaces with WebGL2. One context serves a whole viewer: each box on screen
// is a frame with its own part of the canvas, so several boxes never need several
// contexts. Geometry comes ready from surface-geometry.js.
import {multiply,orthographic,viewMatrix} from './surface-camera.js';
import {PALETTE_SIZE} from './surface-colors.js';
import * as shaders from './surface-viewer-shaders.js';

const SHELL=.022,STRIDE=19,SHADOW=2048,CONTACT=256,ATTRIBUTES=[[0,3,0],[1,3,3],[2,3,6],[3,3,9],[4,4,12],[5,3,16]];

// Vertices of the surface, its under face a little below (or inside), and the walls
// that close the thickness at every edge. `from` and `to` share one mesh layout: the
// picture can move from the first to the second.
function surfaceVertices(from,to,tube){
 const {W,H,mask}=to,N=W*H,w=W-1,edges=[];let quads=0,q=0;
 for(let l=0;l<H-1;l++)for(let k=0;k<w;k++){
  if(!mask[l*w+k])continue;
  quads++;
  const i=l*W+k,below=l>0?l-1:tube?H-2:-1,above=l<H-2?l+1:tube?0:-1;
  if(below<0||!mask[below*w+k])edges.push(i,i+1);
  if(k===W-2||!mask[l*w+k+1])edges.push(i+1,i+W+1);
  if(above<0||!mask[above*w+k])edges.push(i+W+1,i+W);
  if(k===0||!mask[l*w+k-1])edges.push(i+W,i);
 }
 const walls=edges.length/2,v=new Float32Array((N*2+walls*4)*STRIDE),index=new Uint32Array(quads*12+walls*6);
 const under=(g,p,out,o)=>{
  const x=g.pos[p],y=g.pos[p+1],z=g.pos[p+2];out[o]=x;out[o+1]=y-SHELL;out[o+2]=z;if(!tube)return;
  const c=g.space.centre,r=Math.hypot(y-c,z),f=r>1e-9?Math.max(0,r-SHELL)/r:0;out[o+1]=c+(y-c)*f;out[o+2]=z*f;
 };
 const rest=(o,f,i,a0,a1,kind)=>{v[o+12]=f.t[i];v[o+13]=to.t[i];v[o+14]=a0[i];v[o+15]=a1[i];v[o+16]=i%W;v[o+17]=(i/W)|0;v[o+18]=kind;};
 for(let i=0;i<N;i++){
  if(!to.ok[i])continue;
  const f=from.ok[i]?from:to,p=i*3,o=i*STRIDE,u=(N+i)*STRIDE;
  for(let j=0;j<3;j++){v[o+j]=f.pos[p+j];v[o+3+j]=to.pos[p+j];v[o+6+j]=f.nrm[p+j];v[o+9+j]=to.nrm[p+j];v[u+6+j]=-f.nrm[p+j];v[u+9+j]=-to.nrm[p+j];}
  under(f,p,v,u);under(to,p,v,u+3);rest(o,f,i,f.ao,to.ao,0);rest(u,f,i,f.aoBelow,to.aoBelow,1);
 }
 for(let l=0;l<H-1;l++)for(let k=0;k<w;k++){
  if(!mask[l*w+k])continue;
  const a=l*W+k,b=a+1,c=a+W+1,d=a+W;index.set(tube?[a,c,b,a,d,c]:[a,b,c,a,c,d],q);q+=6;
 }
 const top=q;
 for(let t=0;t<top;t+=3,q+=3){index[q]=index[t]+N;index[q+1]=index[t+2]+N;index[q+2]=index[t+1]+N;}
 for(let e=0,n=N*2;e<edges.length;e+=2,n+=4){
  const s=edges[e],d=edges[e+1],P=to.pos,M=to.nrm,turn=tube?-1:1,x=P[d*3]-P[s*3],y=P[d*3+1]-P[s*3+1],z=P[d*3+2]-P[s*3+2],u=[turn*M[s*3],turn*M[s*3+1],turn*M[s*3+2]];
  const out=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]],length=Math.hypot(...out)||1;
  for(let c=0;c<4;c++){
   const i=c===0||c===3?s:d,f=from.ok[i]?from:to,p=i*3,o=(n+c)*STRIDE;
   if(c>1){under(f,p,v,o);under(to,p,v,o+3);}else for(let j=0;j<3;j++){v[o+j]=f.pos[p+j];v[o+3+j]=P[p+j];}
   for(let j=0;j<3;j++)v[o+6+j]=v[o+9+j]=out[j]/length;
   rest(o,f,i,f.ao,to.ao,2);
  }
  index.set([n,n+2,n+1,n,n+3,n+2],q);q+=6;
 }
 return {vertices:v,index,top,all:q};
}
// Returns null where the browser cannot draw in 3D.
export function createSurfaceRenderer(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:true});
 if(!gl||gl.isContextLost())return null;
 const compile=(type,source)=>{
  const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error(gl.getShaderInfoLog(shader));
  return shader;
 };
 const program=(vertex,fragment)=>{
  const p=gl.createProgram(),places=new Map();for(const s of [compile(gl.VERTEX_SHADER,vertex),compile(gl.FRAGMENT_SHADER,fragment)]){gl.attachShader(p,s);gl.deleteShader(s);}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost())throw new Error(gl.getProgramInfoLog(p));
  return {use:()=>gl.useProgram(p),at:name=>{if(!places.has(name))places.set(name,gl.getUniformLocation(p,name));return places.get(name);}};
 };
 const surface=program(shaders.SURFACE_VERTEX,shaders.SURFACE_FRAGMENT),depth=program(shaders.SURFACE_VERTEX,shaders.DEPTH_FRAGMENT),contact=program(shaders.SURFACE_VERTEX,shaders.CONTACT_FRAGMENT);
 const blur=program(shaders.QUAD_VERTEX,shaders.BLUR_FRAGMENT),copy=program(shaders.QUAD_VERTEX,shaders.COPY_FRAGMENT),floor=program(shaders.FLOOR_VERTEX,shaders.FLOOR_FRAGMENT),line=program(shaders.LINE_VERTEX,shaders.LINE_FRAGMENT),ball=program(shaders.BALL_VERTEX,shaders.BALL_FRAGMENT);
 const bind=(unit,texture)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);};
 const texture=(w,h,internal,format,type,data,filter,wrap=gl.CLAMP_TO_EDGE)=>{
  const t=gl.createTexture();bind(7,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,type,data);
  for(const [name,value] of [[gl.TEXTURE_MIN_FILTER,filter],[gl.TEXTURE_MAG_FILTER,filter],[gl.TEXTURE_WRAP_S,wrap],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,name,value);
  return t;
 };
 const target=(color,depthTexture=null)=>{
  const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);
  if(color)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);else gl.drawBuffers([gl.NONE]);
  if(depthTexture)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depthTexture,0);
  return f;
 };
 const plain=(w,h)=>texture(w,h,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.LINEAR);
 const shadowMap=texture(SHADOW,SHADOW,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
 const shadowTarget=target(null,shadowMap),spare=plain(CONTACT,CONTACT),spareTarget=target(spare);
 // The shadow below each box, kept until a surface or the choice of surfaces changes.
 const contacts=[];
 const contactOf=i=>contacts[i]??=(t=>({texture:t,target:target(t),fresh:false}))(plain(CONTACT,CONTACT));

 const lineArray=gl.createVertexArray(),lineBuffer=gl.createBuffer();
 gl.bindVertexArray(lineArray);gl.bindBuffer(gl.ARRAY_BUFFER,lineBuffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
 const ballArray=gl.createVertexArray(),ballBuffer=gl.createBuffer(),ballCount=makeBall();
 function makeBall(){
  const v=[],index=[],n=18,m=24;
  for(let a=0;a<=n;a++)for(let b=0;b<=m;b++){const t=a/n*Math.PI,p=b/m*2*Math.PI;v.push(Math.sin(t)*Math.cos(p),Math.cos(t),Math.sin(t)*Math.sin(p));}
  for(let a=0;a<n;a++)for(let b=0;b<m;b++){const i=a*(m+1)+b;index.push(i,i+1,i+m+1,i+1,i+m+2,i+m+1);}
  gl.bindVertexArray(ballArray);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(index),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,ballBuffer);
  for(const [at,size,offset] of [[1,4,0],[2,3,16]]){gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,size,gl.FLOAT,false,28,offset);gl.vertexAttribDivisor(at,1);}
  gl.bindVertexArray(null);return index.length;
 }
 const items=[];
 const release=item=>{gl.deleteVertexArray(item.array);gl.deleteBuffer(item.vertices);gl.deleteBuffer(item.index);for(const t of [item.palette,item.u,item.v])if(t)gl.deleteTexture(t);};
 function setCount(n){
  while(items.length>n)release(items.pop());
  while(items.length<n){
   const item={array:gl.createVertexArray(),vertices:gl.createBuffer(),index:gl.createBuffer(),top:0,all:0,palette:null,u:null,v:null,cyclic:false};
   gl.bindVertexArray(item.array);gl.bindBuffer(gl.ARRAY_BUFFER,item.vertices);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,item.index);
   for(const [at,size,offset] of ATTRIBUTES){gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,size,gl.FLOAT,false,STRIDE*4,offset*4);}
   gl.bindVertexArray(null);items.push(item);
  }
  stale();
 }
 function stale(){for(const c of contacts)c.fresh=false;}
 // Nearest line for every quarter of a fine step, read by the surface program.
 const nearestLines=(list,n)=>{
  const size=(n-1)*4+1,data=new Float32Array(size);
  for(let i=0,j=0;i<size;i++){const u=i/4;while(j+1<list.length&&Math.abs(list[j+1]-u)<=Math.abs(list[j]-u))j++;data[i]=list.length?list[j]:-1e6;}
  return texture(size,1,gl.R32F,gl.RED,gl.FLOAT,data,gl.NEAREST);
 };
 function setStyle(i,{palette,cyclic,lines,W,H}){
  const item=items[i];for(const t of [item.palette,item.u,item.v])if(t)gl.deleteTexture(t);
  item.palette=texture(PALETTE_SIZE,1,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,palette,gl.LINEAR,cyclic?gl.REPEAT:gl.CLAMP_TO_EDGE);
  item.cyclic=cyclic;item.u=nearestLines(lines.u,W);item.v=nearestLines(lines.v,H);
 }
 function setMesh(i,from,to,tube){
  const item=items[i],made=surfaceVertices(from,to,tube);item.top=made.top;item.all=made.all;
  gl.bindVertexArray(item.array);gl.bindBuffer(gl.ARRAY_BUFFER,item.vertices);gl.bufferData(gl.ARRAY_BUFFER,made.vertices,gl.DYNAMIC_DRAW);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,made.index,gl.DYNAMIC_DRAW);gl.bindVertexArray(null);
  stale();
 }
 const drawAll=item=>gl.drawElements(gl.TRIANGLES,item.all,gl.UNSIGNED_INT,0),drawTop=item=>gl.drawElements(gl.TRIANGLES,item.top,gl.UNSIGNED_INT,0);
 // Run draw for every surface of a frame: {item,opacity,move} with move from 0 to 1.
 function each(prog,matrix,frame,draw){
  prog.use();gl.uniformMatrix4fv(prog.at('vp'),false,matrix);
  for(const {item:i,opacity,move} of frame.surfaces){
   const item=items[i];if(!item?.palette||!item.top)continue;
   gl.uniform1f(prog.at('m'),move);gl.uniform1i(prog.at('cyclic'),item.cyclic?1:0);
   if(prog===surface){bind(0,item.palette);bind(1,item.u);bind(2,item.v);gl.uniform1f(surface.at('opacity'),opacity);}
   gl.bindVertexArray(item.array);draw(item);
  }
 }
 function segments(matrix,points,color){
  if(!points.length)return;
  line.use();gl.uniformMatrix4fv(line.at('vp'),false,matrix);gl.uniform4fv(line.at('col'),color);gl.bindVertexArray(lineArray);gl.bindBuffer(gl.ARRAY_BUFFER,lineBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STREAM_DRAW);gl.drawArrays(gl.LINES,0,points.length/3);
 }
 const quad=()=>{gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLES,0,3);};
 function contactPass(frame,made){
  gl.bindFramebuffer(gl.FRAMEBUFFER,made.target);gl.viewport(0,0,CONTACT,CONTACT);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendEquation(gl.MAX);
  each(contact,multiply(orthographic(2,.1,20),viewMatrix([0,8,0],[1,0,0],[0,0,-1],[0,1,0])),frame,drawAll);
  gl.blendEquation(gl.FUNC_ADD);gl.disable(gl.BLEND);blur.use();gl.uniform1i(blur.at('t'),0);
  [[1.6,0],[0,1.6],[3.2,0],[0,3.2],[1,0],[0,1]].forEach(([x,y],i)=>{
   gl.bindFramebuffer(gl.FRAMEBUFFER,i%2?made.target:spareTarget);bind(0,i%2?spare:made.texture);gl.uniform2f(blur.at('d'),x/CONTACT,y/CONTACT);quad();
  });
  made.fresh=true;
 }
 function shadowPass(frame,solid){
  const l=frame.key,up=Math.abs(l[1])>.98?[1,0,0]:[0,1,0],r=[up[1]*l[2]-up[2]*l[1],up[2]*l[0]-up[0]*l[2],up[0]*l[1]-up[1]*l[0]],n=Math.hypot(...r),right=r.map(v=>v/n);
  const top=[l[1]*right[2]-l[2]*right[1],l[2]*right[0]-l[0]*right[2],l[0]*right[1]-l[1]*right[0]],matrix=multiply(orthographic(2.7,.5,14),viewMatrix([l[0]*6,l[1]*6+.4,l[2]*6],right,top,l));
  bind(3,null);gl.bindFramebuffer(gl.FRAMEBUFFER,shadowTarget);gl.viewport(0,0,SHADOW,SHADOW);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.clear(gl.DEPTH_BUFFER_BIT);
  if(solid){gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,2);each(depth,matrix,frame,drawAll);gl.disable(gl.POLYGON_OFFSET_FILL);}
  return matrix;
 }
 // See-through surfaces that cross have no fixed order, so the order is found for
 // every point: each pass keeps only what lies nearest behind the pass before it, and
 // is laid under what is already there.
 let peels=null;
 function freePeels(){if(!peels)return;for(const t of peels.textures)gl.deleteTexture(t);for(const f of peels.targets)gl.deleteFramebuffer(f);peels=null;}
 function peelTargets(w,h){
  if(peels?.w===w&&peels.h===h)return peels;
  freePeels();
  const color=plain(w,h),sum=plain(w,h),depths=[0,1].map(()=>texture(w,h,gl.DEPTH_COMPONENT32F,gl.DEPTH_COMPONENT,gl.FLOAT,null,gl.NEAREST));
  return peels={w,h,color,sum,depths,targets:[target(color,depths[0]),target(color,depths[1]),target(sum)],textures:[color,sum,...depths]};
 }
 function lay(t){copy.use();bind(6,t);gl.uniform1i(copy.at('t'),6);quad();}
 function seeThrough(frame,screen){
  const {w,h}=frame.viewport,fine=w*h<2.6e6?2:1,T=peelTargets(w*fine,h*fine),passes=Math.min(9,2*frame.surfaces.length+2);
  gl.disable(gl.SCISSOR_TEST);gl.viewport(0,0,T.w,T.h);gl.clearColor(0,0,0,0);gl.bindFramebuffer(gl.FRAMEBUFFER,T.targets[2]);gl.clear(gl.COLOR_BUFFER_BIT);
  for(let n=0;n<passes;n++){
   bind(6,null);bind(5,n?T.depths[1-n%2]:null);gl.bindFramebuffer(gl.FRAMEBUFFER,T.targets[n%2]);
   gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   surface.use();gl.uniform1i(surface.at('peel'),n?1:0);gl.uniform1f(surface.at('px'),frame.px*fine);each(surface,frame.matrix,frame,drawTop);
   gl.bindFramebuffer(gl.FRAMEBUFFER,T.targets[2]);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE_MINUS_DST_ALPHA,gl.ONE);lay(T.color);
  }
  bind(5,null);screen();gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);lay(T.sum);bind(6,null);
  gl.enable(gl.DEPTH_TEST);surface.use();gl.uniform1i(surface.at('peel'),0);
 }
 // frame: viewport {x,y,w,h} in canvas pixels from the bottom left; matrix, eye, key,
 // fill; surfaces [{item,opacity,move}]; lines, cuts [along x, along y] as fine
 // positions or -1; dark, px (pixels per unit); floor (shadow strength), grid and
 // gridColor; loose and looseColor; balls [{at,r,color}].
 function drawFrame(frame,number){
  const solid=frame.surfaces.every(s=>s.opacity>.999),{x,y,w,h}=frame.viewport,below=contactOf(number),dark=frame.dark?1:0;
  const screen=()=>{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(x,y,w,h);gl.enable(gl.SCISSOR_TEST);gl.scissor(x,y,w,h);};
  gl.disable(gl.SCISSOR_TEST);if(!below.fresh)contactPass(frame,below);
  const light=shadowPass(frame,solid);screen();bind(3,shadowMap);bind(4,below.texture);
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  if(frame.floor>.01){
   floor.use();gl.uniformMatrix4fv(floor.at('vp'),false,frame.matrix);gl.uniformMatrix4fv(floor.at('lvp'),false,light);gl.uniform1i(floor.at('shadow'),3);gl.uniform1i(floor.at('contact'),4);gl.uniform1f(floor.at('alpha'),frame.floor);gl.uniform1i(floor.at('dark'),dark);
   gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  segments(frame.matrix,frame.grid,frame.gridColor);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);surface.use();
  ['pal','lineU','lineV','shadow'].forEach((name,i)=>gl.uniform1i(surface.at(name),i));gl.uniform1i(surface.at('prev'),5);gl.uniform1i(surface.at('peel'),0);
  gl.uniformMatrix4fv(surface.at('lvp'),false,light);for(const name of ['eye','key','fill'])gl.uniform3fv(surface.at(name),frame[name]);
  gl.uniform1i(surface.at('showLines'),frame.lines?1:0);gl.uniform1i(surface.at('dark'),dark);gl.uniform2f(surface.at('slice'),...frame.cuts);gl.uniform1f(surface.at('px'),frame.px);
  if(solid){gl.disable(gl.BLEND);each(surface,frame.matrix,frame,drawAll);}
  else if(frame.surfaces.length>1)seeThrough(frame,screen);
  else{
   // See inside: only the outer face, its far side first and then its near side.
   gl.depthMask(false);gl.enable(gl.CULL_FACE);each(surface,frame.matrix,frame,item=>{gl.cullFace(gl.FRONT);drawTop(item);gl.cullFace(gl.BACK);drawTop(item);});gl.disable(gl.CULL_FACE);gl.depthMask(true);
  }
  gl.enable(gl.BLEND);segments(frame.matrix,frame.loose,frame.looseColor);gl.disable(gl.BLEND);
  if(frame.balls.length){
   ball.use();gl.uniformMatrix4fv(ball.at('vp'),false,frame.matrix);gl.uniform3fv(ball.at('eye'),frame.eye);gl.uniform3fv(ball.at('key'),frame.key);
   const data=new Float32Array(frame.balls.length*7);frame.balls.forEach((b,i)=>data.set([...b.at,b.r,...b.color],i*7));
   gl.bindVertexArray(ballArray);gl.bindBuffer(gl.ARRAY_BUFFER,ballBuffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STREAM_DRAW);gl.drawElementsInstanced(gl.TRIANGLES,ballCount,gl.UNSIGNED_SHORT,0,frame.balls.length);
  }
  gl.bindVertexArray(null);
 }
 return {
  setCount,setStyle,setMesh,stale,
  render(frames){
   if(gl.isContextLost())return;
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.SCISSOR_TEST);gl.viewport(0,0,canvas.width,canvas.height);gl.depthMask(true);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   frames.forEach(drawFrame);
  },
  // Gives the graphics memory back at once instead of waiting for the page to close.
  dispose(){if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();}
 };
}
