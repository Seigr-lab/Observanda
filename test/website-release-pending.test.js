import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {websitePublicationMetadata} from '../src/website-publication-metadata.js';
import {recordRelease} from '../src/website-release-ledger.js';
import {placedReleaseRecords,websiteReleasePending} from '../src/website-release-records.js';

// Lab book saves change a website's draft by themselves, so the editor tells the author when the
// saved draft has changes its last publication does not show, from the release ledger alone.
test('a website says whether its saved draft has changes not yet published, and which records changed',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-release-pending-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();assert.equal(path.dirname(root),path.resolve(os.tmpdir()));await rm(root,{recursive:true,maxRetries:8});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 workspace.catalogue=()=>assert.fail('The publication state opened a lab book');
 const copy=async(provenance,text)=>{
  const sourceId=websiteSourceId({...provenance,target:'website'}),token=await store.beginSourceUpdate({sourceId,target:'website'});
  return store.putSource({sourceId,provenance:{...provenance,recordRevision:randomBytes(32).toString('hex')},target:'website',visible:true,title:'Hive',html:'<p>'+text+'</p>'},{token});
 };
 const hive={workspaceId:randomUUID(),notebookId:randomUUID(),recordId:randomUUID()},meadow={...hive,recordId:randomUUID()};
 const a=await copy(hive,'First inspection.'),b=await copy(meadow,'Meadow survey.');
 let site=(await store.create({name:'Apiary'})).site;
 site=(await store.insertSource(site.id,{expectedRevision:site.revision,sourceId:a.id})).site;
 site=(await store.insertSource(site.id,{expectedRevision:site.revision,sourceId:b.id})).site;
 const metadata=websitePublicationMetadata(store.publicationWorkspace(site.id)),state=options=>websiteReleasePending(store,site.id,store.publicationWorkspace(site.id),options);
 assert.deepEqual(await state({records:true}),{published:false,withdrawn:false,pending:false,publishedAt:null,records:null});
 // Published as saved: nothing is waiting.
 const published=async(revision,edition='website')=>{
  const completedAt=new Date().toISOString(),records=edition==='website'?await placedReleaseRecords(store,site.id,revision):null;
  await recordRelease(metadata,{releaseId:randomBytes(32).toString('hex'),revision,version:null,edition,destination:{kind:'github',key:'owner/site'},completedAt},{records});
  return completedAt;
 };
 const at=await published(await store.siteVersion(site.id));
 assert.deepEqual(await state({records:true}),{published:true,withdrawn:false,pending:false,publishedAt:at,records:null});
 // A record saved again changes the draft by itself: one record differs from the published edition.
 await copy(hive,'Second inspection.');
 assert.match((await store.open(site.id)).html,/Second inspection/);
 assert.deepEqual(await state({records:true}),{published:true,withdrawn:false,pending:true,publishedAt:at,records:1});
 // Without the record count, only the ledger and the site head are read.
 const reads=store.source;store.source=()=>assert.fail('Listing websites read their placed records');
 assert.equal((await state()).pending,true);assert.equal((await state()).records,null);store.source=reads;
 // A withdrawn website has nothing waiting to be published.
 const withdrawnAt=await published(await store.siteVersion(site.id),'withdrawal');
 assert.deepEqual(await state({records:true}),{published:false,withdrawn:true,pending:false,publishedAt:withdrawnAt,records:null});
 await assert.rejects(websiteReleasePending(store,randomUUID(),store.publicationWorkspace(site.id)),{code:'NOT_FOUND'});
});
