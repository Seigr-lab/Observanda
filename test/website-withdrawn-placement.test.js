import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {changeWebsitePlacement} from '../src/website-file-placements.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

// A record whose website copy is withdrawn (made private, or its lab book moved to another
// project, which gives its records new copies) keeps an empty place on every page. The site
// must stay editable, and the author must be able to remove that place.
test('a withdrawn record copy keeps the site editable and its empty places can be removed',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-withdrawn-placement-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});workspace.catalogue=()=>assert.fail('unexpected research database read');
 const store=new WebsiteFileStore(workspace);
 const provenance={workspaceId:workspace.vault.id,projectId:randomUUID(),notebookId:randomUUID(),recordId:randomUUID()},sourceId=websiteSourceId(provenance);
 const put=async visible=>store.putSource({sourceId,title:'Field visit',provenance,visible,html:visible?'<h2 data-observanda-part="title">Field visit</h2><p data-observanda-part="body">Approved writing</p>':''},{token:await store.beginSourceUpdate({sourceId,target:'website'})});
 const shared=await put(true);
 let site=await store.create({name:'Field notes'});const id=site.site.id;
 site=await store.createPage(id,{expectedRevision:site.site.revision,path:'visits.html',title:'Visits',inclusion:'included'});
 for(const page of ['index.html','visits.html'])site=await store.insertSource(id,{path:page,expectedRevision:site.site.revision,sourceId,sourceRevision:shared.revision,position:'end'});
 assert.match((await store.open(id,{path:'visits.html'})).html,/Approved writing/);
 // The copy is withdrawn: its places stay, empty, and publish nothing.
 await put(false);
 const marker=new RegExp('data-observanda-source="'+sourceId+'"');
 assert.match((await store.open(id,{path:'index.html'})).html,marker);assert.doesNotMatch((await store.open(id,{path:'visits.html'})).html,/Approved writing/);
 // Removing the first place recomputes the site's files while the other page still holds one.
 // The place keeps the revision it was placed at, which the author's removal names.
 const placed=async page=>new RegExp('data-observanda-source="'+sourceId+'"[^>]*data-observanda-source-revision="([a-f0-9]{64})"').exec((await store.open(id,{path:page})).html)[1];
 const remove=async(page,revision)=>changeWebsitePlacement(store,id,'remove',{path:page,ordinal:0,sourceId,sourceRevision:await placed(page),expectedRevision:revision});
 let revision=(await store.open(id)).site.revision;
 const first=await remove('index.html',revision);assert.doesNotMatch(first.html,marker);
 assert.match((await store.open(id,{path:'visits.html'})).html,marker);
 // A withdrawn copy cannot be moved: only removed.
 await assert.rejects(changeWebsitePlacement(store,id,'move',{path:'visits.html',ordinal:0,sourceId,sourceRevision:await placed('visits.html'),expectedRevision:first.site.revision,position:'start'}),{code:'NOT_FOUND'});
 const second=await remove('visits.html',first.site.revision);assert.doesNotMatch(second.html,marker);
 assert.equal((await store.open(id,{path:'visits.html'})).html.includes(sourceId),false);
 // The site still saves its pages normally afterwards.
 const home=await store.open(id);
 const saved=await store.save(id,{expectedRevision:second.site.revision,path:'index.html',html:home.html.replace('</main>','<p>After the withdrawal</p></main>'),css:home.css});
 assert.match(saved.html,/After the withdrawal/);
});
