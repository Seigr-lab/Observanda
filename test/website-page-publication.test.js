import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {websiteFilesHttp} from '../src/website-files-http.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {websitePublicationMetadata} from '../src/website-publication-metadata.js';
import {readReleaseLedger,latestWebsiteRelease} from '../src/website-release-ledger.js';
import {classifyPagePublication,mergedPageManifest,pageLocalName,pageReferences} from '../src/website-page-publication.js';

const repoRoot=path.resolve(import.meta.dirname,'..');
const row=content=>{const bytes=Buffer.from(content);return {bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};};
const site=entries=>new Map(Object.entries(entries).map(([name,content])=>[name,Buffer.from(content)]));
const liveOf=(files,names=[...files.keys()])=>new Map(names.map(name=>[name,row(files.get(name))]));
const page=(body,head='<link rel="stylesheet" href="styles/site.css?v=abc123">')=>'<!doctype html><html><head><title>T</title>'+head+'</head><body>'+body+'</body></html>';

test('a page reference names the website file, without its fingerprint, fragment or folder address',()=>{
 assert.equal(pageLocalName('styles/site.css?v=0123456789ab','index.html'),'styles/site.css');
 assert.equal(pageLocalName('../pictures/a-b.png#top','notes/one.html'),'pictures/a-b.png');
 // Website file names hold no spaces or escapes, so an escaped reference is not a website file.
 assert.equal(pageLocalName('pictures/a%20b.png','index.html'),null);
 assert.equal(pageLocalName('notes/','index.html'),'notes/index.html');
 const {files,links}=pageReferences(page('<a href="about.html#team">About</a><img src="pictures/a.png" srcset="pictures/a-2x.png 2x"><div style="background:url(pictures/bg.png)"></div><a href="https://example.org/">Out</a>'),'index.html');
 assert.deepEqual([...files].sort(),['pictures/a-2x.png','pictures/a.png','pictures/bg.png','styles/site.css']);
 assert.deepEqual([...links],['about.html']);
});

