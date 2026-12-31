import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {viewCaptureRequest} from '../src/view-capture-access.js';

const project=randomUUID(),book=randomUUID(),otherBook=randomUUID(),otherProject=randomUUID();
const keys={
 workspace:{scope:{kind:'workspace'}},
 project:{scope:{kind:'project',projectId:project}},
 book:{scope:{kind:'lab-book',projectId:project,labBookId:book}}
};
const read=(p,b,part)=>'/api/projects/'+p+'/lab-books/'+b+'/'+part;

test('a picture of a record opens its lab book with the fonts and media limits it reads on entry',()=>{
 for(const part of ['fonts','media-policy']){
  for(const key of Object.values(keys))assert.equal(viewCaptureRequest(key,'GET',read(project,book,part)),true,part);
  // Another lab book or project stays out of a narrower key's reach.
  assert.equal(viewCaptureRequest(keys.book,'GET',read(project,otherBook,part)),false,part);
  assert.equal(viewCaptureRequest(keys.project,'GET',read(otherProject,book,part)),false,part);
  assert.equal(viewCaptureRequest(keys.workspace,'GET',read(otherProject,otherBook,part)),true,part);
  // The capture window only reads.
  assert.equal(viewCaptureRequest(keys.book,'POST',read(project,book,part)),false,part);
 }
 assert.equal(viewCaptureRequest(keys.book,'GET',read(project,book,'fonts/library')),false);
});
