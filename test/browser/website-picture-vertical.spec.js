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

// A picture in a column beside a longer text: the row is as tall as the text, and the picture is
// placed at the top, middle or bottom of it. A picture as tall as its row has nowhere to move.
const words='<p>'+'Words that make this column taller than the picture beside it. '.repeat(30)+'</p>';
const html='<!doctype html><html lang="en"><head><title>Rows</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style.css"></head><body><main>'+
 '<div class="website-columns"><div>'+words+'</div><div><figure><img alt="Mark" src="mark.svg"><figcaption>The mark.</figcaption></figure></div></div>'+
 '<div class="website-columns"><div><p>Short.</p></div><div><img class="tall" alt="Tall" src="mark.svg"></div></div></main></body></html>';
const css='body{margin:0;font:17px/1.5 Georgia,serif}main{max-width:60rem;margin:auto;padding:24px}img{max-width:100%;height:auto}figure{margin:0}.website-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}';
const mark='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200"><rect width="400" height="200" fill="#456"/></svg>';

test('a picture beside longer text is placed at the top, middle or bottom of its row',async({page})=>{
 test.setTimeout(120000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1904,height:960});
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-vertical-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 try{
  fixture=await encryptedFixture(directory,createNotebook('Picture rows'));
  await new WebsiteFileStore(fixture.workspace).importFiles(randomUUID(),{name:'Rows',files:new Map([['index.html',html],['style.css',css],['mark.svg',mark]])});
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile:path.join(directory,'preferences.json'),port:0});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin+'/?view=website#'+app.launchToken);
  const canvas=page.frameLocator('#website-files-canvas'),size=page.locator('[data-picture-size]'),picture=canvas.locator('figure img');
  // Where the picture with its caption stands in its row: 0 at the top, 1 at the bottom.
  const at=()=>picture.evaluate(node=>{const part=node.closest('figure'),row=node.closest('.website-columns').getBoundingClientRect(),r=part.getBoundingClientRect();return Math.round((r.top-row.top)/Math.max(1,row.height-r.height)*100)/100;});
  await picture.click();await expect(size).toBeVisible();
  const choice=name=>size.getByRole('group',{name:'Vertical position',exact:true}).getByRole('button',{name,exact:true});
  await expect(size.getByRole('heading',{name:'Vertical position',exact:true})).toBeVisible();
  await expect(choice('Top')).toHaveAttribute('aria-pressed','true');expect(await at()).toBe(0);
  await choice('Bottom').click();await expect.poll(at).toBe(1);await expect(choice('Bottom')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:test.info().outputPath('bottom.png')});
  await choice('Middle').click();await expect.poll(at).toBe(.5);await expect(choice('Middle')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:test.info().outputPath('middle.png')});
  // The text beside it stays where it was; one undo step returns the picture to the bottom.
  expect(await canvas.locator('.website-columns').first().locator('p').evaluate(node=>node.getBoundingClientRect().top-node.closest('.website-columns').getBoundingClientRect().top)).toBeLessThan(20);
  await page.getByRole('button',{name:'Undo',exact:true}).click();await expect.poll(at).toBe(1);
  await picture.click();await choice('Top').click();await expect.poll(at).toBe(0);await expect(choice('Top')).toHaveAttribute('aria-pressed','true');
  // It is kept with the website.
  await page.getByRole('button',{name:'Save website',exact:true}).click();await expect(page.locator('[data-website-files-status]')).toHaveText('Website saved.');
  await expect(page.getByText("Observanda's service did not answer")).toHaveCount(0);
  // A picture taller than the text beside it fills its row: the choices say why they cannot be used.
  await canvas.locator('img.tall').click();await expect(choice('Middle')).toBeDisabled();
  await expect(size.locator('[data-picture-height-note]')).toContainText('no room to move it up or down');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
