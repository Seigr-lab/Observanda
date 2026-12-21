import {test,expect,devices} from '@playwright/test';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {PUBLIC_GALLERY_SCRIPT} from '../../src/publication-gallery.js';
import {canonicalGalleryText} from '../../src/website-gallery-support.js';
import {linkPictureViewer} from '../../src/website-picture-viewer.js';

// Pictures of published pages as a visitor sees them: a record's screenshot drawn smaller than it is,
// a tall chart, a drawing, a picture in a pop-up, and pictures the viewer leaves alone. The page is
// given the viewer exactly as publishing links it.
const body='<main><article class="record-page" style="max-width:46rem;margin:auto">'+
 '<figure class="media-figure"><img src="screen.png" srcset="screen.png 1440w" sizes="auto, 100vw" width="1440" height="900" alt="Setup form" style="width:100%;height:auto"><figcaption>Setup, step 1</figcaption></figure>'+
 '<figure><img src="tall.png" width="560" height="770" alt="Readings per request" style="max-width:100%;height:auto"><figcaption>Each panel has 54 readings.</figcaption></figure>'+
 '<figure><img src="chart.svg" alt="Temperature curve" style="width:20rem;height:auto"></figure>'+
 '<p><a href="other.html"><img src="tall.png" width="120" height="165" alt="Linked picture"></a> <img src="tall.png" width="16" height="22" alt="Icon"></p>'+
 '<button type="button" onclick="document.getElementById(\'pop\').showModal()">Show the map</button>'+
 '<dialog id="pop" data-public-popup aria-label="Map"><img src="screen.png" width="1440" height="900" alt="Map of the site" style="width:20rem;height:auto"></dialog>'+
 '</article><img src="tall.png" width="280" height="385" alt="Station mark"><img src="tall.png" width="280" height="385" alt="Site plan" data-picture-opens="on"></main>';
const page=language=>linkPictureViewer('<!doctype html><html lang="'+language+'"><head><meta charset="utf-8"><title>Guide</title></head><body style="margin:0;font-family:sans-serif">'+body+'</body></html>','index.html').html;

