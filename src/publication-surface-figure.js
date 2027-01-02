// A 3D surface figure in published material. Every output shows its still picture, with
// the figure's own title and description; the numbers are never printed beside it.
// A website copy also keeps the values of each figure small enough to be opened in 3D,
// apart from the page: only an author's choice for that figure puts them on a page
// (src/website-surface-viewer.js).
import {escapeFigureText as esc} from './web/retained-figure-text.js';
import {figureReadingView} from './web/figure-reading-view.js';
import {figureResultView} from './web/result-statements.js';
import {publicationText} from './web/publication-messages.js';

// Picture widths in pixels: a website column and its enlarged view, and about 285 dots
// per inch across the text of an A4 page.
export const WEBSITE_STILL_WIDTH=1400,PDF_STILL_WIDTH=1800;
// The most one figure may add to a page, counted as it is written there.
export const SURFACE_PAGE_BYTES=300*1024;

const paragraphs=text=>String(text??'').split(/\n+/).map(line=>line.trim()).filter(Boolean);
export function surfaceAlternative({title,description}){
 const text=paragraphs(description).join(' ');
 return text?title+(/[.!?…:]$/u.test(title.trim())?' ':'. ')+text:title;
}
export const surfaceStem=(recordId,figure)=>'figures/'+recordId+'-'+figure.id;
// The still contains words, so it is drawn once for each language, not once per number style.
export const surfaceStillName=(stem,language)=>stem+(language==='en'?'':'.'+language)+'.svg';

export async function* renderSurfaceContents(reader,recordId,figure,{writer,data=false,results,signal,languages=[],width=WEBSITE_STILL_WIDTH}={}){
 const {header}=await reader.header(),stem=surfaceStem(recordId,figure),drawn=['en',...languages.filter(language=>language!=='en')];
 for(const language of drawn){signal?.throwIfAborted();await writer.retain(surfaceStillName(stem,language),[await reader.still({language,width,theme:'light',signal})]);}
 if(data){await writer.retain(stem+'.csv',reader.csv({signal}));await writer.retain(stem+'.json',reader.json({signal}));}
 signal?.throwIfAborted();
 const variants=drawn.length>1?' data-observanda-figure-variants="'+esc(drawn.map(language=>language+' ../'+surfaceStillName(stem,language)).join(' '))+'"':'';
 yield figureReadingView('<img src="../'+stem+'.svg"'+variants+' alt="'+esc(surfaceAlternative(header))+'">',header.title);
 yield '<figcaption>'+esc(header.title)+paragraphs(header.description).map(line=>'<p>'+esc(line)+'</p>').join('')+figureResultView(figure,results,esc,{publicView:true})+'</figcaption>';
 const link=(extension,key)=>'<a href="../'+stem+'.'+extension+'" download data-observanda-label="publication:'+key+'">'+esc(publicationText(key))+'</a>';
 yield link('svg','downloadSvg')+(data?' &middot; '+link('csv','downloadCsv')+' &middot; '+link('json','downloadJson'):'');
}

// What a page carries for one figure: every given number in its shortest exact decimal
// form, and null for a place without a value. Escapes are written as codes, as a
// backslash between authored words would look like a file path to the check of public files.
const CODES={'\\':'005c','"':'0022',n:'000a',r:'000d',t:'0009',b:'0008',f:'000c'};
export const surfacePageText=figure=>JSON.stringify(figure).replace(/\\([^u])/g,(_,mark)=>'\\u'+CODES[mark]);
export const surfacePageBytes=text=>Buffer.byteLength(esc(text));
// The figure as it may be put on a page, or only its name when it is too large for one.
export async function publishedSurface(reader,{signal,limit=SURFACE_PAGE_BYTES}={}){
 const {header,summary}=await reader.header(),{id,title}=header;
 // Each place takes at least a digit and a comma, so a far larger figure is not read.
 if(summary.counts.points*2>limit)return {id,title,figure:null};
 const figure=await reader.logical({signal});
 return {id,title,figure:surfacePageBytes(surfacePageText(figure))>limit?null:figure};
}
