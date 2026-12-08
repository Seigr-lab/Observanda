import {recoveryKey} from '../../src/security/keyring.js';
import {catalogueBinding,CATALOGUE_ARCHIVE} from '../../src/postgres-activation.js';
import {inspectArchivedOwnerDirectory} from '../../src/owner-directory-archive.js';
import {hashWorkspaceFile} from '../../src/workspace-inventory.js';
import {test,expect} from '@playwright/test';
import {projectContent} from '../lab-book-fixture.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import assert from 'node:assert/strict';
import {mkdtemp,rm,access} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {startServer} from '../../src/server.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {initializeProjectLocation,ProjectStorage} from '../../src/project-storage.js';
import {ProjectRegistry} from '../../src/project-registry.js';
import {createWorkspaceAccess,takeCreatedVault,readAccess} from '../../src/access.js';
import {Workspace,atomicWrite,serialize} from '../../src/storage.js';
import {workspaceCommands} from './preferences-helper.js';

test('set independent project passwords and export a complete portable workspace from one action',async({page})=>{
 test.setTimeout(180000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-portable-owners-ui-')),owner=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(owner),vaults=[];let app;
 try{
  const f=await encryptedFixture(path.join(directory,'workspace'),createNotebook('A closer look'));vaults.push(f.vault);const workspaceId=(await f.workspace.outline()).metadata.id,registry=new ProjectRegistry(f.workspace,workspaceId),projects=[];
  for(const root of [path.join(f.workspace.root,'Independent Project'),path.join(f.workspace.root,'Nested Project')]){const research=projectContent(path.basename(root)),keys=await createWorkspaceAccess('','',f.deviceStore),vault=takeCreatedVault(keys);vaults.push(vault);const storage=await initializeProjectLocation(root,research.projects[0].id,research,keys,vault);await registry.attach(storage,{expected:(await registry.read()).revision});projects.push(storage);}
  const kit=recoveryKey((await readAccess(f.workspace.root)).value,f.vault);await atomicWrite(path.join(f.workspace.root,'.observanda/access.json'),serialize(kit.value));
  app=await startServer({root:f.workspace.root,port:0,headless:true,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences')});await page.goto(app.url);await expect(page.locator('.workspace-name')).toHaveText(path.basename(f.workspace.root),{timeout:60000});
  for(const project of projects){await page.goto(app.origin+'/#/owners/'+project.projectId+'/projects/'+project.projectId);const section=page.locator('[data-project-access="'+project.projectId+'"]');const group=section.locator('summary',{hasText:'Project access'});await expect(group).toBeVisible({timeout:30000});await group.click();await section.getByLabel('Project password',{exact:true}).fill('Portable project password');await section.getByLabel('Confirm project password',{exact:true}).fill('Different project password');await section.getByRole('button',{name:'Save project password'}).click();expect(await section.getByLabel('Confirm project password',{exact:true}).evaluate(input=>input.validity.customError)).toBe(true);await section.getByLabel('Confirm project password',{exact:true}).fill('Portable project password');await section.getByRole('button',{name:'Save project password'}).click();await expect(section).toContainText('Project password saved.');await expect(page.locator('#project-unlock-form')).toHaveCount(0);}
  await workspaceCommands(page);await page.getByRole('button',{name:'Create portable workspace copy',exact:true}).click();const dialog=page.locator('#dialog'),destination=path.join(directory,'Portable Workspace 1');await dialog.getByLabel('Workspace folder',{exact:true}).fill(destination);await dialog.getByText('Use a recovery key',{exact:true}).click();await dialog.getByLabel('Recovery key',{exact:true}).fill(kit.recovery);await dialog.getByRole('button',{name:'Create verified portable copy',exact:true}).click();await expect(dialog.getByRole('heading',{name:'Portable copy ready'})).toBeVisible({timeout:120000});
  await expect(page.locator('.workspace-name')).toHaveText(path.basename(f.workspace.root));// Read the exported registry from its archive: opening the copy would restore
  // its database and bind it to this installation, which a portable copy must not be.
  const exported=new Workspace(destination,f.vault),entries=await inspectArchivedOwnerDirectory(new ProjectRegistry(exported,workspaceId),await hashWorkspaceFile(path.join(destination,CATALOGUE_ARCHIVE),{reportProgress:false}),async view=>(await Array.fromAsync(view.entries())).map(row=>row.entry));expect(entries).toHaveLength(2);
  for(const root of [destination,...entries.map(entry=>entry.root)]){expect(await catalogueBinding(root)).toBe(null);await access(path.join(root,CATALOGUE_ARCHIVE));await expect(access(path.join(root,'.observanda/postgresql'))).rejects.toMatchObject({code:'ENOENT'});}
  for(const project of projects)await project.read();
 }finally{await page.close();await app?.close();await owner.close();detach();await Promise.all(vaults.map(clearVault));assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('observanda-portable-owners-ui-'));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
