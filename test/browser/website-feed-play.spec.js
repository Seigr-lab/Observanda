import {test,expect} from '@playwright/test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {Workspace} from '../../src/storage.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {sampleNotebook} from '../../src/sample.js';
import {WebsiteFileStore,websiteSourceId} from '../../src/website-file-store.js';
import {saveWebsiteFeed} from '../../src/website-dynamic-feeds.js';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';
import {markdownRichText} from '../../src/agent-markdown.js';
import {pagePolicy} from '../../src/web/website-outgoing.js';

test.use({screenshot:'off',trace:'off',video:'off'});

// A visitor of a published picture gallery opens a release, chooses a track and hears it in the
// window's own player, which follows the track chosen and stops when the window closes.
test('a published gallery plays a release\'s tracks in its pop-up window',async({page})=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-feed-play-'));await mkdir(path.join(root,'.observanda'));
 let server;
 try{
  const book=sampleNotebook(),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
  const notebookId=book.entries[0].notebookId;
  const lines=Array.from({length:14},(_,i)=>(i+1)+'. ['+(['Flares','Ticket'][i]??'Track '+(i+1))+'](https://bandcamp.com/EmbeddedPlayer/album=123/track='+(456+i)+'/) — 2:0'+(i%10)).join('\n');
  const record={...book.entries[1],id:randomUUID(),notebookId,title:'Girth',attachments:[],share:true,sections:[{id:randomUUID(),title:'Tracklist',body:markdownRichText(lines),share:true}]};
  const provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId},sourceId=websiteSourceId(provenance);
  const converted=await convertPublicationRecord({},book,record);
  await store.putSource({sourceId,provenance,title:record.title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
  const strict='<meta http-equiv="Content-Security-Policy" content="'+pagePolicy()+'">';
  const start=await store.create({name:'Antsy',html:'<!doctype html><html lang="en"><head><title>Antsy</title>'+strict+'</head><body><main><h1>Antsy</h1></main></body></html>'});
  await saveWebsiteFeed(store,start.site.id,{expectedRevision:start.site.revision,path:'index.html',heading:'Releases',pageSize:12,template:'gallery',layout:'grid',cardSections:['Tracklist']});
  // The website's files, served as a host would serve them.
  const site=await store.scope(()=>store.raw(start.site.id)),files=new Map();
  for(const file of site.files)files.set(file.name,await store.readText(file));
  const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json'};
  server=createServer((req,res)=>{
   const name=decodeURIComponent(new URL(req.url,'http://host').pathname.slice(1))||'index.html';
   if(!files.has(name)){res.statusCode=404;res.end();return;}
   res.setHeader('Content-Type',types[name.split('.').pop()]??'application/octet-stream');res.end(files.get(name));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  // Bandcamp's player is stood in for, so the check never reaches the internet.
  const loaded=[];
  await page.route('https://bandcamp.com/**',route=>{loaded.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Player</title><p>Bandcamp player</p>'});});
  for(const [width,height] of [[1904,960],[1366,720]]){
   await page.setViewportSize({width,height});loaded.length=0;
   await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
   await page.getByRole('button',{name:'Girth'}).click();
   const popup=page.locator('.website-feed-details:popover-open'),player=popup.locator('[data-feed-player]');
   await expect(popup).toBeVisible();await expect(player).toBeHidden();
   await expect(popup.getByText('Choose a track to load it in Bandcamp’s player.')).toBeVisible();
   // Nothing loads from Bandcamp until a track is chosen.
   expect(loaded).toEqual([]);
   const flares=popup.getByRole('link',{name:'Play Flares',exact:true});
   await expect(flares).not.toHaveAttribute('target','_blank');
   await flares.click();
   await expect(player).toBeVisible();await expect(flares).toHaveAttribute('aria-current','true');
   const frame=player.locator('iframe');await expect(frame).toHaveCount(1);
   await expect(frame).toHaveAttribute('src','https://bandcamp.com/EmbeddedPlayer/album=123/track=456/size=large/bgcol=ffffff/linkcol=0687f5/artwork=none/tracklist=false/transparent=true/');
   await expect(frame).toHaveAttribute('title','Flares');
   // The page's policy lets the player in: its own text shows.
   await expect(player.frameLocator('iframe').getByText('Bandcamp player')).toBeVisible();
   // The last track is far down the window; its player stays in view at the window's foot.
   const last=popup.getByRole('link',{name:'Play Track 14',exact:true});await last.scrollIntoViewIfNeeded();await last.click();
   await expect(frame).toHaveCount(1);await expect(frame).toHaveAttribute('src',/track=469\//);
   await expect(last).toHaveAttribute('aria-current','true');await expect(flares).not.toHaveAttribute('aria-current');
   const [box,window]=[await player.boundingBox(),await popup.boundingBox()];
   expect(box.y+box.height).toBeLessThanOrEqual(window.y+window.height+1);expect(box.y).toBeGreaterThanOrEqual(window.y);
   expect(box.height).toBeGreaterThanOrEqual(120);
   await page.screenshot({path:test.info().outputPath('gallery-player-'+width+'.png')});
   // Closing the window stops the music.
   await popup.locator('.website-feed-details-close').click();
   await expect(page.locator('.website-feed-details:popover-open')).toHaveCount(0);
   await expect(page.locator('[data-feed-player] iframe')).toHaveCount(0);await expect(page.locator('[data-feed-player]')).toBeHidden();
  }
 }finally{
  server?.close();await closeIdleMutationFiles();
  if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('website-feed-play-'))await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 }
});
