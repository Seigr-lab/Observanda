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
import {applyRecordPager} from '../src/website-record-pager.js';

const page=(lang,body)=>'<!doctype html><html lang="'+lang+'"><head><title>Page</title></head><body><main>'+body+'</main></body></html>';
const record=nav=>'<section data-observanda-source="a"><article class="record-page"><h1>Run 2</h1><section data-observanda-source="b"><p>Nested</p></section></article>'+nav+'</section>';

test('a record page leads to the records before and after it, in the page language',()=>{
 const sequence=new Map([['lab/runs/run-2.html',{previous:{title:'Run 1 <first>',page:'lab/runs/run-1.html'},next:{title:'Results',page:'lab/results.html'}}],['lab/results.html',{previous:{title:'Run 2',page:'lab/runs/run-2.html'},next:null}]]);
 // The links end the outermost record, with paths relative to the page.
 assert.equal(applyRecordPager(page('en',record('')+'<p>After</p>'),'lab/runs/run-2.html',sequence),page('en',record('<nav class="record-pager" aria-label="Records in this lab book"><a rel="prev" href="run-1.html"><span data-observanda-label="websiteRecordText:prevRecord">Previous record</span> <strong>Run 1 &lt;first&gt;</strong></a><a rel="next" href="../results.html"><span data-observanda-label="websiteRecordText:nextRecord">Next record</span> <strong>Results</strong></a></nav>')+'<p>After</p>'));
 // The last record has no next link; the words follow the page's language.
 const last=applyRecordPager(page('es',record('')),'lab/results.html',sequence);
 assert.match(last,/<nav class="record-pager" aria-label="Registros de este cuaderno de laboratorio"><a rel="prev" href="runs\/run-2.html"><span [^>]+>Registro anterior<\/span> <strong>Run 2<\/strong><\/a><\/nav>/);
 assert.doesNotMatch(last,/rel="next"/);
 // A page outside the sequence, or without a record, is left as it is.
 assert.equal(applyRecordPager(page('en',record('')),'index.html',sequence),page('en',record('')));
 assert.equal(applyRecordPager(page('en','<p>No record</p>'),'lab/results.html',sequence),page('en','<p>No record</p>'));
});

test('a published website orders the record pages of each lab book by date',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-record-pager-')),book=sampleNotebook(),[seed,paper,room]=book.entries;
 for(const entry of book.entries)entry.share=false;
 const {workspace,vault}=await encryptedFixture(directory,book);
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const files=new WebsiteFileStore(workspace),conversion=new PublicationConversion(workspace,{store:files}),command=(route,data)=>executeResearchRequest(workspace,'/api/research/records/'+route,data,{publicationConversion:conversion});
 for(const entry of book.entries){const identity={workspaceId:book.id,recordId:entry.id},base=await command('values/read',{...identity,field:'share'});await command('values/save',{...identity,field:'share',expectedRevision:base.revision,value:{value:true}});}
 await conversion.settled();
 const source=entry=>websiteSourceId({workspaceId:book.id,recordId:entry.id,projectId:book.notebooks[0].projectId,notebookId:entry.notebookId});
 const created=await files.create({name:'Field notes'});let site=created.site;
 // Each record has its own page; the home page places two records and is not a record page.
 for(const [entry,file] of [[seed,'records/seed.html'],[paper,'records/paper.html'],[room,'records/room.html']]){
  site=(await files.createPage(site.id,{path:file,title:entry.title,inclusion:'included',expectedRevision:site.revision})).site;
  site=(await files.insertSource(site.id,{expectedRevision:site.revision,path:file,sourceId:source(entry)})).site;
 }
 site=(await files.insertSource(site.id,{expectedRevision:site.revision,sourceId:source(seed)})).site;
 site=(await files.insertSource(site.id,{expectedRevision:site.revision,sourceId:source(paper)})).site;
 const {files:output}=await files.export(site.id,{expectedRevision:site.revision}),text=async name=>(await contentBuffer(output.get(name))).toString('utf8');
 const pager=html=>/<nav class="record-pager"[^>]*>(.*?)<\/nav>/.exec(html)?.[1]??null;
 // The sample records happened on 18, 19 and 20 September: the room, the paper, then the seed.
 assert.match(pager(await text('records/room.html')),/^<a rel="next" href="paper\.html">.*Does paper change the color we see\?<\/strong><\/a>$/);
 assert.match(pager(await text('records/paper.html')),/^<a rel="prev" href="room\.html">.*Listening to the room<\/strong><\/a><a rel="next" href="seed\.html">.*Watching a seed unfold<\/strong><\/a>$/);
 assert.match(pager(await text('records/seed.html')),/^<a rel="prev" href="paper\.html">.*Does paper change the color we see\?<\/strong><\/a>$/);
 assert.equal(pager(await text('index.html')),null);
 // The record copy's own styles lay the links out.
 const sheet=/<link rel="stylesheet" href="\.\.\/(styles\/shared-[0-9a-f]+\.css)\?v=[0-9a-f]{12}"/.exec(await text('records/paper.html'))[1];
 assert.match(await text(sheet),/@scope \(\[data-observanda-source\]\)[^]*\.record-pager\{display:grid/);
 // A page served for preview has the same links.
 const served=await files.file(site.id,'records/paper.html',{revision:site.revision});
 assert.equal(pager((await contentBuffer(served.content)).toString('utf8')),pager(await text('records/paper.html')));
});
