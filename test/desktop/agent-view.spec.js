import {test,expect} from '@playwright/test';
import {desktopFixture} from './fixture.js';
import {createWebsiteWorkspace} from './website-workspace-fixture.js';

// A PNG's own size, from its header.
const pngSize=bytes=>{expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');expect(bytes.subarray(12,16).toString()).toBe('IHDR');return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};};

// An agent asks to see a record and a website page it made; the desktop app draws them in a
// hidden window with the app's own rendering and never shows a window.
test('agents see the record and website pages they made, drawn by the desktop app',async()=>{
 test.setTimeout(420000);
 const fixture=await desktopFixture('observanda-desktop-agent-view-');let application;
 try{
  application=await fixture.start();const page=await application.firstWindow();
  await createWebsiteWorkspace(page,fixture.directory,'Bench workspace');
  // The owner creates a project, a lab book and two keys in the app, as Preferences, Agents does.
  const setup=await page.evaluate(async()=>{
   const context=(await(await fetch('/api/storage')).json()).contextId,headers={'Content-Type':'application/json','X-Observanda-Workspace':context};
   async function call(route,data){const response=await fetch(route,{headers,method:'POST',body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw Error(route+': '+result.code);return result;}
   const projectId=crypto.randomUUID();await call('/api/projects/create',{id:crypto.randomUUID(),username:'',password:'',project:{id:projectId,title:'Coil project',description:'',share:false,logoId:null}});
   const book=(await call('/api/projects/'+projectId+'/lab-books/create',{id:crypto.randomUUID(),username:'',password:'',book:{id:crypto.randomUUID(),projectId,title:'Winding log'}})).book;
   const workspaceKey=(await call('/api/security/agent-keys/create',{name:'Desktop view agent',scope:{kind:'workspace'},access:'write'})).key;
   const bookKey=(await call('/api/security/agent-keys/create',{name:'Desktop view reader',scope:{kind:'lab-book',projectId,labBookId:book.labBookId},access:'read'})).key;
   return {origin:location.origin,projectId,labBookId:book.labBookId,workspaceKey,bookKey};
  });
  const agent=(route,key,data)=>fetch(setup.origin+route,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(150000)});
  const created=await agent('/api/v1/agent/records/create',setup.workspaceKey,{projectId:setup.projectId,labBookId:setup.labBookId,record:{type:'experiment',title:'Coil winding',text:'# Result\n\nWound **40** turns on a 12 mm former.\n\n- resistance 1.2 ohm\n- inductance 18 uH'}});
  expect(created.status).toBe(200);const record=await created.json();
  const target={kind:'record',projectId:setup.projectId,labBookId:setup.labBookId,recordId:record.id};
  const picture=async(key,data)=>{const response=await agent('/api/v1/agent/view',key,data);const bytes=Buffer.from(await response.arrayBuffer());expect(response.status,bytes.toString().slice(0,400)).toBe(200);expect(response.headers.get('content-type')).toBe('image/png');return {bytes,...pngSize(bytes)};};
  // A workspace key sees the window as the owner would; a picture of a real page is not a blank image.
  const whole=await picture(setup.workspaceKey,{target,width:1280,height:800});
  expect(whole).toMatchObject({width:1280,height:800});expect(whole.bytes.length).toBeGreaterThan(8000);
  // A lab book key sees only the page itself, inside the window.
  const own=await picture(setup.bookKey,{target,width:1280,height:800});
  expect(own.width).toBeLessThanOrEqual(1280);expect(own.height).toBeLessThanOrEqual(800);expect(own.width).toBeGreaterThan(300);expect(own.height).toBeGreaterThan(200);expect(own.bytes.length).toBeGreaterThan(4000);
  // The whole length of the page is at least one window high.
  const full=await picture(setup.workspaceKey,{target,fullPage:true});expect(full.width).toBe(1440);expect(full.height).toBeGreaterThanOrEqual(900);
  // A website page, as the editor previews it.
  const site=await agent('/api/v1/agent/app/website-files/create',setup.workspaceKey,{name:'Coil site',html:'<!doctype html><html lang="en"><head><title>Coils</title></head><body><main><h1>Coil results</h1><p>Forty turns.</p></main></body></html>',css:'body{font-family:sans-serif;margin:3rem;background:#f4efe6}h1{color:#264653}'});
  expect(site.status).toBe(200);const siteId=(await site.json()).site.id;
  const website=await picture(setup.workspaceKey,{target:{kind:'website-page',websiteId:siteId,path:'index.html'}});
  expect(website).toMatchObject({width:1440,height:900});expect(website.bytes.length).toBeGreaterThan(3000);
  // The app's own screens: a lab book's records, cut to the main area; the website editor; a Preferences section; the dashboard.
  const books=await picture(setup.workspaceKey,{target:{kind:'screen',screen:'lab-book',projectId:setup.projectId,labBookId:setup.labBookId},clip:'main',width:1280,height:800});
  expect(books.width).toBeLessThan(1280);expect(books.width).toBeGreaterThan(600);expect(books.bytes.length).toBeGreaterThan(4000);
  for(const target of [{screen:'website-editor',websiteId:siteId},{screen:'preferences',section:'interface'},{screen:'dashboard'},{screen:'inventory'},{screen:'sample-analysis'},{screen:'calendar'}]){
   const shown=await picture(setup.workspaceKey,{target:{kind:'screen',...target},width:1280,height:800});
   expect(shown,JSON.stringify(target)).toMatchObject({width:1280,height:800});expect(shown.bytes.length).toBeGreaterThan(8000);
  }
  // A lab book key sees no screen.
  const noScreen=await agent('/api/v1/agent/view',setup.bookKey,{target:{kind:'screen',screen:'tools'}});
  expect(noScreen.status).toBe(403);
  // A lab book key cannot see websites.
  const refused=await agent('/api/v1/agent/view',setup.bookKey,{target:{kind:'website-page',websiteId:siteId,path:'index.html'}});
  expect(refused.status).toBe(403);expect((await refused.json()).code).toBe('AGENT_KEY_SCOPE');
  // No window was shown, and the owner's window is still the app.
  expect(await application.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(window=>window.isVisible()))).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('data-app-mode','workspace');
 }finally{await fixture.dispose(application);}
});
