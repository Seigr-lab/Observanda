// The view as it stands, composed into one PNG with its title, key and notes.
import {surfaceColorScale} from './surface-axes.js';
import {paletteColor} from './surface-colors.js';
import {paintScale} from './surface-viewer-controls.js';

function wrapped(ctx,text,width){
 const rows=[];let row='';
 for(const word of text.split(/\s+/)){
  const next=row?row+' '+word:word;if(row&&ctx.measureText(next).width>width){rows.push(row);row=word;}else row=next;
 }
 return row?[...rows,row]:rows;
}
// paint(ctx) draws the surfaces with their axes in an area of size {w,h}.
export function surfacePicture({document,size,scale,colors,language,title,key,scaleLayer,scaleName,notes,paint}){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),pad=28,inner=size.w-pad*2,font=(px,bold)=>(bold?'600 ':'')+px+'px '+colors.font;
 // Measure every line first, so that the picture is exactly as tall as its content.
 ctx.font=font(22,true);const heading=wrapped(ctx,title,inner);
 ctx.font=font(13,false);const sentences=notes.map(text=>wrapped(ctx,text,inner)),names=key.map(k=>({...k,rows:wrapped(ctx,k.text,inner-34)}));
 const places=[];let x=pad,y=pad+heading.length*28+8;
 for(const k of names){
  const wide=34+Math.max(...k.rows.map(row=>ctx.measureText(row).width));if(x>pad&&x+wide>size.w-pad){x=pad;y+=22;}
  places.push({...k,x,y});x+=wide+22;if(k.rows.length>1){x=pad;y+=(k.rows.length-1)*17+22;}
 }
 const top=names.length?y+(x>pad?30:8):y,shapes=scaleLayer&&surfaceColorScale(scaleLayer,{language,width:260,size:12,measure:text=>{ctx.font=font(12,false);return ctx.measureText(text).width;}});
 const legend=shapes?shapes.height+30:0,height=top+size.h+legend+sentences.reduce((sum,rows)=>sum+rows.length*18+4,0)+pad;
 canvas.width=Math.round(size.w*scale);canvas.height=Math.round(height*scale);ctx.scale(scale,scale);ctx.fillStyle=colors.surface;ctx.fillRect(0,0,size.w,height);
 ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle=colors.text;ctx.font=font(22,true);heading.forEach((row,i)=>ctx.fillText(row,pad,pad+20+i*28));
 ctx.font=font(13,false);
 for(const k of places){
  for(let i=0;i<24;i++){ctx.fillStyle=paletteColor(k.palette,.08+.84*i/23);ctx.fillRect(k.x+i,k.y+2,1.5,12);}
  ctx.fillStyle=colors.text;k.rows.forEach((row,i)=>ctx.fillText(row,k.x+32,k.y+12+i*17));
 }
 ctx.save();ctx.translate(0,top);paint(ctx);ctx.restore();
 let at=top+size.h;
 if(shapes){ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle=colors.text;ctx.font=font(13,true);ctx.fillText(scaleName,pad,at+12,inner);ctx.save();ctx.translate(pad,at+20);paintScale(ctx,shapes,colors);ctx.restore();at+=legend;}
 ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle=colors.muted;ctx.font=font(13,false);
 for(const rows of sentences){for(const row of rows){ctx.fillText(row,pad,at+14);at+=18;}at+=4;}
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('The picture could not be made')),'image/png'));
}
