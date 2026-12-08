import {test,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {testServer,TestDeviceStore} from '../device-fixture.js';
import {createWorkspaceAccess,takeCreatedVault} from '../../src/access.js';
import {initializeLocation} from '../../src/locations.js';
import {Workspace} from '../../src/storage.js';
import {createNotebook} from '../../src/model.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {ProjectRegistry} from '../../src/project-registry.js';
import {ProjectStorage} from '../../src/project-storage.js';
import {LabBookStorage} from '../../src/lab-book-storage.js';
import {LabBookDeletions} from '../../src/lab-book-deletion.js';
import {LabBookRegistry} from '../../src/lab-book-registry.js';
import {readAccess,verifyAccess} from '../../src/access.js';
import {clearVault} from '../../src/encryption.js';
import {newRecordOpened,setNewRecordTitle,openRecordWriting,saveRecordValue} from './record-editing-helper.js';

for(const deviceAvailable of [true,false])test('nested lab books retain independent authoring through navigation and reload '+(deviceAvailable?'with device protection':'with passwords and no device protection'),async({page})=>{
 test.setTimeout(240000);page.setDefaultTimeout(15000);
 const originalStop=LabBookDeletions.prototype.stopDatabase,password=deviceAvailable?'':'Disposable owner password 123!';
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-book-ui-')),provider=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(provider),vaults=[];let app,release,busy;const trace=[];
 try{
  const model=createNotebook('Research Workspace 1'),deviceStore=new TestDeviceStore({file:path.join(directory,'device.key'),...(!deviceAvailable?{protector:{available:()=>false}}:{})}),access=await createWorkspaceAccess('',password,deviceStore),vault=takeCreatedVault(access),root=path.join(directory,model.title);vaults.push(vault);await initializeLocation(root,model,access,vault);const f={workspace:new Workspace(root,vault),deviceStore,vault};const registry=new ProjectRegistry(f.workspace,model.id),errors=[],writes=[];
  app=await testServer({root:f.workspace.root,deviceStore:f.deviceStore,port:0,headless:true,preferencesFile:path.join(directory,'preferences.json')});
  page.on('pageerror',error=>{errors.push(error.message);trace.push({error:error.message});});page.on('request',request=>{if(request.url().includes('/api/'))trace.push({request:new URL(request.url()).pathname});});page.on('response',response=>{if(response.url().includes('/api/'))trace.push({response:new URL(response.url()).pathname,status:response.status()});});page.on('response',async response=>{if(response.status()>=400&&response.url().includes('/api/'))console.log('Rejected test request',new URL(response.url()).pathname,response.status(),await response.text());});page.on('request',request=>{if(request.method()==='POST'&&/research\/(?:records\/(?:save|writing\/save)|drafts\/review\/apply)$/.test(request.url()))writes.push(new URL(request.url()).pathname);});
  await page.goto(app.url);if(password){await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Unlock workspace',exact:true}).click();}await expect(page.getByRole('button',{name:'Preferences',exact:true})).toBeVisible();
  await page.locator('#workspace-navigation [data-action=projects]').click();await page.locator('main').getByRole('button',{name:'New project',exact:true}).click();
  const dialog=page.locator('#dialog');await dialog.getByLabel('Name',{exact:true}).fill('Field Project 1');await expect(dialog.locator('[name=projectPath]')).toHaveCount(0);if(password){await expect(dialog.locator('[name=projectPassword]')).toHaveAttribute('required','');await dialog.locator('[name=projectPassword]').fill(password);}await dialog.getByRole('button',{name:'Create project',exact:true}).click();await expect(dialog).not.toBeVisible({timeout:60000});
  const entry=(await registry.read()).value.projects[0];expect(entry.root).toBe(path.join(f.workspace.root,'Field Project 1'));
  const key=await verifyAccess(await readAccess(entry.root),'',password,{deviceStore:f.deviceStore});vaults.push(key);const project=new ProjectStorage(entry.root,entry.projectId,key),books=new LabBookRegistry(project);
  async function createBook(name){await page.locator('main').getByRole('button',{name:'New lab book',exact:true}).click();await dialog.getByLabel('Lab book name',{exact:true}).fill(name);await dialog.getByLabel('Lab book template',{exact:true}).selectOption('blank');if(password){
   await expect(dialog.locator('form')).toHaveAttribute('data-no-draft','');await expect(dialog.getByLabel('Lab book password',{exact:true})).toHaveAttribute('required','');
   await dialog.getByLabel('Lab book password',{exact:true}).fill(password);await dialog.getByLabel('Confirm lab book password',{exact:true}).fill('Different disposable password');await dialog.getByRole('button',{name:'Create lab book',exact:true}).click();
   await expect(dialog).toBeVisible();expect(await dialog.locator('[name=bookConfirmPassword]').evaluate(input=>input.validationMessage)).toBe('The passwords do not match.');
   await dialog.getByLabel('Confirm lab book password',{exact:true}).fill(password);
  }await dialog.getByRole('button',{name:'Create lab book',exact:true}).click();await expect(dialog).not.toBeVisible({timeout:60000});await expect(page.locator('main h1')).toHaveText(name);return (await books.list()).items.find(book=>book.directory===name);}
  const first=await createBook('Field Book 1');expect(first.root).toBe(path.join(entry.root,'Field Book 1'));
  await page.locator('#workspace-navigation [data-action=open-project][data-id="'+entry.projectId+'"]').click();await expect(page.locator('main h1')).toHaveText('Field Project 1',{timeout:15000});
  const second=await createBook('Field Book 2'),firstKey=await verifyAccess(await readAccess(first.root),'',password,{deviceStore:f.deviceStore});vaults.push(firstKey);const sibling=new LabBookStorage(first.root,first.labBookId,firstKey);
  let entered;const ready=new Promise(resolve=>entered=resolve),held=new Promise(resolve=>release=resolve);busy=project.withLock(()=>sibling.withLock(async()=>{entered();await held;}));await ready;
  await page.getByRole('button',{name:'New record',exact:true}).click();await page.getByRole('button',{name:'Create observation',exact:true}).click();
  await newRecordOpened(page);await setNewRecordTitle(page,'Recorded observation');const summary=await openRecordWriting(page);await summary.locator('.ProseMirror').fill('An independently saved observation.');await saveRecordValue(summary);
  const save=page.getByRole('button',{name:'Save record',exact:true}),applied=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/research/drafts/review/apply'));await save.click();const response=await applied;expect(response.ok()).toBe(true);
  // The save has finished once the saved record's page replaces the new record's.
  await expect(save).toHaveCount(0,{timeout:30000});await expect(page.getByRole('heading',{name:'Recorded observation',exact:true})).toBeVisible();
  release();await busy;busy=null;release=null;
  const secondKey=await verifyAccess(await readAccess(second.root),'',password,{deviceStore:f.deviceStore});vaults.push(secondKey);const selected=new LabBookStorage(second.root,second.labBookId,secondKey);
  const saved=(await selected.read()).book;expect(saved.entries).toHaveLength(1);expect(saved.entries[0].title).toBe('Recorded observation');expect((await sibling.read()).book.entries).toHaveLength(0);expect((await project.read()).book.entries).toHaveLength(0);expect((await f.workspace.read()).book.entries).toHaveLength(0);if(password){expect(JSON.stringify(saved)).not.toContain(password);expect(JSON.stringify((await project.read()).book)).not.toContain(password);}
  expect(writes.length).toBeGreaterThan(0);expect(writes.every(route=>route.startsWith('/api/projects/'+entry.projectId+'/lab-books/'+second.labBookId+'/'))).toBe(true);
  expect(new URL(page.url()).hash).toContain('/books/'+second.labBookId+'/');await page.reload();await expect(page.locator('main h1')).toHaveText('Recorded observation',{timeout:15000});expect(new URL(page.url()).hash).toContain('/books/'+second.labBookId+'/');
  await page.getByRole('button',{name:'Preferences',exact:true}).click();await expect(page.getByLabel('Workspace name',{exact:true})).toHaveValue('Research Workspace 1');
  await page.goBack();await expect(page.locator('main h1')).toHaveText('Recorded observation',{timeout:15000});
  await page.locator('#workspace-navigation [data-action=filter-notebook][data-id="'+first.labBookId+'"]').click();await expect(page.locator('main h1')).toHaveText('Field Book 1',{timeout:15000});await expect(page.locator('main')).not.toContainText('Recorded observation');
  await page.getByRole('button',{name:'Lab book settings',exact:true}).click();await dialog.getByLabel('Lab book name',{exact:true}).fill('Field observations 1');await dialog.getByRole('button',{name:'Save lab book',exact:true}).click();await expect(dialog).not.toBeVisible({timeout:60000});await expect(page.locator('main h1')).toHaveText('Field observations 1');
  expect((await books.locate(first.labBookId)).root).toBe(path.join(entry.root,'Field observations 1'));await page.reload();await expect(page.locator('main h1')).toHaveText('Field observations 1',{timeout:15000});
  let interrupted=false;LabBookDeletions.prototype.stopDatabase=async function(...args){if(!interrupted&&this.labBookId===first.labBookId){interrupted=true;throw new Error('Test interruption before deleting files');}return originalStop.apply(this,args);};
  await page.getByRole('button',{name:'Lab book settings',exact:true}).click();await dialog.getByRole('button',{name:'Delete lab book',exact:true}).click();await dialog.getByRole('button',{name:'Delete lab book',exact:true}).click();await expect(dialog).not.toBeVisible({timeout:60000});await expect(page.locator('main h1')).toHaveText('Field Project 1');
  await expect(page.getByRole('button',{name:'Finish deleting',exact:true})).toBeVisible({timeout:15000});
  await page.reload();await expect(page.getByRole('button',{name:'Finish deleting',exact:true})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Finish deleting',exact:true}).click();await expect(page.locator('[data-lab-book-deletions]')).toBeHidden({timeout:60000});
  await expect(page.locator('#main [data-owned-activity] [data-error]:visible')).toHaveCount(0,{timeout:10000});
  const activities=await page.evaluate(async()=>(await(await fetch('/api/activity')).json()).operations);expect(activities.filter(item=>item.kind.includes('/storage/delete')&&item.state==='failed').every(item=>item.resolvedAt)).toBe(true);
  expect((await books.list()).items.map(book=>book.labBookId)).toEqual([second.labBookId]);expect((await selected.read()).book.entries[0].title).toBe('Recorded observation');
  await page.locator('#workspace-navigation [data-action=filter-notebook][data-id="'+second.labBookId+'"]').click();await expect(page.locator('main h1')).toHaveText('Field Book 2',{timeout:15000});
  const accessPanel=page.locator('[data-lab-book-access]');await accessPanel.locator('summary').click();await expect(accessPanel.getByLabel('New lab book password',{exact:true})).toBeVisible();
  // Changing a protected lab book's password asks for its current password first.
  await accessPanel.getByLabel('Username',{exact:true}).fill('Researcher');const current=accessPanel.getByLabel('Current password',{exact:true});if(await current.count())await current.fill(password);await accessPanel.getByLabel('New lab book password',{exact:true}).fill('Disposable passphrase 739!');await accessPanel.getByLabel('Confirm password',{exact:true}).fill('Disposable passphrase 739!');await accessPanel.getByRole('button',{name:'Save lab book password',exact:true}).click();await expect(accessPanel).toContainText('Lab book password saved.');
  await accessPanel.getByRole('button',{name:'Lock lab book',exact:true}).click();await expect(page.locator('main h1')).toHaveText('Field Project 1',{timeout:15000});
  await page.locator('#workspace-navigation [data-action=filter-notebook][data-id="'+second.labBookId+'"]').click();await expect(dialog.getByRole('heading',{name:'Unlock lab book',exact:true})).toBeVisible();
  await dialog.getByLabel('Username',{exact:true}).fill('Researcher');await dialog.getByLabel('Lab book password',{exact:true}).fill('Disposable passphrase 739!');await dialog.getByRole('button',{name:'Unlock',exact:true}).click();await expect(dialog).not.toBeVisible();await expect(page.locator('main h1')).toHaveText('Field Book 2',{timeout:15000});await expect(page.locator('main')).toContainText('Recorded observation');
  await page.screenshot({path:test.info().outputPath('independent-lab-books.png'),fullPage:true});expect(errors).toEqual([]);
 }catch(error){console.log(JSON.stringify({trace:trace.slice(-35),url:page.url(),notice:await page.locator('#notice').innerText()}));await test.info().attach('browser-state',{body:JSON.stringify({page:await page.locator('body').innerText(),url:page.url()}),contentType:'application/json'});await page.screenshot({path:test.info().outputPath('browser-failure.png'),fullPage:true});throw error;}finally{LabBookDeletions.prototype.stopDatabase=originalStop;release?.();await busy;await page.close();await app?.close();await provider.close();detach();await Promise.all(vaults.map(clearVault));assert.equal(path.dirname(path.resolve(directory)),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-book-ui-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
