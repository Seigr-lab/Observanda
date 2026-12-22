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
import {Readable} from 'node:stream';
import {readMediaReplacement,removeWebsiteMedia,renameWebsiteMedia,replaceWebsiteFile,replaceWebsitePicture,websiteMediaFiles} from '../src/website-media-files.js';
import {saveRecordingUpload,readRecordingUpload} from '../src/website-recordings.js';
import {mediaToolsAvailable} from './media-tools.js';
import {mediaFixtures} from './media-fixtures.js';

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

const envelope=(data,bytes)=>{
 const json=Buffer.from(JSON.stringify(data)),size=Buffer.alloc(4);size.writeUInt32BE(json.length);
 return Readable.from((function*(){yield size;yield json;for(let i=0;i<bytes.length;i+=997)yield bytes.subarray(i,i+997);})());
};
async function apiary(t,label){
 const root=await mkdtemp(path.join(os.tmpdir(),'observanda-media-'+label+'-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();assert.equal(path.dirname(root),path.resolve(os.tmpdir()));await rm(root,{recursive:true,maxRetries:8});});
 return {root,store:new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)}))};
}
// A rename or a replacement changes every page and stylesheet that uses the file in one new version,
// so no page is left pointing at a file that is gone.
test('renaming and replacing media changes every page that uses it',async t=>{
 const {store}=await apiary(t,'rename'),id=randomUUID();
 const png=name=>Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex'),Buffer.from(name)]);
 const page=(title,body)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+title+'</title><link rel="stylesheet" href="'+(title==='Notes'?'../':'')+'style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';
 const files=new Map([
  ['style.css','body{background:url(pictures/paper.png)}'],
  ['index.html',page('Hives','<img alt="Hive" src="pictures/hive.png" srcset="pictures/hive-small.png 400w, pictures/hive.png 1200w" sizes="100vw" width="1200" height="800"><a href="files/report.pdf">Report</a>')],
  ['notes/index.html',page('Notes','<a href="../files/report.pdf#page=2">Report, page 2</a><img alt="Hive" src="../pictures/hive.png">')],
  ['pictures/hive.png',png('hive')],['pictures/hive-small.png',png('hive-small')],['pictures/paper.png',png('paper')],
  ['files/report.pdf',Buffer.from('%PDF-1.4 report')],['files/other.pdf',Buffer.from('%PDF-1.4 other')]]);
 let revision=(await store.importFiles(id,{name:'Apiary',files})).site.revision;
 const read=async name=>(await store.open(id,{path:name})).html;
 // A file of another type, a name already taken and a page are refused.
 await assert.rejects(renameWebsiteMedia(store,id,{expectedRevision:revision,name:'files/report.pdf',to:'files/report.txt'}),{code:'WEBSITE_MEDIA_TYPE'});
 await assert.rejects(renameWebsiteMedia(store,id,{expectedRevision:revision,name:'files/report.pdf',to:'FILES/other.pdf'}),{code:'WEBSITE_MEDIA_EXISTS'});
 await assert.rejects(renameWebsiteMedia(store,id,{expectedRevision:revision,name:'index.html',to:'start.html'}),{code:'NOT_FOUND'});
 await assert.rejects(renameWebsiteMedia(store,id,{expectedRevision:revision,name:'files/report.pdf',to:'files/annual report.pdf'}),{code:'WEBSITE_MEDIA_NAME'},'A page could not link to a name with a space');
 // An imported file moves to another folder; links in both pages follow, the page part of one kept.
 revision=(await renameWebsiteMedia(store,id,{expectedRevision:revision,name:'files/report.pdf',to:'documents/annual-report.pdf'})).revision;
 assert.match(await read('index.html'),/href="documents\/annual-report\.pdf"/);
 assert.match(await read('notes/index.html'),/href="\.\.\/documents\/annual-report\.pdf#page=2"/);
 // A picture used by the stylesheet is renamed there.
 revision=(await renameWebsiteMedia(store,id,{expectedRevision:revision,name:'pictures/paper.png',to:'images/paper.png'})).revision;
 assert.match((await store.open(id)).css,/url\("images\/paper\.png"\)/);
 let listed=new Map((await websiteMediaFiles(store,id,{expectedRevision:revision})).items.map(item=>[item.name,item]));
 assert.ok(!listed.has('files/report.pdf')&&!listed.has('pictures/paper.png'));
 assert.deepEqual(listed.get('documents/annual-report.pdf').uses.map(use=>use.path).sort(),['index.html','notes/index.html']);
 assert.deepEqual(listed.get('images/paper.png').uses,[{kind:'style',name:'style.css'}]);
 // A picture saved in two sizes is replaced by a new picture in its own sizes, on every page.
 const small='pictures/'+randomUUID()+'.png',large='pictures/'+randomUUID()+'.png';
 const uploads=[{name:large,bytes:png('new-large')},{name:small,bytes:png('new-small')}];
 const replaced=await replaceWebsitePicture(store,id,{expectedRevision:revision,name:'pictures/hive.png',pictures:[{name:large,width:1600,height:900},{name:small,width:640,height:360}],receivePictures:async function*(){yield* uploads;}});
 revision=replaced.revision;assert.equal(replaced.name,large);
 const home=await read('index.html');
 assert.match(home,new RegExp('src="'+large+'"'));assert.match(home,new RegExp('srcset="'+small+' 640w, '+large+' 1600w"'));
 assert.match(home,/width="1600"/);assert.match(home,/height="900"/);assert.match(home,/alt="Hive"/,'The picture keeps its description');
 assert.match(await read('notes/index.html'),new RegExp('src="\\.\\./'+large+'"'));
 listed=new Map((await websiteMediaFiles(store,id,{expectedRevision:revision})).items.map(item=>[item.name,item]));
 assert.ok(!listed.has('pictures/hive.png')&&!listed.has('pictures/hive-small.png'),'The old picture leaves with all its sizes');
 assert.equal(listed.get(large).label,'hive.png','The new picture is called by the name of the one it replaced');
 assert.equal(listed.get(large).managed,true);
 // A picture made by the editor keeps its file name; renaming it names it in the editor.
 revision=(await renameWebsiteMedia(store,id,{expectedRevision:revision,name:large,to:' Hive at dawn '})).revision;
 assert.equal((await websiteMediaFiles(store,id,{expectedRevision:revision,query:'dawn'})).items[0].name,large);
 // A document keeps its name and gets the new content; another file type is refused.
 const bytes=Buffer.from('%PDF-1.4 revised report');
 await assert.rejects(replaceWebsiteFile(store,id,{expectedRevision:revision,name:'documents/annual-report.pdf',fileName:'report.docx',size:4,bytes:async function*(){yield Buffer.from('word');}}),{code:'WEBSITE_MEDIA_TYPE'});
 const upload=await readMediaReplacement(envelope({siteId:id,expectedRevision:revision,name:'documents/annual-report.pdf',fileName:'Report 2026.pdf',size:bytes.length},bytes));
 revision=(await replaceWebsiteFile(store,id,{...upload.data,bytes:upload.bytes})).revision;
 const document=await store.scope(async()=>{const manifest=await store.current(id,revision);return manifest.files.find(file=>file.name==='documents/annual-report.pdf');});
 assert.equal(document.size,bytes.length);
 assert.match(await read('index.html'),/href="documents\/annual-report\.pdf"/);
 // A stale version of the website is refused.
 await assert.rejects(renameWebsiteMedia(store,id,{expectedRevision:replaced.revision,name:'images/paper.png',to:'images/sheet.png'}),{code:'CONFLICT'});
});

