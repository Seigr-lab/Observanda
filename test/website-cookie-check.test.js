import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {contentBuffer} from '../src/file-content.js';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {hasPrivateText} from '../src/privacy-text.js';
import {assertPublicFiles} from '../src/privacy.js';
import {websiteDiscovery} from '../src/website-discovery-settings.js';
import {websiteCookieCheck,writeCookieNotice,saveCookieNotice,checkPublishedCookies,replyCookie} from '../src/website-cookie-check.js';
import {installCookieBrowser} from '../src/cookie-browser-service.js';
import {cookieBrowserBridge} from '../src/cookie-browser-bridge.js';
import {PUBLIC_CONSENT_SCRIPT} from '../src/publication-consent.js';
import {CONSENT_CSS} from '../src/website-cookie-notice.js';
import {cookieNoticeSettings,cookieLiveCheck,withCookieNotice,prunedWebsiteOptions} from '../src/website-options.js';
import {EventEmitter} from 'node:events';

const youtube='<figure class="site-embed" data-embed="youtube" data-embed-src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ"><a class="site-embed-link" href="https://www.youtube.com/watch?v=aqz-KE-bpKQ">Watch on YouTube</a></figure>';
const page=(title,body,language='en')=>'<!doctype html><html lang="'+language+'"><head><meta charset="utf-8"><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main><footer><p>Footer</p></footer></body></html>';

async function website(t,files,name='Hives'){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-cookies-'));
 const {workspace,vault}=await encryptedFixture(directory,createNotebook(name));
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});});
 const store=new WebsiteFileStore(workspace),id=randomUUID();
 const site=(await store.importFiles(id,{name,files:new Map([['style.css','body{margin:0}'],...files])})).site;
 return {store,id,site};
}
const text=async(exported,name)=>(await contentBuffer(exported.files.get(name))).toString('utf8');

// A website with only its own pages needs no consent, and its visitors are told so.
test('a website with only strictly necessary storage gets a notice that says so',async t=>{
 const {store,id,site}=await website(t,[['index.html',page('Hives','<p>Notes</p>')]]);
 const check=await websiteCookieCheck(store,id,{expectedRevision:site.revision});
 assert.deepEqual(check.kinds,[]);
 assert.equal(check.notice,null);
 assert.deepEqual(check.warnings,[]);
 // Nothing is stored until a notice keeps a visitor's choice.
 assert.deepEqual(Object.values(check.categories).flat(),[]);
 assert.equal((await websiteCookieCheck(store,id,{expectedRevision:site.revision,notice:'none'})).categories.necessary.length,0);
 await assert.rejects(websiteCookieCheck(store,id,{expectedRevision:site.revision,notice:'sideways'}),{code:'INVALID'});
 // A notice with no way for visitors to read it is refused.
 await assert.rejects(writeCookieNotice(store,id,{expectedRevision:site.revision,notice:'none',footer:false,ownPage:false}),{code:'INVALID'});
 const written=await writeCookieNotice(store,id,{expectedRevision:site.revision,notice:'none',footer:true,ownPage:true});
 assert.equal(written.cookies.notice.notice,'none');
 assert.equal(written.cookies.notice.path,'cookies.html');
 const exported=await store.export(id);
 const home=await text(exported,'index.html'),cookies=await text(exported,'cookies.html');
 // A footer line alone keeps no choice, so the website stores nothing at all.
 assert.match(cookies,/This website uses no cookies and stores nothing on your device\./);
 assert.match(cookies,/<h1>Cookies<\/h1>/);
 // The footer holds only a short link to the notice's page, never the notice's own text; no banner shows.
 assert.match(home,/<p class="cookie-footer-line"><a href="cookies\.html">Cookies on this website<\/a><\/p>/);
 assert.doesNotMatch(home.slice(home.indexOf('<footer')),/This website uses no cookies/);
 assert.doesNotMatch(home,/data-cookie-notice[ =>]/);
 // The footer line closes the footer, after the credit.
 assert.match(home,/Powered by Observanda<\/a><\/p><p class="cookie-footer-line">.*<\/p><\/footer>/s);
 assert.doesNotMatch(home,/data-cookie-open/,'Without kinds to choose, there are no cookie settings');
 assert.equal((await text(exported,'public-consent.js')),PUBLIC_CONSENT_SCRIPT);
 assert.equal((await text(exported,'styles/public-consent.css')),CONSENT_CSS);
});

