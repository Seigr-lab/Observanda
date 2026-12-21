import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSVG,safeSVGStyle} from '../src/web/website-svg-picture.js';
import {pictureFileName,pictureNamesIn} from '../src/web/website-picture-names.js';
import {addedPicture,websitePictureUpload} from '../src/website-picture-upload.js';

const ns='xmlns="http://www.w3.org/2000/svg"',svg=(inside,head=ns+' viewBox="0 0 40 20" width="40" height="20"')=>'<svg '+head+'>'+inside+'</svg>';
test('a drawing of shapes, text, colours, patterns and motion is accepted with its size',()=>{
 for(const inside of ['<path d="M0 0L9 9"/>','<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="9" height="9" fill="url(#g)"/>','<style>.a{fill:red} .b&gt;.a{filter:url(#f)}</style><g class="a" style="fill:url(\'#g\')"/>','<title>A &amp; B</title><text x="1">Hi &lt;there&gt;</text>','<use href="#g"/>','<image href="data:image/png;base64,iVBORw0="/>','<circle r="2"><animate attributeName="r" from="1" to="2" dur="1s"/></circle>'])
  assert.deepEqual(checkSVG(svg(inside)),{width:40,height:20},inside);
});
test('scripts, handlers, outside addresses and hidden markup in a drawing are refused',()=>{
 for(const inside of ['<script>alert(1)</script>','<g onload="x()"/>','<g ONCLICK="x()"/>','<foreignObject><div/></foreignObject>','<a href="https://x.example"><path/></a>','<use href="https://x.example/a.svg#b"/>','<image href="https://x.example/a.png"/>','<image href="data:image/svg+xml;base64,PHN2Zz4="/>','<image href="&#106;avascript:x"/>',
  '<style>@import "https://x.example/a.css";</style>','<style>.a{fill:url(https://x.example/a)}</style>','<style>.a{fill:u\\72l(x)}</style>','<g style="background:url(//x.example/a)"/>','<animate attributeName="href" to="javascript:x"/>','<set attributeName="onload" to="x"/>','<!-- <script/> -->','<![CDATA[<script/>]]>','<?xml-stylesheet href="a"?>','&unknown;','<x:script xmlns:x="http://www.w3.org/2000/svg"/>','<g><path></g></path>','<title><g/></title>',"<g fill='red'/>"])
  assert.equal(checkSVG(svg(inside)),null,inside);
 for(const text of ['<!DOCTYPE svg [<!ENTITY a "b">]>'+svg(''),svg('')+svg(''),svg('')+'x','<svg '+ns+'>',svg('','viewBox="0 0 1 1" width="1" height="1"'),svg('',ns+' width="1" height="1"'),'<html/>','',null])assert.equal(checkSVG(text),null,String(text));
 assert.equal(safeSVGStyle('fill:url("#a")'),true);assert.equal(safeSVGStyle('fill:url(#a'),false);assert.equal(safeSVGStyle('/* open'),false);assert.equal(safeSVGStyle("fill:url('#a)"),false);
 // A drawing made to be slow to read is refused as quickly as any other.
 const began=performance.now();for(const part of ['url(','/*',' ','url( ','&#1','<g '])checkSVG(svg('<g style="'+part.replaceAll('<','').repeat(2**20/part.length)+'"/>'));assert.ok(performance.now()-began<5000);
});
test('the service stores an added drawing as it was sent and refuses one that needs cleaning',async()=>{
 const name='pictures/11111111-2222-4333-8444-555555555555.svg',good=Buffer.from(svg('<path d="M0 0"/>'));
 assert.ok(pictureFileName.test(name));assert.deepEqual(pictureNamesIn('a '+name+' b'),[name]);assert.equal(pictureFileName.test(name+'z'),false);
 assert.deepEqual(addedPicture(name,good),good);
 assert.throws(()=>addedPicture(name,Buffer.from(svg('<script/>'))),{code:'INVALID'});assert.throws(()=>addedPicture(name,Buffer.from([0xff,0xfe])),{code:'INVALID'});
 const control=Buffer.from(JSON.stringify({pictures:[{name,size:good.length}]})),size=Buffer.alloc(4);size.writeUInt32BE(control.length);
 const {pictures}=await websitePictureUpload((async function*(){yield Buffer.concat([size,control,good]);})());
 const got=[];for await(const item of pictures())got.push(item);assert.deepEqual(got,[{name,bytes:good}]);
});
