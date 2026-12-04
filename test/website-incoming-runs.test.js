import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {runFixture} from './run-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {testServer} from './device-fixture.js';
import {executeResearchRequest} from '../src/research-requests.js';
import {PublicationConversion,WEBSITE_COPY_VERSION} from '../src/publication-conversion.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

test('an experiment placed on a website lists its shared runs and lists a newly shared run by itself',async t=>{
 const {book,parent,runs}=runFixture(3,0);
 runs[0].share=true;runs[1].share=true;runs[2].share=false;
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-incoming-runs-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 let app=null;
 t.after(async()=>{await app?.close();await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const command=(name,data)=>executeResearchRequest(f.workspace,'/api/research/records/'+name,data,{publicationConversion:conversion});
 const share=async recordId=>{const identity={workspaceId:book.id,recordId},base=await command('values/read',{...identity,field:'share'});await command('values/save',{...identity,field:'share',expectedRevision:base.revision,value:{value:true}});};
 await share(parent.id);
 const notebook=book.notebooks.find(item=>item.id===parent.notebookId),sourceId=websiteSourceId({workspaceId:book.id,recordId:parent.id,projectId:notebook.projectId,notebookId:notebook.id});
 const created=await store.create({name:'Field notes'}),siteId=created.site.id,placed=await store.insertSource(siteId,{expectedRevision:created.site.revision,sourceId});

 // The copy lists the shared runs, which link to the experiment, and never the private one.
 const listed=html=>runs.filter(run=>html.includes(run.title)).map(run=>run.title);
 const first=await store.open(siteId);
 assert.match(first.html,/Runs and takes/);
 // The records that refer to it follow the record's own content.
 const after=html=>html.indexOf('Runs and takes')>html.indexOf('data-observanda-part="metadata"');
 assert.ok(after(first.html));
 assert.deepEqual(listed(first.html),[runs[0].title,runs[1].title]);

 // A copy made by an earlier version of website copies is offered for update like a changed record.
 // An earlier version wrote those records first.
 const current=await store.scope(()=>store.source(sourceId));assert.equal(current.provenance.copyVersion,WEBSITE_COPY_VERSION);
 const {copyVersion,...earlier}=current.provenance,written=await store.scope(()=>store.readText(current.html));
 const related=written.match(/<section[^>]*class="record-related"[\s\S]*?<\/section>/)[0],copyHTML=written.replace(related,'').replace(/(<article[^>]*>)/,'$1'+related);
 await store.putSource({sourceId,provenance:earlier,target:'website',visible:true,title:current.title,html:copyHTML},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance:earlier})});
 const olderSite=await store.siteVersion(siteId);assert.ok(!after((await store.open(siteId)).html));

 app=await testServer({root:f.workspace.root,port:0,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
 const session=await fetch(app.origin+'/api/session',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:app.launchToken})});
 const cookie=session.headers.get('x-observanda-session').split(';')[0],headers={Origin:app.origin,'X-Observanda-Session':cookie,'Content-Type':'application/json'};
 const context=(await (await fetch(app.origin+'/api/storage',{headers})).json()).contextId;
 const post=(route,data)=>fetch(app.origin+route,{method:'POST',headers:{...headers,'X-Observanda-Workspace':context},body:JSON.stringify(data)});
 const check=async revision=>{const response=await post('/api/website-record-updates/check',{siteId,expectedRevision:revision}),value=await response.json();assert.equal(response.status,200,JSON.stringify(value));return value;};

 const outdated=await check(olderSite);assert.deepEqual(outdated.items.map(item=>item.sourceId),[sourceId]);
 const renewal=await post('/api/website-record-updates/apply',{siteId,expectedRevision:olderSite,sourceIds:[sourceId]}),renewed=await renewal.json();
 assert.equal(renewal.status,200,JSON.stringify(renewed));assert.equal((await store.scope(()=>store.source(sourceId))).provenance.copyVersion,WEBSITE_COPY_VERSION);
 assert.ok(after((await store.open(siteId)).html));
 // Unchanged runs: nothing to update.
 assert.equal((await check(renewed.revision)).total,0);

 // Sharing another run changes what the copy lists, though the experiment itself was not saved:
 // the copy is taken again by itself, on the page that shows it.
 await share(runs[2].id);
 assert.deepEqual(listed((await store.open(siteId)).html),runs.map(run=>run.title));
 assert.equal((await check(await store.siteVersion(siteId))).total,0);
 // Editing a listed run takes the experiment's copy again too.
 const edit=async(recordId,title)=>{const identity={workspaceId:book.id,recordId},base=await command('values/read',{...identity,field:'title'});await command('values/save',{...identity,field:'title',expectedRevision:base.revision,value:{value:title}});};
 await edit(runs[0].id,'Run renamed after placing');
 assert.match((await store.open(siteId)).html,/Run renamed after placing/);
 assert.equal((await check(await store.siteVersion(siteId))).total,0);
});
