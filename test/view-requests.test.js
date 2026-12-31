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

test('background checks the page repeats never hold the picture',()=>{
 let time=0;const requests=viewRequests({now:()=>time,quietMs:400});
 // The first activity check loads like any other part of the page.
 requests.begin(1,'GET /api/activity');time=100;assert.equal(requests.open,1);requests.end(1);
 // Every later one, even still open, leaves the page quiet.
 time=600;requests.begin(2,'GET /api/activity');requests.begin(3,'POST /api/projects/a/lab-books/b/workspace/read/version');time=700;
 assert.equal(requests.open,1);requests.end(3);time=1100;requests.begin(4,'POST /api/projects/a/lab-books/b/workspace/read/version');
 time=1500;assert.equal(requests.quiet(),true);
 // A part of the page not loaded before still holds it.
 requests.begin(5,'GET /media/picture-2');assert.equal(requests.quiet(),false);requests.end(5);time=1900;assert.equal(requests.quiet(),true);
});
