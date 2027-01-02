import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parse} from 'parse5';
import {attr,descendants} from '../src/website-migration-views.js';
import {websiteSourceId} from '../src/website-file-store.js';
import {publishSurfacePage,surfaceViewerText} from '../src/website-surface-viewer.js';
import {surfaceChoiceKey,surfaceChoice,changedSurfaceChoice,sourceSurfaces} from '../src/website-surface-choice.js';
import {SURFACE_PAGE_BYTES,surfacePageText,surfacePageBytes} from '../src/publication-surface-figure.js';
import {localizedRecordPage} from '../src/website-record-language.js';
import {withFigurePublicationChoices} from '../src/web/record-publication-privacy.js';
import {PUBLIC_SCRIPT_VERSIONS,publicScriptFingerprint} from '../src/public-script-versions.js';
import {assertPublicFiles} from '../src/privacy.js';
import {hasPrivateText} from '../src/privacy-text.js';
import {pdfFileResearch,pdfFileImageBytes} from '../src/pdf-publication-files.js';
import {preparePdfResearchPictures} from '../src/pdf-research-images.js';
import {plainSheet,holedSheet,roundTube} from './surface-viewer-fixture.js';
import {namedFigure,wideSheet,surfaceRecord,surfaceSite,surfaceStore} from './surface-publication-fixture.js';

const nodes=html=>[...descendants(parse(html))];
const holder=html=>nodes(html).find(node=>attr(node,'data-public-surface')!==undefined);
const everything=files=>[...files].map(([name,bytes])=>name+'\n'+bytes.toString('utf8')).join('\n');
const description='Warmth in the heap after one week.\nMeasured at noon.';
const heap=()=>namedFigure('Warm compost',[plainSheet(),holedSheet(),roundTube()],{description,note:'Read from below.'});
// A number with more digits than any picture shows.
const exactValue=figure=>String(figure.surfaces[0].heights[1][1]);
async function site(t,source,options){const {store,close}=await surfaceStore();t.after(close);return {store,...await opened(store,source,options)};}
const opened=async(store,source,options)=>({site:await surfaceSite(store,source,options)});

test('a website copy shows the still of a 3D figure in every language, with its title and description, and no values',async()=>{
 const figure=heap(),source=await surfaceRecord([figure]),output=await source.convert(),image=nodes(output.html).find(node=>node.tagName==='img');
 assert.equal(attr(image,'alt'),'Warm compost. Warmth in the heap after one week. Measured at noon.');
 const variants=attr(image,'data-observanda-figure-variants').split(' ');assert.deepEqual(variants.filter((_,i)=>i%2===0),['en','ca','es','nb','nn']);
 assert.match(output.html,/<figcaption>Warm compost<p>Warmth in the heap after one week\.<\/p><p>Measured at noon\.<\/p>/);
 const drawing=language=>output.assets.find(asset=>asset.path===variants[variants.indexOf(language)+1]).bytes.toString('utf8');
 for(const language of ['en','ca','es','nb','nn'])assert.match(drawing(language),new RegExp('^<svg[^>]* lang="'+language+'"'));
 assert.ok(!output.html.includes('<table'));assert.ok(!(output.html+output.css+output.assets.map(asset=>asset.bytes).join('')).includes(exactValue(figure)));
 assert.deepEqual(output.surfaceValues,{version:1,figures:[{id:figure.id,title:figure.title,figure}]});
 // The page shows the drawing of its own language, as for every other figure.
 const page='<!doctype html><html lang="ca"><body><section data-observanda-source="'+'a'.repeat(64)+'">'+output.html+'</section></body></html>';
 assert.equal(attr(nodes(localizedRecordPage(page)).find(node=>node.tagName==='img'),'src'),variants[3]);
});

