import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pdfLayoutPreset,validPdfLayout} from '../src/web/pdf-layout-model.js';
import {compilePdfDocument} from '../src/pdf-document-renderer.js';
import {embedPdfFonts} from '../src/pdf-font-assets.js';
import {markdownRichText} from '../src/agent-markdown.js';
import {pdfCompositionDefaults} from '../src/web/pdf-composition-model.js';
import {validPdfPreflight} from '../src/pdf-preflight.js';
const header=()=>({version:1,id:randomUUID(),name:'Research report',language:'en',direction:'ltr',layout:pdfLayoutPreset()});
const section=(content='Exact observation')=>({id:randomUUID(),title:'Results',content,layout:null,start:null});
test('missing-glyph diagnostics identify the positioned text with the affected font',async()=>{
 const h=header(),text=(value,marks)=>({type:'paragraph',content:[{type:'text',text:value,...(marks?{marks}:{})}]}),
  s=section({type:'doc',content:[text('A文'),text('B文',[{type:'font_family',attrs:{font:'aref-ruqaa-ink'}}]),text('Readable')]});
 s.composition=pdfCompositionDefaults(s,h.layout);
 const input=await compilePdfDocument(h,[s]);
 await assert.rejects(embedPdfFonts(input),error=>{
  assert.equal(error.code,'PDF_GLYPH');assert.equal(validPdfPreflight(error.preflight),true);
  assert.deepEqual(error.preflight.findings,[{code:'PDF_GLYPH',severity:'fatal',blockId:'composition-block:0',blockIndex:0,sectionId:s.id,details:{}}]);return true;
 });
});
const linked={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Source',marks:[{type:'link',attrs:{href:'https://example.org/result',title:'',target:'_self',nofollow:false}}]}]},{type:'book_citation',attrs:{version:1,id:randomUUID(),title:'Cited result',authors:'An author',issued:'2026',locator:'p. 2',url:'https://example.org/citation'}}]};
test('PDF layouts preserve custom physical dimensions and reject unusable content areas',()=>{
 const layout=pdfLayoutPreset('print');Object.assign(layout,{widthMm:230,heightMm:170,columns:2,columnGapMm:7,fontSizePt:12.5});
 assert.equal(validPdfLayout(layout),true);assert.equal(layout.links,'disabled');layout.margins.left=200;assert.equal(validPdfLayout(layout),false);layout.margins.left=20;layout.columns=1.5;assert.equal(validPdfLayout(layout),false);
});
test('PDF compilation preserves ordered content, custom sections and explicit page starts',async()=>{
 const h=header(),first=section('FIRST 9007199254740993'),second=section('SECOND'),wide={...pdfLayoutPreset(),widthMm:297,heightMm:210};second.layout=wide;second.start='recto';
 const result=await compilePdfDocument(h,(async function*(){yield first;yield second;})());
 assert.equal(result.sections,2);assert.ok(result.html.indexOf('FIRST')<result.html.indexOf('SECOND'));assert.match(result.html,/9007199254740993/);assert.match(result.html,/size:297mm 210mm/);assert.match(result.html,/data-start="recto"/);assert.match(result.html,/table-header-group/);
 const embedded=await embedPdfFonts(result);assert.match(embedded.html,/data:font\/ttf;base64,/);assert.ok(embedded.fontBytes>0);
});
test('print link policy removes prose and citation links without removing their readable text',async()=>{
 const h=header(),s=section(linked);h.layout.links='disabled';const output=await compilePdfDocument(h,[s]);
 assert.doesNotMatch(output.html,/<a\b|https:\/\/example\.org/);assert.match(output.html,/Source/);assert.match(output.html,/Cited result/);
 const enabled=await compilePdfDocument(header(),[s]);assert.match(enabled.html,/<a href="https:\/\/example.org\/result"/);assert.match(enabled.html,/<a href="https:\/\/example.org\/citation"/);
});
test('PDF input rejects unresolved research, figures, duplicate identities and unavailable fonts',async()=>{
 const h=header(),s=section();await assert.rejects(compilePdfDocument(h,[s,s]),{code:'PDF_SECTION'});
 h.layout.font='editorial';await assert.rejects(compilePdfDocument(h,[s]),{code:'PDF_FONT'});h.layout.font='atkinson';
 s.content={type:'doc',content:[{type:'book_figure',attrs:{version:1,id:randomUUID(),figureId:randomUUID(),alternative:'A result'}}]};await assert.rejects(compilePdfDocument(h,[s]),{code:'PDF_UNRESOLVED_FIGURE'});
 await assert.rejects(compilePdfDocument(h,[]),{code:'PDF_EMPTY'});
});
test('PDF compilation escapes text and stops bounded input or cancellation without consuming later sections',async()=>{
 const h=header();h.name='</title><script>bad()</script>';h.layout.header='</style><script>bad()</script>';
 const output=await compilePdfDocument(h,[section('<img src="file:///private">')]);assert.doesNotMatch(output.html,/<script>|<img /);assert.match(output.html,/&lt;img/);
 let visited=0;await assert.rejects(compilePdfDocument(header(),(async function*(){visited++;yield section('x'.repeat(3000));visited++;yield section();})(),{maxBytes:2000}),{code:'PDF_CAPACITY'});assert.equal(visited,1);
 const controller=new AbortController();controller.abort();await assert.rejects(compilePdfDocument(header(),[section()],{signal:controller.signal}),{name:'AbortError'});
});

test('PDF font preflight rejects unsupported glyphs and accepts an explicit Arabic font',async()=>{
 const h=header();await assert.rejects(embedPdfFonts(await compilePdfDocument(h,[section('\u6587\u5b57')])),{code:'PDF_GLYPH'});
 h.layout.font='aref-ruqaa-ink';h.direction='rtl';h.language='ar';const arabic=section('\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645');arabic.title='';const output=await embedPdfFonts(await compilePdfDocument(h,[arabic]));assert.match(output.html,/dir="rtl"/);assert.ok(output.fontBytes>0);
});


test('PDF equations and sketches embed offline assets and reject unsafe or unsupported equation source',async()=>{
 const math={type:'book_equation',attrs:{version:1,id:randomUUID(),source:String.raw`x = \frac{1}{2} + \sqrt{4}`,label:'A retained equation'}},sketch={type:'book_sketch',attrs:{version:1,id:randomUUID(),title:'Circuit',description:'A line from the measured point.',width:400,height:200,background:'#ffffff',items:[{id:randomUUID(),kind:'text',colour:'#172332',x:20,y:30,text:'9007199254740993',size:20}]}};
 const compiled=await compilePdfDocument(header(),[section({type:'doc',content:[math,sketch]})]),embedded=await embedPdfFonts(compiled);
 assert.equal(compiled.equations,true);assert.match(embedded.html,/data:font\/woff2;base64,/);assert.doesNotMatch(embedded.html,/url\(fonts\//);assert.match(embedded.html,/<svg/);assert.match(embedded.html,/9007199254740993/);assert.doesNotMatch(embedded.html,/figure-reading-control|katex-error/);
 for(const source of [String.raw`\unknowncommand{1}`,String.raw`\href{https://example.org}{x}`])await assert.rejects(compilePdfDocument(header(),[section({type:'doc',content:[{...math,attrs:{...math.attrs,source}}]})]),{code:'PDF_EQUATION'});
 await assert.rejects(embedPdfFonts(compiled,{maxFontBytes:100}),{code:'PDF_CAPACITY'});
});

test('PDFs keep scientific notation written in Markdown: superscripts, subscripts, units and formulas',async()=>{
 const {markdownRichText}=await import('../src/agent-markdown.js');
 const doc=markdownRichText('The leak is 5×10^-3^ of V~0~ through 100 GΩ at 25 °C.\n\n$$ Voltage left alone\nV(t) = V_0 \\exp\\left(-\\frac{t}{R C}\\right)\n$$');
 const compiled=await compilePdfDocument(header(),[section(doc)]);
 assert.equal(compiled.equations,true);
 assert.match(compiled.html,/5×10<sup>-3<\/sup> of V<sub>0<\/sub> through 100 GΩ at 25 °C\./);
 assert.match(compiled.html,/<figure [^>]*class="book-equation"[^>]*><div role="img" aria-label="Voltage left alone\. V\(t\)/);
 assert.match(compiled.html,/class="katex-html"/);assert.doesNotMatch(compiled.html,/katex-error/);
});

test('PDFs print Greek letters, µ and arrows the chosen font lacks from the bundled fallback font, for those characters only',async()=>{
 const compiled=await compilePdfDocument(header(),[section('Capacitance 5 µF, ε and α → τ = R·C')]),embedded=await embedPdfFonts(compiled);
 const faces=[...embedded.html.matchAll(/@font-face\{font-family:"Atkinson Hyperlegible Next";[^}]*\}/g)].map(match=>match[0]);
 assert.equal(faces.length,2);assert.doesNotMatch(faces[0],/unicode-range/);
 const range=/unicode-range:([^;]+);/.exec(faces[1])[1];
 for(const point of ['U+B5','U+3B1','U+3B5','U+3C4','U+2192'])assert.ok(range.split(',').includes(point),point);
 assert.ok(!range.split(',').some(item=>['U+41','U+61','U+20'].includes(item)));
 // A character no bundled font holds is still refused.
 await assert.rejects(embedPdfFonts(await compilePdfDocument(header(),[section('α \u6587')])),{code:'PDF_GLYPH'});
});

test('PDFs print code, bold code and code blocks in the bundled monospace font on every computer',async()=>{
 const compiled=await compilePdfDocument(header(),[section(markdownRichText('**`start_voltage`:** 0.33 V and *`gain`*\n\n```\nrun --fast\n```'))]);
 assert.ok(compiled.fonts.includes('source-code-pro'));
 const code=new Set(compiled.glyphs['source-code-pro']);for(const char of 'start_voltagegainrun-f')assert.ok(code.has(char.codePointAt(0)),char);
 assert.ok(!new Set(compiled.glyphs[header().layout.font]).has('_'.codePointAt(0)));
 const embedded=await embedPdfFonts(compiled);
 assert.match(embedded.html,/code,pre\{font-family:"Source Code Pro",monospace\}/);
 // Regular and italic faces, each with the whole weight range, so bold code is real bold.
 const faces=[...embedded.html.matchAll(/@font-face\{font-family:"Source Code Pro";[^}]*\}/g)].map(match=>match[0]);
 assert.equal(faces.length,2);for(const face of faces)assert.match(face,/font-weight:200 900/);
 assert.ok(faces.some(face=>/font-style:italic/.test(face)));
 // Text without code embeds no monospace font.
 assert.ok(!(await compilePdfDocument(header(),[section('Plain words')])).fonts.includes('source-code-pro'));
});