// A video from another website needs the visitor's consent before it loads by itself.
test('a website with a video gets a consent banner, a footer line and a cookie page',async t=>{
 const {store,id,site}=await website(t,[['index.html',page('Hives',youtube)],['about.html',page('About','<p>About</p>')]]);
 const check=await websiteCookieCheck(store,id,{expectedRevision:site.revision});
 assert.deepEqual(check.kinds,['marketing']);
 assert.deepEqual(check.categories.marketing.map(entry=>[entry.provider,entry.pages.map(row=>row.path)]),[['youtube',['index.html']]]);
 assert.ok(check.categories.marketing[0].items.some(item=>item.name==='yt-icons-last-purged'));
 assert.ok(check.categories.marketing[0].policy.startsWith('https://'));
 const written=await writeCookieNotice(store,id,{expectedRevision:site.revision,notice:'bottom',footer:true,ownPage:true});
 assert.deepEqual(written.cookies.notice.kinds,['marketing']);
 assert.equal(written.cookies.notice.outdated,false);
 // The consent record the notice keeps is listed under strictly necessary.
 assert.deepEqual(written.cookies.categories.necessary.map(entry=>entry.provider),['site']);
 const exported=await store.export(id);
 const home=await text(exported,'index.html'),about=await text(exported,'about.html'),cookies=await text(exported,'cookies.html');
 for(const html of [home,about]){
  assert.match(html,/<div class="cookie-notice cookie-notice-bottom" data-cookie-notice="bottom"[^>]* role="region"[^>]* hidden>/);
  assert.match(html,/data-cookie-version="marketing"/);
  assert.match(html,/data-cookie-action="accept"/);
  assert.match(html,/data-cookie-action="reject"/);
  assert.match(html,/data-cookie-action="choose"/);
  assert.match(html,/<button type="button" class="cookie-footer-settings" data-cookie-open hidden>Cookie settings</);
  assert.match(html,/<script defer src="public-consent\.js\?v=[a-f0-9]+"><\/script>/);
  assert.match(html,/<link rel="stylesheet" href="styles\/public-consent\.css\?v=[a-f0-9]+">/);
 }
 assert.match(home,/<figure class="site-embed" data-embed="youtube"[^>]*data-cookie-category="marketing"/);
 assert.match(cookies,/yt-icons-last-purged/);
 assert.match(cookies,/YouTube/);
 // Every published text passes the checks any published file passes.
 assert.equal(hasPrivateText(PUBLIC_CONSENT_SCRIPT),false);
 assertPublicFiles(new Map([['public-consent.js',PUBLIC_CONSENT_SCRIPT]]));
 assert.throws(()=>assertPublicFiles(new Map([['public-consent.js',PUBLIC_CONSENT_SCRIPT.replace('localStorage','sessionStorage')]])),{code:'UNSAFE'});
 assert.throws(()=>assertPublicFiles(new Map([['public-consent.js','fetch("https://example.org")']])),{code:'UNSAFE'});
 // Choosing a pop-up and no page of its own keeps the text but unpublishes the page.
 const opened=await store.open(id);
 const saved=await saveCookieNotice(store,id,{expectedRevision:opened.site.revision,notice:'popup',footer:true,ownPage:false});
 assert.equal(saved.cookies.notice.notice,'popup');
 const again=await store.export(id);
 assert.equal(again.files.has('cookies.html'),false,'The notice page is not published as a page of its own');
 assert.match(await text(again,'index.html'),/<dialog class="cookie-notice cookie-notice-popup" data-cookie-notice="popup"/);
 assert.doesNotMatch(await text(again,'index.html'),/href="cookies\.html"/);
 // Without a page of its own, the footer's only way in is its button, named for the choice it opens.
 assert.match(await text(again,'index.html'),/<p class="cookie-footer-line"><button type="button" class="cookie-footer-settings" data-cookie-open hidden>Cookie settings<\/button><\/p>/);
 // With no notice that shows on a first visit, the notice waits as a pop-up that only the footer opens.
 const waiting=await saveCookieNotice(store,id,{expectedRevision:saved.site.revision,notice:'none',footer:true,ownPage:false});
 const quiet=await text(await store.export(id),'index.html');
 assert.equal(waiting.cookies.notice.notice,'none');
 assert.match(quiet,/<dialog class="cookie-notice cookie-notice-popup" data-cookie-notice="request" data-cookie-version="marketing"/);
 assert.match(quiet,/data-cookie-open hidden>Cookie settings</);
});

// The author edits the notice like any other text: publishing copies the edited text.
test('the notice shows the author\u2019s own text, in the website\u2019s language',async t=>{
 const {store,id,site}=await website(t,[['index.html',page('Kuber',youtube,'nb')]]);
 const written=await writeCookieNotice(store,id,{expectedRevision:site.revision,notice:'corner',footer:false,ownPage:true});
 const opened=await store.open(id,{path:'cookies.html'});
 assert.match(opened.html,/<h1>Informasjonskapsler<\/h1>/);
 assert.match(opened.html,/<html lang="nb"/);
 const html=opened.html.replace(/(<p data-cookie-summary>)[^<]*/,'$1Videoene våre lastes bare inn når du vil.');
 await store.save(id,{expectedRevision:opened.site.revision,path:'cookies.html',html,css:opened.css});
 const exported=await store.export(id);
 const home=await text(exported,'index.html');
 assert.match(home,/<div class="cookie-notice cookie-notice-corner"[^>]*>.*Videoene våre lastes bare inn når du vil\./s);
 assert.match(home,/Godta alle/);
 assert.equal(written.cookies.notice.ownPage,true);
});