test('a page sends its new files, asks for changed shared ones, and names pages that are not live',async()=>{
 const before=site({
  'index.html':page('<h1>Home</h1><img src="pictures/logo.png"><a href="about.html">About</a>'),
  'about.html':page('<h1>About</h1><img src="pictures/logo.png">'),
  'styles/site.css':'body{background:url(../pictures/paper.png)}','pictures/logo.png':'logo','pictures/paper.png':'paper',
  'publication.json':'{}','sitemap.xml':'<urlset/>'
 });
 const live=liveOf(before);
 const pages=[{path:'index.html',title:'Home'},{path:'about.html',title:'About'},{path:'notes.html',title:'Notes'},{path:'draft.html',title:'Draft'}];
 // Nothing changed: the page is current.
 assert.equal((await classifyPagePublication({path:'index.html',files:before,live,pages})).state,'current');
 // A changed page with a new picture and a changed picture other live pages use, a changed style sheet
 // and its own changed picture; generated site-wide files are never part of a page.
 const after=new Map(before);
 after.set('index.html',Buffer.from(page('<h1>Home again</h1><img src="pictures/logo.png"><img src="pictures/new.png"><a href="about.html">About</a><a href="sitemap.xml">Map</a>')));
 after.set('pictures/new.png',Buffer.from('new'));after.set('pictures/logo.png',Buffer.from('logo 2'));
 after.set('styles/site.css',Buffer.from('body{background:url(../pictures/paper.png);color:navy}'));after.set('pictures/paper.png',Buffer.from('paper 2'));
 after.set('sitemap.xml',Buffer.from('<urlset>changed</urlset>'));
 const plan=await classifyPagePublication({path:'index.html',files:after,live,pages});
 assert.equal(plan.state,'ready');assert.equal(plan.page.changed,true);assert.equal(plan.title,'Home');
 assert.deepEqual(plan.send.map(file=>file.path),['pictures/new.png']);
 assert.deepEqual(plan.shared.map(file=>[file.path,file.kind,file.otherPages,file.everyPage]),[['pictures/logo.png','picture',1,true],['pictures/paper.png','picture',1,true],['styles/site.css','stylesheet',1,true]]);
 assert.ok(![...plan.send,...plan.shared,...plan.unchanged].some(file=>file.path==='sitemap.xml'||file.path==='publication.json'));
 // A link to a private or draft page left out of the export, and to no page at all, each stop the publication.
 const linked=new Map(after);linked.set('notes.html',Buffer.from(page('<h1>Notes</h1>')));
 linked.set('index.html',Buffer.from(page('<a href="notes.html">N</a><a href="draft.html">D</a><a href="gone.html">G</a><a href="about.html">A</a>')));
 const blocked=await classifyPagePublication({path:'index.html',files:linked,live,pages});
 assert.equal(blocked.state,'blocked');
 assert.deepEqual(blocked.blockers.map(item=>[item.path,item.reason]),[['draft.html','private'],['gone.html','missing']]);
 // Published pages it links to that are not live yet (its language versions, linking back and to each
 // other) go with it, with the files they need; a page linked from those goes too, and a draft
 // linked from one of them stops the publication, named with the page that holds the link.
 const versions=new Map(after);
 const list='<a href="index.html">EN</a><a href="ca/index.html">CA</a><a href="es/index.html">ES</a>';
 versions.set('index.html',Buffer.from(page('<h1>Home</h1>'+list+'<a href="about.html">A</a>')));
 versions.set('ca/index.html',Buffer.from(page('<h1>Inici</h1><img src="../pictures/ca.png">'+list.replaceAll('href="','href="../'),'<link rel="stylesheet" href="../styles/site.css?v=abc123">')));
 versions.set('es/index.html',Buffer.from(page('<h1>Inicio</h1><a href="../es/notas.html">Notas</a>'+list.replaceAll('href="','href="../'),'<link rel="stylesheet" href="../styles/site.css?v=abc123">')));
 versions.set('es/notas.html',Buffer.from(page('<h1>Notas</h1>')));versions.set('pictures/ca.png',Buffer.from('ca'));
 const languages=[...pages,{path:'ca/index.html',title:'Inici'},{path:'es/index.html',title:'Inicio'},{path:'es/notas.html',title:'Notas'}];
 const together=await classifyPagePublication({path:'index.html',files:versions,live,pages:languages});
 assert.equal(together.state,'ready');assert.deepEqual(together.blockers,[]);
 assert.deepEqual(together.linked.map(file=>[file.path,file.title,file.kind]),[['ca/index.html','Inici','page'],['es/index.html','Inicio','page'],['es/notas.html','Notas','page']]);
 assert.ok(together.send.some(file=>file.path==='pictures/ca.png'),'A file a linked page needs was left behind');
 // Pages going together are not counted as other live pages that use a shared file.
 assert.equal(together.livePages,1);
 versions.set('es/notas.html',Buffer.from(page('<h1>Notas</h1><a href="../draft.html">D</a>')));
 const held=await classifyPagePublication({path:'index.html',files:versions,live,pages:languages});
 assert.equal(held.state,'blocked');assert.deepEqual(held.blockers,[{path:'draft.html',title:'Draft',reason:'private',from:{path:'es/notas.html',title:'Notas'}}]);
 // A draft or private page is not exported, so there is nothing to send.
 assert.deepEqual(await classifyPagePublication({path:'draft.html',files:after,live,pages}),{state:'private',path:'draft.html',title:'Draft'});
 await assert.rejects(classifyPagePublication({path:'unknown.html',files:after,live,pages}),{code:'NOT_FOUND'});
});

test('the live file list after a page publication keeps every live file',()=>{
 const live=new Map([['index.html',row('a')],['about.html',row('b')],['old/kept.png',row('c')],['publication.json',row('{}')]]);
 const merged=mergedPageManifest(live,[{path:'index.html',...row('a2')},{path:'pictures/new.png',...row('n')}]);
 assert.deepEqual(merged.map(file=>file.path),['index.html','about.html','old/kept.png','pictures/new.png']);
 assert.deepEqual(merged[0],{path:'index.html',...row('a2')});assert.deepEqual(merged[1],{path:'about.html',...row('b')});
 assert.equal(mergedPageManifest(live,[]).length,3);
});

