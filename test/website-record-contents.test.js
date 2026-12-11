import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {parse} from 'parse5';
import {labBookContent} from './lab-book-fixture.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';
import {markdownRichText} from '../src/agent-markdown.js';
import {presentRecordParts,recordPartGroups} from '../src/website-entry-display.js';
import {attr,descendants} from '../src/website-migration-views.js';

const section=(title,text,share=true)=>({id:randomUUID(),title,body:markdownRichText(text),share});
const convert=async sections=>{const book=labBookContent('A closer look'),record={...book.entries[1],id:randomUUID(),sections,attachments:[],share:true};return (await convertPublicationRecord({},book,record)).html;};
const contents=html=>[...descendants(parse(html))].find(node=>attr(node,'data-observanda-part')==='contents');

// A long record page lists its sections after its summary, as the app does when the record is read.
test('a website record page with three or more shared sections lists them, without the private ones',async()=>{
 const shown=[section('Setup','Two hives.'),section('Method','Count mites.'),section('Readings','Three per hundred.')],hidden=section('Notes to self','Private.',false);
 const html=await convert([shown[0],hidden,shown[1],section('Empty',''),shown[2]]),list=contents(html);
 assert.ok(list,'the page lists its sections');assert.equal(list.tagName,'nav');
 const links=[...descendants(list)].filter(node=>node.tagName==='a');
 assert.deepEqual(links.map(node=>[attr(node,'href'),node.childNodes[0].value]),shown.map(item=>['#record-section-'+item.id,item.title]));
 for(const item of shown)assert.match(html,new RegExp('id="record-section-'+item.id+'"'),'each listed section is on the page');
 assert.doesNotMatch(html,/Notes to self|Empty/);
 assert.match(html,/data-observanda-label="websiteRecordText:contents"/);
 // The list goes with the sections: it is no group of its own, and hiding the sections hides it too.
 assert.ok(!recordPartGroups(html).includes('contents'));assert.ok(recordPartGroups(html).includes('sections'));
 assert.equal(contents(presentRecordParts(html,html,['sections'])),undefined);
 // A record with fewer sections has no list.
 assert.equal(contents(await convert(shown.slice(0,2))),undefined);
});
