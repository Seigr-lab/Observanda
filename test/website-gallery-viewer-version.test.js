import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {contentBuffer} from '../src/file-content.js';
import {PUBLIC_GALLERY_SCRIPT,knownPublicGalleryScript} from '../src/publication-gallery.js';
import {canonicalGalleryText} from '../src/website-gallery-support.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';

// The gallery viewer script as sites were saved with it before the slideshow: the same
// function written by the earlier release, reproduced from its fingerprint check.
const earlierScript=async(commit='83a8a3b4')=>{
 const {execFileSync}=await import('node:child_process');
 const source=execFileSync('git',['show',commit+':src/web/public-gallery.js'],{encoding:'utf8'});
 const body=source.slice(source.indexOf('function enhancePublicGalleries'));
 return '('+body.trimEnd()+')(document);\n';
};
const page='<!doctype html><html lang="en"><head><title>Reserve</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="public-gallery.css"><script src="public-gallery.js" defer></script></head><body><main><h1>Insect Reserve</h1><div class="site-gallery gallery-columns-3" data-image-gallery><figure><a data-gallery-image href="pictures/a.svg"><img src="pictures/a.svg" alt="A flower"></a></figure></div></main></body></html>';

test('a site saved with an earlier gallery viewer still saves, and the save brings the current viewer',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-gallery-viewer-'));
 const {workspace,vault}=await encryptedFixture(directory,createNotebook('Viewer version'));
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});});
 const earlier=await earlierScript();
 assert.notEqual(earlier,PUBLIC_GALLERY_SCRIPT);
 assert.equal(createHash('sha256').update(earlier).digest('hex'),'8585fc2a6f84873793097fad0260039ea137543bd7b94feb7daec44f3b4a5b9c');
 assert.equal(knownPublicGalleryScript(earlier),true);assert.equal(knownPublicGalleryScript(earlier.replaceAll('\n','\r\n')),true);
 // The version before carousels, spotlights and the viewer's choices is recognized as well.
 const beforeCarousel=await earlierScript('677fc6c9');
 assert.equal(createHash('sha256').update(beforeCarousel).digest('hex'),'b15eab8a2265891ef6eb6831737d367e73396598fa8505faa8170d85cbfa5ea3');
 assert.notEqual(beforeCarousel,PUBLIC_GALLERY_SCRIPT);assert.equal(knownPublicGalleryScript(beforeCarousel),true);
 // So is the first version with them, which left the closed viewer's empty picture in the page.
 const firstCarousel=await earlierScript('9bbbb360');
 assert.equal(createHash('sha256').update(firstCarousel).digest('hex'),'d3deacef03c054d3ea80dac5921ff9fd510edfc25a009f40168c79c6adf6ea7a');assert.equal(knownPublicGalleryScript(firstCarousel),true);
 // And the version with text buttons, which offered downloads unless a gallery turned them off.
 const textButtons=await earlierScript('7cf36b77');
 assert.equal(createHash('sha256').update(textButtons).digest('hex'),'480a50c91b6e31e8dc1ac5c049da7704f0f788033a20432b946717a3f8981194');
 assert.notEqual(textButtons,PUBLIC_GALLERY_SCRIPT);assert.equal(knownPublicGalleryScript(textButtons),true);
 // Any other script under the viewer's name is still refused.
 assert.equal(knownPublicGalleryScript(earlier+'fetch(location.href);'),false);assert.equal(knownPublicGalleryScript('alert(1)'),false);
 const store=new WebsiteFileStore(workspace),id=randomUUID();
 await store.importFiles(id,{name:'Reserve',files:new Map([['index.html',page],['style.css','main{padding:1rem}'],['public-gallery.js',earlier],['public-gallery.css','.site-gallery{display:grid}'],['pictures/a.svg','<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3"/></svg>']])});
 const opened=await store.open(id);
 const saved=await store.save(id,{path:'index.html',expectedRevision:opened.site.revision,html:opened.html.replace('Insect Reserve','Insect Reserve, edited'),css:opened.css});
 assert.ok(saved.site.revision);
 const exported=await store.export(id),text=async name=>(await contentBuffer(exported.files.get(name))).toString('utf8');
 assert.match(await text('index.html'),/Insect Reserve, edited/);
 assert.equal(await text('public-gallery.js'),PUBLIC_GALLERY_SCRIPT);
 assert.equal(exported.files.has('public-gallery.css'),false);assert.equal(await text('styles/public-gallery.css'),await canonicalGalleryText('public-gallery.css'));
 assert.ok((await readFile('src/web/public-gallery.css','utf8')).length>0);
});