test('a saved page goes to the published folder on its own, other files stay, and the ledger records a page update',async()=>{
 // Work folders stay inside the git-ignored test/run/ of the checkout.
 await mkdir(path.join(repoRoot,'test','run','work'),{recursive:true});
 const area=await mkdtemp(path.join(repoRoot,'test','run','work','page-publish-')),root=path.join(area,'workspace'),folder=path.join(area,'published');
 try{
  await mkdir(path.join(root,'.observanda'),{recursive:true});await mkdir(folder);
  const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
  const store=new WebsiteFileStore(workspace),created=await store.create({name:'Laboratory'}),siteId=created.site.id;
  const call=async(operation,data)=>{let result;await websiteFilesHttp({method:'POST'},new EventEmitter(),{url:new URL('/api/website-files/'+operation,'http://localhost'),workspace,contextId:'test',body:async()=>data,check:async()=>{},json:value=>{result=value;}});return result;};
  // Nothing can go before the whole website was published once.
  await assert.rejects(call('page/plan',{siteId,expectedRevision:created.site.revision,path:'index.html'}),{code:'PAGE_PUBLISH_DESTINATION'});
  const command={siteId,expectedRevision:created.site.revision,directory:folder};
  const review=await call('folder/plan',command);await call('folder/apply',{...command,id:review.id,reviewed:true});
  await writeFile(path.join(folder,'unrelated.txt'),'preserve');
  const before=await readFile(path.join(folder,'publication.json'),'utf8'),styleBefore=await readFile(path.join(folder,'styles','style.css'),'utf8');
  // An edit to the page only goes at once, with no question.
  const saved=await store.open(siteId);
  const edited=await call('save',{siteId,path:'index.html',html:saved.html.replace('Laboratory</h1>','Edited alone</h1>'),css:saved.css,expectedRevision:created.site.revision});
  const sent=await call('page/publish',{siteId,expectedRevision:edited.site.revision,path:'index.html'});
  assert.equal(sent.sent,true);assert.deepEqual(sent.files.map(file=>file.path),['index.html']);assert.deepEqual(sent.waiting,[]);
  assert.match(await readFile(path.join(folder,'index.html'),'utf8'),/Edited alone/);
  assert.equal(await readFile(path.join(folder,'unrelated.txt'),'utf8'),'preserve');
  const manifest=JSON.parse(await readFile(path.join(folder,'publication.json'),'utf8'));
  assert.deepEqual(manifest.files.map(file=>file.path).sort(),JSON.parse(before).files.map(file=>file.path).sort(),'The page publication dropped a live file');
  const metadata=websitePublicationMetadata(await store.publicationWorkspace(siteId)),ledger=await readReleaseLedger(metadata);
  assert.equal(ledger[0].scope,'page');assert.equal(ledger[0].page,'index.html');assert.equal(ledger[0].edition,'website');
  assert.equal(latestWebsiteRelease(ledger).scope,undefined,'A page update counted as a release of the whole website');
  // Publishing it again finds nothing to send.
  assert.equal((await call('page/publish',{siteId,expectedRevision:edited.site.revision,path:'index.html'})).plan.state,'current');
  // A changed style sheet is shared: it is named and sent only when chosen.
  const styled=await call('save',{siteId,path:'index.html',html:saved.html.replace('Laboratory</h1>','Edited alone</h1>'),css:saved.css+'\nmain{color:navy}',expectedRevision:edited.site.revision});
  const asked=await call('page/publish',{siteId,expectedRevision:styled.site.revision,path:'index.html'});
  assert.equal(asked.sent,false);assert.deepEqual(asked.plan.shared.map(file=>[file.path,file.kind]),[['styles/style.css','stylesheet']]);
  await assert.rejects(call('page/publish',{siteId,expectedRevision:styled.site.revision,path:'index.html',planId:'0'.repeat(64),includeShared:false}),{code:'PAGE_PUBLISH_CHANGED'});
  const pageOnly=await call('page/publish',{siteId,expectedRevision:styled.site.revision,path:'index.html',planId:asked.plan.id,includeShared:false});
  assert.equal(pageOnly.sent,true);assert.equal(pageOnly.waiting.length,1);
  assert.equal(await readFile(path.join(folder,'styles','style.css'),'utf8'),styleBefore);
  // A published page it links to that is not live yet is named first, then goes with it.
  const notes=await store.createPage(siteId,{expectedRevision:styled.site.revision,path:'notes.html',title:'Notes',inclusion:'included'});
  const opened=await store.open(siteId);
  const linked=await call('save',{siteId,path:'index.html',html:opened.html.replace('</main>','<p><a href="notes.html">Notes</a></p></main>'),css:opened.css,expectedRevision:notes.site.revision});
  const named=await call('page/publish',{siteId,expectedRevision:linked.site.revision,path:'index.html'});
  assert.equal(named.sent,false);assert.equal(named.plan.state,'ready');assert.deepEqual(named.plan.linked.map(item=>[item.path,item.title]),[['notes.html','Notes']]);
  assert.doesNotMatch(await readFile(path.join(folder,'index.html'),'utf8'),/notes\.html/);
  const both=await call('page/publish',{siteId,expectedRevision:linked.site.revision,path:'index.html',planId:named.plan.id,includeShared:false});
  assert.equal(both.sent,true);assert.deepEqual(both.files.map(file=>file.path).slice(0,2),['index.html','notes.html']);
  assert.match(await readFile(path.join(folder,'index.html'),'utf8'),/notes\.html/);await readFile(path.join(folder,'notes.html'));
  const listed=JSON.parse(await readFile(path.join(folder,'publication.json'),'utf8')).files.map(file=>file.path);
  assert.deepEqual(listed.sort(),[...JSON.parse(before).files.map(file=>file.path),'notes.html'].sort(),'The live file list did not gain exactly the linked page');
  // A link to a draft page is left out of the published copy, so it never goes with the page.
  const draft=await store.createPage(siteId,{expectedRevision:linked.site.revision,path:'later.html',title:'Later'});
  const reopened=await store.open(siteId);
  const held=await call('save',{siteId,path:'index.html',html:reopened.html.replace('</main>','<p><a href="later.html">Later</a></p></main>'),css:reopened.css,expectedRevision:draft.site.revision});
  // The changed style sheet chosen to wait above is still shared, so the plan is shown first.
  const asking=await call('page/publish',{siteId,expectedRevision:held.site.revision,path:'index.html'});
  assert.equal(asking.sent,false);assert.equal(asking.plan.state,'ready');assert.deepEqual(asking.plan.linked,[]);assert.deepEqual(asking.plan.blockers,[]);
  const alone=await call('page/publish',{siteId,expectedRevision:held.site.revision,path:'index.html',planId:asking.plan.id,includeShared:false});
  assert.equal(alone.sent,true);
  assert.doesNotMatch(await readFile(path.join(folder,'index.html'),'utf8'),/later\.html/);
  // Unknown options are refused.
  await assert.rejects(call('page/plan',{siteId,expectedRevision:held.site.revision,path:'index.html',extra:true}),{code:'INVALID'});
 }finally{await closeIdleMutationFiles();await rm(area,{recursive:true,force:true});}
});

