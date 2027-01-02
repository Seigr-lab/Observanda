import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {surfaceIds} from '../surface-viewer-fixture.js';

test.use({launchOptions:{args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}});
const html='<!doctype html><html lang="en" data-theme="light"><head><link rel="stylesheet" href="/surface-viewer.css"></head><body><main></main></body></html>';
const policy="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'";
const [cellar,kitchen,attic]=surfaceIds.slice(4,7);

// Serves the real sources under the app's own content policy and mounts one viewer.
async function open(page,{surfaces='threeRooms',view={},options={}}={}){
 const problems=[];page.on('pageerror',error=>problems.push(error.message));page.on('console',message=>{if(message.type()==='error')problems.push(message.text());});
 await page.context().route('https://surface-viewer.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;if(path==='/favicon.ico')return route.fulfill({status:204});
  const file=path==='/fixture.js'?'../surface-viewer-fixture.js':'../../src/web'+path;
  await route.fulfill({contentType:path==='/'?'text/html':path.endsWith('.json')?'application/json':path.endsWith('.css')?'text/css':'text/javascript',headers:{'content-security-policy':policy},body:path==='/'?html:await readFile(new URL(file,import.meta.url),'utf8')});
 });
 await page.goto('https://surface-viewer.test/');
 await page.evaluate(async({surfaces,view,options})=>{
  const [{mountSurfaceViewer},{translator},fixture,messages]=await Promise.all([import('/surface-viewer.js'),import('/i18n/runtime.js'),import('/fixture.js'),fetch('/locales/en/surfaceViewer.json').then(r=>r.json())]);
  const figure=surfaces==='threeRooms'?fixture.threeRooms(view):fixture.exampleFigure('One surface',[fixture[surfaces]()],view);
  window.changes=[];window.figure=figure;window.mount=(host,more={})=>mountSurfaceViewer(host,{figure,translate:translator('en',messages),reducedMotion:true,onChange:v=>window.changes.push(v),...options,...more});
  window.viewer=window.mount(document.querySelector('main'));
 },{surfaces,view,options});
 return problems;
}
const canvas=page=>page.getByRole('application');
const view=page=>page.evaluate(()=>window.viewer.view());
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
// How many clearly different colours the saved picture holds.
const pictureColors=page=>page.evaluate(async()=>{
 const blob=await window.viewer.picture(),bitmap=await createImageBitmap(blob),c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;
 const x=c.getContext('2d');x.drawImage(bitmap,0,0);const {data}=x.getImageData(0,0,c.width,c.height),seen=new Set();let strong=0;
 for(let i=0;i<data.length;i+=4*7){seen.add((data[i]>>4)<<8|(data[i+1]>>4)<<4|data[i+2]>>4);if(Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>60)strong++;}
 return {type:blob.type,width:c.width,colors:seen.size,strong:strong/(data.length/28)};
});

