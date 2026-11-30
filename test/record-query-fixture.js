import {randomUUID} from 'node:crypto';
import {sampleNotebook} from '../src/sample.js';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
export function queryFixture(){
 const book=sampleNotebook(),project=book.projects[0],notebook=book.notebooks[0],source=structuredClone(book.entries[0]);
 const child={...project,id:randomUUID(),title:'Music studies',parentId:project.id},outside={...project,id:randomUUID(),title:'Separate team'};
 book.projects.push(child,outside);
 const second={...notebook,id:randomUUID(),projectId:child.id,title:'Session book'},third={...notebook,id:randomUUID(),projectId:outside.id,title:'Other book'};book.notebooks.push(second,third);
 const template=id=>({id:randomUUID(),profileId:id,label:'Study',description:'',fields:[],values:{}});
 const record=(title,date,tags,extra={})=>({...structuredClone(source),id:randomUUID(),title,occurredOn:date,tags,figures:[],sections:[],body:'Shared measurement notes',status:'completed',...extra});
 book.entries=[
  record('Summer take 1','2026-06-01',['sound','summer'],{notebookId:second.id,template:template('arts-creative'),share:false}),
  record('Summer take 2','2026-06-30',['sound','summer'],{notebookId:second.id,template:template('arts-creative'),status:'incomplete',outcome:'Recorder stopped early'}),
  record('Field visit','2026-06-15',['summer','wildlife'],{template:template('environmental-agricultural')}),
  record('Winter take','2026-01-10',['sound'],{notebookId:second.id,template:template('arts-creative')}),
  record('Summer elsewhere','2026-06-15',['sound','summer'],{notebookId:third.id,template:template('arts-creative')}),
  record('Untyped summer note','2026-06-20',['summer'],{type:'note'})
 ];
 return book;
}

// The same six records in real lab books: project "Patterns in the everyday" holds lab book
// "Field journal" (Field visit, Untyped summer note) and "Session book" (the three takes); project
// "Separate team" holds "Other book" (Summer elsewhere). Projects do not nest, so the session
// recordings are a second lab book of the same project. With `count`, record i is built from seed
// i % 6 and changed by `each(record,i)`; it stays in its seed's lab book. `f.records` lists them in
// that order and `f.labBookOf(record)` names the lab book holding one. The workspace is titled
// after its folder, as the application names it when it opens.
export async function queryLabBooks(directory,{count=6,each=record=>record}={}){
 // One record type per lab type, shared by the records of that type.
 const types={},template=id=>types[id]??={id:randomUUID(),profileId:id,label:'Study',description:'',fields:[],values:{}};
 const seeds=[['session','Summer take 1','2026-06-01',['sound','summer'],{template:template('arts-creative'),share:false}],
  ['session','Summer take 2','2026-06-30',['sound','summer'],{template:template('arts-creative'),status:'incomplete',outcome:'Recorder stopped early'}],
  ['book','Field visit','2026-06-15',['summer','wildlife'],{template:template('environmental-agricultural')}],
  ['session','Winter take','2026-01-10',['sound'],{template:template('arts-creative')}],
  ['other','Summer elsewhere','2026-06-15',['sound','summer'],{template:template('arts-creative')}],
  ['book','Untyped summer note','2026-06-20',['summer'],{type:'note'}]];
 const order=Array.from({length:count},(_,i)=>i),place=i=>seeds[i%6][0];
 // A record's type must be one its lab book defines: each lab book lists the types of its seeds.
 const configuration=book=>{const sections=seeds.filter(seed=>seed[0]===book&&seed[4].template).map(seed=>{const {values:_values,...type}=seed[4].template;return {...structuredClone(type),key:'study-'+type.profileId,enabled:true};});return sections.length?{profiles:[...new Set(sections.map(s=>s.profileId))].map(id=>({id,version:1,enabled:true})),sections:[...new Map(sections.map(s=>[s.id,s])).values()]}:null;};
 const make=book=>id=>order.filter(i=>place(i)===book).map(i=>{const [,title,date,tags,extra]=seeds[i%6];return each({...sampleRecords(id)[0],title,occurredOn:date,tags,figures:[],sections:[],body:'Shared measurement notes',status:'completed',chart:null,...structuredClone(extra),id:randomUUID()},i);});
 const f=await labBookWorkspace(directory,{workspaceTitle:'workspace',records:make('book'),configuration:configuration('book')});
 f.session=await f.addLabBook(f.project,'Session book',{records:make('session'),configuration:configuration('session')});
 f.outside=await f.addProject('Separate team');
 f.other=await f.addLabBook(f.outside,'Other book',{records:make('other'),configuration:configuration('other')});
 const lists={book:[...f.book.records],session:[...f.session.records],other:[...f.other.records]};
 f.records=order.map(i=>lists[place(i)].shift());
 f.labBookOf=record=>[f.book,f.session,f.other].find(book=>book.records.some(r=>r.id===record.id));
 return f;
}
