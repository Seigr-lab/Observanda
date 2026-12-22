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

// A website with hundreds of lab book records saved after a one-line change: the save and the
// publication state after it must not read every record copy again, while a copy being updated
// or placed at another version is still refused as before.
test('saving a small website change does not read every record copy the website places',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-save-copies-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();assert.equal(path.dirname(root),path.resolve(os.tmpdir()));await rm(root,{recursive:true,maxRetries:8});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)}));
 const owner={workspaceId:randomUUID(),notebookId:randomUUID()};
 const copy=async(recordId,text)=>{
  const provenance={...owner,recordId},sourceId=websiteSourceId({...provenance,target:'website'}),token=await store.beginSourceUpdate({sourceId,target:'website'});
  return store.putSource({sourceId,provenance:{...provenance,recordRevision:randomBytes(32).toString('hex')},target:'website',visible:true,title:'Hive',html:'<p>'+text+'</p>'},{token});
 };
 const records=Array.from({length:12},()=>randomUUID()),copies=[];for(const [index,id] of records.entries())copies.push(await copy(id,'Inspection '+index+'.'));
 let site=(await store.create({name:'Apiary'})).site;
 site=(await store.insertSources(site.id,{expectedRevision:site.revision,sources:copies.map(item=>({sourceId:item.id,sourceRevision:item.revision}))})).site;
 const opened=await store.open(site.id,site.pages[0].path);
 const heads=[],control=store.control.bind(store);
 store.control=(file,options)=>{if(/\/sources\/[0-9a-f]+\/(head|pending)\.json$/.test(file))heads.push(file);return control(file,options);};
 const save=(value,css)=>store.save(value.site.id,{expectedRevision:value.site.revision,path:value.path,html:value.html,css});
 const saved=await save(opened,opened.css+'\n.lead{align-self:center}');
 assert.deepEqual(heads,[],'A save read the copies the website already places');
 // A copy being updated does not hold the author back: the page saves with the copy it holds, and
 // the website is published only once the new copy is written.
 const token=await store.beginSourceUpdate({sourceId:copies[0].id,target:'website'});
 const during=await save({...opened,...saved,site:saved.site},opened.css+'\n.lead{align-self:end}');assert.match(during.css,/align-self:end/);
 await assert.rejects(store.export(site.id),{code:'WEBSITE_SOURCES_UPDATING'});
 store.control=control;
 await store.putSource({sourceId:copies[0].id,provenance:{...owner,recordId:records[0],recordRevision:randomBytes(32).toString('hex')},target:'website',visible:true,title:'Hive',html:'<p>Inspection 0, revised.</p>'},{token});
 // A copy a change places at a version it does not have is refused, and a copy the saved website
 // does not place yet is read to check it.
 const current=await store.scope(()=>store.raw(site.id)),stale={...current,sources:current.sources.map((row,index)=>index?row:{...row,revision:copies[0].revision})};
 await assert.rejects(store.scope(()=>store.assertSources(stale,{base:current}),{write:true}),{code:'CONFLICT'});
 heads.length=0;store.control=(file,options)=>{if(/\/sources\/[0-9a-f]+\/(head|pending)\.json$/.test(file))heads.push(file);return control(file,options);};
 await store.scope(()=>store.assertSources(current,{base:{...current,sources:current.sources.slice(1)}}),{write:true});
 assert.deepEqual(heads.map(file=>file.split('/').at(-2)),[current.sources[0].id,current.sources[0].id]);
 heads.length=0;await store.scope(()=>store.assertSources(current,{base:null}),{write:true});
 assert.equal(heads.length,current.sources.length*2);
 // The publication state reads each copy once while the application runs, then only the new versions.
 store.control=control;
 const metadata=websitePublicationMetadata(store.publicationWorkspace(site.id)),first=await store.siteVersion(site.id);
 await recordRelease(metadata,{releaseId:randomBytes(32).toString('hex'),revision:first,version:null,edition:'website',destination:{kind:'github',key:'owner/site'},completedAt:new Date().toISOString()},{records:await placedReleaseRecords(store,site.id,first)});
 await copy(records[1],'Inspection 1, revised.');
 const state=()=>websiteReleasePending(store,site.id,store.publicationWorkspace(site.id),{records:true});
 assert.equal((await state()).records,1);
 heads.length=0;store.control=(file,options)=>{if(/\/sources\/[0-9a-f]+\/head\.json$/.test(file))heads.push(file);return control(file,options);};
 assert.equal((await state()).records,1);assert.deepEqual(heads,[],'The publication state read the same copies again');
 store.control=control;await copy(records[2],'Inspection 2, revised.');
 store.control=(file,options)=>{if(/\/sources\/[0-9a-f]+\/head\.json$/.test(file))heads.push(file);return control(file,options);};
 assert.equal((await state()).records,2);assert.equal(heads.length,1);
});
