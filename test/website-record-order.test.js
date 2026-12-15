import test from 'node:test';
import assert from 'node:assert/strict';
import {menuReadingOrder,orderRecordPages} from '../src/website-record-pager.js';

const home=menu=>'<!doctype html><html lang="en"><head><title>Home</title></head><body><nav aria-label="Website" data-website-menu=""><ul class="site-menu">'+menu+'</ul></nav><main><h1>Home</h1></main></body></html>';
const row=(page,title,dateFrom=null)=>({id:page,title,dateFrom,dateTo:null,page});

test('the website menu gives its pages in reading order, each item before the items under it',()=>{
 const html=home('<li><a href="index.html">Home</a></li>'
  +'<li><a href="guide/start.html">Start</a><details class="site-submenu"><summary>&#9662;</summary><ul class="site-menu"><li><a href="start/install.html">Install</a></li><li><a href="start/tour.html#windows">Tour</a></li></ul></details></li>'
  +'<li><a href="https://example.org/">Elsewhere</a></li><li><a href="start/install.html">Install again</a></li>');
 // Addresses of other websites are not pages; a page reached twice keeps its first place; a part of a page is its page.
 assert.deepEqual(menuReadingOrder(html),['index.html','guide/start.html','start/install.html','start/tour.html']);
});

test('record pages follow the menu when it leads to all of them, and their dates otherwise',()=>{
 const rows=[row('b.html','Installing','2026-12-01'),row('a.html','What it is','2026-12-02'),row('c.html','A tour',null)];
 // The author's order in the menu, whatever the dates and titles.
 assert.deepEqual(orderRecordPages(rows,['index.html','a.html','b.html','c.html']).map(item=>item.page),['a.html','b.html','c.html']);
 // A menu that misses one of them does not decide: by date, undated records last.
 assert.deepEqual(orderRecordPages(rows,['a.html','b.html']).map(item=>item.page),['b.html','a.html','c.html']);
 assert.deepEqual(orderRecordPages(rows).map(item=>item.page),['b.html','a.html','c.html']);
 // The rows given are left as they were.
 assert.deepEqual(rows.map(item=>item.page),['b.html','a.html','c.html']);
});
