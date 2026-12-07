import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordRevisionField} from '../src/web/record-revision-view.js';
import {t} from '../src/web/i18n/index.js';

const esc=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const field=(key,label,type='text',extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});
const terms=html=>[...html.matchAll(/<dt>([^<]*)<\/dt>/g)].map(match=>match[1]);

// Reading a record shows the fields that hold something; editing and comparisons list every field,
// so an empty one can be filled in or seen to have lost its value.
test('a reading view leaves out a record type\'s empty fields',()=>{
 const fields=[field('artist','Artist'),field('spotify','Spotify'),field('tidal','TIDAL'),field('tracks','Tracks','records',{recordType:'recording'}),field('count','Tracks counted','number'),field('vinyl','On vinyl','boolean')];
 const record={template:{label:'Label release',fields,values:{artist:'Stones Of Blood',spotify:'',tidal:null,tracks:[],count:0,vinyl:false}}};
 assert.deepEqual(terms(recordRevisionField('template',record,esc,{emptyFields:false})),['Artist','Tracks counted','On vinyl']);
 assert.deepEqual(terms(recordRevisionField('template',record,esc)),['Artist','Spotify','TIDAL','Tracks','Tracks counted','On vinyl']);
 // A type whose fields all hold nothing reads as none, under the type's name.
 const empty=recordRevisionField('template',{template:{label:'Label release',fields:fields.slice(1,4),values:{}}},esc,{emptyFields:false});
 assert.equal(terms(empty).length,0);assert.match(empty,/Label release/);assert.ok(empty.includes(esc(t('recordEditors','revisionNone'))));
});