test('a record\'s pictures and the pictures an author chose open at full size, by click or keyboard, on desktops and phones',async({browser})=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-picture-viewer-'));
 try{
  // Real pictures: a 1440 by 900 screenshot with small text and a tall 560 by 770 chart, drawn by the browser itself.
  const maker=await browser.newPage();
  for(const [name,width,height] of [['screen.png',1440,900],['tall.png',560,770]]){
   await maker.setViewportSize({width,height});
   await maker.setContent('<body style="margin:0;background:#fff;font:13px sans-serif">'+'<p>Workspace name, workspace type and Continue.</p>'.repeat(40)+'</body>');
   await writeFile(path.join(directory,name),await maker.screenshot());
  }
  await maker.close();
  await writeFile(path.join(directory,'chart.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><polyline points="0,280 100,200 200,220 300,90 400,40" fill="none" stroke="#2a6f97" stroke-width="4"/><text x="10" y="20" font-size="14">°C</text></svg>');
  await writeFile(path.join(directory,'public-gallery.js'),PUBLIC_GALLERY_SCRIPT);
  await writeFile(path.join(directory,'public-gallery.css'),await canonicalGalleryText('public-gallery.css'));
  await writeFile(path.join(directory,'index.html'),page('en'));
  await writeFile(path.join(directory,'nb.html'),page('nb'));
  for(const [label,options] of [['1366',{viewport:{width:1366,height:768}}],['1904',{viewport:{width:1904,height:1000}}],['phone',devices['Pixel 7']]]){
   const context=await browser.newContext(options),visitor=await context.newPage(),errors=[];visitor.on('pageerror',error=>errors.push(error.message));
   await visitor.goto(pathToFileURL(path.join(directory,'index.html')).href);
   const screen=visitor.getByRole('button',{name:'Open the picture at full size: Setup form',exact:true});
   await expect(screen).toBeVisible();
   // A linked picture stays a link; a picture the size of an icon stays a picture.
   await expect(visitor.getByRole('link',{name:'Linked picture'})).toBeVisible();
   await expect(visitor.getByRole('img',{name:'Icon'})).toBeVisible();
   // The page's own picture opens only when its author chose it; a mark or decoration stays a picture.
   await expect(visitor.getByRole('img',{name:'Station mark'})).toBeVisible();await expect(visitor.getByRole('button',{name:'Open the picture at full size: Site plan'})).toBeVisible();
   await expect(visitor.locator('img[data-picture-viewer]')).toHaveCount(4);
   await screen.scrollIntoViewIfNeeded();await visitor.screenshot({path:test.info().outputPath(label+'-page.png')});
   const shownWidth=await screen.evaluate(image=>image.getBoundingClientRect().width);
   // One click opens the viewer with the caption; one picture has no position or arrows.
   await screen.click();
   const viewer=visitor.getByRole('dialog',{name:'Picture at full size'}),picture=viewer.locator('.public-gallery-image img');
   await expect(viewer).toBeVisible();await expect(viewer.locator('.public-gallery-caption')).toHaveText('Setup, step 1');
   await expect(viewer.locator('.public-gallery-position')).toBeHidden();await expect(viewer.getByRole('button',{name:'Picture at full size'})).toHaveCount(0);
   await expect.poll(()=>picture.evaluate(image=>image.complete&&image.style.width!=='')).toBe(true);
   const fitted=await picture.evaluate(image=>image.getBoundingClientRect().width);
   // Larger than on the page on a desktop; on a phone at least the page's width, filling the screen.
   if(label==='phone')expect(fitted).toBeGreaterThanOrEqual(shownWidth*.95);else expect(fitted).toBeGreaterThan(shownWidth*1.2);
   await visitor.screenshot({path:test.info().outputPath(label+'-viewer.png')});
   // Choosing the picture zooms in on that point (the zoom button shows it), and out again.
   const box=await picture.boundingBox();await visitor.mouse.click(box.x+box.width*.25,box.y+box.height*.3);
   await expect(viewer.getByRole('button',{name:'Actual image size'})).toHaveAttribute('aria-pressed','true');
   expect(await picture.evaluate(image=>image.getBoundingClientRect().width)).toBeGreaterThanOrEqual(Math.max(1440,fitted*2)-1);
   expect(await viewer.locator('.public-gallery-image').evaluate(frame=>frame.scrollWidth>frame.clientWidth&&frame.scrollLeft>0)).toBe(true);
   await visitor.screenshot({path:test.info().outputPath(label+'-zoomed.png')});
   await viewer.getByRole('button',{name:'Actual image size'}).click();
   await expect(viewer.getByRole('button',{name:'Actual image size'})).toHaveAttribute('aria-pressed','false');
   // Escape closes it and gives the keyboard back to the picture; Enter opens it again.
   await visitor.keyboard.press('Escape');await expect(viewer).toBeHidden();await expect(screen).toBeFocused();
   await visitor.keyboard.press('Enter');await expect(viewer).toBeVisible();
   await viewer.getByRole('button',{name:'Close the picture'}).click();await expect(viewer).toBeHidden();
   // A tall chart keeps the window's height: on a wide window its caption is beside it.
   const tall=visitor.getByRole('button',{name:'Open the picture at full size: Readings per request'});
   await tall.click();await expect(viewer).toBeVisible();
   await expect.poll(()=>picture.evaluate(image=>image.complete&&image.style.height!=='')).toBe(true);
   if(label!=='phone'){
    await expect(viewer).toHaveClass(/public-gallery-portrait/);
    expect(await picture.evaluate(image=>image.getBoundingClientRect().height)).toBeGreaterThan(await tall.evaluate(image=>Math.min(image.getBoundingClientRect().height,innerHeight*.75)));
   }
   await visitor.screenshot({path:test.info().outputPath(label+'-tall.png')});
   await visitor.keyboard.press('Escape');
   // A drawing fills the viewer on a light sheet.
   await visitor.getByRole('button',{name:'Open the picture at full size: Temperature curve'}).click();
   await expect(picture).toHaveClass(/public-gallery-vector/);
   // Without a caption none is shown: the description stays with the picture, for those who cannot see it.
   await expect(viewer.locator('.public-gallery-caption')).toBeHidden();await expect(picture).toHaveAttribute('alt','Temperature curve');await expect(viewer).not.toContainText('Temperature curve');
   await expect.poll(()=>picture.evaluate(image=>{const frame=image.parentElement;return image.style.width!==''&&(Math.abs(image.offsetWidth-frame.clientWidth)<2||Math.abs(image.offsetHeight-frame.clientHeight)<2);})).toBe(true);
   await visitor.keyboard.press('Escape');
   // A pop-up's picture opens over the pop-up, which stays open when the viewer closes.
   await visitor.getByRole('button',{name:'Show the map'}).click();
   const popup=visitor.getByRole('dialog',{name:'Map'});await expect(popup).toBeVisible();
   await popup.getByRole('button',{name:'Open the picture at full size: Map of the site'}).click();
   await expect(viewer).toBeVisible();await visitor.keyboard.press('Escape');
   await expect(viewer).toBeHidden();await expect(popup).toBeVisible();
   expect(errors).toEqual([]);
   // The page's language names the viewer.
   await visitor.goto(pathToFileURL(path.join(directory,'nb.html')).href);
   await visitor.getByRole('button',{name:'Åpne bildet i full størrelse: Setup form'}).click();
   await expect(visitor.getByRole('dialog',{name:'Bilde i full størrelse'})).toBeVisible();
   await expect(visitor.getByRole('button',{name:'Lukk bildet'})).toBeVisible();
   await context.close();
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});
