import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {labBookContent} from './lab-book-fixture.js';
import {bookWebsiteCandidate,websiteCandidate} from './fixtures/website-candidate.js';
import {memoryHost} from './remote-host-fixture.js';
import {sshFixture} from './ssh-fixture.js';
import {deployRemoteSite} from '../src/remote-site-publishing.js';
import {contentHash} from '../src/file-content.js';

// One page published on its own sends only its own files to a destination that holds the whole
// website, and removes nothing there (src/website-page-publication.js).
const edited=first=>{
 const files=new Map([['index.html',String(first.files.get('index.html')).replace('</h1>',' revised</h1>')]]);
 return websiteCandidate(files);
};

test('SFTP and FTP: a page publication replaces its own file and keeps every other published file',async()=>{
 const host=memoryHost(),owner=randomUUID(),first=bookWebsiteCandidate(labBookContent('A closer look')),config={directory:'/public_html'};
 const journal={};await deployRemoteSite(host.transport,config,first,owner,{journal});
 // publication.json is always sent anew: it lists the live files after the page publication.
 const others=[...first.files.keys()].filter(name=>name!=='index.html'&&name!=='publication.json');assert.ok(others.length>1);
 const page=edited(first),before=host.counts.upload,next={};
 await deployRemoteSite(host.transport,config,page,owner,{journal:next,previousFiles:journal.remote,keepOthers:true});
 assert.match(host.files.get('/public_html/index.html').toString(),/revised<\/h1>/);
 assert.ok(host.files.get('/public_html/publication.json').equals(Buffer.from(page.files.get('publication.json'))));
 for(const name of others)assert.ok(host.files.get('/public_html/'+name)?.equals(Buffer.from(first.files.get(name))),name);
 assert.ok(host.counts.upload-before<=page.files.size,'Files the page does not need were sent again');
 // The per-file record still names every published file, so the next full publication removes only its own.
 for(const name of others)assert.ok(Object.hasOwn(next.remote,name),name);
 // Without keepOthers the same candidate removes what it does not hold, as a full publication does.
 const full={};await deployRemoteSite(host.transport,config,page,owner,{journal:full,previousFiles:next.remote});
 assert.equal(host.files.has('/public_html/'+others[0]),false);
});

test('SSH: a page publication starts its release as a server-side copy of the live one and switches to it atomically',async t=>{
 const f=await sshFixture(t),book=labBookContent('A closer look'),first=bookWebsiteCandidate(book);
 await f.host.deploy(f.config,first,book.id,{journal:{},staging:f.staging});
 assert.ok((await f.current()).endsWith(first.id));
 const page=edited(first),merged=new Map(first.files);for(const [name,content] of page.files)merged.set(name,content);
 const checksums=()=>[...merged].map(([name,content])=>contentHash(content)+'  '+name).join('\n')+'\n';
 // Checked against a release that is no longer live, the page is refused before anything is staged,
 // and the claim is given back.
 await assert.rejects(f.host.deploy(f.config,page,book.id,{journal:{},staging:f.staging,base:{files:merged.size,checksums,release:'0'.repeat(64)}}),{code:'PAGE_PUBLISH_CHANGED'});
 const left=await readdir(path.join(f.directory,'site'));
 assert.ok(!left.includes('.publishing-lock')&&!left.some(name=>name.startsWith('.stage-')),left.join(', '));
 const uploads=f.calls.filter(call=>call.program==='sftp').length,journal={};
 const receipt=await f.host.deploy(f.config,page,book.id,{journal,staging:f.staging,base:{files:merged.size,checksums,release:first.id}});
 assert.equal(receipt.releaseId,page.id);assert.equal(journal.seeded,true);
 assert.ok((await f.current()).endsWith(page.id));
 const release=path.join(f.directory,'site','releases',page.id);
 assert.match(await readFile(path.join(release,'index.html'),'utf8'),/revised<\/h1>/);
 for(const name of first.files.keys())if(name!=='index.html'&&name!=='publication.json')assert.equal(await readFile(path.join(release,name),'utf8'),String(first.files.get(name)),name);
 assert.equal(await readFile(path.join(release,'publication.json'),'utf8'),String(page.files.get('publication.json')));
 // The earlier release is left as it was, for the next full publication to replace.
 assert.doesNotMatch(await readFile(path.join(f.directory,'site','releases',first.id,'index.html'),'utf8'),/revised/);
 assert.ok(f.calls.filter(call=>call.program==='sftp').length-uploads<=2,'The live release was uploaded again');
});