test('page updates are ledger rows of their own that never push out or stand for the latest full release',async()=>{
 const {recordRelease,maxReleaseEntries}=await import('../src/website-release-ledger.js');
 const values=new Map(),metadata={withLock:task=>task(),readMetadata:async name=>values.get(name)??null,writeMetadata:async(name,value)=>{values.set(name,value);},removeMetadata:async name=>{values.delete(name);}};
 const row=(i,extra={})=>({releaseId:i.toString(16).padStart(64,'0'),revision:'a'.repeat(64),version:null,edition:'website',destination:{kind:'folder',directory:'/srv/site'},completedAt:new Date(Date.UTC(2026,0,1,0,0,i)).toISOString(),...extra});
 await recordRelease(metadata,row(1));
 for(let i=2;i<maxReleaseEntries+10;i++)await recordRelease(metadata,row(i,{scope:'page',page:'index.html'}));
 const entries=await readReleaseLedger(metadata);
 assert.equal(entries.length,maxReleaseEntries);assert.equal(entries[0].scope,'page');
 assert.equal(latestWebsiteRelease(entries).releaseId,row(1).releaseId);
 // A page row names its page, never carries release records, and is only a website edition.
 await assert.rejects(recordRelease(metadata,row(200,{scope:'page'})),{code:'INVALID'});
 await assert.rejects(recordRelease(metadata,row(201,{scope:'other',page:'index.html'})),{code:'INVALID'});
 await assert.rejects(recordRelease(metadata,row(202,{scope:'page',page:'index.html',edition:'withdrawal'})),{code:'INVALID'});
 await assert.rejects(recordRelease(metadata,row(203,{scope:'page',page:'index.html'}),{records:[]}),{code:'INVALID'});
});

