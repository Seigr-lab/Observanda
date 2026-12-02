import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareLanguage,activateLanguage} from '../src/web/i18n/index.js';
import {FEATURE_MODULES} from '../src/web/feature-modules.js';
import {moduleLabel,moduleDescription} from '../src/web/module-presentation.js';

const load=locale=>prepareLanguage(locale,{fetcher:async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})});

test('every built-in tool shows a translated name and description in every language',async context=>{
 context.after(()=>activateLanguage('en'));
 for(const locale of ['en','ca','es','nb','nn'])await load(locale);
 activateLanguage('en');
 const english=new Map(FEATURE_MODULES.map(module=>[module.id,[moduleLabel(module),moduleDescription(module)]]));
 for(const [id,[label,description]] of english){assert.ok(label.trim(),id);assert.ok(description.trim(),id);}
 for(const locale of ['ca','es','nb','nn']){
  activateLanguage(locale);
  for(const module of FEATURE_MODULES){
   const [label,description]=english.get(module.id);
   assert.notEqual(moduleLabel(module),label,locale+' '+module.id+' label');
   assert.notEqual(moduleDescription(module),description,locale+' '+module.id+' description');
  }
 }
});
