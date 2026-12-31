import {test} from 'node:test';
import assert from 'node:assert/strict';
import {launchAddress} from '../src/web/application-startup.js';

const at=(search,pathname='/')=>({pathname,search});
test('a launch opens the page it names, as a link to that page does, and nothing else',()=>{
 // The page named by the launch becomes the address the app restores.
 assert.equal(launchAddress(at('?open='+encodeURIComponent('#/owners/a/books/b/records/c/read'))),'/#/owners/a/books/b/records/c/read');
 // Other start-up choices are kept; a launch without a page opens as before.
 assert.equal(launchAddress(at('?view=website&open='+encodeURIComponent('#/website'))),'/?view=website#/website');
 assert.equal(launchAddress(at('?view=website')),'/?view=website');assert.equal(launchAddress(at('')),'/');
 // Only an app address is followed: never another site, a script or a second fragment.
 for(const open of ['https://example.org/','javascript:alert(1)','#/a#b','#/','#/a b','records/c'])assert.equal(launchAddress(at('?open='+encodeURIComponent(open))),'/',open);
});