test('a replaced recording is prepared like an added one and the page plays the new one',async t=>{
 if(!await mediaToolsAvailable())return t.skip('Requires FFmpeg and FFprobe');
 const {root,store}=await apiary(t,'recording'),fixtures=await mediaFixtures(root);
 let opened=await store.create({name:'Acoustic observations'});
 const name='recordings/'+randomUUID()+'.wav',{bytes}=fixtures.audio;
 const html=opened.html.replace('</main>','<figure><audio controls preload="none" src="'+name+'"></audio></figure></main>');
 opened=await saveRecordingUpload(store,await readRecordingUpload(envelope({siteId:opened.site.id,expectedRevision:opened.site.revision,path:'index.html',html,css:opened.css,recording:{name,size:bytes.length,label:'Hive at night'},tracks:[]},bytes)));
 await assert.rejects(replaceWebsiteFile(store,opened.site.id,{expectedRevision:opened.site.revision,name,fileName:'clip.mp4',size:fixtures.video.bytes.length,bytes:async function*(){yield fixtures.video.bytes;}}),{code:'WEBSITE_MEDIA_TYPE'},'Audio is replaced by audio');
 const upload=await readMediaReplacement(envelope({siteId:opened.site.id,expectedRevision:opened.site.revision,name,fileName:'night.wav',size:bytes.length},bytes));
 const replaced=await replaceWebsiteFile(store,opened.site.id,{...upload.data,bytes:upload.bytes});
 assert.match(replaced.name,/^recordings\/[a-f0-9-]{36}\.wav$/);assert.notEqual(replaced.name,name);
 const page=await store.open(opened.site.id,'index.html');
 assert.ok(page.html.includes('src="'+replaced.name+'"'));assert.ok(!page.html.includes(name));
 const items=(await websiteMediaFiles(store,opened.site.id,{expectedRevision:replaced.revision})).items;
 assert.deepEqual(items.map(item=>[item.name,item.label,item.uses.length]),[[replaced.name,'Hive at night',1]]);
});
