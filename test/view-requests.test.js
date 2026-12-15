import test from 'node:test';
import assert from 'node:assert/strict';
import {viewRequests} from '../desktop/view-requests.js';

test('a capture waits until the page has had no request open for a moment',()=>{
 let time=0;const requests=viewRequests({now:()=>time,quietMs:400});
 // Just started: nothing open, but not quiet long enough yet.
 assert.equal(requests.quiet(),false);
 time=400;assert.equal(requests.quiet(),true);
 // A part of the page loading after the page itself, such as a record's runs.
 requests.begin(1);requests.begin(2);time=2000;
 assert.equal(requests.quiet(),false);assert.equal(requests.open,2);
 requests.end(1);time=3000;assert.equal(requests.quiet(),false);
 requests.end(2);time=3399;assert.equal(requests.quiet(),false);
 time=3400;assert.equal(requests.quiet(),true);
 // Ending a request it never saw, or the same one twice, changes nothing.
 requests.end(7);requests.end(2);assert.equal(requests.quiet(),true);assert.equal(requests.open,0);
});
