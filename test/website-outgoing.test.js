import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {embedFromAddress,embedProvider,formTarget,pagePolicy,strictPagePolicy} from '../src/web/website-outgoing.js';
import {validateWebsiteHTML} from '../src/website-file-policy.js';
import {PUBLIC_EMBED_SCRIPT} from '../src/publication-embed.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {contentBuffer} from '../src/file-content.js';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {hasPrivateText} from '../src/privacy-text.js';

test('addresses copied from a provider become its privacy-friendly player or map, and nothing else does',()=>{
 for(const address of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=43s','https://youtu.be/dQw4w9WgXcQ?t=43','https://www.youtube.com/shorts/dQw4w9WgXcQ?start=43'])
  assert.equal(embedFromAddress(address)?.source??null,address.includes('shorts')?'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=43':'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=43');
 assert.deepEqual(embedFromAddress('https://vimeo.com/76979871'),{provider:'vimeo',source:'https://player.vimeo.com/video/76979871?dnt=1',page:'https://vimeo.com/76979871'});
 const map=embedFromAddress('https://www.openstreetmap.org/?mlat=59.9139&mlon=10.7522#map=15/59.9139/10.7522');
 assert.equal(map.provider,'openstreetmap');assert.equal(embedProvider(map.source),'openstreetmap');assert.match(map.source,/&marker=59\.9139%2C10\.7522$/);
 // Bandcamp's player address or embed code becomes its compact player for that album or track,
 // keeping the album, the track and the link colour, with every other option fixed.
 const compact='https://bandcamp.com/EmbeddedPlayer/album=1878862785/track=2084675705/size=large/bgcol=ffffff/linkcol=b5452e/artwork=none/tracklist=false/transparent=true/';
 assert.deepEqual(embedFromAddress('https://bandcamp.com/EmbeddedPlayer/album=1878862785/size=large/bgcol=ffffff/linkcol=B5452E/tracklist=true/track=2084675705/transparent=true/'),{provider:'bandcamp',source:compact,page:'https://bandcamp.com/EmbeddedPlayer/album=1878862785/track=2084675705/size=large/tracklist=true/'});
 assert.equal(embedFromAddress('<iframe style="border: 0; width: 100%; height: 120px;" src="https://bandcamp.com/EmbeddedPlayer/album=1878862785/size=large/bgcol=ffffff/linkcol=0687f5/tracklist=false/artwork=small/transparent=true/" seamless></iframe>')?.source,'https://bandcamp.com/EmbeddedPlayer/album=1878862785/size=large/bgcol=ffffff/linkcol=0687f5/artwork=none/tracklist=false/transparent=true/');
 assert.equal(embedFromAddress('https://bandcamp.com/EmbeddedPlayer/track=2084675705/')?.source,'https://bandcamp.com/EmbeddedPlayer/track=2084675705/size=large/bgcol=ffffff/linkcol=0687f5/artwork=none/tracklist=false/transparent=true/');
 assert.equal(embedProvider(compact),'bandcamp');
 for(const address of ['https://bandcamp.com/EmbeddedPlayer/size=large/','https://bandcamp.com/EmbeddedPlayer/album=abc/','https://bandcamp.com/EmbeddedPlayer/album=1/album=2/','http://bandcamp.com/EmbeddedPlayer/album=1/','https://evil.example/bandcamp.com/EmbeddedPlayer/album=1/','https://antsyrecords.bandcamp.com/album/the-cadence-strip'])assert.equal(embedFromAddress(address),null,address);
 assert.equal(embedProvider(compact.replace('tracklist=false','tracklist=false/autoplay=true')),null,'only the fixed player options');
 for(const address of ['https://example.org/video','javascript:alert(1)','https://www.youtube.com/watch?v=short','ftp://vimeo.com/1','not an address'])assert.equal(embedFromAddress(address),null,address);
 assert.equal(embedProvider('https://www.youtube.com/embed/dQw4w9WgXcQ'),null,'only the privacy-enhanced player');
 assert.equal(formTarget('https://forms.example.org/answers'),'https://forms.example.org');
 for(const action of ['http://forms.example.org/a','https://user:pw@forms.example.org/','https://localhost/a','https://127.0.0.1/a','/api/save','https://intranet/a'])assert.equal(formTarget(action),null,action);
});

test('pages accept forms to https addresses and listed embeds, and a policy that opens exactly those',()=>{
 const page=(body,head='')=>'<!doctype html><html lang="en"><head><title>T</title>'+head+'</head><body><main>'+body+'</main></body></html>';
 const form='<form class="site-form" action="https://forms.example.org/answers" method="post"><label>Name <input name="name"></label><button>Send</button></form>';
 const embed='<figure class="site-embed" data-embed="vimeo" data-embed-src="https://player.vimeo.com/video/76979871?dnt=1"><a class="site-embed-link" href="https://vimeo.com/76979871">Watch on Vimeo</a></figure>';
 assert.doesNotThrow(()=>validateWebsiteHTML(page(form+embed)));
 // A form that only closes the dialog window it is in sends nothing; with an address it is refused.
 assert.doesNotThrow(()=>validateWebsiteHTML(page('<dialog id="notes"><form method="dialog"><button>Close</button></form></dialog>')));
 for(const bad of [form.replace('https://forms','http://forms'),form.replace('method="post"','method="dialog"'),'<div action="https://forms.example.org/">x</div>',embed.replace('player.vimeo.com/video/76979871?dnt=1','evil.example.org/x'),'<button formaction="https://x.example.org/">x</button>'])
  assert.throws(()=>validateWebsiteHTML(page(bad)),{code:'INVALID'},bad);
 const meta=content=>'<meta http-equiv="Content-Security-Policy" content="'+content+'">';
 assert.throws(()=>validateWebsiteHTML(page(form+embed,meta(strictPagePolicy))),{code:'INVALID'},'the strict policy would stop the form and the embed');
 const opened=pagePolicy(['https://forms.example.org'],['https://player.vimeo.com']);
 assert.equal(opened,strictPagePolicy.replace("form-action 'none'",'form-action https://forms.example.org')+'; frame-src https://player.vimeo.com');
 assert.doesNotThrow(()=>validateWebsiteHTML(page(form+embed,meta(opened))));
 assert.throws(()=>validateWebsiteHTML(page(form,meta(opened))),{code:'INVALID'},'a policy opening more than the page uses is refused');
 assert.doesNotThrow(()=>validateWebsiteHTML(page('<p>x</p>',meta(strictPagePolicy))));
});

test('a page with an embed is saved with the script that loads it when asked, and only its exact text',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-outgoing-'));
 const {workspace,vault}=await encryptedFixture(directory,createNotebook('Embeds'));
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});});
 const store=new WebsiteFileStore(workspace),id=randomUUID();
 await store.importFiles(id,{name:'Embeds',files:new Map([['index.html','<!doctype html><html lang="en"><head><title>T</title></head><body><main><p>Hi</p></main></body></html>'],['style.css','']])});
 const opened=await store.open(id);
 const html=opened.html.replace('</head>','<script src="public-embed.js" defer></script></head>').replace('<p>Hi</p>','<figure class="site-embed" data-embed="vimeo" data-embed-src="https://player.vimeo.com/video/76979871?dnt=1"><a class="site-embed-link" href="https://vimeo.com/76979871">Watch on Vimeo</a></figure>');
 await store.save(id,{path:'index.html',expectedRevision:opened.site.revision,html,css:''});
 const exported=await store.export(id);
 assert.equal((await contentBuffer(exported.files.get('public-embed.js'))).toString('utf8'),PUBLIC_EMBED_SCRIPT);
 // The script's own text passes the check every published text file passes.
 assert.equal(hasPrivateText(PUBLIC_EMBED_SCRIPT),false);
 await assert.rejects(store.importFiles(randomUUID(),{name:'Bad',files:new Map([['index.html','<!doctype html><html><head><title>B</title><script src="public-embed.js"></script></head><body></body></html>'],['public-embed.js','fetch("https://evil.example.org")']])}),{code:'UNSAFE'});
});
