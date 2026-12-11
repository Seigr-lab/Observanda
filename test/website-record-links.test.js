import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {sampleNotebook} from '../src/sample.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {PublicationConversion} from '../src/publication-conversion.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {contentBuffer} from '../src/file-content.js';
import {researchReference} from '../src/web/research-reference.js';
import {applyRecordLinks,applyWebsiteRecordLinks,recordLinkHref} from '../src/website-record-links.js';
import {convertPublicationRecord,recordProjection} from '../src/publication-conversion-render.js';
import {recordRevision} from '../src/research.js';
import {bookText} from '../src/web/book-messages.js';

const ws='11111111-1111-4111-8111-111111111111',placed='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';

test('record links point to the page that places the record and keep their words elsewhere',()=>{
 const page=body=>'<!doctype html><html lang="en"><head><title>Page</title></head><body>'+body+'</body></html>';
 const html=page('<p><a href="'+recordLinkHref(ws,placed,'record-section-a')+'">Placed study</a>, <a href="'+recordLinkHref(ws,other)+'">Other <em>study</em></a> and <a href="#top">top</a>.</p>');
 const pages=new Map([[ws+'_'+placed,'records/study.html']]);
 assert.equal(applyRecordLinks(html,'notes/index.html',pages),page('<p><a href="../records/study.html#record-section-a">Placed study</a>, Other <em>study</em> and <a href="#top">top</a>.</p>'));
 // A record placed on the same page is linked within it.
 assert.match(applyRecordLinks(html,'records/study.html',pages),/<a href="#record-section-a">Placed study<\/a>/);
 assert.equal(applyRecordLinks(page('<p>No record links.</p>'),'index.html',pages),page('<p>No record links.</p>'));
});

test('a published website links a record copy to another shared record placed on the site',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-links-')),book=sampleNotebook(),[first,second,third]=book.entries;
 for(const record of book.entries)record.share=false;
 const link=(text,id)=>({type:'text',text,marks:[{type:'link',attrs:{title:'',target:'_self',nofollow:false,href:researchReference({workspaceId:book.id,kind:'record',id})}}]});
 first.body={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Compare '},link('Shared experiment',second.id),{type:'text',text:' with '},link('Hidden pilot',third.id),{type:'text',text:'.'}]}]};
 const {workspace,vault}=await encryptedFixture(directory,book);
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const files=new WebsiteFileStore(workspace),conversion=new PublicationConversion(workspace,{store:files}),command=(route,data)=>executeResearchRequest(workspace,'/api/research/records/'+route,data,{publicationConversion:conversion});
 const share=async record=>{const identity={workspaceId:book.id,recordId:record.id},base=await command('values/read',{...identity,field:'share'});await command('values/save',{...identity,field:'share',expectedRevision:base.revision,value:{value:true}});};
 const source=record=>websiteSourceId({workspaceId:book.id,recordId:record.id,projectId:book.notebooks.find(n=>n.id===record.notebookId).projectId,notebookId:record.notebookId});
 const published=async site=>{const {files:output}=await files.export(site.id,{expectedRevision:site.revision});const pages=new Map();for(const [name,content] of output)if(name.endsWith('.html'))pages.set(name,(await contentBuffer(content)).toString('utf8'));return pages;};
 // The first record is shared before the record it links to.
 await share(first);await share(second);await conversion.settled();
 const created=await files.create({name:'Field notes'});let site=(await files.insertSource(created.site.id,{expectedRevision:created.site.revision,sourceId:source(first)})).site;
 let pages=await published(site),home=pages.get('index.html');
 // Not yet placed: the words stay without a link; the private record stays unnamed.
 assert.match(home,/Compare Private research reference with Private research reference\./);
 assert.doesNotMatch(home,/observanda-record-|Hidden pilot/);assert.ok(![...pages.values()].some(html=>html.includes(third.id)));
 site=(await files.createPage(site.id,{path:'records/experiment.html',title:'Experiment',inclusion:'included',expectedRevision:site.revision})).site;
 site=(await files.insertSource(site.id,{expectedRevision:site.revision,path:'records/experiment.html',sourceId:source(second)})).site;
 pages=await published(site);home=pages.get('index.html');
 // The link leads to the place of the record on that page, not to the top of the page.
 assert.match(home,new RegExp('<a href="records/experiment\\.html#record-'+second.id+'"[^>]*>Private research reference</a> with Private research reference\\.'));
 assert.match(pages.get('records/experiment.html'),new RegExp('<section data-observanda-source="[^"]+" data-observanda-source-revision="[^"]+" id="record-'+second.id+'">'));
 // Updated from the lab book now that the linked record is shared, the link keeps its words.
 await conversion.refreshRecord(workspace,{workspaceId:book.id,notebookId:first.notebookId,recordId:first.id});
 site=(await files.open(site.id)).site;pages=await published(site);home=pages.get('index.html');
 assert.match(home,new RegExp('Compare <a href="records/experiment\\.html#record-'+second.id+'"[^>]*>Shared experiment</a> with Private research reference\\.'));
 assert.doesNotMatch(home,/observanda-record-|Hidden pilot/);assert.ok(![...pages.values()].some(html=>html.includes(third.id)));
});

