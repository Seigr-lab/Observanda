import {pdfEquationAssets} from './pdf-content-blocks.js';
import {createFont} from './font-parser.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {BUNDLED_FONTS,faceCSS,customFontId,validCustomFont} from './web/font-catalogue.js';
import {validPdfFontPins} from './web/pdf-font-model.js';
import {inspectFont} from './font-inspector.js';
import {PdfLayoutError} from './web/pdf-layout-model.js';
import {positionedGlyphFailures} from './pdf-missing-glyphs.js';
// Characters a chosen font lacks, such as Greek letters, µ or arrows in scientific notation,
// print from one bundled fallback font. Its face is declared under the chosen font's own
// family and only for those characters (unicode-range), so all other text keeps the chosen
// font and nothing reaches an unembedded system font. A character neither font holds is
// still refused with its positions.
export const PDF_FALLBACK_FONT='source-serif';
const codeRanges=points=>{
 const ranges=[];
 for(const point of [...points].sort((a,b)=>a-b)){const last=ranges.at(-1);if(last&&point===last[1]+1)last[1]=point;else ranges.push([point,point]);}
 return ranges.map(([from,to])=>'U+'+from.toString(16).toUpperCase()+(to>from?'-'+to.toString(16).toUpperCase():'')).join(',');
};
async function fallbackFont(signal){
 const font=BUNDLED_FONTS.find(item=>item.id===PDF_FALLBACK_FONT),faces=[],points=new Set();
 for(const face of font.faces){
  signal?.throwIfAborted();const bytes=await readFile(new URL('./fonts/'+face.file,import.meta.url),{signal});
  for(const point of createFont(bytes).characterSet)points.add(point);faces.push({face,bytes});
 }
 return {faces,points};
}
// Bundled fonts and exact retained custom-font pins are embedded. Document
// names and source links never become paths or remote font requests.
export async function embedPdfFonts(compiled,{signal,maxFontBytes=32*1024*1024,customFonts=new Map(),templateFaceHashes}={}){
 if(compiled?.version!==1||typeof compiled.html!=='string'||!Array.isArray(compiled.fonts)||!Number.isSafeInteger(maxFontBytes)||maxFontBytes<1||maxFontBytes>32*1024*1024)throw new PdfLayoutError('PDF_FONT');
 if(!(customFonts instanceof Map)||!validPdfFontPins(compiled.fontPins??[]))throw new PdfLayoutError('PDF_FONT');
 const styles=[];let total=0,fallback=null;
 for(const id of new Set(compiled.fonts)){
  const custom=customFontId(id),font=custom?customFonts.get(id):BUNDLED_FONTS.find(font=>font.id===id);if(!font)throw new PdfLayoutError('PDF_FONT',[id]);
  if(custom){
   const pin=compiled.fontPins?.find(pin=>pin.id===id);if(!pin||font.revision!==pin.revision||!validCustomFont(font)||font.id!==id||!font.embed||font.restricted||!Buffer.isBuffer(font.bytes))throw new PdfLayoutError('PDF_FONT',[id]);
   let info;try{info=inspectFont(font.bytes);}catch{throw new PdfLayoutError('PDF_FONT',[id]);}
   if(info.sha256!==id.slice(7)||info.restricted||font.faces[0].file!==id+'.'+info.extension||font.faces[0].style!==info.style||JSON.stringify(font.faces[0].weight)!==JSON.stringify(info.weight)||JSON.stringify(font.faces[0].axes)!==JSON.stringify(info.axes))throw new PdfLayoutError('PDF_FONT',[id]);
  }
  const available=new Set();
  for(const face of font.faces){
   signal?.throwIfAborted();const bytes=custom?font.bytes:await readFile(new URL('./fonts/'+face.file,import.meta.url),{signal});total+=bytes.length;
   if(total>maxFontBytes)throw new PdfLayoutError('PDF_CAPACITY');
   if(!custom&&templateFaceHashes?.has(face.file)&&createHash('sha256').update(bytes).digest('hex')!==templateFaceHashes.get(face.file))throw new PdfLayoutError('PDF_TEMPLATE_COMPONENT');
   for(const point of createFont(bytes).characterSet)available.add(point);
   const type={ttf:'font/ttf',otf:'font/otf',woff:'font/woff',woff2:'font/woff2'}[face.file.split('.').at(-1)];
   styles.push(faceCSS(id,face,'data:'+type+';base64,'+bytes.toString('base64')));
  }
  let missing=(compiled.glyphs?.[id]??[]).filter(point=>!available.has(point));
  if(missing.length&&id!==PDF_FALLBACK_FONT){
   fallback??=await fallbackFont(signal);
   const covered=missing.filter(point=>fallback.points.has(point));
   if(covered.length){
    const range=codeRanges(covered);
    for(const face of font.faces){
     // The chosen face's style and weights, so the fallback is matched with it.
     const chosen=fallback.faces.find(item=>item.face.style===face.style)??fallback.faces[0],type={ttf:'font/ttf',otf:'font/otf',woff:'font/woff',woff2:'font/woff2'}[chosen.face.file.split('.').at(-1)];
     total+=chosen.bytes.length;if(total>maxFontBytes)throw new PdfLayoutError('PDF_CAPACITY');
     styles.push(faceCSS(id,{...face,file:chosen.face.file},'data:'+type+';base64,'+chosen.bytes.toString('base64')).replace('font-display:swap','unicode-range:'+range+';font-display:swap'));
    }
    missing=missing.filter(point=>!fallback.points.has(point));
   }
  }
  if(missing.length){
   const error=new PdfLayoutError('PDF_GLYPH',[id,...missing.slice(0,256).map(point=>'U+'+point.toString(16).toUpperCase())]);
   error.preflight=positionedGlyphFailures(compiled.html,id,missing);throw error;
  }
 }
 if(compiled.equations){const math=await pdfEquationAssets({signal,maxBytes:maxFontBytes-total});styles.push(math.css);total+=math.bytes;}
 signal?.throwIfAborted();return {...compiled,html:compiled.html.replace('</head>','<style>'+styles.join('\n')+'</style></head>'),fontBytes:total};
}
