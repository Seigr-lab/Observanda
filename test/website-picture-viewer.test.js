import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {contentBuffer} from '../src/file-content.js';
import {linkPictureViewer,applyPictureViewer} from '../src/website-picture-viewer.js';
import {PUBLIC_GALLERY_SCRIPT,knownPublicGalleryScript} from '../src/publication-gallery.js';
import {canonicalGalleryText} from '../src/website-gallery-support.js';

const text=async content=>(await contentBuffer(content)).toString('utf8');
const page=(body,head='')=>'<!doctype html><html lang="en"><head><title>Guide</title>'+head+'</head><body>'+body+'</body></html>';
const links=prefix=>'<link rel="stylesheet" href="'+prefix+'public-gallery.css"><script defer src="'+prefix+'public-gallery.js"></script>';

test('a page with a picture that opens is given the viewer; links, buttons, page chrome and galleries keep their own',()=>{
 // A lab book record's picture placed on a page, in a folder of the website.
 const record=page('<main><article class="record-page"><figure class="media-figure"><img src="../assets/a.png" alt="Setup form" width="1440" height="900"><figcaption>Step 1</figcaption></figure></article></main>');
 const linked=linkPictureViewer(record,'guide/setup.html');
 assert.equal(linked.html,record.replace('</head>',links('../')+'</head>'));
 assert.deepEqual(linked.files.sort(),['public-gallery.css','public-gallery.js']);
 // So does the page's own picture, in a pop-up too, when its author chose to let it open.
 assert.ok(linkPictureViewer(page('<main><dialog data-public-popup><img src="p.png" alt="Map" data-picture-opens="on"></dialog></main>'),'a.html').html.includes('<script defer src="public-gallery.js">'));
 // The author's choice counts in the page's opening header as well.
 assert.equal(linkPictureViewer(page('<main><header><img src="p.png" alt="Bench" data-picture-opens="on"></header></main>'),'a.html').files.length,2);
 // The page's own pictures, such as a logo, are otherwise left as they are, with or without a caption.
 const plain=page('<main><img src="p.png" alt="Mark"><figure><img src="q.png" alt="Bench"><figcaption>The bench</figcaption></figure></main>');assert.deepEqual(linkPictureViewer(plain,'a.html'),{html:plain,files:[]});
 // Pictures that are links or buttons, or sit in the header, navigation, footer or a gallery, are left alone.
 for(const body of ['<header><img src="logo.png" alt="Logo"></header><main><a href="b.html"><img src="b.png" alt="B"></a><button type="button"><img src="c.png" alt="C"></button></main><footer><img src="f.png" alt="F"></footer>',
  '<nav><img src="n.png" alt="N"></nav><main><div class="site-gallery" data-image-gallery><figure><a data-gallery-image href="g.png"><img src="g.png" alt="G"></a></figure><figure><img src="h.png" alt="H"></figure></div></main>',
  '<div class="site-logos" data-observanda-logos="auto"><img src="w.png" alt="Mark"></div><main><p>No pictures.</p><template><img src="t.png" alt="T"></template><img class="website-entry-cover" src="c.png" alt=""><span aria-hidden="true"><img src="d.png" alt=""></span></main>']){
  const html=page(body);assert.deepEqual(linkPictureViewer(html,'a.html'),{html,files:[]});
 }
 // A page that already links the viewer keeps its links, wherever the site keeps the stylesheet, and they are reported.
 const own=page('<main><img src="p.png" alt="P" data-picture-opens="on"></main>','<link rel="stylesheet" href="styles/public-gallery.css"><script src="public-gallery.js" defer></script>');
 assert.deepEqual(linkPictureViewer(own,'index.html'),{html:own,files:['styles/public-gallery.css','public-gallery.js']});
 // A page linking only the script gets the stylesheet it lacks.
 const half=page('<main><img src="p.png" alt="P" data-picture-opens="on"></main>','<script src="public-gallery.js" defer></script>');
 assert.equal(linkPictureViewer(half,'index.html').html,half.replace('</head>','<link rel="stylesheet" href="public-gallery.css"></head>'));
});

