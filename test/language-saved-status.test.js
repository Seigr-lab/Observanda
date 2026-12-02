import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareLanguage,activateLanguage,language,t} from '../src/web/i18n/index.js';
import {languageUI} from '../src/web/i18n/language-ui.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load=locale=>prepareLanguage(locale,{fetcher:async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})});

test('a successful language change says the language was saved, in the new language',async context=>{
 context.after(()=>activateLanguage('en'));
 await load('en');await load('es');activateLanguage('en');
 const calls=[];let fail=false;
 const ui=languageUI({api:async(url,body)=>{calls.push([url,body]);if(fail)throw Error('offline');return {};},esc,render:()=>{},root:()=>null});
 assert.ok(!ui.view().includes(esc(t('preferences','saved'))),'nothing is announced before a change');
 const choice={matches:()=>true,value:'es'};
 assert.equal(ui.input(choice),true);
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(calls,[['/api/language',{language:'es'}]]);
 assert.equal(language(),'es');
 assert.ok(ui.view().includes(esc(t('preferences','saved'))),'the saved status is shown after the change');
 fail=true;choice.value='en';ui.input(choice);
 await new Promise(resolve=>setTimeout(resolve,0));
 const failed=ui.view();
 assert.ok(failed.includes(esc(t('preferences','failed'))));
 assert.ok(!failed.includes(esc(t('preferences','saved'))),'a failed change never claims success');
});
