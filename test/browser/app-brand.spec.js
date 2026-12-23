import {sessionRequest} from './session-fixture.js';
import {test,expect} from '@playwright/test';
import {preferences} from './preferences-helper.js';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {upgradeNotebook,createNotebook} from '../../src/model.js';
import {startServer} from '../../src/server.js';
import {clearVault} from '../../src/encryption.js';
import {encryptedFixture} from './encrypted-fixture.js';

test('the living logo takes the theme\'s colours and the browser icon follows the system setting',async({page})=>{
 test.setTimeout(90000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-brand-'));
 const {workspace,vault,deviceStore}=await encryptedFixture(directory,upgradeNotebook(createNotebook('A closer look')));
 const app=await startServer({root:workspace.root,deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto(app.url);const logo=page.locator('#main-navigation svg.app-logo');await expect(logo).toBeVisible();
  // One file holds both layers; the page and the browser icon use it.
  const response=await sessionRequest(page,'get',app.origin+'/observanda.svg');
  expect(response.status()).toBe(200);expect(response.headers()['content-type']).toContain('image/svg+xml');
  const file=await response.body();expect(file).toEqual(await readFile('desktop/icon.svg'));expect(file.toString()).toContain('id="ink"');expect(file.toString()).toContain('id="eyes"');
  for(const variant of ['black','white'])expect((await sessionRequest(page,'get',app.origin+'/observanda-'+variant+'.svg')).status()).toBe(404);
  expect(await page.evaluate(()=>[...document.querySelectorAll('link[rel="icon"]')].map(link=>new URL(link.href).pathname))).toEqual(['/observanda.svg']);
  // Each layer's colour, as the page computes it for the drawn copy.
  const colours=()=>logo.evaluate(svg=>{const style=getComputedStyle(svg);return {ink:style.getPropertyValue('--logo-ink').trim(),eyes:style.getPropertyValue('--logo-eyes').trim(),text:getComputedStyle(document.documentElement).getPropertyValue('--ui-text').trim()};});
  const light=await colours();expect(light.eyes).toBe('transparent');expect(light.ink).not.toBe('transparent');
  // The app's own theme sets the surface; the artwork follows it.
  const set=async(key,value)=>page.locator('[data-app-theme="'+key+'"]').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await preferences(page,'App appearance');await page.getByRole('region',{name:'App theme',exact:true}).getByRole('button',{name:'Create my own theme',exact:true}).click();
  await set('surface','#17283f');await set('text','#ffffff');await set('muted','#bac6d8');
  // On a dark surface the eye-whites take the text colour and the ink lets the surface through.
  await expect.poll(async()=>(await colours()).ink).toBe('transparent');expect((await colours()).eyes).not.toBe('transparent');
  await page.waitForTimeout(500);await page.locator('#main-navigation .brand').screenshot({path:test.info().outputPath('logo-dark-surface.png')});
  await page.getByRole('button',{name:'Save app settings',exact:true}).click();await expect(page.locator('main [data-interface-status]')).toContainText('Saved on this computer');
  await page.reload();await expect(logo).toBeVisible();await expect.poll(async()=>(await colours()).ink).toBe('transparent');
  await set('surface','#ffffff');await set('text','#17283f');
  await expect.poll(async()=>(await colours()).eyes).toBe('transparent');expect((await colours()).ink).not.toBe('transparent');
  await page.waitForTimeout(500);await page.locator('#main-navigation .brand').screenshot({path:test.info().outputPath('logo-light-surface.png')});
  expect(errors).toEqual([]);
 }finally{await app.close();await clearVault(vault);await rm(directory,{recursive:true,force:true});}
});
