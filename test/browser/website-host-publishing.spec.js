import {test,expect} from '@playwright/test';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {encryptedFixture} from './encrypted-fixture.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {HostCredentials} from '../../src/host-credentials.js';
import {serverLoginRequest} from '../../src/server-login-requests.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {memoryHost} from '../remote-host-fixture.js';
import {mountFilesEditor} from './mount-files-editor.js';
import {AppError} from '../../src/errors.js';
import {publishPanel} from './website-site-menu-helper.js';

const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','..','.local','probes','work');

// Shared hosting from the website editor. The server login is set up once for
// the workspace with its password on this computer; each website chooses that
// login and its own folder, so two websites publish to one server side by side.
test('websites publish to one FTPS server login, each into its own folder, with the password kept off the workspace',async({page})=>{
 test.setTimeout(90000);
 await mkdir(work,{recursive:true});const directory=await mkdtemp(path.join(work,'host-publishing-')),id=randomUUID();let vault;
 try{
  // Server logins are workspace metadata, kept in the workspace database.
  const created=await encryptedFixture(directory,createNotebook('Website workspace')),workspace=created.workspace,host=memoryHost(),passwords=[];vault=created.vault;
  // stop, when set, is what the connection reports when the next file upload fails.
  let stop=null;
  const ftp={open:async(c,options)=>{passwords.push([c.host,c.security,options.password]);const session=await host.transport.open(c,options);return Object.assign(Object.create(session),{upload:async items=>{if(stop){const error=new AppError('PUBLISH_FTP_STOPPED');error.details=[{reply:stop}];error.message+=' '+stop;stop=null;throw error;}return session.upload(items);}});}};
  const hostCredentials=new HostCredentials({file:path.join(directory,'computer-preferences.json.host-credentials.json'),deviceStore:{available:()=>false}});
  // The analysis check of the first review answers only once the test lets it (see below).
  let answer;const held=new Promise(resolve=>{answer=resolve;});let analysisHeld=true;
  // The order in which the review's checks begin and end.
  const events=[];
  // Records saved just before are still being copied: the first reviews are refused until they are.
  let copying=2;
  const request=async(route,data={})=>{
   if(route==='/api/website-analysis/check'){events.push('analysis');if(analysisHeld){analysisHeld=false;await held;}return {items:[],total:0,records:0};}
   if(route.startsWith('/api/server-logins/'))return serverLoginRequest(route.slice('/api/server-logins/'.length),data,{workspace,hostCredentials,ftp});
   if(route.endsWith('/plan')&&copying>0){copying--;throw new AppError('WEBSITE_SOURCES_UPDATING');}
   let reply;
   await websiteFilesHttp({method:'POST',headers:{}},new EventEmitter(),{url:new URL(route,'https://website.test'),workspace,contextId:id,title:'Research offline',body:async()=>data,check:async()=>{},preparation:async()=>({state:'ready'}),json:value=>{reply=value;},publisherOptions:{ftp,hostCredentials}});
   if(route.endsWith('/plan'))events.push('plan');
   return reply;
  };
  // Preferences → Integrations: one server login, its password on this computer.
  let logins=await request('/api/server-logins/save',{login:{name:'Shared hosting',protocol:'ftp',host:'shared.example',port:21,user:'account',security:'explicit'},etag:'new'});
  const login=logins.logins[0];logins=await request('/api/server-logins/password',{id:login.id,password:'host secret'});
  expect(logins.logins[0].password).toEqual({saved:true,persistent:false});expect(JSON.stringify(logins).includes('host secret')).toBe(false);
  const {site}=await request('/api/website-files/create',{name:'Field atlas'});
  await page.exposeFunction('filesAPI',async(route,data)=>{try{return await request(route,data);}catch(error){return {errorCode:error.code??'PUBLISH_REMOTE',message:error.message};}});
  await mountFilesEditor(page);
  await (await publishPanel(page)).getByRole('button',{name:'Publish update',exact:true}).click();
  await page.getByRole('button',{name:'Publishing destination',exact:true}).click();
  const form=page.locator('.website-files-publish');
  await form.getByLabel('Publishing destination').selectOption('ftp');
  await form.getByLabel('Server login').selectOption(login.id);
  await expect(form.getByRole('note')).toHaveCount(0);
  await form.getByLabel("This website's folder on the server").fill('/public_html/atlas');
  await form.getByRole('button',{name:'Save destination',exact:true}).click();
  await form.getByRole('button',{name:'Review publication',exact:true}).click();
  // The review waits for the copies, says so without an error, and continues by itself.
  const status=page.locator('[data-website-files-status]');
  await expect(status).toHaveText('Waiting for recent record changes to be copied to this website. This continues by itself.');
  await expect(status).toHaveAttribute('role','status');
  const review=page.locator('[data-website-files-review]');
  await expect(review).toBeVisible({timeout:15000});expect(copying).toBe(0);
  await expect(status).not.toHaveClass(/website-files-error/);
  await expect(review).toContainText('Shared hosting · account@shared.example:/public_html/atlas');
  await expect(review.getByRole('button',{name:'Publish website'})).toBeDisabled();
  // The placed research is checked at the same time as the files, not only once the file review is drawn.
  expect(events.slice(0,2)).toEqual(['analysis','plan']);
  // The analysis check answers only after the person has ticked the review; its redraw keeps the tick.
  await review.getByRole('checkbox').check();answer();
  await expect(review.locator('[data-website-analysis-review]')).toContainText('This website has no placed research to check.');
  await expect(review.getByRole('checkbox')).toBeChecked();await review.getByRole('button',{name:'Publish website'}).click();
  const transfer=page.locator('[data-website-files-transfer]');
  await expect(transfer).toContainText('Remote publication confirmed');await expect(transfer).not.toContainText('SSH');
  expect(passwords).toEqual([['shared.example','explicit','host secret']]);
  expect(host.files.has('/public_html/atlas/index.html')).toBe(true);expect(host.files.has('/public_html/atlas/.observanda-owner')).toBe(true);
  expect([...host.directories].some(name=>name.includes('/.observanda-upload-'))).toBe(false);
  // A second website uses the same login with its own folder and its own record.
  const second=(await request('/api/website-files/create',{name:'Bee yard diary'})).site,config=structuredClone((await request('/api/website-files/destination',{siteId:site.id})).config);
  config.ftp={...config.ftp,directory:'/public_html/diary'};
  const secondSaved=await request('/api/website-files/destination/save',{siteId:second.id,config,etag:'new'});
  expect(secondSaved.server.name).toBe('Shared hosting');expect(secondSaved.config.ftp.login).toBe(login.id);
  expect((await request('/api/website-files/destination',{siteId:site.id})).config.ftp.directory).toBe('/public_html/atlas');
  expect(await readdir(path.join(workspace.root,'.observanda','website-files','sites',site.id,'publication','publishing-remote-files'))).toHaveLength(1);
  await expect(readdir(path.join(workspace.root,'.observanda','website-files','sites',second.id,'publication','publishing-remote-files'))).rejects.toThrow();
  // A later publication that stops says what the connection reported and at which file, and the
  // earlier publication is shown as the one still online, not as the result of this attempt.
  const home=await request('/api/website-files/open',{siteId:site.id,path:'index.html'});
  await request('/api/website-files/save',{siteId:site.id,path:'index.html',expectedRevision:home.site.revision,html:home.html.replace('</main>','<p>Later field note.</p></main>'),css:home.css});
  await page.reload();await (await publishPanel(page)).getByRole('button',{name:'Publish update',exact:true}).click();
  // Publish update opens the review of the saved destination by itself.
  await expect(review).toBeVisible({timeout:15000});
  stop='Upload should begin but no data connection is available.';
  await review.getByRole('checkbox').check();await review.getByRole('button',{name:'Publish website'}).click();
  await expect(transfer).toContainText('The transfer to the FTP server stopped with an error. Publishing again continues where it stopped. The connection reported: Upload should begin but no data connection is available.');
  await expect(transfer.locator('[data-website-files-stopped-at]')).toHaveText(/^Stopped at .+\.$/);
  await expect(transfer.locator('[data-website-files-online-now]')).toHaveText('Online now: the last completed publication');
  await transfer.getByRole('button',{name:'Resume reviewed transfer'}).click();
  await expect(transfer).toContainText('Remote publication confirmed');
  await expect(transfer.locator('[data-website-files-online-now]')).toHaveCount(0);await expect(transfer.locator('[data-website-files-stopped-at]')).toHaveCount(0);
  expect(host.files.get('/public_html/atlas/index.html').toString()).toContain('Later field note.');
 }finally{
  await page.close();await closeIdleMutationFiles();await clearVault(vault);await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:150});
 }
});
