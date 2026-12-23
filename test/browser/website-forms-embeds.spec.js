import {test,expect} from '@playwright/test';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {WebsiteFileStore} from '../../src/website-file-store.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {publishPanel} from './website-site-menu-helper.js';
import {PUBLIC_EMBED_SCRIPT} from '../../src/publication-embed.js';

const html='<!doctype html><html lang="en"><head><title>Station</title><link rel="stylesheet" href="style.css"></head><body><main><h1>Field station</h1><p>Visit us.</p></main></body></html>';

test('a form sends answers to a chosen address and a video loads when asked, both reviewed before publishing',async({page,browser})=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-forms-embeds-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app,reader;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Forms'));
  const store=new WebsiteFileStore(fixture.workspace),id=randomUUID();
  await store.importFiles(id,{name:'Station',files:new Map([['index.html',html],['style.css','main{padding:1rem}']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),tools=page.locator('.website-outgoing-tools');
  await expect(canvas.getByText('Visit us.',{exact:true})).toBeVisible();await canvas.getByText('Visit us.',{exact:true}).click();
  const add=async key=>{const card=page.locator('.element-card[data-block="'+key+'"]');if(!await card.isVisible())await page.locator('.website-sidebar').getByRole('button',{name:'Elements',exact:true}).click();await card.click();};
  // A form arrives ready to be told where its answers go; an address that is not https is refused.
  await add('form');await expect(canvas.locator('form.site-form input')).toHaveCount(2);await expect(canvas.locator('form.site-form textarea')).toHaveCount(1);
  await page.getByRole('tab',{name:'Content',exact:true}).click();
  await expect(tools.getByText('This form sends nowhere yet. Choose where its answers go before publishing.',{exact:true})).toBeVisible();
  const address=tools.getByLabel('Where answers are sent',{exact:true});await address.fill('http://forms.example.org/station');await address.press('Tab');
  await expect(address).toHaveJSProperty('validationMessage','Type the https address of the service that receives the answers.');
  await address.fill('https://forms.example.org/station');await address.press('Tab');await expect(canvas.locator('form.site-form')).toHaveAttribute('action','https://forms.example.org/station');
  // A field is added, given a kind and made required.
  await tools.getByLabel('New field',{exact:true}).fill('Phone');await tools.getByRole('button',{name:'Add field',exact:true}).click();
  await expect(canvas.locator('form.site-form input[name="phone"]')).toHaveCount(1);
  await tools.getByLabel('Kind of “Phone”',{exact:true}).selectOption({label:'Telephone'});await expect(canvas.locator('form.site-form input[name="phone"]')).toHaveAttribute('type','tel');
  await page.screenshot({path:test.info().outputPath('form-tools.png')});
  // A video is added from the address copied from its page.
  await add('embed');const dialog=page.locator('dialog[open]');
  await dialog.getByLabel('Address of the video, music or map',{exact:true}).fill('https://example.org/watch');await expect(dialog.getByRole('status')).toHaveText('Paste the address of a YouTube or Vimeo video, a Bandcamp player, or a place on OpenStreetMap.');
  await dialog.getByLabel('Address of the video, music or map',{exact:true}).fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');await expect(dialog.getByRole('status')).toHaveText('From YouTube');
  await dialog.getByLabel('Title, for people who cannot see it',{exact:true}).fill('Station tour');await dialog.getByRole('button',{name:'Add video, music or map',exact:true}).click();
  const embed=canvas.locator('figure.site-embed');await expect(embed).toHaveAttribute('data-embed-src','https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  await expect(embed.getByRole('link',{name:'Open “Station tour” on YouTube',exact:true})).toBeVisible();
  // An album on Bandcamp is added from the embed code Bandcamp gives, as its compact player.
  await canvas.getByText('Visit us.',{exact:true}).click();await add('embed');
  await dialog.getByLabel('Address of the video, music or map',{exact:true}).fill('<iframe style="border: 0; width: 100%; height: 120px;" src="https://bandcamp.com/EmbeddedPlayer/album=1878862785/size=large/bgcol=ffffff/linkcol=0687f5/tracklist=false/artwork=small/transparent=true/" seamless></iframe>');
  await expect(dialog.getByRole('status')).toHaveText('From Bandcamp');
  await dialog.getByLabel('Title, for people who cannot see it',{exact:true}).fill('Station recordings');await dialog.getByRole('button',{name:'Add video, music or map',exact:true}).click();
  const album=canvas.locator('figure.site-embed[data-embed="bandcamp"]');await expect(album).toHaveAttribute('data-embed-src','https://bandcamp.com/EmbeddedPlayer/album=1878862785/size=large/bgcol=ffffff/linkcol=0687f5/artwork=none/tracklist=false/transparent=true/');
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  const saved=await store.open(id);expect(saved.html).toContain('action="https://forms.example.org/station"');expect(saved.html).toContain('public-embed.js');
  // Publishing lists both, and waits until they are checked.
  const out=path.join(directory,'published');await mkdir(out);
  await (await publishPanel(page)).getByRole('button',{name:'Publish to folder',exact:true}).click();await page.getByLabel('Destination folder',{exact:true}).fill(out);
  await page.getByRole('button',{name:'Review file changes'}).click();
  const review=page.locator('[data-website-outgoing-review]');
  await expect(review).toContainText('A form whose 4 answers are sent to https://forms.example.org');await expect(review).toContainText('Station tour: A video, music player or map from YouTube, loaded only when a visitor asks');
  // Each provider of a page has its own line.
  await expect(review).toContainText('Station recordings: A video, music player or map from Bandcamp, loaded only when a visitor asks');
  await page.locator('[data-website-file-folder-confirm]').check();await expect(page.getByRole('button',{name:'Write reviewed files'})).toBeDisabled();
  await page.screenshot({path:test.info().outputPath('review.png')});
  await review.getByRole('checkbox').check();await page.getByRole('button',{name:'Write reviewed files'}).click();
  await expect(page.getByText('Edition written and verified.',{exact:true})).toBeVisible();
  expect(await readFile(path.join(out,'public-embed.js'),'utf8')).toBe(PUBLIC_EMBED_SCRIPT);
  // Published, the video is a card until the visitor asks for it; nothing is loaded from YouTube before.
  reader=await browser.newPage();const remote=[];
  await reader.route('https://www.youtube-nocookie.com/**',route=>{remote.push(route.request().url());return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Player</title>'});});
  await reader.goto(pathToFileURL(path.join(out,'index.html')).href);
  const card=reader.locator('figure.site-embed[data-embed="youtube"]');await expect(card.getByRole('button',{name:'Load from YouTube',exact:true})).toBeVisible();
  await expect(card).toContainText('Loading it sends your visit to YouTube');expect(remote).toEqual([]);
  await card.getByRole('button',{name:'Load from YouTube',exact:true}).click();
  const frame=card.locator('iframe');await expect(frame).toHaveAttribute('src','https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');await expect(frame).toHaveAttribute('sandbox','allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox');
  await expect(frame).toHaveAttribute('title','Station tour');
  // The Bandcamp player loads only when asked too, at its compact fixed height.
  await reader.route('https://bandcamp.com/**',route=>{remote.push(route.request().url());return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Player</title>'});});
  const music=reader.locator('figure.site-embed[data-embed="bandcamp"]');await music.getByRole('button',{name:'Load from Bandcamp',exact:true}).click();
  const player=music.locator('iframe');await expect(player).toHaveAttribute('title','Station recordings');
  expect(await player.evaluate(node=>Math.round(node.getBoundingClientRect().height))).toBe(120);
  expect(await reader.locator('form.site-form').getAttribute('action')).toBe('https://forms.example.org/station');
  expect(errors).toEqual([]);
 }finally{await reader?.close();await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
