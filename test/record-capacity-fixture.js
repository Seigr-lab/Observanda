import {randomUUID} from 'node:crypto';
import {labBookContent,sampleRecords} from './lab-book-fixture.js';
import {upgradeNotebook,MAX_BYTES} from '../src/model.js';
import {serialize} from '../src/storage-format.js';
// Built in a lab book's content: one made in memory unless a lab book's stored content is given (see
// `labBookDraft` in lab-book-fixture.js), which then receives the records.
export function largeRecordBook({book=upgradeNotebook(labBookContent('Field journal'))}={}){
 const record={...sampleRecords(book.notebooks[0].id)[2],type:'note',title:'Large authored record',body:'',sections:[],figures:[],relations:[],attachments:[]};
 book.entries=[record];
 // Leave only 1 KiB below the current complete-workspace compatibility limit.
 for(let i=0;i<30;i++){
  const section={id:randomUUID(),title:'Observations '+i,body:''};record.sections.push(section);
  const remaining=MAX_BYTES-1024-Buffer.byteLength(serialize(book));
  section.body='界'.repeat(Math.min(60000,Math.max(0,Math.floor(remaining/3))));
  if(section.body.length<60000)break;
 }
 return book;
}
