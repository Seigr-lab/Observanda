import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sampleNotebook} from '../src/sample.js';
import {upgradeNotebook,validateDetachedRecords} from '../src/model.js';
import {recordPage} from './fixtures/record-page.js';
import {localizedRecordPage,readableDay} from '../src/website-record-language.js';

test('template values are published by type and read in the page language',()=>{
 const book=upgradeNotebook(sampleNotebook()),record=book.entries.find(e=>e.share);
 const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});
 record.template={id:randomUUID(),profileId:null,label:'Hive inspection',description:'',
  fields:[field('queen','Queen seen','boolean'),field('inspected','Inspected on','date'),field('frames','Brood frames','number',{unit:'frames'}),field('temper','Temper','select',{choices:['Calm','Defensive']}),field('notes','Notes','text'),
  field('report','Report','text',{format:'uri'}),field('archive','Archive','text',{format:'uri'})],
  values:{queen:true,inspected:'2026-05-02',frames:'7',temper:'Calm',notes:'Smoked lightly.',report:'https://example.org/hives/4?view=full&lang=en',archive:'urn:isbn:9780000000000'}};
 validateDetachedRecords([record]);
 const html=recordPage(book,record).html;
 assert.match(html,/<p class="record-field-value"><span data-observanda-label="websiteRecordText:yes">Yes<\/span><\/p>/);
 assert.match(html,/<p class="record-field-value"><time datetime="2026-05-02" data-observanda-term="date">2026-05-02<\/time><\/p>/);
 assert.match(html,/<p class="record-field-value"><data value="7">7<\/data><\/p>/);
 assert.match(html,/<p class="record-field-value"><span data-observanda-term="profile">Calm<\/span><\/p>/);
 assert.match(html,/<div class="prose rich-document"><p>Smoked lightly\.<\/p><\/div>/);
 assert.match(html,/Brood frames \(frames\)/);
 // A link field's web address is a link that opens in a new tab, which a hidden note says; an
 // address a browser cannot open stays as text.
 assert.match(html,/<p class="record-field-value record-field-link"><a href="https:\/\/example\.org\/hives\/4\?view=full&amp;lang=en" target="_blank" rel="noopener noreferrer">https:\/\/example\.org\/hives\/4\?view=full&amp;lang=en<span class="website-new-tab" data-observanda-label="publication:newTab"> \(opens in a new tab\)<\/span><\/a><\/p>/);
 assert.match(html,/<div class="prose rich-document"><p>urn:isbn:9780000000000<\/p><\/div>/);
 // Readers see a link field's name alone; the format named in the editor is not repeated.
 assert.match(html,/<h2 data-observanda-term="profile">Report<\/h2>/);
 const article=html.slice(html.indexOf('<article'),html.indexOf('</article>')+10);
 const page='<!doctype html><html lang="nb"><body><main><section data-observanda-source="'+'a'.repeat(64)+'" data-observanda-source-revision="'+'b'.repeat(64)+'">'+article+'</section></main></body></html>';
 const localized=localizedRecordPage(page);
 assert.match(localized,/data-observanda-label="websiteRecordText:yes">Ja</);
 assert.match(localized,/data-observanda-label="publication:newTab"> \(åpnes i en ny fane\)</);
 assert.match(localized,new RegExp('data-observanda-term="date">'+readableDay('2026-05-02','nb')+'<'));
 // A choice the author wrote stays as written.
 assert.match(localized,/data-observanda-term="profile">Calm</);
 // A record may have a title longer than a lab book's name; its page is still made.
 const long='Audio collages '.repeat(12).trim();assert.ok(long.length>160&&long.length<=180);
 assert.match(recordPage(book,{...record,title:long}).html,/<article class="record-page">/);
 record.template.values.queen=false;
 assert.match(recordPage(book,record).html,/websiteRecordText:no">No</);
});
