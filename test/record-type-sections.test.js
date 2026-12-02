import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareLanguage,activateLanguage} from '../src/web/i18n/index.js';
import {RECORD_TYPES} from '../src/web/record-types.js';
import {recordTypeSections} from '../src/web/record-type-presentation.js';

const load=locale=>prepareLanguage(locale,{fetcher:async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})});

test('new records of every built-in type start with section titles in the author language',async context=>{
 context.after(()=>activateLanguage('en'));
 const canonical=structuredClone(RECORD_TYPES);
 await load('en');activateLanguage('en');
 // English titles equal the shared definitions, so nothing changes for English authors.
 for(const type of RECORD_TYPES)assert.deepEqual(recordTypeSections(type.id),type.sections,type.id);
 for(const locale of ['ca','es','nb','nn']){
  await load(locale);activateLanguage(locale);
  for(const type of RECORD_TYPES){
   const titles=recordTypeSections(type.id);
   assert.equal(titles.length,type.sections.length,locale+' '+type.id);
   assert.ok(titles.every(title=>typeof title==='string'&&title.trim()&&title.length<=160),locale+' '+type.id);
  }
 }
 activateLanguage('ca');
 assert.equal(recordTypeSections('run')[1],'Paràmetres i condicions');
 assert.equal(recordTypeSections('concept')[0],'Definició i abast');
 assert.deepEqual(recordTypeSections('note'),[]);
 assert.deepEqual(recordTypeSections('unknown'),[]);
 // The shared definitions stay English: they take part in server revision identities.
 assert.deepEqual(RECORD_TYPES,canonical);
});
