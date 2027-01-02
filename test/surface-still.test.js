import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {surfaceStillSVG,MAX_STILL_FACES} from '../src/web/surface-still.js';
import {translator} from '../src/web/i18n/runtime.js';
import {exampleSurface,exampleFigure,plainSheet,holedSheet,roundTube,logSheet,threeRooms} from './surface-viewer-fixture.js';

const languages=['en','ca','es','nb','nn'],messages=Object.fromEntries(await Promise.all(languages.map(async l=>[l,JSON.parse(await readFile(new URL('../src/web/locales/'+l+'/surfaceViewer.json',import.meta.url),'utf8'))])));
const draw=(figure,options={})=>{const language=options.language??'en';return surfaceStillSVG(figure,{language,translate:translator(language,messages[language]),...options});};
// Text as a reader sees it: wrapped lines joined again.
const words=svg=>svg.replace(/<title>[\s\S]*?<\/title>|<desc>[\s\S]*?<\/desc>/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
function wellFormed(svg){
 const open=[];assert.doesNotMatch(svg.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi,''),/&/);
 const rest=svg.replace(/<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g,(_,end,name,attributes,empty)=>{
  const names=[...attributes.matchAll(/([\w:-]+)=/g)].map(m=>m[1]);if(end)assert.equal(open.pop(),name);else if(!empty)open.push(name);
  if(!/="[^"]*=/.test(attributes))assert.equal(new Set(names).size,names.length,'an attribute is repeated in '+name);return '';
 });
 assert.deepEqual(open,[]);assert.doesNotMatch(rest,/[<>]/);
}
const figures=()=>({
 sheet:exampleFigure('Compost & <straw>',[plainSheet()]),hole:exampleFigure('Bench',[holedSheet()]),tube:exampleFigure('Log',[roundTube()]),open:exampleFigure('Log, seen inside',[roundTube()],{opacity:.5}),
 log:exampleFigure('Dye',[logSheet()]),overlay:threeRooms(),side:threeRooms({arrangement:'side'}),large:exampleFigure('Dunes',[exampleSurface(1,'Dunes',300,300,(x,y)=>Math.sin(x*3)*Math.cos(y*4))])
});

test('a still is the same every time, valid, and within its size and face limits',()=>{
 for(const [name,figure] of Object.entries(figures())){
  const svg=draw(figure);assert.equal(svg,draw(structuredClone(figure)),name);wellFormed(svg);
  assert.match(svg,/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);assert.ok(Buffer.byteLength(svg)<1.5*1024*1024,name+' is '+Buffer.byteLength(svg));
  assert.ok((svg.match(/<path/g)??[]).length<=MAX_STILL_FACES+600,name);assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
 }
});
test('a still holds nothing that runs, loads or needs a style sheet',()=>{
 for(const figure of Object.values(figures()))assert.doesNotMatch(draw(figure),/<script|<style|\sstyle=|foreignObject|<image|<use|\son[a-z]+=|href=|url\((?!#)|@import|data:/i);
});
test('a still has a title and a description for readers who cannot see it',()=>{
 const figure=figures().sheet;figure.description='Warmest in the far corner.';const svg=draw(figure);
 assert.match(svg,/<title>Compost &amp; &lt;straw&gt;<\/title>/);assert.match(svg,/<desc>Warmest in the far corner\. [^<]*Compost heap[^<]*<\/desc>/);
});
test('a still says what was given and what was filled in, following the basis of the data',()=>{
 for(const [basis,text] of [['measured','Thin lines run through measured values.'],['calculated','Thin lines run through calculated values.']]){
  const svg=words(draw(exampleFigure('Basis',[{...plainSheet(),basis}])));assert.ok(svg.includes(text),basis);assert.ok(svg.includes('between them is filled in'));if(basis!=='measured')assert.ok(!svg.includes('measured'));
 }
 const fitted=words(draw(exampleFigure('Basis',[{...plainSheet(),basis:'fitted'}])));assert.ok(fitted.includes('All values come from a fitted rule. None was measured.')&&!fitted.includes('Thin lines'));
 const shown=draw(figures().sheet),hidden=draw({...figures().sheet,view:{...figures().sheet.view,measuredLines:false}});assert.ok(hidden.length<shown.length);assert.ok(!words(hidden).includes('Thin lines'));
});
test('axes name their quantity and unit, and a hole is explained',()=>{
 const svg=words(draw(figures().hole));for(const text of ['Distance (m)','Depth (cm)','Warmth (°C)','Openings have no value.'])assert.ok(svg.includes(text),text);
 assert.ok(words(draw(figures().log)).includes('Dye (mg/L), log scale'));
});
test('superposed surfaces carry a key with number and name, side by side a heading each',()=>{
 for(const arrangement of ['overlay','side']){const svg=words(draw(threeRooms(),{arrangement}));for(const name of ['1 Cellar','2 Kitchen with the oven on','3 Attic'])assert.ok(svg.includes(name),arrangement+': '+name);}
 assert.ok(words(draw(threeRooms())).includes('The numbers on the axes hold for every surface.'));
 assert.ok(words(draw({...threeRooms(),view:{...threeRooms().view,sameScale:false}})).includes('These numbers hold for surface 1 only'));
});
test('only the chosen surfaces are drawn, and one alone when asked',()=>{
 const figure=threeRooms(),[first,second,third]=figure.surfaces.map(s=>s.id),two=words(draw(figure,{shown:[third,first]}));
 assert.ok(two.includes('1 Cellar')&&two.includes('3 Attic')&&!two.includes('Kitchen'));
 const one=words(draw(figure,{arrangement:'single',selected:second}));assert.ok(!one.includes('Cellar')&&!one.includes('Attic'));
});
test('a still is written in all five languages and follows their numbers',()=>{
 const seen=new Set();
 for(const language of languages){const svg=draw(threeRooms(),{language});wellFormed(svg);assert.ok(words(svg).includes(messages[language].overlayShared),language);seen.add(svg);}
 assert.equal(seen.size,languages.length);
});
test('light and dark stills differ, and a still without messages is refused',()=>{
 assert.notEqual(draw(figures().sheet),draw(figures().sheet,{theme:'dark'}));assert.throws(()=>surfaceStillSVG(figures().sheet),TypeError);
});
