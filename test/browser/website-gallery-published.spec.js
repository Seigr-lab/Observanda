import {test,expect} from '@playwright/test';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {PUBLIC_GALLERY_SCRIPT} from '../../src/publication-gallery.js';
import {canonicalGalleryText} from '../../src/website-gallery-support.js';
import {galleryLookCSS,galleryValueRule} from '../../src/web/website-gallery-look.js';

// Published galleries as a visitor sees them: the site's stylesheet with the gallery rules,
// and the viewer's own script and stylesheet, exactly as a save writes them.
const labels=' data-viewer="Image gallery" data-previous="Previous image" data-next="Next image" data-close="Close gallery" data-download="Download image" data-position="Image {current} of {total}" data-zoom="Actual image size" data-play="Play slideshow" data-pause="Pause slideshow"';
const colours=['#2f6f4f','#7a4b2a','#3b5b8c','#8c3b5b','#5b8c3b'];
const figure=n=>'<figure><a data-gallery-image href="pictures/p'+n+'.svg" aria-haspopup="dialog"><img src="pictures/p'+n+'.svg" alt="Habitat '+(n+1)+'" width="1200" height="800"></a>'+(n===4?'':'<figcaption>Habitat '+(n+1)+'</figcaption>')+'</figure>';
const gallery=(classes,attributes='')=>'<div class="site-gallery '+classes+'" data-image-gallery'+labels+attributes+'>'+colours.map((_,n)=>figure(n)).join('')+'</div>';
const page=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Reserve</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="public-gallery.css"><script src="public-gallery.js" defer></script></head><body><main style="max-width:60rem;margin:auto">'+body+'</main></body></html>';