test('a record copy links records in other lab books of the workspace with their words and section anchor',async()=>{
 // Each lab book has its own identity: a record in another lab book is a record link the website resolves.
 const book=sampleNotebook(),[record,shared]=book.entries,otherBook='44444444-4444-4444-8444-444444444444',otherRecord='55555555-5555-4555-8555-555555555555',section='66666666-6666-4666-8666-666666666666';
 record.share=true;shared.share=true;
 const link=(text,target)=>({type:'text',text,marks:[{type:'link',attrs:{title:'',target:'_self',nofollow:false,href:researchReference(target)}}]});
 record.body={type:'doc',content:[{type:'paragraph',content:[link('Shared experiment',{workspaceId:book.id,kind:'record',id:shared.id}),{type:'text',text:' and '},link('Hive survey',{workspaceId:otherBook,kind:'record',id:otherRecord,selector:{version:1,kind:'section',id:section}}),{type:'text',text:'.'}]}]};
 const {html}=await convertPublicationRecord({},book,record,{linked:[{...shared,revision:recordRevision(shared)}]}),marker=recordLinkHref(otherBook,otherRecord,'record-section-'+section);
 // The same lab book's shared record keeps its words and its marker without an anchor.
 assert.match(html,new RegExp('<a href="'+recordLinkHref(book.id,shared.id)+'"[^>]*>Shared experiment</a>'));
 // The other lab book's record keeps the author's words, its target and section anchor.
 assert.match(html,new RegExp('<a href="'+marker+'"[^>]*>Hive survey</a>'));
 assert.ok(!html.includes('observanda://'));assert.ok(!html.includes(bookText('privateReference')));
 // Placed on the website, it links to that page and section; not placed, the words stay without a link.
 assert.match(applyRecordLinks(html,'index.html',new Map([[otherBook+'_'+otherRecord,'hives/survey.html']])),new RegExp('<a href="hives/survey\.html#record-section-'+section+'"[^>]*>Hive survey</a>'));
 const unplaced=applyRecordLinks(html,'index.html',new Map());
 assert.match(unplaced,/Shared experiment and Hive survey\./);assert.ok(!unplaced.includes(otherRecord));assert.ok(!unplaced.includes(section));
 // Record links are a website contract: another output keeps the words unlinked.
 const pdf=recordProjection(book,record,[],{recordLinks:false}).entries[0].body;
 assert.ok(!JSON.stringify(pdf).includes('#observanda-record-'));assert.ok(!JSON.stringify(pdf).includes(otherRecord));
});

test('a published website keeps a record link anchor only when the placed page has it',async()=>{
 const page=body=>'<!doctype html><html lang="en"><head><title>Page</title></head><body>'+body+'</body></html>',section='record-section-66666666-6666-4666-8666-666666666666';
 const store={source:async id=>({visible:true,target:'website',provenance:{workspaceId:ws,recordId:id==='placed-source'?placed:other}})};
 const manifest={pages:[{path:'records/study.html',draft:false,placements:[{id:'placed-source'}]}]};
 const notes=page('<p><a href="'+recordLinkHref(ws,placed,section)+'">Placed study</a></p>');
 const publish=async study=>{const files=new Map([['notes/index.html',Buffer.from(notes)],['records/study.html',Buffer.from(page(study))]]);await applyWebsiteRecordLinks(store,manifest,files);return files.get('notes/index.html').toString('utf8');};
 // The placed copy has the section: the link keeps its anchor.
 assert.match(await publish('<section id="'+section+'"><h3>Method</h3></section>'),new RegExp('<a href="\.\./records/study\.html#'+section+'">Placed study</a>'));
 // The placed copy does not show that section: the link goes to the page, without a dead anchor.
 const output=await publish('<p>Summary only</p>');
 assert.match(output,/<a href="\.\.\/records\/study\.html">Placed study<\/a>/);assert.ok(!output.includes(section));
});
