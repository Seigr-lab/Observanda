import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sampleNotebook} from '../src/sample.js';
import {upgradeNotebook} from '../src/model.js';
import {createFigure} from '../src/web/figure-model.js';
import {recordRevisionField} from '../src/web/record-revision-view.js';
import {recordPage} from './fixtures/record-page.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photo={id:randomUUID(),kind:'image',caption:'Capped brood',alt:'Stored alternative',transcript:'',share:true,sharePdf:true};
const placed=(figureId,alternative)=>({type:'book_figure',attrs:{version:1,id:randomUUID(),figureId,alternative}});
// The markup of one placement block, from its opening tag to the next placement or the end.
const placement=(html,marker)=>{const start=html.lastIndexOf('<div class="book-figure-placement"',html.indexOf(marker)),end=html.indexOf('<div class="book-figure-placement"',start+1);return html.slice(start,end<0?undefined:end);};

function record(){
 const book=upgradeNotebook(sampleNotebook()),entry=book.entries.find(e=>e.share),plot=createFigure();
 plot.title='Brood count';plot.series[0].points=[{x:0,y:1},{x:1,y:3}];
 entry.attachments=[photo];entry.figures=[plot];
 entry.body={type:'doc',content:[placed(photo.id,'A frame of capped brood\nclose up'),placed(plot.id,'Counts rise\nfrom one to three')]};
 return {book,entry,plot};
}

test('a picture placed in record text uses the placement alternative as its alt and shows it only once in the app',()=>{
 const {entry,plot}=record(),html=recordRevisionField('body',entry,esc);
 const picture=placement(html,'record-figure-'+photo.id);
 assert.match(picture,/<img [^>]*alt="A frame of capped brood close up"/);
 assert.doesNotMatch(picture,/book-diagram-reading/);
 assert.equal(picture.split('A frame of capped brood').length-1,1);
 assert.equal(picture.split('Capped brood').length-1,1);
 // A placed data figure keeps its alternative as a visible reading list.
 const data=placement(html,'record-figure-'+plot.id);
 assert.match(data,/<ol class="book-diagram-reading"><li>Counts rise<\/li><li>from one to three<\/li><\/ol>/);
});

test('a picture placed in record text uses the placement alternative as its alt on a website page',()=>{
 const {book,entry}=record();entry.body={type:'doc',content:[placed(photo.id,'A frame of capped brood\nclose up')]};
 const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex');
 const {html}=recordPage(book,entry,{mediaFiles:new Map([[photo.id,{kind:'image',extension:'png',bytes:png}]])});
 const picture=placement(html,'record-figure-'+photo.id);
 assert.match(picture,/<img [^>]*alt="A frame of capped brood close up"/);
 assert.doesNotMatch(picture,/book-diagram-reading/);
 assert.equal(picture.split('A frame of capped brood').length-1,1);
});