test('published carousels, spotlights and viewers follow each gallery\'s own choices',async({page:visitor})=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-gallery-published-'));
 try{
  await mkdir(path.join(directory,'pictures'));
  for(const [n,colour] of colours.entries())await writeFile(path.join(directory,'pictures','p'+n+'.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="'+colour+'"/></svg>');
  await writeFile(path.join(directory,'style.css'),galleryLookCSS+galleryValueRule('gallery-row-300'));
  await writeFile(path.join(directory,'public-gallery.css'),await canonicalGalleryText('public-gallery.css'));
  await writeFile(path.join(directory,'public-gallery.js'),PUBLIC_GALLERY_SCRIPT);
  await writeFile(path.join(directory,'index.html'),page(
   '<section id="carousel">'+gallery('gallery-columns-1 gallery-layout-carousel gallery-shape-wide',' data-carousel-play="5" data-viewer-download="on"')+'</section>'+
   '<section id="spotlight">'+gallery('gallery-columns-3 gallery-layout-spotlight gallery-row-300',' data-viewer-backdrop="light" data-viewer-thumbnails="on" data-viewer-loop="on" data-viewer-size="full" data-viewer-transition="fade"')+'</section>'));
  const errors=[];visitor.on('pageerror',error=>errors.push(error.message));
  await visitor.setViewportSize({width:1366,height:900});await visitor.clock.install();
  await visitor.goto(pathToFileURL(path.join(directory,'index.html')).href);
  // Carousel: arrows and a dot for each slide; it moves on by itself and stops when the visitor takes over.
  const carousel=visitor.locator('#carousel'),track=carousel.locator('[data-image-gallery]'),dots=carousel.locator('.gallery-carousel-dot');
  await expect(dots).toHaveCount(5);await expect(dots.first()).toHaveAttribute('aria-current','true');
  await expect(carousel.getByRole('button',{name:'Pause slideshow',exact:true})).toBeVisible();
  await visitor.clock.runFor(5100);await expect.poll(()=>track.evaluate(node=>node.scrollLeft)).toBeGreaterThan(100);
  await carousel.getByRole('button',{name:'Next image',exact:true}).click();await expect(carousel.getByRole('button',{name:'Play slideshow',exact:true})).toBeVisible();
  await carousel.getByRole('button',{name:'Image 4 of 5',exact:true}).click();await expect(dots.nth(3)).toHaveAttribute('aria-current','true');
  // The fourth slide is in view: three slides and the spaces between them have moved past.
  const fourth=await track.evaluate(node=>node.children[3].offsetLeft-node.children[0].offsetLeft);
  await expect.poll(()=>track.evaluate(node=>Math.round(node.scrollLeft))).toBe(fourth);
  await carousel.screenshot({path:test.info().outputPath('carousel.png')});
  // Spotlight: the first picture is large; choosing a small one shows it large instead of opening the viewer.
  const spotlight=visitor.locator('#spotlight [data-image-gallery]'),large=()=>spotlight.evaluate(node=>{const figures=[...node.children],big=figures.reduce((a,b)=>a.getBoundingClientRect().width>b.getBoundingClientRect().width?a:b);return big.querySelector('img').alt;});
  expect(await large()).toBe('Habitat 1');
  expect(await spotlight.locator('img').first().evaluate(img=>Math.round(img.getBoundingClientRect().height))).toBe(300);
  await spotlight.getByRole('link',{name:'Habitat 3',exact:true}).click();
  await expect.poll(large).toBe('Habitat 3');await expect(visitor.getByRole('dialog')).toHaveCount(0);
  await spotlight.screenshot({path:test.info().outputPath('spotlight.png')});
  // The large picture opens this gallery's viewer: the whole screen, a light backdrop, small pictures to choose from,
  // no download button (downloads are offered only when a gallery chooses them), and the arrows going round
  // from the last picture to the first.
  await spotlight.getByRole('link',{name:'Habitat 3',exact:true}).click();
  const viewer=visitor.getByRole('dialog',{name:'Image gallery'});await expect(viewer).toBeVisible();
  await expect(viewer).toContainText('Image 3 of 5');await expect(viewer).toHaveClass(/public-gallery-backdrop-light/);await expect(viewer).toHaveClass(/public-gallery-size-full/);
  await expect(viewer.locator('.public-gallery-thumb')).toHaveCount(5);await expect(viewer.locator('.public-gallery-thumb').nth(2)).toHaveAttribute('aria-current','true');
  await expect(viewer.getByRole('link',{name:'Download image'})).toBeHidden();
  expect(await viewer.evaluate(node=>Math.round(node.getBoundingClientRect().width))).toBe(1366);
  await viewer.getByRole('button',{name:'Image 5 of 5',exact:true}).click();await expect(viewer).toContainText('Image 5 of 5');
  // The fifth picture has no caption, so none is shown; its description stays on the picture.
  await expect(viewer.locator('.public-gallery-caption')).toBeHidden();await expect(viewer.locator('.public-gallery-image img')).toHaveAttribute('alt','Habitat 5');
  await viewer.getByRole('button',{name:'Next image',exact:true}).click();await expect(viewer).toContainText('Image 1 of 5');
  // The fade between pictures ends with the picture fully shown (real time is resumed: the test's clock holds animations).
  await visitor.clock.resume();await expect.poll(()=>viewer.locator('.public-gallery-image img').evaluate(img=>getComputedStyle(img).opacity)).toBe('1');
  await visitor.screenshot({path:test.info().outputPath('viewer.png')});
  await viewer.getByRole('button',{name:'Close gallery',exact:true}).click();await expect(viewer).toHaveCount(0);
  // A gallery that chooses downloads offers each picture's own file, and the arrows sit beside the picture.
  await carousel.getByRole('link',{name:'Habitat 4',exact:true}).click();
  const second=visitor.getByRole('dialog',{name:'Image gallery'});await expect(second).toContainText('Image 4 of 5');
  const download=second.getByRole('link',{name:'Download image',exact:true});
  await expect(download).toBeVisible();await expect(download).toHaveAttribute('href',/\/pictures\/p3\.svg$/);await expect(download).toHaveAttribute('download','p3.svg');
  await expect.poll(()=>second.locator('.public-gallery-image img').evaluate(img=>img.complete?img.naturalWidth:0)).toBeGreaterThan(0);
  const [left,picture,right]=await Promise.all(['Previous image','Next image'].map(name=>second.getByRole('button',{name,exact:true}).boundingBox()).toSpliced(1,0,second.locator('.public-gallery-image img').boundingBox()));
  expect(left.x+left.width).toBeLessThanOrEqual(picture.x);expect(right.x).toBeGreaterThanOrEqual(picture.x+picture.width);
  // The picture fits its place, and the fade chosen by the other gallery does not play in this one.
  const stage=await second.locator('.public-gallery-image').boundingBox();expect(picture.height).toBeLessThanOrEqual(stage.height+1);
  await expect(second.locator('.public-gallery-image img')).not.toHaveClass(/public-gallery-enter/);
  await visitor.screenshot({path:test.info().outputPath('viewer-download.png')});
  await visitor.keyboard.press('Escape');await expect(second).toHaveCount(0);
  expect(errors).toEqual([]);
 }finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});}
});
