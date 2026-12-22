import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {Workspace} from '../src/storage.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {websiteDiscovery} from '../src/website-discovery-settings.js';
import {removeWebsiteMedia,websiteMediaFiles} from '../src/website-media-files.js';

// The media organizer lists every picture, recording and file of a website with where it is used,
// and removes only what nothing uses, so no page, stylesheet or setting loses a file it shows.
test('the media organizer shows where each file is used and removes only unused ones',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-media-files-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();assert.equal(path.dirname(root),path.resolve(os.tmpdir()));await rm(root,{recursive:true,maxRetries:8});});
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),id=randomUUID();
 const png=name=>Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex'),Buffer.from(name)]);
 const page=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hives</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Hives</h1>'+body+'</main></body></html>';
 const files=new Map([
  ['style.css','body{background:url(pictures/paper.png)}'],
  ['index.html',page('<img alt="Hive" src="pictures/hive.png" srcset="pictures/hive-small.png 400w, pictures/hive.png 1200w" sizes="100vw"><a href="files/report.pdf">Report</a>')],
  ['pictures/hive.png',png('hive')],['pictures/hive-small.png',png('hive-small')],['pictures/paper.png',png('paper')],
  ['pictures/old.png',png('old')],['pictures/old-banner.png',png('old-banner')],['pictures/share.png',png('share')],
  ['files/report.pdf',Buffer.from('%PDF-1.4 report')],['files/draft-notes.pdf',Buffer.from('%PDF-1.4 notes')]]);
 let site=(await store.importFiles(id,{name:'Apiary',files})).site;
 const shared=await websiteDiscovery(store,id,{expectedRevision:site.revision,settings:{baseUrl:null,indexing:true,sitemap:true,socialImage:'pictures/share.png',socialImageAlt:'A hive'}},true);
 const revision=shared.revision??(await store.scope(()=>store.raw(id))).revision;
 const list=options=>websiteMediaFiles(store,id,{expectedRevision:revision,...options});
 const all=await list();
 const byName=new Map(all.items.map(item=>[item.name,item]));
 assert.deepEqual([...byName.keys()],['files/draft-notes.pdf','files/report.pdf','pictures/hive.png','pictures/old-banner.png','pictures/old.png','pictures/paper.png','pictures/share.png'],'Pages, styles and the smaller size of a picture are not listed on their own');
 assert.deepEqual(byName.get('pictures/hive.png').sizes.map(row=>row.name),['pictures/hive-small.png','pictures/hive.png']);
 assert.deepEqual(byName.get('pictures/hive.png').uses.map(use=>use.kind+':'+(use.path??'')),['page:index.html']);
 assert.deepEqual(byName.get('pictures/paper.png').uses,[{kind:'style',name:'style.css'}]);
 assert.deepEqual(byName.get('pictures/share.png').uses,[{kind:'site'}],'The sharing picture is used by the website settings');
 assert.equal(byName.get('files/report.pdf').kind,'document');assert.equal(byName.get('pictures/old.png').kind,'picture');
 assert.deepEqual(all.counts,{all:7,unused:3,unusedBytes:['old','old-banner'].reduce((n,name)=>n+png(name).length,0)+Buffer.from('%PDF-1.4 notes').length});
 assert.deepEqual((await list({usage:'unused'})).items.map(item=>item.name),['files/draft-notes.pdf','pictures/old-banner.png','pictures/old.png']);
 assert.deepEqual((await list({kind:'document',usage:'used'})).items.map(item=>item.name),['files/report.pdf']);
 assert.deepEqual((await list({query:'OLD'})).items.map(item=>item.name),['pictures/old-banner.png','pictures/old.png']);
 // A used file is refused; unused ones go, and the website keeps everything else.
 await assert.rejects(removeWebsiteMedia(store,id,{expectedRevision:revision,names:['pictures/old.png','pictures/hive.png']}),{code:'CONFLICT'});
 await assert.rejects(removeWebsiteMedia(store,id,{expectedRevision:revision,names:['index.html']}),{code:'NOT_FOUND'});
 const removed=await removeWebsiteMedia(store,id,{expectedRevision:revision,names:['pictures/old.png','files/draft-notes.pdf']});
 assert.equal(removed.removed,2);
 const after=await websiteMediaFiles(store,id,{expectedRevision:removed.revision});
 assert.deepEqual(after.counts,{all:5,unused:1,unusedBytes:png('old-banner').length});
 const opened=await store.open(id,'index.html');assert.match(opened.html,/pictures\/hive\.png/);
 await assert.rejects(websiteMediaFiles(store,id,{expectedRevision:revision}),{code:'CONFLICT'});
});
