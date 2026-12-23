import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startupLanguage,startupFailureText,reportStartupFailure} from '../desktop/startup-failure.js';
import languages from '../src/web/locales/languages.json' with {type:'json'};

test('the startup failure message uses the saved display language and exists in every app language',async()=>{
 const home=await mkdtemp(path.join(os.tmpdir(),'observanda-startup-'));
 try{
  const file=path.join(home,'preferences.json');
  assert.equal(startupLanguage(file),'en');
  await writeFile(file,JSON.stringify({formatVersion:1,language:'nb'}));assert.equal(startupLanguage(file),'nb');
  await writeFile(file,JSON.stringify({formatVersion:1}));assert.equal(startupLanguage(file),'en');
  await writeFile(file,JSON.stringify({formatVersion:1,language:'xx'}));assert.equal(startupLanguage(file),'en');
  await writeFile(file,'not json');assert.equal(startupLanguage(file),'en');
 }finally{await rm(home,{recursive:true,force:true});}
 const keys=Object.keys(startupFailureText('en')).sort();
 for(const {id} of languages){
  const text=startupFailureText(id);
  assert.deepEqual(Object.keys(text).sort(),keys,id);
  for(const key of keys)assert.ok(text[key].trim(),id+' '+key);
  if(id!=='en')assert.notEqual(text.message,startupFailureText('en').message,id);
 }
});

test('a main program that cannot load is reported plainly and the app exits completely',async()=>{
 const run=async({quiet=false,fails=false}={})=>{
  const shown=[],exits=[],logged=[];
  const app={whenReady:async()=>{},exit:code=>exits.push(code)};
  const dialog={showMessageBox:async options=>{if(fails)throw Error('dialog closed');shown.push(options);return {response:0};}};
  const result=reportStartupFailure({app,dialog,preferencesFile:path.join(os.tmpdir(),'observanda-missing','preferences.json'),error:Error('Cannot find module'),quiet,log:value=>logged.push(value)});
  if(fails)await assert.rejects(result);else await result;
  return {shown,exits,logged};
 };
 const shown=await run();
 assert.equal(shown.shown.length,1);assert.equal(shown.shown[0].type,'error');assert.equal(shown.shown[0].title,startupFailureText('en').title);assert.deepEqual(shown.shown[0].buttons,[startupFailureText('en').ok]);
 assert.deepEqual(shown.exits,[1]);assert.match(String(shown.logged[0]),/Cannot find module/);
 // Test launches never wait for a person; the process still exits.
 const quiet=await run({quiet:true});assert.equal(quiet.shown.length,0);assert.deepEqual(quiet.exits,[1]);
 // Even when the message cannot be shown, no process is left running.
 const failed=await run({fails:true});assert.deepEqual(failed.exits,[1]);
});
