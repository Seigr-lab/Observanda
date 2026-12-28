import {test,expect} from '@playwright/test';
import {EventEmitter} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {workDirectory} from '../../scripts/work-directory.js';
import {createNotebook} from '../../src/model.js';
import {clearVault} from '../../src/encryption.js';
import {WorkspaceDatabases} from '../../src/workspace-databases.js';
import {installDatabaseProvider} from '../../src/workspace-database-context.js';
import {Publisher,defaultPublishing} from '../../src/publishing.js';
import {workspaceJobs} from '../../src/workspace-jobs.js';
import {websiteFilesHttp} from '../../src/website-files-http.js';
import {closeIdleMutationFiles} from '../../src/mutation-files.js';
import {HostCredentials} from '../../src/host-credentials.js';
import {CloudflareConnection} from '../../src/cloudflare/connection.js';
import {encryptedFixture} from './encrypted-fixture.js';
import {testServer} from '../device-fixture.js';
import {githubFixture} from '../github-fixture.js';
import {navigate,preferences} from './preferences-helper.js';
import {mountFilesEditor} from './mount-files-editor.js';
import {publishPanel} from './website-site-menu-helper.js';

// Cloudflare: the person connects an API token once in Preferences → Integrations; a website's
// Cloudflare section in Site tools saves its settings, checks what the token may do in its zone and
// shows its visitors; and a publication clears Cloudflare's cache of exactly what it changed, in a
// line of its own. A synthetic Cloudflare answers every request; nothing reaches the internet.
const token='cf_synthetic_token_0123456789abcdefghij',githubToken='synthetic_github_token_1234567890';
const zoneId='0123456789abcdef0123456789abcdef',accountId='fedcba9876543210fedcba9876543210',siteTag='aaaaaaaabbbbbbbbccccccccdddddddd';
function syntheticCloudflare({zone='public.example'}={}){
 const calls=[],purged=[];
 const ok=result=>new Response(JSON.stringify({success:true,errors:[],messages:[],result}),{headers:{'Content-Type':'application/json'}});
 const refused=(status,code)=>new Response(JSON.stringify({success:false,errors:[{code}],messages:[]}),{status,headers:{'Content-Type':'application/json'}});
 const visitors={total:[{count:120,sum:{visits:80}}],paths:[{count:90,sum:{visits:60},dimensions:{requestPath:'/research/'}},{count:30,sum:{visits:20},dimensions:{requestPath:'/research/notes.html'}}],
  referrers:[{count:10,sum:{visits:9},dimensions:{refererHost:'search.example'}}],countries:[{count:100,sum:{visits:70},dimensions:{countryName:'NO'}}]};
 const request=async(url,options={})=>{
  const address=new URL(url),route=address.pathname.replace(/^\/client\/v4/,''),method=options.method??'GET';
  calls.push({method,route,authorization:options.headers?.Authorization,url:address.href});
  if(address.origin!=='https://api.cloudflare.com')throw Error('Unexpected address '+address.origin);
  if(route==='/user/tokens/verify')return ok({id:'x',status:'active'});
  if(route==='/zones')return ok(!address.searchParams.has('name')||address.searchParams.get('name')===zone?[{id:zoneId,name:zone,status:'active',account:{id:accountId}}]:[]);
  if(route==='/zones/'+zoneId+'/dns_records')return refused(403,10000);
  if(route==='/zones/'+zoneId+'/settings/rocket_loader')return ok({id:'rocket_loader',value:'on',editable:true});
  if(route==='/zones/'+zoneId+'/settings/email_obfuscation')return ok({id:'email_obfuscation',value:'on',editable:true});
  if(route==='/zones/'+zoneId+'/bot_management')return ok({enable_js:false,fight_mode:false});
  if(route==='/accounts/'+accountId+'/rum/site_info/list')return ok([{site_tag:siteTag,auto_install:false,rules:[{host:zone}],ruleset:{zone_name:zone,zone_tag:zoneId}}]);
  if(route==='/graphql'){const query=JSON.parse(options.body).query;return new Response(JSON.stringify({data:{viewer:{accounts:[query.includes('rumWebVitals')?{vitals:[{count:40,dimensions:{requestPath:'/research/'},quantiles:{largestContentfulPaintP75:1800000,interactionToNextPaintP75:120000,cumulativeLayoutShiftP75:0.05}}]}:visitors]}}}),{headers:{'Content-Type':'application/json'}});}
  if(route==='/zones/'+zoneId+'/purge_cache'&&method==='POST'){purged.push(...JSON.parse(options.body).files);return ok({id:zoneId});}
  return refused(404,7003);
 };
 return {request,calls,purged};
}

