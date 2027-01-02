import {test,expect} from '@playwright/test';
import {publishedPagePolicy} from '../../src/web/website-outgoing.js';
import {plainSheet,holedSheet} from '../surface-viewer-fixture.js';
import {namedFigure,surfaceRecord,surfaceSite,surfaceStore} from '../surface-publication-fixture.js';

test.use({launchOptions:{args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}});
const origin='https://surface-site.test/',types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',json:'application/json'};
let files;
// One website exactly as it is exported, with one figure its author lets visitors open.
test.beforeAll(async()=>{
 const figure=namedFigure('Warm compost',[plainSheet(),holedSheet()],{description:'Warmth in the heap after one week.'}),{store,close}=await surfaceStore();
 try{const site=await surfaceSite(store,await surfaceRecord([figure]));await site.present({interactive:[figure.id]});files=await site.exported();}finally{await close();}
});
async function visit(context,{change=html=>html}={}){
 const page=await context.newPage(),problems=[],requests=[];
 page.on('pageerror',error=>problems.push(error.message));page.on('console',message=>{if(message.type()==='error')problems.push(message.text());});page.on('request',request=>requests.push(request.url()));
 await context.route('**/*',route=>{
  const url=new URL(route.request().url()),name=decodeURIComponent(url.pathname.slice(1))||'index.html',body=url.origin+'/'===origin?files.get(name):null;
  if(name==='favicon.ico')return route.fulfill({status:204});if(!body)return route.fulfill({status:404});
  return route.fulfill({contentType:types[name.split('.').at(-1)]??'application/octet-stream',headers:{'content-security-policy':publishedPagePolicy()},body:name==='index.html'?change(body.toString()):body});
 });
 await page.goto(origin);await page.waitForLoadState('networkidle');
 return {page,problems,requests,still:page.locator('.figure-reading-view'),open:page.getByRole('button',{name:'Open in 3D',exact:true}),close:page.getByRole('button',{name:'Close the 3D view',exact:true}),view:page.getByRole('application')};
}

for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:760}]])test('a visitor opens a published 3D figure and closes it again, '+label,async({browser})=>{
 const context=await browser.newContext({viewport,reducedMotion:'reduce'});
 try{
  const {page,problems,requests,still,open,close,view}=await visit(context);
  await expect(still).toBeVisible();await expect(still.locator('img')).toHaveAttribute('alt','Warm compost. Warmth in the heap after one week.');expect(await still.locator('img').evaluate(image=>image.complete&&image.naturalWidth>0)).toBe(true);await expect(view).toHaveCount(0);
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth);expect(await fits()).toBe(true);
  await open.scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath(label+'-still.png')});
  const before=requests.length;await open.focus();await page.keyboard.press('Enter');
  await expect(view).toBeVisible();await expect(still).toBeHidden();await expect(close).toBeFocused();await expect(close).toHaveAttribute('aria-expanded','true');expect(await fits()).toBe(true);
  // The reader can turn it and choose the other surface, all from what the page holds.
  await view.focus();await page.keyboard.press('ArrowLeft');await page.getByRole('button',{name:/Greenhouse bench/}).click();
  await page.screenshot({path:test.info().outputPath(label+'-view.png')});
  await close.click();await expect(view).toHaveCount(0);await expect(still).toBeVisible();await expect(open).toBeFocused();
  await open.click();await expect(view).toBeVisible();
  expect(requests.slice(before)).toEqual([]);expect(problems).toEqual([]);
 }finally{await context.close();}
});

test('the picture stays without scripts, without 3D drawing and with values of a later form',async({browser})=>{
 const plain=await browser.newContext({javaScriptEnabled:false});
 try{const {still,open}=await visit(plain);await expect(still).toBeVisible();await expect(open).toBeHidden();}finally{await plain.close();}
 const flat=await browser.newContext();
 try{
  await flat.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return /webgl/.test(kind)?null:get.call(this,kind,...rest);};});
  const {page,still,open,problems}=await visit(flat);await open.click();await expect(page.locator('.public-surface-note')).toBeVisible();await expect(still).toBeVisible();await expect(open).toHaveCount(0);expect(problems).toEqual([]);
 }finally{await flat.close();}
 const later=await browser.newContext();
 try{const {still,open,problems}=await visit(later,{change:html=>html.replace('data-public-surface="1"','data-public-surface="2"')});await expect(still).toBeVisible();await expect(open).toBeHidden();expect(problems).toEqual([]);}finally{await later.close();}
});
