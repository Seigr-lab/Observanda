import {test,expect} from '@playwright/test';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {Workspace} from '../../src/storage.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {contentBuffer} from '../../src/file-content.js';
import {writeCookieNotice,saveCookieNotice} from '../../src/website-cookie-check.js';
import {pagePolicy} from '../../src/web/website-outgoing.js';
import {embedFromAddress} from '../../src/web/website-outgoing.js';
import {PUBLIC_EMBED_SCRIPT} from '../../src/publication-embed.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';

// Cookies and privacy notice: the author checks what the website stores and writes its notice
// beside the page; a visitor of the published website then chooses, and the choice holds.
const video='https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const page=(title,body,head='')=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title>'+head+'<link rel="stylesheet" href="style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main><footer><p>Apiary notes</p></footer></body></html>';
const embed=()=>{const value=embedFromAddress(video);return '<figure class="site-embed" data-embed="'+value.provider+'" data-embed-src="'+value.source+'"><a class="site-embed-link" href="'+video+'">Watch on YouTube</a></figure>';};

test('the author checks the website and writes its cookie notice beside the page',async({page:browser})=>{
 test.setTimeout(150000);browser.setDefaultTimeout(15000);await browser.setViewportSize({width:1366,height:720});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-cookie-notice-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Cookies'));
  await new WebsiteFileStore(fixture.workspace).importFiles(randomUUID(),{name:'Apiary',files:new Map([
   ['index.html',page('Hives',embed(),'<script src="public-embed.js" defer></script>')],['about.html',page('About','<p>About the apiary.</p>')],['style.css','body{margin:0;font:16px/1.5 sans-serif}main{padding:24px}'],['public-embed.js',PUBLIC_EMBED_SCRIPT]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];browser.on('pageerror',e=>errors.push(e.message));
  await browser.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=browser.frameLocator('#website-files-canvas'),panel=browser.locator('.website-cookies');
  await expect(canvas.locator('h1')).toHaveText('Hives',{timeout:60000});
  await browser.getByRole('button',{name:'Cookies and privacy notice',exact:true}).click();
  await expect(panel.getByRole('heading',{name:'Cookies and privacy notice',exact:true})).toBeVisible();
  // The video asks for consent, and is named with the page it is on.
  await expect(panel.getByText(/^Content from other websites stores cookies or other data of these kinds: Marketing\./)).toBeVisible();
  await expect(panel.getByRole('heading',{name:'Marketing',exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Open Hives',exact:true})).toBeVisible();
  // Without a public address the published website cannot be checked yet.
  await expect(panel.getByRole('button',{name:'Check the published website',exact:true})).toBeDisabled();
  // The advised notice for consent is a bottom banner, a footer link and a page of its own.
  await expect(panel.getByRole('radio',{name:'Banner at the bottom',exact:true})).toBeChecked();
  await expect(panel.getByRole('checkbox',{name:'A short link in every page\u2019s footer that opens the notice',exact:true})).toBeChecked();
  await browser.screenshot({path:test.info().outputPath('1-check.png')});
  // With nowhere to read the notice, it cannot be written.
  await panel.getByRole('radio',{name:'Nowhere: only in the footer and on its page',exact:true}).check();
  await panel.getByRole('checkbox',{name:'A short link in every page\u2019s footer that opens the notice',exact:true}).uncheck();
  await panel.getByRole('checkbox',{name:'The notice\u2019s page is a page of the website, linked from every footer',exact:true}).uncheck();
  await expect(panel.getByText('Choose at least one way for visitors to read the notice.',{exact:true})).toBeVisible();
  await expect(panel.getByRole('button',{name:'Write the notice',exact:true})).toBeDisabled();
  await panel.getByRole('radio',{name:'Small box in a corner',exact:true}).check();
  await panel.getByRole('checkbox',{name:'The notice\u2019s page is a page of the website, linked from every footer',exact:true}).check();
  await panel.getByRole('button',{name:'Write the notice',exact:true}).click();
  await expect(panel.getByRole('status')).toHaveText('The notice is written. Edit its text on the cookie page.');
  await expect(panel.getByText(/^The notice text is on the page Cookies, written on \d{4}-\d{2}-\d{2}\.$/)).toBeVisible();
  // Writing again replaces the edited text only after confirming.
  await panel.getByRole('button',{name:'Write the standard text again',exact:true}).click();
  const confirm=browser.getByRole('dialog',{name:/^Replace the text on Cookies with the standard text\?/});
  await confirm.getByRole('button',{name:'Cancel',exact:true}).click();await expect(confirm).toHaveCount(0);
  // The notice's text opens as a page, edited like any other.
  await panel.getByRole('button',{name:'Edit the notice text',exact:true}).click();
  await expect(canvas.locator('h1')).toHaveText('Cookies',{timeout:30000});
  await expect(canvas.getByRole('heading',{name:'Cookies on this website',exact:true})).toBeVisible();
  await expect(canvas.getByRole('cell',{name:'yt-icons-last-purged',exact:true})).toBeVisible();
  await browser.screenshot({path:test.info().outputPath('2-page.png')});
  // The panel fits beside the page: nothing scrolls sideways.
  await browser.getByRole('button',{name:'Cookies and privacy notice',exact:true}).click();
  await expect(panel.getByRole('radio',{name:'Small box in a corner',exact:true})).toBeChecked();
  expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

 // A visitor of the published website: the notice shows until they choose, a rejected kind keeps
 // its player behind the Load button, and an accepted one loads by itself on every page.
 test('a visitor chooses which kinds of cookies may load, and the choice holds',async({page:browser,context})=>{
  test.setTimeout(120000);browser.setDefaultTimeout(15000);
  const root=await mkdtemp(path.join(os.tmpdir(),'observanda-cookie-visitor-'));await mkdir(path.join(root,'.observanda'));
  let server;
  try{
   const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)})),id=randomUUID();
   const policy='<meta http-equiv="Content-Security-Policy" content="'+pagePolicy([],['https://www.youtube-nocookie.com'])+'">';
   const site=(await store.importFiles(id,{name:'Apiary',files:new Map([
    ['index.html',page('Hives',embed(),policy+'<script src="public-embed.js" defer></script>')],['about.html',page('About',embed(),policy+'<script src="public-embed.js" defer></script>')],['style.css','body{margin:0;font:16px/1.5 sans-serif}main{padding:24px}'],['public-embed.js',PUBLIC_EMBED_SCRIPT]])})).site;
   await writeCookieNotice(store,id,{expectedRevision:site.revision,notice:'bottom',footer:true,ownPage:true});
   const files=new Map(),publish=async()=>{const exported=await store.export(id);files.clear();for(const name of exported.files.keys())files.set(name,await contentBuffer(exported.files.get(name)));};
   await publish();
   const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript'};
   server=createServer((req,res)=>{
    const name=decodeURIComponent(new URL(req.url,'http://host').pathname.slice(1))||'index.html';
    if(!files.has(name)){res.statusCode=404;res.end();return;}
    res.setHeader('Content-Type',types[name.split('.').pop()]??'application/octet-stream');res.end(files.get(name));
   });
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
   const origin='http://127.0.0.1:'+server.address().port;
   // YouTube's player is stood in for, so the visit never reaches the internet.
   const loaded=[];
   await context.route('https://www.youtube-nocookie.com/**',route=>{loaded.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Player</title><p>YouTube player</p>'});});
   const errors=[];browser.on('pageerror',e=>errors.push(e.message));
   for(const [width,height] of [[1366,720],[375,812]]){
    await browser.setViewportSize({width,height});
    await browser.goto(origin+'/index.html');await browser.evaluate(()=>localStorage.clear());await browser.reload();
    const notice=browser.getByRole('region',{name:'Cookies on this website'});
    await expect(notice).toBeVisible();
    // The footer holds short links only; the notice's text is in the notice and on its page.
    const footer=browser.getByRole('contentinfo');
    await expect(footer).not.toContainText('Videos, music and maps');
    await expect(footer.getByRole('button',{name:'Cookie settings',exact:true})).toBeVisible();
    await expect(notice.getByRole('button',{name:'Accept all',exact:true})).toBeVisible();
    // The banner fits the window, its buttons are large enough to touch, and nothing scrolls sideways.
    const box=await notice.boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width+1);
    for(const button of await notice.getByRole('button').all())if(await button.isVisible())expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(40);
    expect(await browser.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await browser.screenshot({path:test.info().outputPath('visitor-'+width+'-1-notice.png')});
    // Choose shows the kinds in the banner itself, and then gives way to Save my choice.
    await notice.getByRole('button',{name:'Choose',exact:true}).click();
    await expect(notice.getByRole('checkbox',{name:/^Marketing/})).toBeFocused();
    await expect(notice.getByRole('button',{name:'Choose',exact:true})).toBeHidden();
    await expect(notice.getByRole('button',{name:'Save my choice',exact:true})).toBeVisible();
    // Rejected: the player waits behind its Load button, on this page and the next.
    await notice.getByRole('button',{name:'Reject all',exact:true}).click();
    await expect(notice).toBeHidden();
    await expect(browser.locator('figure.site-embed iframe')).toHaveCount(0);
    await browser.goto(origin+'/about.html');
    await expect(browser.getByRole('region',{name:'Cookies on this website'})).toBeHidden();
    await expect(browser.locator('figure.site-embed iframe')).toHaveCount(0);
    expect(loaded).toEqual([]);
    // Cookie settings in the footer opens the notice again with the kinds to choose from.
    await browser.getByRole('button',{name:'Cookie settings',exact:true}).click();
    const again=browser.getByRole('region',{name:'Cookies on this website'});await expect(again).toBeVisible();
    const marketing=again.getByRole('checkbox',{name:/^Marketing/});await expect(marketing).not.toBeChecked();
    await expect(again.getByRole('checkbox',{name:/^Strictly necessary/})).toBeDisabled();
    await expect(again.getByRole('button',{name:'Choose',exact:true})).toBeHidden();
    await marketing.check();await browser.screenshot({path:test.info().outputPath('visitor-'+width+'-2-choose.png')});
    await again.getByRole('button',{name:'Save my choice',exact:true}).click();
    await expect(again).toBeHidden();
    await expect(browser.frameLocator('figure.site-embed iframe').getByText('YouTube player')).toBeVisible();
    // Accepted: the player loads by itself on the next visit, without the notice.
    await browser.goto(origin+'/index.html');
    await expect(browser.getByRole('region',{name:'Cookies on this website'})).toBeHidden();
    await expect(browser.frameLocator('figure.site-embed iframe').getByText('YouTube player')).toBeVisible();
    // The footer links to the notice's own page, where the same choice can be changed.
    await browser.getByRole('contentinfo').getByRole('link',{name:'Cookies on this website',exact:true}).click();
    await expect(browser.getByRole('heading',{level:1,name:'Cookies'})).toBeVisible();
    await expect(browser.getByRole('button',{name:'Reject all',exact:true})).toBeVisible();
    loaded.length=0;
   }
   // With no notice on a first visit and no page of its own, the footer's button is the way in:
   // the notice waits as a pop-up that opens only from it.
   const opened=await store.open(id);
   await saveCookieNotice(store,id,{expectedRevision:opened.site.revision,notice:'none',footer:true,ownPage:false});
   await publish();
   await browser.setViewportSize({width:1366,height:720});
   await browser.goto(origin+'/index.html');await browser.evaluate(()=>localStorage.clear());await browser.reload();
   const waiting=browser.getByRole('dialog',{name:'Cookies on this website'});
   await expect(browser.getByRole('contentinfo').getByRole('button',{name:'Cookie settings',exact:true})).toBeVisible();
   await expect(waiting).toBeHidden();
   await browser.getByRole('contentinfo').getByRole('button',{name:'Cookie settings',exact:true}).click();
   await expect(waiting).toBeVisible();
   await expect(waiting.getByRole('checkbox',{name:/^Marketing/})).toBeVisible();
   await waiting.getByRole('button',{name:'Reject all',exact:true}).click();
   await expect(waiting).toBeHidden();
   await browser.screenshot({path:test.info().outputPath('visitor-footer-only.png')});
   expect(errors).toEqual([]);
  }finally{server?.close();await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100});}
 });
