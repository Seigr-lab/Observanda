import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {applyAssetFingerprints,fingerprintAssetLinks,plainAssetLinks} from '../src/website-asset-fingerprints.js';
import {contentBuffer} from '../src/file-content.js';

const fingerprint=text=>createHash('sha256').update(text).digest('hex').slice(0,12);
const page=head=>'<!doctype html><html><head>'+head+'</head><body><img src="../pictures/a.png" alt=""><a href="../styles/style.css">Sheet</a></body></html>';

test('published pages ask for their stylesheets and scripts by a fingerprint of their content',async()=>{
 const css='body{color:navy}',script='console.log(1)';
 const files=new Map([
  ['notes/one.html',Buffer.from(page('<link rel="stylesheet" href="../styles/style.css"><link rel="icon" href="../styles/style.css"><link rel="stylesheet" href="https://example.org/remote.css"><link rel="stylesheet" href="../styles/missing.css"><script defer src="../public-lists.js"></script><link rel="stylesheet" href="../styles/style.css?v=kept">'))],
  ['styles/style.css',Buffer.from(css)],['public-lists.js',Buffer.from(script)],['pictures/a.png',Buffer.from('png')],
 ]);
 await applyAssetFingerprints(files);
 // Only stylesheets and scripts of the website are fingerprinted; other links, remote files, missing files and
 // addresses that already carry a query keep their address.
 assert.equal((await contentBuffer(files.get('notes/one.html'))).toString(),page('<link rel="stylesheet" href="../styles/style.css?v='+fingerprint(css)+'"><link rel="icon" href="../styles/style.css"><link rel="stylesheet" href="https://example.org/remote.css"><link rel="stylesheet" href="../styles/missing.css"><script defer src="../public-lists.js?v='+fingerprint(script)+'"></script><link rel="stylesheet" href="../styles/style.css?v=kept">'));
 // The fingerprint follows the content: a changed sheet gets a new address, an unchanged page stays byte for byte.
 const changed=fingerprintAssetLinks(page('<link rel="stylesheet" href="../styles/style.css">'),'notes/one.html',()=>fingerprint('body{color:teal}'));
 assert.match(changed,new RegExp('href="\\.\\./styles/style\\.css\\?v='+fingerprint('body{color:teal}')+'"'));
 const plain=page('<title>No assets</title>');
 assert.equal(fingerprintAssetLinks(plain,'index.html',()=>'0123456789ab'),plain);
});

test('a website from elsewhere asks for its own stylesheets and scripts without their query',()=>{
 const files=new Set(['styles/style.css','app.js']),exists=name=>files.has(name);
 const arriving=page('<link rel="stylesheet" href="../styles/style.css?v=3c7361bdceaf"><script src="../app.js?build=7"></script><link rel="stylesheet" href="../styles/other.css?v=1"><link rel="stylesheet" href="https://example.org/remote.css?v=2">');
 // Only links to files of the website lose their query; a missing file or a remote address keeps its address.
 assert.equal(plainAssetLinks(arriving,'notes/one.html',exists),page('<link rel="stylesheet" href="../styles/style.css"><script src="../app.js"></script><link rel="stylesheet" href="../styles/other.css?v=1"><link rel="stylesheet" href="https://example.org/remote.css?v=2">'));
});
