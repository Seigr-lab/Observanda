import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {runFixture} from './run-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {PublicationConversion} from '../src/publication-conversion.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

// The app answers a record save once the record is stored and makes its website and PDF copies
// afterwards. That later work is handed to whoever shows the save's activity, and only when it
// has ended is no copy left waiting.
test('a saved shared record hands its copy work to the save, which ends with no copy waiting',async t=>{
 const {book,parent}=runFixture(1,0);Object.assign(parent,{status:'completed',share:true});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-copies-after-answer-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 t.after(async()=>{await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const identity={workspaceId:book.id,recordId:parent.id};
 const base=await executeResearchRequest(f.workspace,'/api/research/records/values/read',{...identity,field:'title'},{publicationConversion:conversion});
 let later=null;
 await executeResearchRequest(f.workspace,'/api/research/records/values/save',{...identity,field:'title',expectedRevision:base.revision,value:{value:'A clearer title'}},
  {publicationConversion:conversion,publicationBackground:true,continueAfterAnswer:work=>{later=work;}});
 assert.ok(later instanceof Promise,'the save hands over the copy work it continues');
 await later;
 assert.equal((await store.scope(()=>store.pendingSources())).size,0);
});