test('a published page holds the values of a 3D figure only after its author lets visitors open it',{timeout:240000},async t=>{
 const figure=heap(),{store,site:f}=await site(t,await surfaceRecord([figure]),{language:'ca'});
 const before=await f.exported();assert.ok(!everything(before).includes(exactValue(figure)));assert.ok(!before.has('public-surface.js'));assert.equal(holder(before.get('index.html').toString()),undefined);
 assert.ok(!(await store.publicationInventory(f.siteId)).files.includes('public-surface.js'));
 const choices=await f.options();assert.deepEqual(choices.surfaces,[{id:figure.id,title:figure.title,fits:true}]);assert.deepEqual(choices.interactive,[]);
 await f.present({interactive:[figure.id]});assert.deepEqual((await f.options()).interactive,[figure.id]);
 assert.ok(f.page.html.includes(surfaceChoiceKey+'="'+figure.id+'"'));assert.ok(!f.page.html.includes(exactValue(figure)),'the saved page holds the choice, not the values');
 const files=await f.exported(),html=files.get('index.html').toString(),host=holder(html);
 assert.deepEqual(JSON.parse(attr(host,'data-public-surface-figure')),figure);assert.notEqual(attr(host,'hidden'),undefined);assert.ok(!html.includes(surfaceChoiceKey));
 assert.equal(host.childNodes[0].childNodes[0].value,'Obre en 3D');assert.match(html,/<script defer src="public-surface\.js\?v=[0-9a-f]{12}"><\/script>/);assert.match(html,/styles\/public-surface\.css/);
 assert.equal(files.get('public-surface.js').toString(),await surfaceViewerText('public-surface.js'));assert.ok(files.has('styles/public-surface.css'));
 // No other file of the website has them.
 files.delete('index.html');assert.ok(!everything(files).includes(exactValue(figure)));
 const {files:names}=await store.publicationInventory(f.siteId);assert.ok(names.includes('public-surface.js')&&names.includes('public-surface.css'));
 const preview=await store.file(f.siteId,'index.html',{revision:f.page.site.revision});assert.ok(preview.content.toString().includes('data-public-surface='));
 // Another presentation change leaves the choice, and turning it off takes the values away.
 await f.present({layout:'plain'});assert.deepEqual((await f.options()).interactive,[figure.id]);
 await f.present({layout:'plain',interactive:[]});assert.ok(!f.page.html.includes(surfaceChoiceKey));assert.ok(!everything(await f.exported()).includes(exactValue(figure)));
 await assert.rejects(f.present({interactive:[randomUUID()]}),{code:'NOT_FOUND'});await assert.rejects(f.present({interactive:['all']}),{code:'INVALID'});
});

test('what the record stops sharing leaves the page with its values, its name and its choice',{timeout:240000},async t=>{
 const shown=heap(),hidden=namedFigure('Secret greenhouse',[holedSheet()],{note:'Private reading note'}),source=await surfaceRecord([shown,hidden]),{site:f}=await site(t,source);
 await f.present({interactive:[shown.id,hidden.id]});assert.ok(everything(await f.exported()).includes('Private reading note'));
 source.record.publication=withFigurePublicationChoices(source.record.publication??null,hidden.id,{website:false,pdf:true});await f.publish();
 const all=everything(await f.exported());for(const text of ['Secret greenhouse','Private reading note',hidden.id,hidden.surfaces[0].id])assert.ok(!all.includes(text),text);
 assert.ok(all.includes(exactValue(shown)));assert.deepEqual((await f.options()).surfaces.map(row=>row.id),[shown.id]);assert.deepEqual((await f.options()).interactive,[shown.id]);
 source.record.share=false;await f.publish();const withdrawn=everything(await f.exported());for(const text of [shown.id,'Warm compost',exactValue(shown)])assert.ok(!withdrawn.includes(text),text);
});

test('a 3D figure with too many values for a page stays a picture',{timeout:240000},async t=>{
 const figure=namedFigure('Whole garden',[wideSheet()]);assert.ok(surfacePageBytes(surfacePageText(figure))>SURFACE_PAGE_BYTES);
 const source=await surfaceRecord([figure]),{site:f}=await site(t,source);
 assert.deepEqual((await f.options()).surfaces,[{id:figure.id,title:figure.title,fits:false}]);await assert.rejects(f.present({interactive:[figure.id]}),{code:'NOT_FOUND'});
 const files=await f.exported();assert.equal(holder(files.get('index.html').toString()),undefined);assert.match(files.get('index.html').toString(),/<img[^>]+\.svg/);
});

