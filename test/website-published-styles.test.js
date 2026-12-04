import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {applyPublishedStyles,PublishedStyleLayout} from '../src/website-published-styles.js';

// A published website holds its stylesheets in one folder, and only the ones that style something:
// empty page sheets are left out with their links, identical copies are published once.
const read=(files,name)=>Buffer.from(files.get(name)).toString('utf8');
const head=(...links)=>'<!doctype html><html><head><title>Atlas</title>'+links.map(href=>'<link rel="stylesheet" href="'+href+'">').join('')+'</head><body><p>Atlas</p></body></html>';

test('published stylesheets move into one folder, without empty sheets or repeated copies',async()=>{
 const record='.record{margin:0 auto;max-width:48rem}';
 const files=new Map([
  ['index.html',Buffer.from(head('style.css','page-1.css','source-a.css'))],
  ['notes/field.html',Buffer.from(head('../style.css','../page-2.css','../source-b.css','../public-gallery.css'))],
  ['style.css',Buffer.from('body{background:url(pictures/paper.png)}\n@font-face{font-family:A;src:url("fonts/custom-a.woff2")}')],
  ['page-1.css',Buffer.from('/* Styles for this page only. */\n')],
  ['page-2.css',Buffer.from('  \n')],
  ['source-a.css',Buffer.from(record)],['source-b.css',Buffer.from(record)],
  ['public-gallery.css',Buffer.from('.public-gallery{display:grid}')],
  ['public-gallery.js',Buffer.from('(()=>{})();')],
  ['pictures/paper.png',Buffer.from([1,2,3])],
 ]);
 const saved=[...files.keys()],layout=await applyPublishedStyles(files);
 const shared='styles/shared-'+createHash('sha256').update(record).digest('hex').slice(0,16)+'.css';
 assert.deepEqual([...files.keys()].filter(name=>name.endsWith('.css')).sort(),[shared,'styles/public-gallery.css','styles/style.css'].sort());
 // Nothing else moves, and no stylesheet is left at the top of the site.
 for(const name of ['index.html','notes/field.html','public-gallery.js','pictures/paper.png'])assert.ok(files.has(name),name);
 // Pages link only the sheets that are published, from where they are.
 assert.equal(read(files,'index.html'),head('styles/style.css',shared));
 assert.equal(read(files,'notes/field.html'),head('../styles/style.css','../'+shared,'../styles/public-gallery.css'));
 // Addresses inside a moved sheet still reach the same files.
 const css=read(files,'styles/style.css');
 assert.match(css,/url\("\.\.\/pictures\/paper\.png"\)/);assert.match(css,/url\("\.\.\/fonts\/custom-a\.woff2"\)/);
 assert.equal(read(files,shared),record);
 // The layout says where each saved sheet went, so every saved file is accounted for.
 for(const name of saved)assert.ok(files.has(name)||files.has(layout.target.get(name))||layout.dropped.has(name),name);
 assert.deepEqual([...layout.dropped].sort(),['page-1.css','page-2.css']);
});

test('sheets already in the folder keep their names, and a taken name keeps a sheet where it was',async()=>{
 const files=new Map([
  ['index.html',Buffer.from(head('styles/site.css','theme.css'))],
  ['styles/site.css',Buffer.from('body{color:navy}')],
  ['theme.css',Buffer.from('h1{color:teal}')],
  ['styles/theme.css',Buffer.from('h2{color:olive}')],
 ]);
 await applyPublishedStyles(files);
 assert.equal(read(files,'styles/site.css'),'body{color:navy}');
 // theme.css cannot move onto the sheet already called styles/theme.css, so it stays.
 assert.equal(read(files,'theme.css'),'h1{color:teal}');assert.equal(read(files,'styles/theme.css'),'h2{color:olive}');
 assert.equal(read(files,'index.html'),head('styles/site.css','theme.css'));
});

test('a site without stylesheets is published unchanged',async()=>{
 const page=Buffer.from(head()),files=new Map([['index.html',page]]);
 const layout=await applyPublishedStyles(files);
 assert.deepEqual([...files.keys()],['index.html']);assert.equal(layout.changes,false);assert.ok(layout instanceof PublishedStyleLayout);assert.equal(files.get('index.html'),page);
});
