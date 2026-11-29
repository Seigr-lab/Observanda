import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
test('large preview ranges remain bounded on both viewports and preserve complete data through navigation',async({page})=>{
 await page.context().route('https://figure-window.test/**',async route=>{const url=new URL(route.request().url());await route.fulfill({contentType:url.pathname==='/'?'text/html':url.pathname.endsWith('.json')?'application/json':'text/javascript',body:url.pathname==='/'?'<main id="host"></main>':await readFile(new URL('../../src/web'+url.pathname,import.meta.url),'utf8')});});await page.goto('https://figure-window.test/');
 await page.evaluate(async()=>{const {figurePreviews}=await import('/figure-preview.js'),{createFigure,createSeries}=await import('/figure-model.js');window.figure=createFigure();figure.kind='scatter';figure.series[0].points=Array.from({length:100000},(_,index)=>({x:index,y:index%23,error:null}));figure.series.push({...createSeries('Independent series'),points:[{x:7,y:91,error:null}]});window.original=JSON.stringify(figure);window.previews=figurePreviews();previews.mount(document.getElementById('host'),figure);});
 const host=page.locator('#host'),markers=host.locator('.figure-series-graphic circle');await expect(host.locator('[data-figure-preview-range]')).toContainText('of 100000');expect(await markers.count()).toBeLessThanOrEqual(128);expect(await host.locator('*').count()).toBeLessThan(600);
 await page.setViewportSize({width:800,height:600});
 // The page of observations follows the window width; read it from the range and check one full step.
 const range=host.locator('[data-figure-preview-range]');await expect(range).toHaveText(/^1-\d+ of 100000$/);const size=Number((await range.textContent()).match(/^1-(\d+)/)[1]);expect(size).toBeLessThanOrEqual(128);
 await expect(markers).toHaveCount(size);await host.locator('[data-figure-preview="observations-next"]').click();await expect(range).toHaveText((size+1)+'-'+(2*size)+' of 100000');await expect(markers.first().locator('title')).toContainText(String(size));
 await host.locator('[data-figure-preview-position="observations"]').fill('100000');await host.locator('[data-figure-preview="observations"]').click();await expect(markers).toHaveCount(1);await expect(host.locator('[data-figure-preview-range]')).toHaveText('100000-100000 of 100000');
 await host.locator('[data-figure-preview="series-next"]').click();await expect(host.locator('[data-figure-preview-range]')).toHaveText('1-1 of 1');await expect(host).toContainText('Independent series');expect(await page.evaluate(()=>JSON.stringify(figure)===original)).toBe(true);
 await page.evaluate(()=>{previews.release();document.getElementById('host').remove();});
});
