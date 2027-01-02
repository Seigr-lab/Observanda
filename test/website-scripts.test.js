import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {workDirectory} from '../scripts/work-directory.js';
import {AppError} from '../src/errors.js';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {contentBuffer,contentHash,contentSize} from '../src/file-content.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {validateWebsiteHTML,withPagePolicy} from '../src/website-file-policy.js';
import {pagePolicy,strictPagePolicy,scriptOrigin,scriptSourceOrigin} from '../src/web/website-outgoing.js';
import {assertPublicFiles} from '../src/privacy.js';
import {scriptSettings,withScriptSettings} from '../src/website-options.js';
import {AllowedScripts,readWebsiteScripts,saveWebsiteScripts,addWebsiteScript,removeWebsiteScript,websiteScriptsInUse,assertScriptsModuleChange,scriptImports} from '../src/website-scripts.js';
import {authorScriptName,reservedScriptName,websiteScriptsModuleOn} from '../src/web/website-scripts-model.js';
import {importStaticWebsite} from '../src/website-import.js';
import {classifyPagePublication} from '../src/website-page-publication.js';

// The Website scripts module: an author's own JavaScript runs on a website only with the module on
// in Settings and the website's own Scripts switch on; inline code never runs.
async function fixture(t,{module=true}={}){
 const root=await mkdtemp(path.join(await workDirectory('test-work'),'website-scripts-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
 workspace.catalogue=()=>assert.fail('Website scripts opened a research store');
 const settings={module};
 // Each request of the editor's service asks again, as a new store does.
 const store=()=>new WebsiteFileStore(workspace,{scriptsModule:async()=>settings.module});
 return {workspace,settings,store};
}
const page=(title,head='',body='')=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+title+'</title><link rel="stylesheet" href="style.css">'+head+'</head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';
const script='document.querySelector("h1").dataset.ready="yes";\n';
const reasonOf=fn=>{try{fn();}catch(error){return error.sourceDiagnostic?.reason??error.code;}return null;};

test('a script address is an https origin of a public host, written as one',()=>{
 assert.equal(scriptOrigin('https://cdn.example.org'),'https://cdn.example.org');
 assert.equal(scriptOrigin('https://CDN.example.org/'),'https://cdn.example.org');
 assert.equal(scriptOrigin('https://cdn.example.org:8443'),'https://cdn.example.org:8443');
 for(const value of ['http://cdn.example.org','https://cdn.example.org/lib.js','https://user:pass@cdn.example.org','https://localhost','https://app.localhost','https://printer.local','https://127.0.0.1','https://192.168.1.4','https://10.0.0.8','https://[::1]','https://intranet','https://cdn.example.org?x=1','javascript:alert(1)','',null])
  assert.equal(scriptOrigin(value),null,String(value));
 assert.equal(scriptSourceOrigin('https://cdn.example.org/lib/app.js?v=2'),'https://cdn.example.org');
 assert.equal(scriptSourceOrigin('app.js'),null);
});

test('a page policy opens script-src to exactly the listed origins its scripts use, nothing else',()=>{
 assert.equal(pagePolicy(),strictPagePolicy);
 const policy=pagePolicy([],[],['https://b.example.org','https://a.example.org','https://a.example.org']);
 assert.match(policy,/script-src 'self' https:\/\/a\.example\.org https:\/\/b\.example\.org;/);
 assert.doesNotMatch(policy,/unsafe-inline|unsafe-eval/);
 assert.equal(policy.replace(" https://a.example.org https://b.example.org",''),strictPagePolicy,'nothing else is widened');
 // A page written by the app keeps its policy tag current with the scripts it loads.
 const html=page('Home','<meta http-equiv="Content-Security-Policy" content="'+strictPagePolicy+'"><script src="https://cdn.example.org/app.js" defer></script>');
 assert.ok(withPagePolicy(html).includes('content="'+pagePolicy([],[],['https://cdn.example.org'])+'"'));
});

test('pages load the website\'s own scripts and listed addresses only; inline code is always refused',()=>{
 const own=new AllowedScripts(['js/app.js'],['https://cdn.example.org']);
 const at=(head,scripts=own)=>reasonOf(()=>validateWebsiteHTML(page('Home',head),{scripts,file:'index.html',diagnose:true}));
 assert.equal(at('<script type="module" src="js/app.js"></script>'),null);
 assert.equal(at('<script src="https://cdn.example.org/lib.js" integrity="sha384-abc" crossorigin="anonymous" async></script>'),null);
 assert.equal(at('<script nomodule defer src="js/app.js"></script>'),null);
 assert.equal(at('<script src="https://other.example.org/lib.js"></script>'),'script','an address not listed');
 assert.equal(at('<script src="https://cdn.example.org/lib.js"></script>',new AllowedScripts(['js/app.js'])),'script','no listed addresses');
 assert.equal(at('<script src="js/other.js"></script>'),'script','a file the website does not offer');
 assert.equal(at('<script>alert(1)</script>'),'script');
 assert.equal(at('<script src="js/app.js">alert(1)</script>'),'script');
 assert.equal(at('<script src="javascript:alert(1)"></script>'),'script');
 assert.equal(reasonOf(()=>validateWebsiteHTML(page('Home','','<button onclick="go()">Go</button>'),{scripts:own,diagnose:true})),'attribute');
 assert.equal(reasonOf(()=>validateWebsiteHTML(page('Home','','<a href="javascript:go()">Go</a>'),{scripts:own,diagnose:true})),'link');
 // A page carrying a policy tag must name the listed origins it uses.
 assert.equal(at('<meta http-equiv="Content-Security-Policy" content="'+strictPagePolicy+'"><script src="https://cdn.example.org/lib.js"></script>'),'documentPolicy');
 assert.equal(at('<meta http-equiv="Content-Security-Policy" content="'+pagePolicy([],[],['https://cdn.example.org'])+'"><script src="https://cdn.example.org/lib.js"></script>'),null);
});

test('an author script is public text only while scripts are allowed; reserved names keep their checks',()=>{
 assert.equal(authorScriptName('js/app.js'),true);assert.equal(authorScriptName('public-embed.js'),false);assert.equal(reservedScriptName('js/public-tools.js'),true);
 assert.throws(()=>assertPublicFiles(new Map([['js/app.js',script]])),{code:'UNSAFE'});
 assertPublicFiles(new Map([['js/app.js',script]]),[],{authorScripts:true});
 assertPublicFiles(new Map([['js/app.js',Buffer.from(script)]]),[],{authorScripts:true});
 assert.throws(()=>assertPublicFiles(new Map([['js/app.js','const notes="C:\\\\Users\\\\someone\\\\notes.txt";']]),[],{authorScripts:true}),{code:'PRIVACY'});
 assert.throws(()=>assertPublicFiles(new Map([['js/app.js','const owner="Field station 7";']]),['Field station 7'],{authorScripts:true}),{code:'PRIVACY'});
 assert.throws(()=>assertPublicFiles(new Map([['js/app.js',Buffer.from([0xff,0xfe,0x41])]]),[],{authorScripts:true}),{code:'UNSAFE'});
 assert.throws(()=>assertPublicFiles(new Map([['public-embed.js',script]]),[],{authorScripts:true}),{code:'UNSAFE'});
 assert.throws(()=>assertPublicFiles(new Map([['public-anything.js',script]]),[],{authorScripts:true}),{code:'UNSAFE'});
});

test('the Scripts settings are read tolerantly and written strictly',()=>{
 // An older website has none: off, with no addresses.
 assert.deepEqual(scriptSettings({}),{enabled:false,origins:[]});
 // A later version's values are ignored, never refused.
 assert.deepEqual(scriptSettings({options:{scripts:{enabled:'always',origins:[{url:'https://a.example.org'},'https://b.example.org','http://c.example.org'],later:1}}}),{enabled:false,origins:['https://b.example.org']});
 // Values this version does not know stay through a write.
 const written=withScriptSettings({options:{scripts:{later:{kept:true}},feeds:{}}},{enabled:true,origins:['https://b.example.org/','https://a.example.org']});
 assert.deepEqual(written.options.scripts,{later:{kept:true},enabled:true,origins:['https://b.example.org','https://a.example.org']});
 assert.deepEqual(withScriptSettings(written,{enabled:false,origins:[]}).options.scripts,{later:{kept:true}});
 assert.equal(withScriptSettings({},{enabled:false,origins:[]}).options,undefined);
 assert.throws(()=>withScriptSettings({},{enabled:'yes',origins:[]}),{code:'INVALID'});
 assert.throws(()=>withScriptSettings({},{enabled:true,origins:['http://a.example.org']}),{code:'INVALID'});
 assert.throws(()=>withScriptSettings({},{enabled:true,origins:Array.from({length:41},(_,i)=>'https://s'+i+'.example.org')}),{code:'INVALID'});
 assert.equal(websiteScriptsModuleOn({enabledModules:['publishing','website-scripts']}),true);
 assert.equal(websiteScriptsModuleOn({enabledModules:['website-scripts']}),false,'its parent module is off');
 assert.equal(websiteScriptsModuleOn({enabledModules:['publishing']}),false);
});

test('a website runs its own scripts only with the module and its switch on, and publishes them',async t=>{
 const {settings,store}=await fixture(t,{module:false});
 const id=randomUUID();
 let site=(await store().importFiles(id,{name:'Weather',files:new Map([['index.html',page('Weather')],['style.css','body{margin:0}']])})).site;
 assert.equal(site.scripts,undefined);
 assert.deepEqual((await readWebsiteScripts(store(),id,{expectedRevision:site.revision})).module,false);
 await assert.rejects(saveWebsiteScripts(store(),id,{expectedRevision:site.revision,enabled:true,origins:[]}),{code:'WEBSITE_SCRIPTS_MODULE_OFF'});
 settings.module=true;
 await assert.rejects(addWebsiteScript(store(),id,{expectedRevision:site.revision,name:'js/app.js',text:script}),{code:'WEBSITE_SCRIPTS_OFF'});
 let answer=await saveWebsiteScripts(store(),id,{expectedRevision:site.revision,enabled:true,origins:['https://cdn.example.org']});
 assert.deepEqual(answer.site.scripts,{enabled:true,origins:['https://cdn.example.org'],files:[]});
 await assert.rejects(addWebsiteScript(store(),id,{expectedRevision:answer.site.revision,name:'public-tools.js',text:script}),{code:'INVALID'});
 await assert.rejects(addWebsiteScript(store(),id,{expectedRevision:answer.site.revision,name:'js/app.js',text:'const key="ghp_'+'a'.repeat(36)+'";'}),{code:'PRIVACY'});
 answer=await addWebsiteScript(store(),id,{expectedRevision:answer.site.revision,name:'js/app.js',text:'import "./lib.js";\n'+script});
 answer=await addWebsiteScript(store(),id,{expectedRevision:answer.site.revision,name:'js/lib.js',text:script});
 assert.deepEqual(answer.scripts.files.map(file=>[file.name,file.pages.length]),[['js/app.js',0],['js/lib.js',0]]);
 const opened=await store().open(id);
 const html=page('Weather','<script type="module" src="js/app.js"></script><script defer src="https://cdn.example.org/chart.js"></script>');
 let saved=await store().save(id,{expectedRevision:opened.site.revision,path:'index.html',html,css:opened.css});
 const read=await readWebsiteScripts(store(),id,{expectedRevision:saved.site.revision});
 assert.deepEqual(read.files.map(file=>[file.name,file.pages.map(row=>row.path)]),[['js/app.js',['index.html']],['js/lib.js',['index.html']]],'a module the page\'s script imports is in use too');
 assert.deepEqual(read.addresses.map(row=>[row.origin,row.listed,row.pages.map(page=>page.path)]),[['https://cdn.example.org',true,['index.html']]]);
 // A script from another website loaded without an integrity hash is pointed out; with one it is not.
 assert.equal(read.addresses[0].unchecked,true);
 const hashed=await store().save(id,{expectedRevision:saved.site.revision,path:'index.html',html:html.replace('<script defer src="https://cdn.example.org/chart.js">','<script defer src="https://cdn.example.org/chart.js" integrity="sha384-'+'A'.repeat(64)+'" crossorigin="anonymous">'),css:opened.css});
 assert.equal((await readWebsiteScripts(store(),id,{expectedRevision:hashed.site.revision})).addresses[0].unchecked,false);
 const unhashed=await store().save(id,{expectedRevision:hashed.site.revision,path:'index.html',html,css:opened.css});
 assert.equal((await readWebsiteScripts(store(),id,{expectedRevision:unhashed.site.revision})).addresses[0].unchecked,true);
 saved=unhashed;
 // Published with the website, to every destination alike.
 const exported=await store().export(id,{expectedRevision:saved.site.revision});
 assert.equal((await contentBuffer(exported.files.get('js/app.js'))).toString('utf8'),'import "./lib.js";\n'+script);
 assert.ok(exported.files.has('js/lib.js'));
 assert.match((await contentBuffer(exported.files.get('index.html'))).toString('utf8'),/src="https:\/\/cdn\.example\.org\/chart\.js"/);
 // Nothing is left broken: the switch, an address in use and a file in use stay.
 await assert.rejects(saveWebsiteScripts(store(),id,{expectedRevision:saved.site.revision,enabled:false,origins:[]}),error=>error.code==='WEBSITE_SCRIPTS_IN_USE'&&error.details.some(row=>row.path==='index.html'));
 await assert.rejects(saveWebsiteScripts(store(),id,{expectedRevision:saved.site.revision,enabled:true,origins:[]}),{code:'WEBSITE_SCRIPTS_IN_USE'});
 await assert.rejects(removeWebsiteScript(store(),id,{expectedRevision:saved.site.revision,name:'js/lib.js'}),{code:'WEBSITE_SCRIPTS_IN_USE'});
 // The module cannot be turned off while pages load authors' scripts.
 const on={enabledModules:['publishing','website-scripts']},off={enabledModules:['publishing']};
 assert.deepEqual((await websiteScriptsInUse(store())).pages.map(row=>[row.siteId,row.path]),[[id,'index.html']]);
 await assert.rejects(assertScriptsModuleChange(store(),on,off),{code:'WEBSITE_SCRIPTS_IN_USE'});
 await assertScriptsModuleChange(store(),off,on);
 // With the module off after all, the website is not published with its scripts.
 settings.module=false;
 await assert.rejects(store().export(id,{expectedRevision:saved.site.revision}),{code:'WEBSITE_SCRIPTS_MODULE_OFF'});
 settings.module=true;
 // Once no page loads them, the scripts can go and the switch can be turned off.
 const plain=await store().save(id,{expectedRevision:saved.site.revision,path:'index.html',html:page('Weather'),css:opened.css});
 answer=await removeWebsiteScript(store(),id,{expectedRevision:plain.site.revision,name:'js/lib.js'});
 // With the module off and no page loading them, the switch stays on but its files stay unpublished.
 settings.module=false;
 const quiet=await store().export(id,{expectedRevision:answer.site.revision});
 assert.equal(quiet.files.has('js/app.js'),false);
 assert.ok(quiet.files.has('index.html'));
 settings.module=true;
 answer=await saveWebsiteScripts(store(),id,{expectedRevision:answer.site.revision,enabled:false,origins:['https://cdn.example.org']});
 assert.deepEqual(answer.site.scripts,{enabled:false,origins:['https://cdn.example.org'],files:['js/app.js']});
 await assertScriptsModuleChange(store(),on,off);
 // A file left in a website with the switch off is neither loaded nor published.
 const offExport=await store().export(id,{expectedRevision:answer.site.revision});
 assert.equal(offExport.files.has('js/app.js'),false);
 const current=await store().open(id);
 await assert.rejects(store().save(id,{expectedRevision:current.site.revision,path:'index.html',html:page('Weather','<script src="js/app.js"></script>'),css:current.css}),{code:'INVALID'});
});

test('an unknown Scripts value stays through the website\'s saves',async t=>{
 const store=(await fixture(t)).store();
 const created=await store.create({name:'Field notes'}),id=created.site.id;
 const raw=await store.scope(()=>store.raw(id));
 await store.scope(()=>store.commit({...raw,options:{scripts:{enabled:true,later:{kept:true}}}}),{write:true});
 const opened=await store.open(id);
 await store.save(id,{expectedRevision:opened.site.revision,html:opened.html.replace('</main>','<p>Edited.</p></main>'),css:opened.css});
 const after=await store.scope(()=>store.raw(id));
 assert.deepEqual(after.options.scripts,{enabled:true,later:{kept:true}});
});

test('an imported website keeps its scripts with the module on, and names them as the reason with it off',async t=>{
 const {settings,store}=await fixture(t);
 const entries=[
  {name:'index.html',bytes:Buffer.from(page('Station','<script src="js/app.js" defer></script><script src="https://cdn.example.org/chart.js"></script>'))},
  {name:'style.css',bytes:Buffer.from('body{margin:0}')},
  {name:'js/app.js',bytes:Buffer.from(script)}
 ];
 const imported=await importStaticWebsite(store(),{name:'Station',source:'zip',read:async()=>entries});
 assert.equal(imported.issues,undefined);
 assert.deepEqual(imported.scripts,{enabled:true,files:['js/app.js'],origins:['https://cdn.example.org']});
 assert.deepEqual(imported.site.scripts,{enabled:true,origins:['https://cdn.example.org'],files:['js/app.js']});
 settings.module=false;
 const refused=await importStaticWebsite(store(),{name:'Station',source:'zip',read:async()=>entries});
 assert.equal(refused.site,undefined);
 assert.deepEqual(refused.issues.map(row=>[row.file,row.reason]),[['js/app.js','importScriptsModule'],['index.html','importScriptsModule']]);
});

test('only an imported website with scripts needs to know whether the module is on',async t=>{
 const {store}=await fixture(t),away=()=>{const closed=store();closed.scriptsModule=async()=>{throw new AppError('DATABASE_UNAVAILABLE');};return closed;};
 const plain=[{name:'index.html',bytes:Buffer.from(page('Station'))},{name:'style.css',bytes:Buffer.from('body{margin:0}')}];
 const imported=await importStaticWebsite(away(),{name:'Station',source:'zip',read:async()=>plain});
 assert.equal(imported.issues,undefined);assert.equal(imported.site.name,'Station');
 const scripted=[{...plain[0],bytes:Buffer.from(page('Station','<script src="js/app.js" defer></script>'))},plain[1],{name:'js/app.js',bytes:Buffer.from(script)}];
 await assert.rejects(importStaticWebsite(away(),{name:'Station',source:'zip',read:async()=>scripted}),{code:'DATABASE_UNAVAILABLE'});
});

test('publishing one page sends the modules its scripts import, as shared files',async()=>{
 const html=page('Home','<script type="module" src="js/app.js?v=1a2b"></script>'),other=page('About','<script type="module" src="js/app.js"></script>');
 const files=new Map([['index.html',Buffer.from(html)],['about.html',Buffer.from(other)],['js/app.js',Buffer.from('import {x} from "./lib.js";\nimport("/js/later.js");\n')],['js/lib.js',Buffer.from('export const x=1;')],['js/later.js',Buffer.from('export {};')],['style.css',Buffer.from('body{}')]]);
 const describe=name=>({bytes:contentSize(files.get(name)),sha256:contentHash(files.get(name))});
 const live=new Map([['about.html',describe('about.html')],['style.css',describe('style.css')],['js/app.js',{bytes:1,sha256:'0'.repeat(64)}]]);
 const plan=await classifyPagePublication({path:'index.html',files,live,pages:[{path:'index.html',title:'Home'},{path:'about.html',title:'About'}]});
 assert.deepEqual(plan.shared.map(row=>row.path),['js/app.js'],'a changed script is shared, like a style sheet');
 assert.deepEqual(plan.send.map(row=>row.path).sort(),['js/later.js','js/lib.js']);
 assert.deepEqual([...scriptImports('export * from "../a.js"; import b from \'./b.js\'; import("https://cdn.example.org/c.js");','js/app.js')],['a.js','js/b.js']);
});