test('the token is connected in Preferences, checked and forgotten, and never shown or written to the workspace',async({page:browser})=>{
 test.setTimeout(180000);browser.setDefaultTimeout(15000);await browser.setViewportSize({width:1366,height:720});
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'observanda-cloudflare-')),runtime=new WorkspaceDatabases({directory:path.join(directory,'runtime'),ownerId:randomUUID(),env:{...process.env,OBSERVANDA_POSTGRES_BIN:process.env.OBSERVANDA_TEST_POSTGRES_BIN}}),detach=installDatabaseProvider(runtime);let fixture,app;
 const cloudflare=syntheticCloudflare(),preferencesFile=path.join(directory,'preferences.json');
 try{
  fixture=await encryptedFixture(directory,createNotebook('Weather'));
  app=await testServer({root:fixture.workspace.root,deviceStore:fixture.deviceStore,preferencesFile,port:0,headless:true,publishingOptions:{cloudflareRequest:cloudflare.request}});
  const errors=[];browser.on('pageerror',e=>errors.push(e.message));
  await browser.goto(app.url);await expect(browser.getByRole('button',{name:'Preferences',exact:true})).toBeVisible({timeout:60000});
  await navigate(browser,'Preferences');await preferences(browser,'Integrations');
  const panel=browser.locator('#cloudflare-connection');
  await expect(panel.getByRole('heading',{name:'Cloudflare',exact:true})).toBeVisible();
  await expect(panel.locator('[data-cloudflare-status]')).toHaveText('Cloudflare is not connected.');
  await expect(panel.getByRole('link',{name:'Open API tokens in Cloudflare',exact:true})).toHaveAttribute('href','https://dash.cloudflare.com/profile/api-tokens');
  // Nothing typed: nothing is sent.
  await panel.getByRole('button',{name:'Connect Cloudflare',exact:true}).click();
  expect(cloudflare.calls).toEqual([]);
  await panel.locator('[data-cloudflare-token]').fill(token);
  await panel.getByRole('button',{name:'Connect Cloudflare',exact:true}).click();
  await expect(panel.locator('[data-cloudflare-status]')).toHaveText('Connected. The token is kept encrypted on this computer, never in a workspace. The token is active.');
  // Each request carried the token only in its Authorization header.
  expect(cloudflare.calls.length).toBeGreaterThan(0);
  expect(cloudflare.calls.every(call=>call.authorization==='Bearer '+token&&!call.url.includes(token))).toBe(true);
  // What the token may do, by reads that change nothing; a missing permission is named.
  await expect(panel.locator('[data-cloudflare-capability="zone"]')).toContainText('Allowed');
  await expect(panel.locator('[data-cloudflare-capability="dnsRead"]')).toContainText('Missing permission: Zone · DNS · Read');
  await expect(panel.locator('[data-cloudflare-token]')).toHaveCount(0);
  expect(await browser.content()).not.toContain(token);
  expect(await readFile(preferencesFile+'.host-credentials.json','utf8')).not.toContain(token);
  await browser.screenshot({path:test.info().outputPath('1-connected.png')});
  const checked=cloudflare.calls.length;
  await panel.getByRole('button',{name:'Check Cloudflare',exact:true}).click();
  await expect.poll(()=>cloudflare.calls.length).toBeGreaterThan(checked);
  await expect(panel.locator('[data-cloudflare-status]')).toContainText('The token is active.');
  await panel.getByRole('button',{name:'Forget the token',exact:true}).click();
  await expect(panel.locator('[data-cloudflare-status]')).toHaveText('Cloudflare is not connected.');
  await expect(panel.locator('[data-cloudflare-token]')).toHaveValue('');
  expect(errors).toEqual([]);
 }finally{await app?.close();await runtime.close();detach();if(fixture)await clearVault(fixture.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

// The website editor over a database workspace with its job worker, a synthetic GitHub that owns
// example/notebook, and a Cloudflare connection made for this session with the synthetic token.
async function cloudflareEditor(page,remote,cloudflare){
 const directory=await mkdtemp(path.join(await workDirectory('test-work'),'observanda-cloudflare-editor-')),f=await encryptedFixture(directory,createNotebook('A closer look'));
 const publisher=new Publisher(f.workspace.root,{request:remote.request},f.vault),jobs=workspaceJobs(f.workspace,publisher);await publisher.connect(githubToken);jobs.worker.start();
 const connection=new CloudflareConnection({credentials:new HostCredentials({file:path.join(directory,'host-credentials.json'),deviceStore:{available:()=>false}}),request:cloudflare.request,sleep:async()=>{}});
 await connection.connect(token);
 const request=async(route,data={})=>{let answer;
  await websiteFilesHttp({method:'POST',headers:{}},new EventEmitter(),{url:new URL(route,'https://website.test'),workspace:f.workspace,contextId:f.vault.id,title:'Field journal',body:async()=>data,check:async()=>{},preparation:async()=>({state:'ready'}),json:value=>{answer=value;},
   publisherOptions:{request:remote.request,liveRequest:remote.request,connection:{summary:()=>({connected:true}),token:()=>githubToken},cloudflare:connection},
   repositoryJobs:{queue:()=>jobs.queue,wake:()=>jobs.worker.wake(),cancel:id=>jobs.worker.cancel(id)},
   githubAccount:async operation=>{if(operation!=='status')throw Object.assign(Error('Unavailable in this test'),{code:'INVALID'});answer={available:true,connected:true,accounts:['example'],selected:{id:'example',login:'example'},signIn:null,error:null};}});
  return answer;};
 const {site}=await request('/api/website-files/create',{name:'Field atlas'});
 await page.exposeFunction('filesAPI',async(route,data)=>{try{return await request(route,data);}catch(error){return {errorCode:error.code??'PUBLISH_REMOTE',message:error.message,details:error.details??[]};}});
 const close=async()=>{await jobs.worker.stop();await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:150});};
 return {request,site,connection,close};
}

