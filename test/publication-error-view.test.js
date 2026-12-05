import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveIssueText,publicationErrorView} from '../src/web/publication-error-view.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const error={code:'PUBLISH_NOT_LIVE',message:'Two files need review.',details:[{path:'old/index.html',reason:'missing'}]};

test('a publication issue names its dialog only when the dialog asks for it',()=>{
 const dialog=publicationErrorView(error,esc,{titleId:'dialog-title'}),inline=publicationErrorView(error,esc);
 assert.match(dialog,/^<section role="alert"><h2 id="dialog-title">[^<]+<\/h2>/);
 assert.match(inline,/^<section role="alert"><h2>[^<]+<\/h2>/);
 assert.equal(publicationErrorView({code:'OTHER'},esc,{titleId:'dialog-title'}),null);
});

test('a live file that differs from the upload says what may be changing it',()=>{
 for(const reason of ['size','hash'])assert.match(liveIssueText({path:'index.html',reason}),/different file than the one uploaded.*content delivery network/);
 assert.equal(liveIssueText({path:'index.html',reason:'missing'}),'The server did not return this file successfully.');
 assert.equal(liveIssueText({path:'index.html',reason:'unknown'}),'The request failed or timed out.');
});
