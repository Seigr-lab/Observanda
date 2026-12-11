import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {anchorPlacedRecords,applyRecordLinks,recordLinkHref} from '../src/website-record-links.js';

const ws=randomUUID(),study=randomUUID(),survey=randomUUID(),studySource='a'.repeat(64),surveySource='b'.repeat(64);
const records=new Map([[studySource,ws+'_'+study],[surveySource,ws+'_'+survey]]);
const copy=(source,attrs='')=>'<section'+attrs+' data-observanda-source="'+source+'" data-observanda-source-revision="'+'c'.repeat(64)+'"><h2>Copy</h2></section>';

// A record placed on a page can be linked to: its copy carries an anchor, and a link to the
// record (without a section) leads there instead of to the top of the page.
test('each record placed on a page gets an anchor that links to the record lead to',()=>{
 const page='<main>'+copy(studySource)+copy(surveySource,' id="hive-survey"')+copy(studySource)+'</main>';
 const {html,places}=anchorPlacedRecords(page,records);
 // The first copy of a record gets an id made from the record; a copy with the author's own id keeps it.
 assert.equal(html.match(/id="record-[0-9a-f-]+"/g).length,1);assert.match(html,new RegExp('^<main><section data-observanda-source="'+studySource+'" data-observanda-source-revision="[^"]+" id="record-'+study+'">'));
 assert.match(html,/<section id="hive-survey" data-observanda-source=/);
 assert.deepEqual(places,new Map([[ws+'_'+study,'record-'+study],[ws+'_'+survey,'hive-survey']]));
 assert.deepEqual(anchorPlacedRecords(page,new Map()).html,page);
 // An id already used on the page is never given twice.
 assert.equal(anchorPlacedRecords('<p id="record-'+study+'"></p>'+copy(studySource),records).places.size,0);
 const pages=new Map([[ws+'_'+study,'records/study.html'],[ws+'_'+survey,'index.html']]);
 const links='<p><a href="'+recordLinkHref(ws,study)+'">Study</a> <a href="'+recordLinkHref(ws,survey)+'">Survey</a> <a href="'+recordLinkHref(ws,study,'record-section-x')+'">Method</a></p>';
 const linked=applyRecordLinks(html+links,'index.html',pages,null,new Map([['index.html',places]]));
 assert.match(linked,/<a href="#hive-survey">Survey<\/a>/);
 // Another page's anchor, when that page was not read (a page shown alone), is the record's own.
 assert.match(linked,new RegExp('<a href="records/study\\.html#record-'+study+'">Study</a>'));
 assert.match(linked,/<a href="records\/study\.html#record-section-x">Method<\/a>/);
 // When the destination pages were read, a page without the anchor gets the link to the page.
 assert.match(applyRecordLinks(links,'index.html',pages,new Map([['records/study.html',new Set()]]),new Map([['records/study.html',new Map()]])),/<a href="records\/study\.html">Study<\/a>/);
});
