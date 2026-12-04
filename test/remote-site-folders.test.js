import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {memoryHost} from './remote-host-fixture.js';
import {websiteCandidate} from './fixtures/website-candidate.js';
import {deployRemoteSite} from '../src/remote-site-publishing.js';

// A publication that removes files also removes the folders they leave empty,
// and never a folder that still holds something, such as a file the author placed by hand.
const config={directory:'/public_html'};
const edition=files=>websiteCandidate(new Map(Object.entries(files).map(([name,text])=>[name,Buffer.from(text)])));

test('folders emptied by a publication are removed and folders still holding files stay',async()=>{
 const host=memoryHost(),owner=randomUUID();
 const first=edition({'index.html':'<p>One</p>','style.css':'body{}','styles/page.css':'p{}','notes/deep/old.html':'old','pictures/a.png':'png'});
 const journal={};await deployRemoteSite(host.transport,config,first,owner,{journal});
 host.files.set('/public_html/pictures/mine.txt',Buffer.from('placed by hand'));
 const second=edition({'index.html':'<p>Two</p>','styles/style.css':'body{}'});
 await deployRemoteSite(host.transport,config,second,owner,{journal:{},previousFiles:journal.remote});
 for(const gone of ['notes','notes/deep'])assert.equal(host.directories.has('/public_html/'+gone),false,gone);
 assert.ok(host.directories.has('/public_html/styles'),'a folder the new edition uses stays');
 assert.ok(host.directories.has('/public_html/pictures'));assert.equal(host.files.get('/public_html/pictures/mine.txt').toString(),'placed by hand');
 assert.equal(host.files.has('/public_html/pictures/a.png'),false);assert.equal(host.files.has('/public_html/style.css'),false);
});
