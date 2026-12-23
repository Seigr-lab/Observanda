import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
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

// The media organizer beside the page: the website's pictures and files with where each is used,
// found by use, deleted when nothing uses them, and reached from the picture chooser too.
const svg=colour=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30" width="400" height="300"><rect width="40" height="30" fill="'+colour+'"/></svg>';
const page=(title,body)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+title+'</title><link rel="stylesheet" href="style.css"></head><body><main><h1>'+title+'</h1>'+body+'</main></body></html>';

test('the media organizer shows where media is used and deletes what nothing uses',async({page:browser})=>{
 test.setTimeout(150000);browser.setDefaultTimeout(15000);await browser.setViewportSize({width:1366,height:720});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-media-organizer-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Media'));
  await new WebsiteFileStore(fixture.workspace).importFiles(randomUUID(),{name:'Apiary',files:new Map([
   ['index.html',page('Hives','<img alt="Hive" src="pictures/hive.svg"><p><a href="files/report.pdf">Report</a></p>')],['about.html',page('About','<img alt="Meadow" src="pictures/meadow.svg">')],
   ['style.css','body{margin:0;font:16px/1.5 sans-serif}main{padding:24px}img{max-width:100%;height:auto}'],
   ['pictures/hive.svg',svg('#456')],['pictures/meadow.svg',svg('#585')],['pictures/old-hive.svg',svg('#a54')],['pictures/old-banner.svg',svg('#a85')],
   ['files/report.pdf','%PDF-1.4 report'],['files/notes.pdf','%PDF-1.4 notes']])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];browser.on('pageerror',e=>errors.push(e.message));
  await browser.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=browser.frameLocator('#website-files-canvas'),organizer=browser.locator('.website-media-files');
  await expect(canvas.locator('h1')).toHaveText('Hives',{timeout:60000});
  await browser.getByRole('button',{name:'Media library',exact:true}).click();
  await expect(organizer.getByRole('heading',{name:'Media library',exact:true})).toBeVisible();
  await expect(organizer.getByText(/^6 files · 3 not used \(/)).toBeVisible();
  const row=name=>organizer.locator('.website-media-file').filter({has:browser.locator('strong',{hasText:new RegExp('^'+name.replace('.','\\.')+'$')})});
  await expect(row('hive.svg')).toContainText('Used on:');await expect(row('hive.svg').getByRole('checkbox')).toHaveCount(0);
  await expect(row('report.pdf')).toContainText('File');await expect(row('old-hive.svg')).toContainText('Not used');
  await browser.screenshot({path:test.info().outputPath('1-organizer.png')});
  // Only what nothing uses, then all of it selected and deleted after confirming.
  await organizer.getByLabel('Use',{exact:true}).selectOption('unused');
  await expect(organizer.locator('.website-media-file')).toHaveCount(3);
  await organizer.getByRole('button',{name:'Select all not used here',exact:true}).click();
  const remove=organizer.getByRole('button',{name:'Delete selected (3)',exact:true});await expect(remove).toBeEnabled();
  await browser.screenshot({path:test.info().outputPath('2-selected.png')});
  await remove.click();const confirm=browser.getByRole('dialog',{name:/^Delete the selected files \(3\) from this website\?/});
  await confirm.getByRole('button',{name:'Delete',exact:true}).click();
  // The result is said in the panel, beside the list; the editor bar keeps to one row.
  await expect(organizer.getByRole('status')).toHaveText('Files deleted: 3. No media matches.');
  expect(await browser.locator('.website-editor-bar').evaluate(bar=>bar.getBoundingClientRect().height<80)).toBe(true);
  await organizer.getByLabel('Use',{exact:true}).selectOption('all');
  await expect(organizer.getByText('3 files, all in use',{exact:true})).toBeVisible();
  // A page that uses a picture opens from the organizer.
  await row('meadow.svg').getByRole('button',{name:'Open the page About',exact:true}).click();
  await expect(canvas.locator('h1')).toHaveText('About',{timeout:30000});await expect(organizer).toHaveCount(0);
  // The picture chooser opens the organizer too.
  await canvas.locator('img').click();await browser.getByRole('tab',{name:'Content',exact:true}).click();await browser.getByRole('button',{name:'Replace picture',exact:true}).click();
  const chooser=browser.getByRole('dialog',{name:'Pictures in this website'});await expect(chooser.getByRole('radio')).toHaveCount(2);
  await chooser.getByRole('button',{name:'Organize media',exact:true}).click();await expect(chooser).toHaveCount(0);
  await expect(organizer.getByText('3 files, all in use',{exact:true})).toBeVisible();
  // An imported file is renamed, and the page that links to it follows.
  await row('report.pdf').getByRole('button',{name:'Rename report.pdf',exact:true}).click();
  const fileName=organizer.getByLabel('File name, with its folder',{exact:true});await expect(fileName).toBeFocused();await expect(fileName).toHaveValue('files/report.pdf');
  await fileName.fill('files/annual-report.pdf');await browser.screenshot({path:test.info().outputPath('4-rename.png')});
  await organizer.getByRole('button',{name:'Save name',exact:true}).click();
  await expect(organizer.getByRole('status')).toContainText('Renamed to files/annual-report.pdf.');
  await expect(row('annual-report.pdf')).toContainText('Used on: Hives');await expect(row('report.pdf')).toHaveCount(0);
  // The picture on the open page is replaced by another; the page shows the new one at once.
  await row('meadow.svg').getByRole('button',{name:'Replace meadow.svg',exact:true}).click();
  await organizer.getByLabel('Choose the new file',{exact:true}).setInputFiles({name:'field.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg('#2a7'))});
  await expect(organizer.getByText(/^Chosen: field\.svg \(/)).toBeVisible();await browser.screenshot({path:test.info().outputPath('5-replace.png')});
  await organizer.getByRole('button',{name:'Replace the file',exact:true}).click();
  await expect(organizer.getByRole('status')).toContainText('Replaced with field.svg.');
  await expect(canvas.locator('img')).toHaveAttribute('src',/^pictures\/[a-f0-9-]{36}\.svg$/);await expect(canvas.locator('img')).toHaveAttribute('alt','Meadow');
  // The new picture is called by the old one's name, and can be given a name of its own.
  await row('meadow.svg').getByRole('button',{name:'Rename meadow.svg',exact:true}).click();
  const shownName=organizer.getByLabel('Name shown in the editor',{exact:true});await expect(shownName).toHaveValue('meadow.svg');
  await shownName.fill('Meadow in June');await organizer.getByRole('button',{name:'Save name',exact:true}).click();
  await expect(organizer.getByRole('status')).toContainText('Named Meadow in June.');
  await expect(row('Meadow in June')).toContainText('Used on: About');
  // The page read again after the change is shown, with the new picture.
  await expect(canvas.locator('h1')).toBeVisible();await expect(canvas.locator('img')).toBeVisible();
  await browser.locator('#website-files-canvas').screenshot({path:test.info().outputPath('6-page.png')});
  await expect(organizer.getByText('3 files, all in use',{exact:true})).toBeVisible();
  // The panel fits beside the page: nothing scrolls sideways.
  expect(await organizer.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  await browser.screenshot({path:test.info().outputPath('3-after.png')});
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
