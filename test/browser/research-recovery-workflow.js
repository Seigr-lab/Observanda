import {expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {startServer} from '../../src/server.js';
import {TestDeviceStore} from '../device-fixture.js';
import {readAccess,verifyAccess} from '../../src/access.js';
import {clearVault} from '../../src/encryption.js';
import {Workspace} from '../../src/storage.js';
import {LabBookStorage} from '../../src/lab-book-storage.js';
import {ResearchMaterials} from '../../src/research-materials.js';
import {contentBuffer} from '../../src/file-content.js';
import {preferences} from './preferences-helper.js';
import {openEvidence} from './record-editor-helper.js';

// A workspace is named after its folder; the rest of the saved book must match.
const sameBook=(actual,expected)=>expect({...actual.book,title:expected.book.title,revision:expected.book.revision,updatedAt:expected.book.updatedAt}).toEqual(expected.book);

// Projects and lab books keep their own access: the workspace's key or recovery key
// never opens them, so on a computer without their device grant each asks for its password.
export async function unlockOwners(page,{projectPassword,bookPassword}){
 const unlock=page.locator('#project-unlock-form');
 for(const [label,password] of [['Project password',projectPassword],['Lab book password',bookPassword]]){const input=unlock.getByLabel(label,{exact:true});await expect(input).toBeVisible();await input.fill(password);await unlock.getByRole('button',{name:'Unlock',exact:true}).click();await expect(input).toBeHidden();}
}

// Continue the app-authored journey without the owner's device identity,
// session cookies or key. Inspection uses only the exported recovery key
// and the lab book's own password.
export async function recoverResearch({browser,directory,root,recovery,before,beforeBook,projectId,labBookId,bookPath,owners,runId,protocol,files,analysis,analysisDoc,originalAnalysis,originalCalculation}){
 const deviceStore=new TestDeviceStore({file:path.join(directory,'replacement.device')}),preferencesFile=path.join(directory,'replacement.preferences');
 const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
 let app,vault,freshVault,bookVault,freshBookVault;const originalGrants=(await readAccess(root)).value.devices;
 const address=id=>'#/owners/'+projectId+'/books/'+labBookId+'/records/'+id;
 const launch=async(selected=root)=>{app=await startServer({root:selected,port:0,headless:true,deviceStore,preferencesFile});await page.goto(app.url);};
 try{
  await launch();await expect(page.getByRole('heading',{name:'Unlock workspace',exact:true})).toBeVisible();
  await page.getByText('Use a recovery key',{exact:true}).click();await page.getByLabel('Recovery key',{exact:true}).fill('incorrect recovery key');
  const denied=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/access/unlock');await page.getByRole('button',{name:'Unlock workspace',exact:true}).click();expect((await denied).status()).toBe(401);await expect(page.getByRole('heading',{name:'Unlock workspace',exact:true})).toBeVisible();
  await expect(page.locator('#main')).not.toContainText('Apparatus run one');
  await page.getByLabel('Recovery key',{exact:true}).fill(recovery);await page.getByRole('button',{name:'Unlock workspace',exact:true}).click();await expect(page.locator('.workspace-name')).toHaveText(path.basename(root));
  vault=await verifyAccess(await readAccess(root),'','',{deviceStore,recovery});const ws=new Workspace(root,vault);
  bookVault=await verifyAccess(await readAccess(path.join(root,bookPath)),'',owners.bookPassword,{deviceStore});const book=new LabBookStorage(path.join(root,bookPath),labBookId,bookVault),materials=new ResearchMaterials(book);
  sameBook(await ws.read(),before);expect((await book.read()).book).toEqual(beforeBook.book);await materials.verify();expect((await materials.read(protocol)).title).toBe('PRIVATE decoding method');
  expect((await materials.read(analysis)).content).toEqual(analysisDoc.content);expect(await materials.read(originalAnalysis)).toEqual(originalCalculation);
  await page.evaluate(hash=>location.hash=hash,address(runId)+'/read');await unlockOwners(page,owners);await expect(page.locator('.record-reader')).toContainText('Three records decoded');
  const dialog=page.locator('#dialog');await page.locator('.record-reader [data-action="attempt-open-ref"]').filter({hasText:'PRIVATE decoding method'}).first().click();
  await expect(dialog).toContainText('Compare the returned bytes with the declared reference.');await expect(dialog).not.toContainText('PRIVATE revised decoding method');await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await openEvidence(page);await expect(dialog.locator('.material-file-summary')).toHaveCount(files.size);
  for(const [name,bytes] of files){const downloading=page.waitForEvent('download');await dialog.getByRole('link',{name:'Download '+name,exact:true}).click();expect(await readFile(await (await downloading).path())).toEqual(bytes);}
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  // Enrollment must be explicit; possession of a recovery key alone must not
  // silently alter the workspace's device grants.
  expect((await readAccess(root)).value.devices).toEqual(originalGrants);
  await preferences(page,'Storage & access');await page.getByRole('button',{name:'Manage workspace access',exact:true}).click();
  await page.getByRole('button',{name:'Authorize this device for passwordless access',exact:true}).click();await expect(dialog).toContainText('2 authorized devices');await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await app.close();app=null;await context.clearCookies();await launch();await expect(page.locator('.workspace-name')).toHaveText(path.basename(root));
  await page.evaluate(hash=>location.hash=hash,address(runId));await unlockOwners(page,owners);await expect(page.getByRole('heading',{level:1,name:'Apparatus run one',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Edit record title',exact:true}).click();const titleDialog=page.locator('dialog[open]');await titleDialog.getByLabel('Record title',{exact:true}).fill('Continued after independent-profile recovery');await titleDialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(titleDialog).toHaveCount(0);
  const continued=(await book.read()).book.entries.find(record=>record.id===runId);expect(continued.title).toBe('Continued after independent-profile recovery');expect(continued.attempt).toEqual(beforeBook.book.entries.find(record=>record.id===runId).attempt);
  expect(await materials.read(originalAnalysis)).toEqual(originalCalculation);expect((await materials.read(analysis)).content).toEqual(analysisDoc.content);
  const successor=path.join(directory,'fresh-key-successor'),password='synthetic successor password',saved=await ws.read(),savedBook=await book.read();
  await preferences(page,'Storage & access');await page.getByRole('button',{name:'Manage workspace access',exact:true}).click();await page.getByText('Continue with a different group',{exact:true}).click();await page.getByRole('button',{name:'Create private successor',exact:true}).click();
  await dialog.getByLabel('Workspace folder',{exact:true}).fill(successor);await dialog.getByLabel('Workspace password',{exact:true}).fill(password);await dialog.getByLabel('Confirm password',{exact:true}).fill(password);
  await dialog.getByRole('button',{name:'Review encrypted copy',exact:true}).click();
  const rekeyed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/storage/encrypt',{timeout:60000});
  await dialog.getByRole('button',{name:'Encrypt and use this copy',exact:true}).click();expect((await rekeyed).ok()).toBe(true);await expect(dialog).not.toBeVisible({timeout:60000});
  const access=await readAccess(successor);expect(access.value.vaultId).not.toBe(vault.id);expect(access.value.devices).toEqual([]);expect(access.value.recovery).toBeNull();
  await expect(verifyAccess(access,'','',{deviceStore,recovery})).rejects.toMatchObject({code:'ACCESS_DENIED'});freshVault=await verifyAccess(access,'',password,{deviceStore});
  freshBookVault=await verifyAccess(await readAccess(path.join(successor,bookPath)),'',owners.bookPassword,{deviceStore});
  const fresh=new Workspace(successor,freshVault),freshBook=new LabBookStorage(path.join(successor,bookPath),labBookId,freshBookVault),freshMaterials=new ResearchMaterials(freshBook);sameBook(await fresh.read(),saved);expect((await freshBook.read()).book).toEqual(savedBook.book);await freshMaterials.verify();
  expect(await freshMaterials.read(originalAnalysis)).toEqual(originalCalculation);expect((await freshMaterials.read(protocol)).title).toBe('PRIVATE decoding method');
  // The earlier workspace is read only once the app no longer has the successor open.
  await app.close();app=null;expect(await ws.read()).toEqual(saved);expect(await book.read()).toEqual(savedBook);await context.clearCookies();await launch(successor);await expect(page.getByRole('heading',{name:'Unlock workspace',exact:true})).toBeVisible();
  await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Unlock workspace',exact:true}).click();await expect(page.locator('.workspace-name')).toHaveText(path.basename(successor));
  await page.evaluate(hash=>location.hash=hash,address(runId)+'/read');await unlockOwners(page,owners);await expect(page.locator('.record-reader')).toContainText('Continued after independent-profile recovery');await openEvidence(page);
  for(const [name,bytes] of files){const download=page.waitForEvent('download');await dialog.getByRole('link',{name:'Download '+name,exact:true}).click();expect(await readFile(await (await download).path())).toEqual(bytes);}
  expect(errors).toEqual([]);
 }finally{await context.close();await app?.close();clearVault(vault);clearVault(freshVault);clearVault(bookVault);clearVault(freshBookVault);}
}
