import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {labBookContent} from './lab-book-fixture.js';
import {bookWebsiteCandidate} from './fixtures/website-candidate.js';
import {memoryHost} from './remote-host-fixture.js';
import {AppError} from '../src/errors.js';
import {deployRemoteSite} from '../src/remote-site-publishing.js';

const config={directory:'/public_html'};
// The host's session, with the upload of one chosen file refused a given number of times.
function refusing(host,code,times){
 const refused=[];let left=times;
 const transport={open:async()=>{const session=await host.transport.open();return {...session,async upload(items,options){
  for(const item of items)if(left>0&&!refused.length||left>0&&refused.at(-1)===item.target){left--;refused.push(item.target);throw new AppError(code);}
  return session.upload(items,options);
 }};}};
 return {transport,refused};
}

test('a website file that could not be read for a passing reason is sent again and the publication completes',async()=>{
 const host=memoryHost(),owner=randomUUID(),candidate=bookWebsiteCandidate(labBookContent('A closer look'));
 const {transport,refused}=refusing(host,'STORAGE_INTERRUPTED',1),journal={};
 const receipt=await deployRemoteSite(transport,config,candidate,owner,{journal});
 assert.equal(refused.length,1);assert.equal(receipt.releaseId,candidate.id);assert.equal(journal.released,true);
 for(const name of candidate.files.keys())assert.ok(host.files.get('/public_html/'+name)?.equals(Buffer.from(candidate.files.get(name))),name);
});

test('a refused upload names the website file it stopped at and how many files were already sent',async()=>{
 const host=memoryHost(),owner=randomUUID(),candidate=bookWebsiteCandidate(labBookContent('A closer look'));
 const {transport,refused}=refusing(host,'PUBLISH_FTP',Infinity),journal={};
 const error=await deployRemoteSite(transport,config,candidate,owner,{journal}).then(()=>null,reason=>reason);
 assert.equal(error?.code,'PUBLISH_FTP');assert.equal(refused.length,1,'a refusal that is not passing is not tried again');
 const stop=error.details.find(detail=>detail&&typeof detail.file==='string');
 assert.ok(stop,'the refusal carries the file it stopped at');
 assert.ok(candidate.files.has(stop.file),stop.file);assert.ok(refused[0].endsWith('/'+stop.file));
 assert.equal(stop.total,candidate.files.size);assert.equal(stop.uploaded,0);
 assert.equal(journal.released,undefined,'the live website is not changed');
});
