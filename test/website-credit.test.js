import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {applyCredit,creditLine,pageCreditLine} from '../src/website-credit.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {Workspace} from '../src/storage.js';
import {contentBuffer} from '../src/file-content.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

const page=(lang,body)=>'<!doctype html><html lang="'+lang+'"><head><title>P</title></head><body><main><p>Text <a href="https://github.com/Seigr-lab/Observanda">source</a></p></main>'+body+'</body></html>';
const credit='<p class="observanda-credit" style="margin: 0"><a href="https://github.com/Seigr-lab/Observanda" target="_blank" rel="noopener noreferrer">Powered by Observanda</a></p>';

test('every published page ends its footer with Powered by Observanda, in the page language',()=>{
 assert.equal(creditLine('en'),credit);
 // The line closes the page's own footer, even when the page text links to Observanda.
 assert.equal(applyCredit(page('en','<footer><span>© 2026 Lab</span></footer>')),page('en','<footer><span>© 2026 Lab</span>'+credit+'</footer>'));
 // The site footer region is preferred over another footer.
 assert.equal(applyCredit(page('en','<footer>Own</footer><footer data-website-region="footer"><section>Site</section></footer>')),page('en','<footer>Own</footer><footer data-website-region="footer"><section>Site</section>'+credit+'</footer>'));
 // The cookie notice's footer line stays the footer's last row, below the credit.
 const cookieLine='<p class="cookie-footer-line"><span class="cookie-footer-summary">Cookies</span></p>';
 assert.equal(applyCredit(page('en','<footer><span>© 2026 Lab</span>'+cookieLine+'</footer>')),page('en','<footer><span>© 2026 Lab</span>'+credit+cookieLine+'</footer>'));
 // A page without a footer gets one holding only the line, in its language.
 assert.match(applyCredit(page('es','')),/<\/main><footer class="observanda-credit"><p class="observanda-credit" style="margin: 0"><a [^>]+>Funciona con Observanda<\/a><\/p><\/footer><\/body>/);
 // A footer that already links to Observanda keeps its own wording.
 const own=page('en','<footer><a href="https://github.com/Seigr-lab/Observanda" target="_blank">Powered by Observanda</a></footer>');
 assert.equal(applyCredit(own),own);
 // The editor is given the line in the language the saved page declares, to show it where publishing puts it.
 assert.match(pageCreditLine(page('es','')),/>Funciona con Observanda<\/a><\/p>$/);
 assert.equal(pageCreditLine('<p>No document</p>'),credit);
});

test('a published website carries the line on its pages',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-credit-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),created=await store.create({id:randomUUID(),name:'Field notes'});
 const exported=await store.export(created.site.id,{expectedRevision:created.site.revision});
 const home=(await contentBuffer(exported.files.get('index.html'))).toString('utf8');
 assert.ok(home.includes(credit),home);assert.equal(home.split('Powered by Observanda').length,2);
 // The saved page itself does not carry it; previewing the published page shows it too.
 assert.ok(!(await store.open(created.site.id)).html.includes('Powered by Observanda'));
 const served=await store.file(created.site.id,'index.html',{revision:created.site.revision});
 assert.ok((await contentBuffer(served.content)).toString('utf8').includes(credit));
});
