import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {fixture} from './project-domain-fixture.js';
import {PdfDocuments} from '../src/pdf-documents.js';
import {readPdfResearch,retainPdfResearch} from '../src/pdf-research-sources.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {PdfExportJobs} from '../src/pdf-export-jobs.js';
import {digest} from '../src/storage-format.js';
import {pdfLayoutPreset} from '../src/web/pdf-layout-model.js';
import {compilePdfDocument} from '../src/pdf-document-renderer.js';
import {scopePdfIds} from '../src/pdf-figure-renderer.js';
import {readFile} from 'node:fs/promises';
import {verifyPdfResearchImages} from '../src/pdf-research-images.js';
import {createFigure} from '../src/web/figure-model.js';
import {selectionBook} from './publication-selection-fixture.js';
import {defaultPublicationPrivacy} from '../src/web/record-publication-privacy.js';
import {sourcePublicationRecord} from '../src/web/source-publication-permissions.js';

test('PDF composition uses only PDF-granted files, updates existing placements and refuses stale completed PDFs', {timeout:180000},async t=>{
 const f=await fixture(t),files=new WebsiteFileStore(f.storage),d=new PdfDocuments(f.storage,f.book.id,{publicationFiles:files}),sourceOwner=randomUUID(),recordId=randomUUID(),notebookId=randomUUID(),projectId=randomUUID(),component=randomUUID();
 // This source owner does not exist in any database. All selections use
 // explicitly converted PDF composition files under the destination workspace.
 const provenance={workspaceId:sourceOwner,recordId,notebookId,projectId,target:'pdf',revision:'1'.repeat(64),recordRevision:'2'.repeat(64)},sourceId=websiteSourceId(provenance);
 const update=async(content,visible=true)=>files.putSource({sourceId,target:'pdf',title:'Observation',provenance,visible,html:'',pdfParts:{version:1,entry:content,body:content,sections:[{id:component,title:'Measurements',content}],figures:[],images:[]}},{token:await files.beginSourceUpdate({sourceId})});
 const initial=await update('Permitted measurement');const list=await readPdfResearch(files,{operation:'records',after:null,search:'Observation'});assert.equal(list.items[0].id,recordId);
 const source={sourceId:sourceOwner,snapshotId:initial.revision,recordId,collection:'sections',itemId:component};const capture=await readPdfResearch(files,{operation:'selection',...source});assert.equal(capture.content,'Permitted measurement');
 const id=randomUUID(),sectionId=randomUUID(),first={id:randomUUID(),title:'Author text',content:'Independent text',layout:null,start:null};let head=await d.change({id,commandId:randomUUID(),expectedRevision:null,operation:{type:'create',header:{version:1,id,name:'Report',language:'en',direction:'ltr',layout:pdfLayoutPreset()},section:first}});
 const command={id,commandId:randomUUID(),expectedRevision:head.revision,sectionId,replace:false,source};head=await retainPdfResearch(d,files,command);assert.equal((await retainPdfResearch(d,files,command)).revision,head.revision);
 const selected=(await d.read('section',{id,sectionId})).section;const html=await compilePdfDocument((await d.read('open',{id})).header,[selected]);assert.match(html.html,/Permitted measurement/);
 head=await d.change({id,commandId:randomUUID(),expectedRevision:head.revision,operation:{type:'section',section:{...selected,notes:[{id:randomUUID(),kind:'footnote',content:'Statement about the permitted measurement',block:1}]}}});
 const bytes=Buffer.from('%PDF-1.7 test'),jobId=randomUUID(),jobs=new PdfExportJobs(d,{prepare:async()=>({bytes,sha256:digest(bytes),renderer:{engine:'chromium',electron:'test',chromium:'test',recipeVersion:1},preflight:{version:1,status:'ok',findings:[],truncated:false},sourceProof:[{workspaceId:sourceOwner,recordId,revision:initial.revision}]})});
 await jobs.start({jobId,documentId:id,revision:head.revision});assert.equal((await jobs.work(jobId)).state,'completed');assert.deepEqual((await jobs.download(jobId)).bytes,bytes);
 await update('Newly permitted section content');const changed=(await d.read('section',{id,sectionId})).section;assert.equal(changed.content,'Newly permitted section content');
 assert.equal(changed.placementReview,true);await assert.rejects(compilePdfDocument((await d.read('open',{id})).header,[changed]),{code:'PDF_PLACEMENT_REVIEW'});await assert.rejects(jobs.download(jobId),{code:'PDF_SOURCE_CONTENT'});
 const writeShown=section=>d.change({id,commandId:randomUUID(),expectedRevision:head.revision,operation:{type:'section',section}});
 const confirm=()=>d.change({id,commandId:randomUUID(),expectedRevision:head.revision,operation:{type:'confirm-placements',sectionId}});
 const readSection=async()=>(await d.read('section',{id,sectionId})).section;
 const compileCurrent=async()=>compilePdfDocument((await d.read('open',{id})).header,[await readSection()]);
 // If the source changes before the reviewed section is saved, the stale
 // source pin fails. A change between saving and confirming must also leave
 // the unseen projection behind its own review gate.
 await update('Second permitted revision');
 await assert.rejects(writeShown(changed),{code:'CONFLICT'});
 const shown=await readSection();assert.equal(shown.content,'Second permitted revision');
 head=await writeShown(shown);
 await update('Third permitted revision');
 head=await confirm();
 const unseen=await readSection();assert.equal(unseen.content,'Third permitted revision');assert.equal(unseen.placementReview,true);
 await assert.rejects(compileCurrent(),{code:'PDF_PLACEMENT_REVIEW'});
 head=await writeShown(unseen);head=await confirm();
 assert.equal((await readSection()).placementReview,undefined);
 assert.match((await compileCurrent()).html,/Third permitted revision/);
 await update('',false);const withdrawn=await d.read('section',{id,sectionId,revision:head.revision});assert.equal(withdrawn.section.content,'');assert.equal(withdrawn.section.research.content,'');assert.ok(!(await d.read('sections',{id})).items.some(item=>item.title==='Measurements'));await assert.rejects(readPdfResearch(files,{operation:'selection',...source,snapshotId:null}),{code:'PDF_SOURCE_CONTENT'});
 await update('Restored section');assert.equal((await d.read('section',{id,sectionId})).section.content,'Restored section');
 const summaries=(await d.read('sections',{id})).items;
 assert.equal(summaries.find(item=>item.id===sectionId).hasPublicationContent,true);
 assert.equal(summaries.find(item=>item.id===first.id).hasPublicationContent,undefined);
});
test('PDF SVG identifier scoping preserves clip paths and marker references',()=>{
 const html='<svg><clipPath id="clip"><path/></clipPath><path clip-path="url(#clip)"/><use href="#clip"/></svg>',scoped=scopePdfIds(html,'section-');assert.match(scoped,/id="section-clip"/);assert.match(scoped,/url\(#section-clip\)/);assert.match(scoped,/href="#section-clip"/);
});
test('pictures placed in record text become PDF images where they were placed, replay exactly and follow a reviewed replacement',{timeout:180000},async t=>{
 const paragraph=text=>({type:'paragraph',content:[{type:'text',text}]}),place=(figureId,alternative)=>({type:'book_figure',attrs:{version:1,id:randomUUID(),figureId,alternative}});
 // Only pictures shared to PDFs keep their placement in the PDF projection.
 const {record}=selectionBook(),shared=randomUUID(),unshared=randomUUID(),figure={...createFigure(),title:'Measured series'};figure.series[0].points=[{x:1,y:3,error:null}];record.publication=defaultPublicationPrivacy();record.figures=[figure];
 record.attachments=[{id:shared,kind:'image',caption:'Comb after inspection',alt:'Stored description',transcript:'',share:false,sharePdf:true},{id:unshared,kind:'image',caption:'Private camera',alt:'Private',transcript:'',share:false,sharePdf:false}];
 record.body={type:'doc',content:[paragraph('Before the picture'),place(shared,'Frame four\nafter the first inspection'),place(unshared,'Private picture'),paragraph('After the picture'),place(figure.id,'Measured series')]};
 const body=sourcePublicationRecord(record,'pdf').body;assert.deepEqual(body.content.map(node=>node.attrs?.figureId??node.type),['paragraph',shared,'paragraph',figure.id]);
 const f=await fixture(t),files=new WebsiteFileStore(f.storage),d=new PdfDocuments(f.storage,f.book.id,{publicationFiles:files}),sourceOwner=randomUUID(),recordId=randomUUID();
 const provenance={workspaceId:sourceOwner,recordId,notebookId:randomUUID(),projectId:randomUUID(),target:'pdf',revision:'1'.repeat(64),recordRevision:'2'.repeat(64)},sourceId=websiteSourceId(provenance);
 const png=await readFile(new URL('../src/preview-assets/image.png',import.meta.url)),asset='assets/'+createHash('sha256').update(png).digest('hex')+'.png';
 const update=async content=>files.putSource({sourceId,target:'pdf',title:'Inspection',provenance,html:'',assets:[{path:asset,bytes:png,contentType:'image/png'}],pdfParts:{version:1,entry:content,body:content,sections:[],figures:[figure],images:[{id:shared,path:asset,label:'Stored description',caption:'Comb after inspection'}]}},{token:await files.beginSourceUpdate({sourceId})});
 const initial=await update(body),source={sourceId:sourceOwner,snapshotId:initial.revision,recordId,collection:'body',itemId:recordId};
 const capture=await readPdfResearch(files,{operation:'selection',...source});
 assert.deepEqual(capture.pictures.map(({id,block,alt,caption})=>({id,block,alt,caption})),[{id:shared,block:1,alt:'Frame four after the first inspection',caption:'Comb after inspection'}]);
 assert.deepEqual(capture.content.content.map(node=>node.attrs?.figureId??node.type),['paragraph','paragraph',figure.id]);assert.deepEqual(capture.figures.map(item=>item.id),[figure.id]);
 const id=randomUUID(),sectionId=randomUUID();let head=await d.change({id,commandId:randomUUID(),expectedRevision:null,operation:{type:'create',header:{version:1,id,name:'Inspection report',language:'en',direction:'ltr',layout:pdfLayoutPreset()},section:{id:randomUUID(),title:'Introduction',content:'Author text',layout:null,start:null}}});
 const command={id,commandId:randomUUID(),expectedRevision:head.revision,sectionId,replace:false,source};head=await retainPdfResearch(d,files,command);
 const retry=await retainPdfResearch(d,files,command);assert.equal(retry.replayed,true);assert.equal(retry.revision,head.revision);
 const retained=(await d.read('section',{id,sectionId})).section;
 assert.deepEqual(retained.figures.map(item=>item.id),[figure.id]);assert.ok(JSON.stringify(retained.content).includes(figure.id));assert.ok(!JSON.stringify(retained.content).includes(shared));assert.ok(!JSON.stringify(retained).includes(unshared));
 assert.equal(retained.images.length,1);assert.deepEqual({alt:retained.images[0].alt,caption:retained.images[0].caption,block:retained.images[0].position.block},{alt:'Frame four after the first inspection',caption:'Comb after inspection',block:1});
 const verify=()=>d.domains.run(['pdf'],get=>verifyPdfResearchImages(get('pdf')));assert.equal((await verify()).images,1);
 // A reviewed replacement places the record's current pictures and drops the
 // ones the earlier text placed.
 const revised=await update({type:'doc',content:[paragraph('Before the picture'),paragraph('After the picture'),place(shared,'Frame four, moved'),place(figure.id,'Measured series')]});
 head=await retainPdfResearch(d,files,{id,commandId:randomUUID(),expectedRevision:head.revision,sectionId,replace:true,source:{...source,snapshotId:revised.revision}});
 const replaced=(await d.read('section',{id,sectionId})).section;
 assert.equal(replaced.images.length,1);assert.notEqual(replaced.images[0].id,retained.images[0].id);assert.deepEqual({alt:replaced.images[0].alt,block:replaced.images[0].position.block},{alt:'Frame four, moved',block:2});
 assert.equal((await verify()).images,2);
});