test('the viewer script recognizes the version saved before single pictures opened in it',async()=>{
 const {execFileSync}=await import('node:child_process');
 const source=execFileSync('git',['show','fce7ae18:src/web/public-gallery.js'],{encoding:'utf8'});
 const earlier='('+source.slice(source.indexOf('function enhancePublicGalleries')).trimEnd()+')(document);\n';
 assert.notEqual(earlier,PUBLIC_GALLERY_SCRIPT);
 assert.equal(knownPublicGalleryScript(earlier),true);assert.equal(knownPublicGalleryScript(earlier.replaceAll('\n','\r\n')),true);
 // So is the version that opened every picture of a page.
 const every=execFileSync('git',['show','ec6f5743:src/web/public-gallery.js'],{encoding:'utf8'}).replaceAll('\r\n','\n');
 const opening='('+every.slice(every.indexOf('function enhancePublicGalleries')).trimEnd()+PUBLIC_GALLERY_SCRIPT.slice(PUBLIC_GALLERY_SCRIPT.lastIndexOf(')(document,'));
 assert.notEqual(opening,PUBLIC_GALLERY_SCRIPT);assert.equal(knownPublicGalleryScript(opening),true);
 // The current script carries the viewer's words for each page language.
 assert.match(PUBLIC_GALLERY_SCRIPT,/\)\(document,\{"en":\{"open":"Open the picture at full size: \{name\}"/);
 assert.ok(PUBLIC_GALLERY_SCRIPT.includes('"ca":{"open":"Obre la imatge a mida completa: {name}"'));
 assert.ok(PUBLIC_GALLERY_SCRIPT.includes('"nb":{"open":"Åpne bildet i full størrelse: {name}"'));
 assert.equal(knownPublicGalleryScript(PUBLIC_GALLERY_SCRIPT+'fetch(location.href);'),false);
});

test('publishing links the current viewer to every page with a picture and sends its files once',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-picture-viewer-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const workspace=new Workspace(root,{key:randomBytes(32),id:randomUUID()});
 const store=new WebsiteFileStore(workspace),id=randomUUID(),created=await store.create({id,name:'Field station'});
 const png=await readFile(new URL('../src/preview-assets/image.png',import.meta.url)),picture='pictures/'+randomUUID()+'.png';
 let site=await store.save(id,{expectedRevision:created.site.revision,path:'index.html',html:page('<main><h1>Home</h1><p>Text only.</p></main>'),css:''});
 site=await store.createPage(id,{expectedRevision:site.site.revision,path:'guide/station.html',title:'Station',inclusion:'included'});
 site=await store.save(id,{expectedRevision:site.site.revision,path:'guide/station.html',html:page('<main><figure><img src="../'+picture+'" alt="Field station" width="40" height="30" data-picture-opens="on"><figcaption>The station</figcaption></figure></main>'),css:'',receivePictures:async function*(){yield {name:picture,bytes:png};}});
 const revision=site.site.revision,exported=await store.export(id,{expectedRevision:revision}),files=exported.files;
 const guide=await text(files.get('guide/station.html'));
 // Published stylesheets live in styles/; every link carries its content fingerprint.
 assert.match(guide,/<link rel="stylesheet" href="\.\.\/styles\/public-gallery\.css\?v=[0-9a-f]{12}"><script defer src="\.\.\/public-gallery\.js\?v=[0-9a-f]{12}"><\/script><\/head>/);
 assert.ok(!(await text(files.get('index.html'))).includes('public-gallery'),'A page without pictures links nothing');
 assert.equal(await text(files.get('public-gallery.js')),PUBLIC_GALLERY_SCRIPT);
 assert.equal(await text(files.get('styles/public-gallery.css')),await canonicalGalleryText('public-gallery.css'));
 assert.ok(!files.has('public-gallery.css'));
 assert.ok((await store.publicationInventory(id)).files.includes('public-gallery.js'));
 // Previewing the published edition serves the same page and the viewer's current files; the editor keeps the authored page. Only the sent page carries the security policy.
 const unfingerprinted=html=>html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'').replace(/\?v=[0-9a-f]{12}"/g,'"');
 assert.equal(exported.styles.text('guide/station.html',(await store.file(id,'guide/station.html',{revision})).content.toString('utf8')),unfingerprinted(guide));
 assert.equal((await store.file(id,'public-gallery.js',{revision})).content.toString('utf8'),PUBLIC_GALLERY_SCRIPT);
 assert.ok(!(await text((await store.file(id,'guide/station.html',{revision,editor:true})).content)).includes('public-gallery'));
 // A site saved with an earlier viewer still publishes the current one.
 const files2=new Map([['a.html',Buffer.from(page('<main><img src="p.png" alt="P" data-picture-opens="on"></main>','<script src="public-gallery.js" defer></script>'))],['public-gallery.js',Buffer.from('earlier')]]);
 assert.deepEqual((await applyPictureViewer(files2)).sort(),['public-gallery.css','public-gallery.js']);
 assert.equal(files2.get('public-gallery.js').toString('utf8'),PUBLIC_GALLERY_SCRIPT);
});
