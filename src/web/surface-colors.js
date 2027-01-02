// Colour scales of 3D surfaces, built in OKLab so that lightness rises evenly and
// the scales survive colour blindness, greyscale printing and dark backgrounds.
// A scale is 512 opaque RGBA entries.
export const PALETTE_SIZE=512;
const TAU=2*Math.PI;

function linearRGB(L,a,b){
 const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.2914855480*b)**3;
 return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.7076147010*s];
}
export const encodeSRGB=v=>{v=Math.max(0,Math.min(1,v));return Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055));};
export const decodeSRGB=byte=>{const v=byte/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
// Colours outside the screen's range lose chroma, never lightness or hue.
function oklabBytes(L,a,b){
 let color,keep=1;
 for(let n=0;n<20;n++){color=linearRGB(L,a*keep,b*keep);if(color.every(v=>v>=-.001&&v<=1.001))break;keep*=.93;}
 return color.map(encodeSRGB);
}
function fill(color){
 const out=new Uint8Array(PALETTE_SIZE*4);
 for(let i=0;i<PALETTE_SIZE;i++){const [r,g,b]=color(i);out.set([r,g,b,255],i*4);}
 return out;
}
// Lightness, chroma and hue at even steps: deep violet to warm yellow.
const SEQUENCE=[[.36,.125,300],[.44,.125,272],[.52,.105,238],[.60,.100,206],[.68,.125,172],[.76,.150,138],[.84,.160,108],[.915,.150,94]];
function sequential(i){
 const p=i/(PALETTE_SIZE-1)*(SEQUENCE.length-1),k=Math.min(SEQUENCE.length-2,Math.floor(p)),f=p-k,A=SEQUENCE[k],B=SEQUENCE[k+1];
 const hue=(A[2]+(B[2]-A[2])*f)*Math.PI/180,chroma=A[1]+(B[1]-A[1])*f;
 return oklabBytes(A[0]+(B[0]-A[0])*f,chroma*Math.cos(hue),chroma*Math.sin(hue));
}
// Light at the start, down a cool side to dark at half a round, back up a warm side.
function cyclic(i){
 const w=i/PALETTE_SIZE*TAU,s=Math.sin(w),deep=((1-Math.cos(w))/2)**4;
 const hue=(s>=0?245:50)*Math.PI/180,chroma=.135*Math.abs(s)**.8,violet=340*Math.PI/180;
 return oklabBytes(.655+.235*Math.cos(w),chroma*Math.cos(hue)+.075*Math.cos(violet)*deep,chroma*Math.sin(hue)+.075*Math.sin(violet)*deep);
}
// Superposed surfaces: one hue for a whole surface, lighter where it is higher.
export const SURFACE_HUES=Object.freeze([[255,.15],[55,.15],[155,.14],[350,.16],[95,.14],[300,.15]]);
function oneHue(index){
 const [degrees,strength]=SURFACE_HUES[index],hue=degrees*Math.PI/180;
 return i=>{const t=i/(PALETTE_SIZE-1),chroma=strength*(1-.35*t*t);return oklabBytes(.42+.46*t,chroma*Math.cos(hue),chroma*Math.sin(hue));};
}
const made=new Map();
function once(key,color){if(!made.has(key))made.set(key,fill(color));return made.get(key);}
export const surfacePalette=(goesRound=false)=>goesRound?once('cyclic',cyclic):once('sequential',sequential);
export const surfaceHuePalette=index=>once(index%SURFACE_HUES.length,oneHue(index%SURFACE_HUES.length));
export function paletteEntry(palette,t){
 const i=Math.max(0,Math.min(PALETTE_SIZE-1,Math.round(t*(PALETTE_SIZE-1))))*4;
 return [palette[i],palette[i+1],palette[i+2]];
}
const hex=n=>n.toString(16).padStart(2,'0');
export const bytesColor=([r,g,b])=>'#'+hex(r)+hex(g)+hex(b);
export const paletteColor=(palette,t)=>bytesColor(paletteEntry(palette,t));