test('an unknown choice survives saving, an older copy still reads, and a newer value is ignored',{timeout:240000},async t=>{
 const figure=heap(),{store,site:f}=await site(t,await surfaceRecord([figure])),value=html=>attr(nodes(html).find(node=>attr(node,surfaceChoiceKey)!==undefined)??{},surfaceChoiceKey);
 // A later version wrote a choice this one does not know.
 const {siteFile}=store;store.siteFile=function(id,name,text,...rest){return siteFile.call(this,id,name,typeof text==='string'?text.replace(surfaceChoiceKey+'="',surfaceChoiceKey+'="turning:slow '):text,...rest);};
 try{await f.present({interactive:[figure.id]});}finally{delete store.siteFile;}
 f.page=await store.open(f.siteId);assert.equal(value(f.page.html),'turning:slow '+figure.id);
 f.page=await store.save(f.siteId,{...f.page,expectedRevision:f.page.site.revision,html:f.page.html.replace('<h1>Garden notes','<h1>Our garden')});assert.equal(value(f.page.html),'turning:slow '+figure.id);
 await f.publish();assert.equal(value(f.page.html),'turning:slow '+figure.id);assert.ok(holder((await f.exported()).get('index.html').toString()));
 await f.present({interactive:[]});assert.equal(value(f.page.html),'turning:slow');const html=(await f.exported()).get('index.html').toString();assert.equal(holder(html),undefined);assert.ok(!html.includes('turning:slow'));
 const node=text=>({attrs:[{name:surfaceChoiceKey,value:text}]}),other=randomUUID();
 assert.deepEqual(surfaceChoice(node('3:{x} '+figure.id),[other,figure.id]),[figure.id]);assert.equal(changedSurfaceChoice(node('later '+other),[figure.id],[figure.id]),'later '+other+' '+figure.id);
 // A copy made before 3D figures has no values; values of a later form are left alone.
 const reads=value=>({readText:async()=>JSON.stringify(value)});
 assert.deepEqual(await sourceSurfaces(reads(null),{visible:true}),[]);assert.deepEqual(await sourceSurfaces(reads({version:2,figures:[{id:figure.id,title:'x',figure}]}),{visible:true,surfaceValues:{}}),[]);
 assert.deepEqual(await sourceSurfaces(reads({version:1,later:true,figures:[{id:figure.id,title:'x',figure:null,later:1},'later']}),{visible:true,surfaceValues:{}}),[{id:figure.id,title:'x',figure:null,later:1}]);
});

test('a website without 3D figures keeps its copies and pages exactly as they were',{timeout:240000},async t=>{
 const source=await surfaceRecord([]),output=await source.convert();assert.ok(!Object.hasOwn(output,'surfaceValues'));
 const {store,site:f}=await site(t,source),stored=await store.scope(()=>store.source(f.sourceId));assert.ok(!Object.hasOwn(stored,'surfaceValues'));
 const choices=await f.options();assert.ok(!Object.hasOwn(choices,'surfaces')&&!Object.hasOwn(choices,'interactive'));
 const html=f.page.html;assert.deepEqual(await publishSurfacePage(store,html,'index.html'),{html,files:[]});
 assert.equal(f.page.html.match(/<section[^>]*data-observanda-source=[^>]*>/)[0],'<section data-observanda-source="'+f.sourceId+'" data-observanda-source-revision="'+f.source.revision+'">');
 const files=await f.exported();assert.ok(![...files.keys()].some(name=>name.includes('public-surface')));
});

