import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {contentBuffer} from '../src/file-content.js';
import {reviewWebsiteImport} from '../src/website-import.js';
import {pageSecuritySettings,withCloudflareSettings,withPageSecurity} from '../src/website-options.js';
import {PUBLISHED_POLICY_MARK,savePageSecurity,withPublishedPolicy,withoutPublishedPolicy} from '../src/website-page-security.js';

const work=fileURLToPath(new URL('../.local/probes/work/',import.meta.url));
async function fixture(t){
 await mkdir(work,{recursive:true});
 const root=await mkdtemp(path.join(work,'website-page-security-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
 return new WebsiteFileStore(workspace);
}
const published=async(store,id,revision,name='index.html')=>(await contentBuffer((await store.export(id,{expectedRevision:revision})).files.get(name))).toString('utf8');
const policyOf=html=>/<meta http-equiv="Content-Security-Policy" content="([^"]*)" data-observanda-page-security>/.exec(html)?.[1].replaceAll('&quot;','"')??null;
const page='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Bench</title><link rel="stylesheet" href="style.css"></head><body><main><h1 style="color:teal">Bench</h1></main></body></html>';

test('a new website publishes each page with a policy that lets it load only what it uses',async t=>{
 const store=await fixture(t),id=randomUUID(),site=(await store.create({id,name:'Bench notes'})).site;
 assert.equal(site.pageSecurity,true);
 const html=await published(store,id,site.revision),policy=policyOf(html);
 assert.ok(policy,'the published page carries the policy');
 for(const part of ["default-src 'none'","script-src 'self'","style-src 'self' 'unsafe-inline'","img-src 'self'","base-uri 'none'","form-action 'none'","connect-src 'self'"])assert.ok(policy.includes(part),part);
 assert.ok(!policy.includes('cloudflareinsights'));
 // It applies to everything the page loads: it comes before any other element of the head.
 assert.ok(html.indexOf(PUBLISHED_POLICY_MARK)<html.indexOf('<title'));
 // The saved page never carries it: only its published copy does.
 assert.ok(!(await store.open(id)).html.includes(PUBLISHED_POLICY_MARK));
 // Turned off, pages are published as saved.
 const off=await savePageSecurity(store,id,{expectedRevision:site.revision,enabled:false});
 assert.equal(off.site.pageSecurity,false);assert.equal(policyOf(await published(store,id,off.site.revision)),null);
 await assert.rejects(savePageSecurity(store,id,{expectedRevision:off.site.revision,enabled:'yes'}),{code:'INVALID'});
});

test('an earlier website keeps publishing as before until its author turns page security on',async t=>{
 const store=await fixture(t),id=randomUUID(),earlier=(await store.importFiles(id,{name:'Earlier site',files:new Map([['index.html',page],['style.css','main{margin:0}']])})).site;
 assert.equal(earlier.pageSecurity,false);
 assert.equal(policyOf(await published(store,id,earlier.revision)),null);
 const on=await savePageSecurity(store,id,{expectedRevision:earlier.revision,enabled:true});
 assert.ok(policyOf(await published(store,id,on.site.revision)));
 // A website served by Cloudflare also lets Cloudflare count its visitors.
 const linked=await store.scope(async()=>store.commit(withCloudflareSettings(await store.current(id,on.site.revision),{zone:'example.org',purgeAfterPublish:false,analyticsSite:null})),{write:true});
 const policy=policyOf(await published(store,id,linked.revision));
 assert.ok(policy.includes("script-src 'self' https://static.cloudflareinsights.com"));assert.ok(policy.includes("connect-src 'self' https://cloudflareinsights.com"));
});

test('a page with a policy of its own keeps it, and an import of the published website takes the added policy out',()=>{
 const own=page.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'">');
 assert.equal(withPublishedPolicy(own),own);
 const embedded=page.replace('</main>','<form action="https://forms.example.org/send" method="post"><button>Send</button></form></main>');
 const policy=policyOf(withPublishedPolicy(embedded));
 assert.ok(policy.includes('form-action https://forms.example.org'),policy);
 const output=withPublishedPolicy(page);
 assert.equal(withoutPublishedPolicy(output),page);
 const review=reviewWebsiteImport([{name:'index.html',bytes:Buffer.from(output)},{name:'style.css',bytes:Buffer.from('main{margin:0}')}]);
 assert.deepEqual(review.issues,[]);assert.equal(review.files.get('index.html'),page);
});

test('the page security choice is read tolerantly and keeps values this version does not know',()=>{
 assert.deepEqual(pageSecuritySettings({}),{enabled:false});
 assert.deepEqual(pageSecuritySettings({options:{pageSecurity:{enabled:'true'}}}),{enabled:false});
 assert.deepEqual(pageSecuritySettings({options:{pageSecurity:{enabled:true,level:'strict'}}}),{enabled:true});
 const kept=withPageSecurity({options:{pageSecurity:{enabled:true,level:'strict'},other:{a:1}}},{enabled:false});
 assert.deepEqual(kept.options,{pageSecurity:{enabled:false,level:'strict'},other:{a:1}});
 assert.throws(()=>withPageSecurity({},{}),{code:'INVALID'});
});
