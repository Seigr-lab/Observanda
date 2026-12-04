import {test,expect} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {encryptedFixture} from './encrypted-fixture.js';
import {sampleNotebook} from '../../src/sample.js';
import {startServer} from '../../src/server.js';
import {clearVault} from '../../src/encryption.js';
import {preferences} from './preferences-helper.js';

// A port nothing listens on, so the sign-in fails at once without reaching any real server.
async function closedPort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const {port}=server.address();await new Promise(resolve=>server.close(resolve));return port;}

test('the author sets up an FTP login named like an address and checks it with the password just typed',async({page})=>{
 test.setTimeout(120000);
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-server-logins-ui-')),f=await encryptedFixture(directory,sampleNotebook()),port=await closedPort();
 const app=await startServer({root:f.workspace.root,port:0,headless:true,deviceStore:f.deviceStore,preferencesFile:path.join(directory,'preferences.json')});
 try{
  await page.goto(app.url);await preferences(page,'Integrations');
  const logins=page.locator('#server-logins');
  await logins.getByRole('button',{name:'Add server login',exact:true}).click();
  // Hosting companies often name FTP accounts after an address.
  await logins.getByLabel('Name',{exact:true}).fill('Hosting');await logins.getByLabel('Server name',{exact:true}).fill('127.0.0.1');
  await logins.getByLabel('Port',{exact:true}).fill(String(port));await logins.getByLabel('User name',{exact:true}).fill('site@example.org');
  await logins.getByRole('button',{name:'Save login',exact:true}).click();
  const row=logins.locator('.server-login');
  await expect(row).toContainText('FTP · site@example.org · 127.0.0.1:'+port);await expect(row).toContainText('No password on this computer yet.');
  // Checking right after typing the password uses that password: it is saved first.
  await row.getByLabel('Password',{exact:true}).fill('host secret');
  await row.getByRole('button',{name:'Check connection',exact:true}).click();
  const notice=page.locator('#notice');
  await expect(notice).toContainText('FTP publishing failed.',{timeout:60000});await expect(notice).not.toContainText('password for this host is missing');
  await expect(row).not.toContainText('No password on this computer yet.');await expect(row.getByLabel('Password',{exact:true})).toHaveValue('');
 }finally{await app.close();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});