test('GitHub: a page is one commit on the branch the last publication left, and a moved branch stops it',async()=>{
 const {githubFixture}=await import('./github-fixture.js'),{defaultPublishing}=await import('../src/publishing.js');
 await mkdir(path.join(repoRoot,'test','run','work'),{recursive:true});
 const area=await mkdtemp(path.join(repoRoot,'test','run','work','page-publish-github-')),root=path.join(area,'workspace');
 try{
  await mkdir(path.join(root,'.observanda'),{recursive:true});
  const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),remote=githubFixture({branch:'main',initialFiles:{'README.md':'Independent document'}});
  // The live check reads nothing here: the page is reported as not live yet, which never fails the send.
  const publisherOptions={request:remote.request,liveRequest:async()=>new Response('',{status:404}),connection:{summary:async()=>({connected:true}),token:async()=>'synthetic_session_secret_1234567890'}};
  const request=async(operation,data)=>{let answer;await websiteFilesHttp({method:'POST',headers:{}},new EventEmitter(),{workspace,url:new URL('/api/website-files/'+operation,'http://localhost'),contextId:'test',body:async()=>data,check:async()=>{},json:value=>{answer=value;},publisherOptions});return answer;};
  const created=await request('create',{name:'Estuary survey'}),siteId=created.site.id,call=(operation,data)=>request(operation,{siteId,...data});
  const cfg=defaultPublishing();Object.assign(cfg.github,{owner:'example',repository:'notebook',branch:'main',directory:'atlas',pages:false});
  const config=await call('destination/save',{config:cfg,etag:'new'});
  const plan=await call('plan',{expectedRevision:created.site.revision,configEtag:config.etag});
  await call('publish',{expectedRevision:created.site.revision,configEtag:config.etag,destinationReview:plan.id,destinationReviewed:true});
  const files=()=>new Map(remote.trees.get(remote.commits.get(remote.head).tree).map(entry=>[entry.path,entry.sha]));
  const before=files(),published=remote.head;
  const saved=await new WebsiteFileStore(workspace).open(siteId);
  const edited=await call('save',{path:'index.html',html:saved.html.replace('Estuary survey</h1>','Estuary survey, revised</h1>'),css:saved.css,expectedRevision:created.site.revision});
  const sent=await call('page/publish',{expectedRevision:edited.site.revision,path:'index.html'});
  assert.equal(sent.sent,true);assert.deepEqual(sent.files.map(file=>file.path),['index.html']);assert.equal(sent.live.state,'notLive');
  // One new commit on top of the published one; only the page and publication.json changed, nothing was removed.
  assert.deepEqual(remote.commits.get(remote.head).parents,[published]);
  const after=files();assert.deepEqual([...after.keys()].sort(),[...before.keys()].sort());
  assert.deepEqual([...after].filter(([name,sha])=>before.get(name)!==sha).map(([name])=>name).sort(),['atlas/index.html','atlas/publication.json']);
  assert.match(remote.blobs.get(after.get('atlas/index.html')).toString(),/Estuary survey, revised/);
  const overview=await call('release/overview',{expectedRevision:edited.site.revision});
  assert.equal(overview.releases[0].scope,'page');assert.equal(overview.releases[0].page,'index.html');
  // Someone else moved the branch: the next page is refused and nothing is written.
  const again=await call('save',{path:'index.html',html:saved.html.replace('Estuary survey</h1>','Estuary survey, again</h1>'),css:saved.css,expectedRevision:edited.site.revision});
  const moved=remote.seed({'README.md':'Changed elsewhere'},{parents:[remote.head]});
  await assert.rejects(call('page/publish',{expectedRevision:again.site.revision,path:'index.html'}),{code:'PAGE_PUBLISH_CHANGED'});
  assert.equal(remote.head,moved);
 }finally{await closeIdleMutationFiles();await rm(area,{recursive:true,force:true,maxRetries:8,retryDelay:150});}
});
