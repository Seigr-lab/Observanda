import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {saveWebsiteFeed} from '../src/website-dynamic-feeds.js';
import {sampleNotebook} from '../src/sample.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';

// A list shown as a gallery: each record is its picture and title, and a click opens a window
// with its fields, where link fields are links and facts between them keep their place.
test('a gallery list shows each record as its picture and opens a window with its fields and links',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-gallery-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-feed-gallery-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const notebookId=book.entries[0].notebookId,field=(key,label,extra={})=>({key,label,type:'text',unit:'',required:false,choices:[],...extra});
 const fields=[field('artist','Artist',{required:true}),field('format','Format',{type:'select',choices:['Album','EP']}),field('notes','Notes'),
  field('bandcamp','Bandcamp',{format:'uri'}),field('spotify','Spotify',{format:'uri'}),field('tidal','TIDAL',{format:'uri'}),
  field('physical','Physical formats'),field('elasticstage','elasticStage',{format:'uri'})];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),asset='assets/'+createHash('sha256').update(png).digest('hex')+'.png';
 async function release(title,values,picture){
  const record={...book.entries[1],id:randomUUID(),notebookId,title,sections:[],attachments:[],share:true,template:{id:randomUUID(),profileId:null,label:'Label release',description:'',fields,values}};
  const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
  const converted=await convertPublicationRecord({},book,record);assert.ok(converted.visible);
  // The cover is a shared picture of the record, as its website copy places it.
  const media=picture?'<div id="record-figure-'+randomUUID()+'" data-observanda-part="media:'+randomUUID()+'"><figure class="media-figure"><img src="'+asset+'" srcset="'+asset+' 600w" width="600" height="600" alt="'+picture+'"></figure></div>':'';
  await store.putSource({sourceId,provenance,title,html:converted.html.replace('</article>',media+'</article>'),css:converted.css,assets:[...converted.assets,...(picture?[{path:asset,bytes:png,contentType:'image/png'}]:[])]},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  return sourceId;
 }
 const girth=await release('Girth',{artist:'Tombwave',format:'Album',notes:'',bandcamp:'https://antsy.example/album/girth',spotify:'https://open.spotify.example/album/1?si=a&b=c',physical:'Cassette',elasticstage:'https://elasticstage.example/girth'},'Cover of Girth');
 const huldren=await release('Huldren',{artist:'Ijin',format:'EP',bandcamp:'https://antsy.example/album/huldren'},null);
 const start=await store.create({name:'Antsy',language:'ca'}),site=start.site.id;
 const save=options=>saveWebsiteFeed(store,site,{expectedRevision:start.site.revision,path:'index.html',heading:'Releases',pageSize:100,...options});
 // A gallery is a grid of pictures; it is never a list.
 await assert.rejects(save({template:'gallery',layout:'list'}),{code:'INVALID'});
 const saved=await save({template:'gallery',layout:'grid'}),feed=(await store.scope(()=>store.raw(site))).feeds.at(-1),html=saved.html;
 assert.equal(feed.template,'gallery');assert.match(html,new RegExp('data-layout="grid" data-template="gallery"'));
 const item=sourceId=>{const at=html.indexOf('data-website-feed-source="'+sourceId+'"');assert.ok(at>0);return html.slice(at,html.indexOf('</article>',at));};
 const id=sourceId=>'feed-'+feed.id+'-'+sourceId+'-details';

 // The picture and title open the record's window; the picture says nothing the title does not.
 const one=item(girth);
 assert.match(one,new RegExp('<button type="button" class="website-feed-cover" popovertarget="'+id(girth)+'" aria-haspopup="dialog"><img src="([^"]+)" srcset="\\1 600w" width="600" height="600" sizes="[^"]+" alt="" loading="lazy" decoding="async"><span class="website-feed-cover-title">Girth</span></button>'));
 assert.match(one,new RegExp('<div class="site-popup website-feed-details" id="'+id(girth)+'" popover="" role="dialog" aria-labelledby="'+id(girth)+'-title">'));
 // The window closes with a button named in the page's language.
 assert.match(one,new RegExp('popovertarget="'+id(girth)+'" popovertargetaction="hide" aria-label="Tanca la finestra emergent"'));
 // The window shows the picture with its own description, then the title and the fields in the type's order.
 assert.match(one,/<div class="website-feed-details-picture"><img [^>]*alt="Cover of Girth" loading="lazy"/);
 // The title leads to the record's own page once the website places the record on one.
 assert.match(one,new RegExp('<h3 id="'+id(girth)+'-title"><a href="#observanda-record-[^"]+">Girth</a></h3>'));
 const text=one.slice(one.indexOf('website-feed-details-text'));
 const order=['>Artist<','Tombwave','>Format<','Album','>Bandcamp<','>Spotify<','>Physical formats<','Cassette','>elasticStage<'].map(word=>text.indexOf(word));
 assert.ok(order.every((at,i)=>at>0&&(i===0||at>order[i-1])),JSON.stringify(order));
 // Link fields are links named by their field, in runs between the facts; empty fields are left out.
 // Each opens the other website in a new tab, which a hidden note in the page language tells people
 // using a screen reader.
 assert.match(text,/<ul class="website-feed-links"><li><a href="https:\/\/antsy\.example\/album\/girth" target="_blank" rel="noopener noreferrer"><span data-observanda-term="profile">Bandcamp<\/span><span class="website-new-tab" data-observanda-label="publication:newTab"> \(s’obre en una pestanya nova\)<\/span><\/a><\/li><li><a href="https:\/\/open\.spotify\.example\/album\/1\?si=a&amp;b=c" target="_blank" rel="noopener noreferrer"><span data-observanda-term="profile">Spotify<\/span><span class="website-new-tab" data-observanda-label="publication:newTab"> \(s’obre en una pestanya nova\)<\/span><\/a><\/li><\/ul><dl class="website-feed-facts">/);
 assert.match(text,/<ul class="website-feed-links"><li><a href="https:\/\/elasticstage\.example\/girth" target="_blank" rel="noopener noreferrer"><span data-observanda-term="profile">elasticStage<\/span><span class="website-new-tab" data-observanda-label="publication:newTab"> \(s’obre en una pestanya nova\)<\/span><\/a><\/li><\/ul>/);
 assert.doesNotMatch(text,/>Notes<|>TIDAL<|https:\/\/elasticstage\.example\/girth<\/a>/);
 // A record without a picture keeps its place in the grid with its title.
 const two=item(huldren);
 assert.match(two,/<button type="button" class="website-feed-cover"[^>]*><span class="website-feed-cover-blank" aria-hidden="true"><\/span><span class="website-feed-cover-title">Huldren<\/span><\/button>/);
 assert.doesNotMatch(two,/website-feed-details-picture|elasticStage/);

 // The published edition carries the picture and the gallery's styles, with every pop-up window opened by its own button.
 const {files}=await store.export(site),page=files.get('index.html').toString('utf8');
 const picture=/<img src="([^"]+)"/.exec(item(girth))[1];
 assert.ok(files.has(path.posix.normalize(picture)),picture);
 const style=[...files.keys()].find(name=>/^styles\/feed-assets\/layout-[a-f0-9]+\.css$/.test(name)||/^feed-assets\/layout-[a-f0-9]+\.css$/.test(name));
 const css=files.get(style).toString('utf8');
 assert.match(css,/:where\(\.website-feed\[data-template="gallery"\]>\.website-feed-items\)\{grid-template-columns:repeat\(auto-fill/);
 assert.match(css,/:where\(\.website-feed \.site-popup\)::backdrop/);
 for(const [,target] of page.matchAll(/popovertarget="([^"]+)"/g))assert.match(page,new RegExp('id="'+target+'" popover'));
});