test('the 3D script is the recorded one, asks for nothing, and values pass the check of public files as they are',async()=>{
 const script=await surfaceViewerText('public-surface.js');assert.ok(PUBLIC_SCRIPT_VERSIONS.get('public-surface.js').has(publicScriptFingerprint(script)),'run scripts/build-editor.js and add the new fingerprint to src/public-script-versions.js');
 assertPublicFiles(new Map([['public-surface.js',script]]));assert.throws(()=>assertPublicFiles(new Map([['public-surface.js',script+' ']])),{code:'UNSAFE'});
 for(const call of ['fetch(','XMLHttpRequest','WebSocket','import(','eval('])assert.ok(!script.includes(call),call);assert.equal(hasPrivateText(script),false);
 const words=JSON.parse(await readFile(new URL('../src/web/locales/nn/surfaceViewer.json',import.meta.url),'utf8'));assert.ok(script.includes(words.publicOpen));
 const value={text:'Value of x:\nheight \\alpha "a:" \t',numbers:[.1,1/3,1e-7,1e21,-2,null]},text=surfacePageText(value);assert.deepEqual(JSON.parse(text),value);assert.equal(hasPrivateText(text),false);
});

test('a PDF gets the still in its own language with caption and description, and never the values',{timeout:240000},async t=>{
 const figure=heap(),source=await surfaceRecord([figure]),output=await source.convert({target:'pdf'}),[image]=output.pdfParts.images;
 assert.ok(!Object.hasOwn(output,'surfaceValues'));assert.deepEqual(output.pdfParts.figures,[]);assert.ok(!JSON.stringify(output.pdfParts).includes(exactValue(figure)));
 assert.equal(image.label,'Warm compost');assert.equal(image.caption,'Warm compost\n'+description);assert.deepEqual(Object.keys(image.languages),['en','ca','es','nb','nn']);assert.equal(image.languages.en,image.path);
 const {store,close}=await surfaceStore();t.after(close);
 const provenance={workspaceId:source.book.id,notebookId:source.record.notebookId,projectId:randomUUID(),recordId:source.record.id,target:'pdf',revision:'1'.repeat(64),recordRevision:'2'.repeat(64)},sourceId=websiteSourceId(provenance);
 const saved=await store.putSource({sourceId,target:'pdf',title:source.record.title,provenance,...output},{token:await store.beginSourceUpdate({sourceId})});
 const request={sourceId:provenance.workspaceId,snapshotId:saved.revision,recordId:provenance.recordId,collection:'entry',itemId:provenance.recordId},research=await pdfFileResearch(store,{operation:'selection',...request});
 assert.equal(research.pictures.length,1);const [picture]=research.pictures;assert.equal(picture.id,figure.id);assert.equal(picture.caption,image.caption);assert.equal(picture.alt,'Warm compost. Warmth in the heap after one week. Measured at noon.');
 const pin={version:1,workspaceId:research.workspaceId,snapshotId:research.snapshotId,recordId:research.recordId,recordRevision:research.recordRevision,collection:'attachments',itemId:picture.id,itemRevision:null,sha256:picture.sha256,bytes:picture.bytes};
 const drawn=async language=>(await pdfFileImageBytes(store,pin,language?{language:async()=>language}:{})).toString('utf8');
 assert.match(await drawn(),/^<svg[^>]* lang="en"/);assert.match(await drawn('nb'),/^<svg[^>]* lang="nb"/);assert.match(await drawn('ca-ES'),/^<svg[^>]* lang="ca"/);assert.match(await drawn('de'),/^<svg[^>]* lang="en"/);
 // Brought into a document, the picture is made for print in that document's language.
 const asked=[],documents={async read(...args){asked.push(args.slice(0,2));return {header:{language:'es'}};}},input={id:randomUUID(),commandId:randomUUID(),expectedRevision:'3'.repeat(64),sectionId:randomUUID(),replace:false};
 const [made]=await preparePdfResearchPictures(store,research,input,{documents}),[plain]=await preparePdfResearchPictures(store,research,input);
 assert.deepEqual(asked,[['open',{id:input.id,revision:input.expectedRevision}]]);assert.equal(made.prepared.width,1800);assert.equal(made.prepared.mime,'image/png');assert.equal(made.image.caption,image.caption);assert.equal(made.image.alt,picture.alt);assert.notEqual(made.prepared.asset,plain.prepared.asset);
});