// A check of the published website reads the cookies its replies set, and in the desktop app
// what its home page stores, without the visitor's own choice or the players' entries.
test('the published website check sorts what the host sets',async t=>{
 const {store,id,site}=await website(t,[['index.html',page('Hives',youtube)]]);
 assert.deepEqual(replyCookie('__cf_bm=abc; Max-Age=1800; Domain=.example.org; Secure','example.org'),{name:'__cf_bm',kind:'cookie',host:'example.org',category:'necessary',lifetime:'30-minutes'});
 assert.equal(replyCookie('_ga=GA1; Max-Age=63072000','example.org').category,'statistics');
 assert.equal(replyCookie('session-thing=1','example.org').category,null);
 await assert.rejects(checkPublishedCookies(store,id,{expectedRevision:site.revision}),{code:'INVALID'},'A website without its public address cannot be checked');
 const discovery=await websiteDiscovery(store,id,{expectedRevision:site.revision,settings:{baseUrl:'https://hives.example.org/',indexing:true,sitemap:true,socialImage:null,socialImageAlt:''}},true);
 const revision=discovery.revision??(await store.scope(()=>store.raw(id))).revision;
 const asked=[];
 const request=async address=>{asked.push(address);return new Response('<!doctype html>',{status:200,headers:[['set-cookie','_ga=1; Max-Age=63072000'],['set-cookie','host-id=2']]});};
 // The desktop app's hidden window, reached over the same channel the desktop uses.
 const channel=new EventEmitter();channel.connected=true;
 channel.send=message=>{if(message.type==='cookie-check')queueMicrotask(()=>channel.emit('message',{type:'cookie-result',id:message.id,items:[{name:'observanda-cookie-choice',kind:'local',host:'hives.example.org'},{name:'yt-icons-last-purged',kind:'local',host:'www.youtube-nocookie.com'},{name:'_gid',kind:'cookie',host:'hives.example.org',lifetime:'1-month'}]}));};
 const bridge=cookieBrowserBridge(channel),remove=installCookieBrowser((input,options)=>bridge.check(input,options));
 t.after(()=>{remove();bridge.close();});
 const checked=await checkPublishedCookies(store,id,{expectedRevision:revision,request});
 assert.deepEqual(asked,['https://hives.example.org/']);
 const live=checked.cookies.live;
 assert.deepEqual(live.items.map(item=>item.name).sort(),['_ga','_gid','host-id']);
 assert.deepEqual(checked.cookies.categories.statistics.filter(entry=>entry.provider==='host').flatMap(entry=>entry.items.map(item=>item.name)).sort(),['_ga','_gid']);
 assert.deepEqual(checked.cookies.unknown.map(item=>item.name),['host-id']);
 assert.deepEqual(checked.cookies.warnings.map(warning=>warning.kind).sort(),['host','unknown']);
 // The host's cookies cannot be held back by the page, so they ask for no consent of their own.
 assert.deepEqual(checked.cookies.kinds,['marketing']);
});

// Website options are read tolerantly: unknown values are kept, older data reads, newer values are ignored.
test('the cookie notice settings are read tolerantly',()=>{
 const pageId='a'.repeat(64),manifest={revision:'b'.repeat(64),pages:[{path:'cookies.html',pageId}],options:{}};
 assert.equal(cookieNoticeSettings(manifest),null,'Older data without a notice reads');
 assert.equal(cookieLiveCheck(manifest),null);
 const withNotice=withCookieNotice({...manifest,options:{cookies:{notice:{page:pageId,future:'kept'},other:{x:1}}}},{page:pageId,notice:'top',footer:true,ownPage:false,kinds:['statistics'],writtenOn:'2026-12-23'});
 assert.equal(withNotice.options.cookies.notice.future,'kept','An unknown field survives a save');
 assert.deepEqual(withNotice.options.cookies.other,{x:1});
 assert.deepEqual(cookieNoticeSettings(withNotice),{page:pageId,notice:'top',footer:true,ownPage:false,kinds:['statistics'],writtenOn:'2026-12-23'});
 const newer={...withNotice,options:{cookies:{notice:{...withNotice.options.cookies.notice,notice:'floating-orb',kinds:['statistics','tracking']}}}};
 const read=cookieNoticeSettings(newer);
 assert.equal(read.notice,'bottom','A newer place is ignored rather than refused');
 assert.deepEqual(read.kinds,[],'A newer kind is ignored rather than refused');
 assert.throws(()=>withCookieNotice(manifest,{page:pageId,notice:'floating-orb',footer:true,ownPage:true,kinds:[],writtenOn:'2026-12-23'}),{code:'INVALID'});
 // A notice whose page is gone is removed with it.
 assert.equal(cookieNoticeSettings(prunedWebsiteOptions({...withNotice,pages:[]},row=>row.pageId)),null);
});
