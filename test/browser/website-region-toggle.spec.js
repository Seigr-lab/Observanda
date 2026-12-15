import {test,expect} from '@playwright/test';
import {regionWrapper,regionStylesheet} from '../../src/website-region-markup.js';
import {PUBLIC_REGIONS_SCRIPT} from '../../src/public-regions.js';

// A sidebar that collapses on phones, on a page as a published site writes it.
const settings={mobile:'collapsed',mobileTitle:'Contents',side:'left',width:240};
const page=script=>'<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>'+regionStylesheet({sidebar:{settings}})+'</style></head><body>'+
 regionWrapper('sidebar',settings,'<section><h2>Pages</h2><a href="a.html">First page</a></section>')+'<main><h1>Page</h1></main>'+(script?'<script>'+PUBLIC_REGIONS_SCRIPT+'</script>':'')+'</body></html>';

for(const scripts of [false,true])test(`a phone-collapsed region is closed on phones and shown on wide screens, ${scripts?'with':'without'} the page script`,async({browser})=>{
 const context=await browser.newContext({javaScriptEnabled:scripts});
 try{
  const tab=await context.newPage(),link=tab.getByRole('link',{name:'First page'}),title=tab.locator('summary');
  await tab.setViewportSize({width:375,height:800});await tab.setContent(page(scripts));
  // On a phone only its title shows, and a tap opens it.
  await expect(title).toBeVisible();await expect(link).toBeHidden();
  await title.click();await expect(link).toBeVisible();
  // On a wide screen its content shows and its title does not.
  await tab.setViewportSize({width:1366,height:800});await tab.setContent(page(scripts));
  await expect(link).toBeVisible();await expect(title).toBeHidden();
 }finally{await context.close();}
});