test('a surface mounts under the app’s content policy, and turns by keyboard',async({page})=>{
 const problems=await open(page,{surfaces:'plainSheet'});
 await expect(canvas(page)).toHaveAttribute('aria-label','3D surface: One surface');await expect(page.getByRole('group',{name:'Surfaces'})).toBeHidden();
 const before=await view(page);await canvas(page).focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowUp');await page.keyboard.press('+');
 const after=await view(page);expect(after.camera.yaw).toBeGreaterThan(before.camera.yaw);expect(after.camera.pitch).toBeGreaterThan(before.camera.pitch);expect(after.camera.zoom).toBeLessThan(1);
 await expect.poll(()=>page.evaluate(()=>window.changes.length)).toBeGreaterThan(0);
 await page.keyboard.press('0');const rest=(await view(page)).camera;expect(rest.yaw).toBeCloseTo(-.62,6);expect(rest.pitch).toBeCloseTo(.5,6);expect(rest.zoom).toBe(1);
 await page.getByRole('button',{name:'Top',exact:true}).click();expect((await view(page)).camera.pitch).toBeGreaterThan(1.5);
 const picture=await pictureColors(page);expect(picture.type).toBe('image/png');expect(picture.colors).toBeGreaterThan(40);expect(picture.strong).toBeGreaterThan(.03);
 expect(problems).toEqual([]);
});
test('surfaces are chosen, superposed, led and set side by side',async({page})=>{
 const problems=await open(page,{view:{arrangement:'single',selected:cellar,shown:[cellar]}}),choose=name=>page.getByRole('checkbox',{name:'Show '+name,exact:true});
 await expect(page.getByRole('button',{name:'Superposed'})).toBeHidden();
 await choose('Attic').check();expect(await view(page)).toMatchObject({arrangement:'overlay',selected:cellar,shown:[cellar,attic]});await expect(page.locator('.sv-notes')).toContainText('The numbers on the axes hold for every surface.');
 await page.locator('.sv-name',{hasText:'Attic'}).click();expect((await view(page)).selected).toBe(attic);await expect(page.locator('.sv-name',{hasText:'Attic'})).toHaveAttribute('aria-pressed','true');
 const overlay=await pictureColors(page);expect(overlay.strong).toBeGreaterThan(.03);
 await page.getByRole('button',{name:'Side by side'}).click();expect((await view(page)).arrangement).toBe('side');await expect(page.locator('.sv-notes')).toContainText('All of them use the same scales.');
 await page.getByRole('checkbox',{name:'Same scale'}).uncheck();expect((await view(page)).sameScale).toBe(false);
 await choose('Cellar').uncheck();expect(await view(page)).toMatchObject({arrangement:'single',selected:attic,shown:[attic]});
 await choose('Attic').click();await expect(choose('Attic')).toBeChecked();
 expect(problems).toEqual([]);
});
test('one surface seen alone keeps the stored choice, which can be brought back',async({page})=>{
 await open(page,{view:{arrangement:'single',selected:kitchen}});
 expect(await view(page)).toMatchObject({arrangement:'single',selected:kitchen,shown:[cellar,kitchen,attic]});
 await page.getByRole('button',{name:'Superposed'}).click();expect(await view(page)).toMatchObject({arrangement:'overlay',shown:[cellar,kitchen,attic]});
});
test('cuts open with a graph each and move by keyboard',async({page})=>{
 const problems=await open(page,{surfaces:'plainSheet'}),cuts=page.getByRole('complementary',{name:'Cuts through the surface'});
 await expect(cuts).toBeHidden();await page.getByRole('button',{name:'Cuts',exact:true}).click();await expect(cuts).toBeVisible();await expect(cuts.getByRole('img')).toHaveCount(2);
 const slider=cuts.getByRole('slider').first();await expect(slider).toHaveAttribute('aria-valuetext',/Measured value/);const before=await slider.getAttribute('aria-valuetext');
 await slider.focus();for(let i=0;i<12;i++)await page.keyboard.press('PageUp');await expect.poll(()=>slider.getAttribute('aria-valuetext')).not.toBe(before);
 await page.getByRole('button',{name:'Close cuts'}).click();await expect(cuts).toBeHidden();await expect(page.getByRole('button',{name:'Cuts',exact:true})).toBeFocused();expect(problems).toEqual([]);
});
test('values are read by pointer and one by one by keyboard, and announced',async({page})=>{
 await open(page,{surfaces:'plainSheet'});const box=await canvas(page).boundingBox(),readout=page.locator('.sv-readout'),live=page.locator('.sv-live');
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.move(box.x+box.width/2+4,box.y+box.height/2+4);await expect(readout).toBeVisible();await expect(readout).toContainText('Warmth: ');
 await canvas(page).focus();await page.keyboard.press('Enter');await expect(readout).toContainText('Measured value');const first=await readout.textContent();
 await page.keyboard.press('ArrowLeft');await expect(readout).not.toHaveText(first);await expect(live).toContainText('Measured value');
 const turned=(await view(page)).camera.yaw;expect(turned).toBeCloseTo(-.62,6);await page.keyboard.press('Escape');await expect(readout).toBeHidden();
});
test('surfaces can arrive one by one, and a failed one can be asked for again',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  window.viewer.dispose();const {figure}=window,header={...figure,surfaces:figure.surfaces.map(({heights,colors,points,...s})=>({...s,x:{...s.x,values:undefined},y:{...s.y,values:undefined}}))};window.tries=0;
  window.viewer=window.mount(document.querySelector('main'),{figure:null,load:{figure:async()=>header,surface:async id=>{if(id===figure.surfaces[2].id&&window.tries++===0)throw new Error('Interrupted');return figure.surfaces.find(s=>s.id===id);}}});
 });
 await expect(page.locator('.sv-message')).toContainText('Attic could not be loaded.');await page.getByRole('button',{name:'Try again'}).click();await expect(page.locator('.sv-message')).toBeHidden();
 expect((await pictureColors(page)).strong).toBeGreaterThan(.03);
});
test('a dark theme is followed at once, and disposing leaves nothing behind',async({page})=>{
 const problems=await open(page),shade=()=>page.evaluate(async()=>{const bitmap=await createImageBitmap(await window.viewer.picture()),c=document.createElement('canvas');c.width=c.height=4;const x=c.getContext('2d');x.drawImage(bitmap,0,0);return x.getImageData(0,0,1,1).data[0];});
 expect(await shade()).toBeGreaterThan(200);
 await page.evaluate(()=>{const s=document.documentElement.style;s.setProperty('--ui-surface','#15191e');s.setProperty('--ui-text','#eef1f4');s.setProperty('--ui-muted','#a9b4be');s.setProperty('--ui-border','#3a444e');document.documentElement.dataset.theme='dark';});
 await expect.poll(shade,{timeout:20000}).toBeLessThan(60);
 const left=await page.evaluate(()=>{const gl=document.querySelector('.sv-canvas').getContext('webgl2');window.viewer.dispose();window.viewer.dispose();return {lost:gl.isContextLost(),children:document.querySelector('main').childNodes.length};});
 expect(left).toEqual({lost:true,children:0});await frames(page);
 const again=await page.evaluate(()=>{const main=document.querySelector('main'),a=window.mount(main),b=window.mount(main),n=main.children.length,ids=main.querySelectorAll('[id]').length;a.dispose();b.dispose();return {n,ids};});
 expect(again).toEqual({n:2,ids:0});expect(problems).toEqual([]);
});
test('without 3D drawing the host stays empty and the caller is told',async({page})=>{
 await open(page);
 expect(await page.evaluate(()=>{
  window.viewer.dispose();const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return kind==='webgl2'?null:get.call(this,kind,...rest);};
  let told=0;const v=window.mount(document.querySelector('main'),{onUnavailable:()=>told++});v.dispose();return {told,children:document.querySelector('main').childNodes.length};
 })).toEqual({told:1,children:0});
});
test('the whole view fits a narrow screen',async({page})=>{
 await page.setViewportSize({width:360,height:800});await open(page);await frames(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 for(const button of await page.locator('.surface-viewer button:visible').all()){const size=await button.boundingBox();expect(size.height).toBeGreaterThanOrEqual(24);expect(size.x+size.width).toBeLessThanOrEqual(360);}
});
test('the page scrolls past the view until the reader clicks it, and then the wheel zooms',async({page})=>{
 const problems=await open(page,{surfaces:'plainSheet'});await page.evaluate(()=>{document.querySelector('main').style.paddingBottom='2000px';});
 const box=await canvas(page).boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2,scrolled=()=>page.evaluate(()=>window.scrollY);
 await page.mouse.move(x,y);await page.mouse.wheel(0,60);await expect.poll(scrolled).toBe(60);expect((await view(page)).camera.zoom).toBe(1);
 await page.mouse.click(x,y-60);await page.mouse.wheel(0,-120);await expect.poll(async()=>(await view(page)).camera.zoom).toBeLessThan(1);expect(await scrolled()).toBe(60);expect(problems).toEqual([]);
});
