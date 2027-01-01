import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const web=name=>readFile(new URL('../../src/web/'+name,import.meta.url),'utf8');
test('the opening screen explains a long wait, and only while it is still shown',async({page})=>{
 const messages=JSON.parse(await web('locales/en/startup.json')),script=(await web('startup.js')),first='<div id="app"><div class="loading">'+messages.opening+'</div></div>';
 await page.route('http://opening.test/**',route=>route.request().url().endsWith('/startup.js')?route.fulfill({contentType:'text/javascript; charset=utf-8',body:'const messages='+JSON.stringify(messages)+';\n'+script}):route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><script src="/startup.js"></script>'+first}));
 await page.clock.install();
 await page.goto('http://opening.test/');await page.clock.runFor(10000);
 await expect(page.locator('#app')).toHaveText(messages.opening);await expect(page.getByRole('status')).toHaveCount(0);
 await page.clock.runFor(11000);await expect(page.getByRole('status')).toHaveText(messages.openingSlow);
 await page.goto('http://opening.test/?ready');await page.evaluate(()=>document.getElementById('app').replaceChildren('Workspace'));await page.clock.runFor(30000);
 await expect(page.locator('#app')).toHaveText('Workspace');
});