test('a website saves its Cloudflare settings, shows its visitors, and its publication clears exactly what it sent',async({page})=>{
 test.setTimeout(180000);page.setDefaultTimeout(15000);await page.setViewportSize({width:1366,height:720});
 const remote=githubFixture({branch:'main',initialFiles:{'README.md':'About this repository'}}),cloudflare=syntheticCloudflare(),e=await cloudflareEditor(page,remote,cloudflare);
 try{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const config=defaultPublishing();config.publicUrl='https://public.example/research/';Object.assign(config.github,{owner:'example',repository:'notebook',branch:'main',pages:false});
  await e.request('/api/website-files/destination/save',{siteId:e.site.id,config,etag:'new'});
  await mountFilesEditor(page);
  const panel=page.locator('.website-cloudflare');
  await page.locator('.website-sidebar-panel').getByRole('button',{name:'Cloudflare',exact:true}).click();
  await expect(panel.getByRole('heading',{name:'Cloudflare',exact:true})).toBeVisible();
  await expect(panel.getByText('Public address: https://public.example/research/',{exact:true})).toBeVisible();
  await expect(panel.locator('[data-cloudflare-needs-connection]')).toHaveCount(0);
  // A site tag that is not one is refused before anything is saved.
  await panel.getByLabel('Web Analytics site',{exact:true}).fill('not-a-site-tag');
  await panel.getByRole('button',{name:'Save Cloudflare settings',exact:true}).click();
  await expect(panel.getByRole('alert')).toHaveText('A site tag is 32 characters of digits and the letters a to f.');
  await panel.getByLabel('Web Analytics site',{exact:true}).fill(siteTag);
  await panel.getByRole('switch',{name:"Clear Cloudflare's cache of the changed files after each publication",exact:true}).check();
  await panel.getByRole('button',{name:'Save Cloudflare settings',exact:true}).click();
  await expect(panel.getByRole('status').filter({hasText:'Cloudflare settings saved.'})).toBeVisible();
  const saved=await e.request('/api/website-files/cloudflare/read',{siteId:e.site.id});
  expect(saved.settings).toEqual({zone:null,purgeAfterPublish:true,analyticsSite:siteTag});
  // The connection in this website's zone: what the token may do there.
  await panel.getByRole('button',{name:'Check the connection',exact:true}).click();
  await expect(panel.getByText('Zone public.example found.',{exact:true})).toBeVisible();
  await expect(panel.locator('[data-cloudflare-capability="dnsRead"]')).toContainText('Missing permission');
  // Visitors per page, with this page's own line.
  await panel.getByRole('button',{name:'Show visitors',exact:true}).click();
  await expect(panel.locator('[data-cloudflare-total]')).toHaveText('120 page views, 80 visits');
  await expect(panel.locator('[data-cloudflare-page]')).toHaveText('This page: 90 views, 60 visits');
  await expect(panel.locator('[data-cloudflare-visitors] tbody')).toHaveCount(2);
  await expect(panel.locator('[data-cloudflare-visitors] tbody').first()).toContainText('/research/');await expect(panel.locator('[data-cloudflare-visitors] tbody').first()).toContainText('1,800 ms');
  // Settings that change pages on the way to visitors, read only.
  await panel.getByRole('button',{name:'Check page changes',exact:true}).click();
  // A new website publishes with page security, which Rocket Loader would stop: the panel says so.
  await expect(panel.locator('[data-cloudflare-rewrite="rocketLoader"]')).toContainText('On:');
  await expect(panel.locator('[data-cloudflare-rewrite="rocketLoader"] [role="note"]')).toHaveText(/^With page security on, Rocket Loader stops this website's scripts from running/);
  await expect(panel.locator('[data-cloudflare-rewrite="emailObfuscation"] [role="note"]')).toHaveCount(0);
  await expect(panel.locator('[data-cloudflare-rewrite="emailObfuscation"]')).toContainText('On:');
  await page.screenshot({path:test.info().outputPath('1-cloudflare.png')});
  expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  expect(cloudflare.calls.some(call=>call.method!=='GET'&&call.route!=='/graphql')).toBe(false);
  // Publishing clears exactly the public addresses of the files it sent, in a line of its own.
  await (await publishPanel(page)).getByRole('button',{name:'Publish update',exact:true}).click();
  const before=remote.head,review=page.locator('[data-website-files-review]');
  await review.getByRole('checkbox').check();await review.getByRole('button',{name:'Publish website'}).click();
  await expect.poll(()=>remote.head,{timeout:60000}).not.toBe(before);
  await expect(page.locator('[data-website-files-notice]')).toHaveText(/^Remote publication confirmed; live website verification is separate\. Cloudflare cache: cleared \d+ addresses\.$/,{timeout:60000});
  const sent=remote.trees.get(remote.commits.get(remote.head).tree).map(entry=>entry.path).filter(name=>name!=='README.md');
  expect(cloudflare.purged).toContain('https://public.example/research/index.html');
  expect(cloudflare.purged).toContain('https://public.example/research/');
  expect(cloudflare.purged.every(url=>url.startsWith('https://public.example/research/'))).toBe(true);
  // A file of the repository that is not part of the website is never named.
  expect(cloudflare.purged.some(url=>url.endsWith('README.md'))).toBe(false);
  expect(cloudflare.purged).toEqual(expect.arrayContaining(sent.map(name=>'https://public.example/research/'+name.split('/').map(encodeURIComponent).join('/'))));
  const recent=await e.request('/api/website-files/cloudflare/changed',{siteId:e.site.id});
  expect(recent.recent.urls).toEqual(cloudflare.purged);
  await page.screenshot({path:test.info().outputPath('2-published.png')});
  expect(errors).toEqual([]);
 }finally{await page.close();await e.close();}
});
