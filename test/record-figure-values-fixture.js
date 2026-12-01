import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
export {labBookRoute} from './lab-book-fixture.js';
import {RecordValues} from '../src/record-values.js';
import {RecordWriting} from '../src/record-writing.js';
import {createFigure} from '../src/web/figure-model.js';
import {createComposition} from '../src/web/figure-composition.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {ResearchRecords,recordRevision} from '../src/research.js';
import {MediaStore} from '../src/media.js';
// One draft record with sections, plots, a figure result and a retained analysis, kept in a lab book:
// `workspace` is the lab book's store, `vault` its key, and `book` its stored content; `home` the workspace's own store, `root` the application root,
// `project` and `labBook` give the record's address (`address`, `addressOf(id)` for another record; `labBookPage` the lab book's page, where Review drafts lives).
export async function figureValueFixture({large=false,tags=null,extraNotebooks=[]}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-figure-values-'));
 const records=id=>{const record=sampleRecords(id)[2];record.status='draft';
 if(tags)record.tags=tags;
 record.sections=Array.from({length:73},(_,i)=>({id:randomUUID(),title:'Section '+i,body:large?'exact'.repeat(5600):'Retained observation '+i}));
 record.figures=Array.from({length:9},(_,i)=>{const f=createFigure();f.title='Observation '+i;f.kind='scatter';f.series[0].points=[{x:1,y:i+2,error:null,xLower:.5,xUpper:1.5,yLower:i+1,yUpper:i+3,count:4},{x:2,y:i+3,error:null,count:9}];f.markerArea={unitArea:24,label:'Repeated observations'};return f;});
 const compound=createComposition(record.figures.slice(0,3));compound.title='Panel comparison';record.figures[8]=compound;
 record.results={version:1,statements:[{id:randomUUID(),kind:'figure',figureId:compound.panels[0].figure.id,title:'First acquisition result',text:'Two observations.',limitations:'Synthetic fixture only.',basis:'authored',source:null}]};
 record.body={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before comparison'}]},{type:'book_figure',attrs:{version:1,id:randomUUID(),figureId:compound.id,alternative:'Compare acquisitions'}},{type:'paragraph',content:[{type:'text',text:'After comparison'}]}]};
 return [record];};
 const f=await labBookWorkspace(directory,{records});
 try{
  // Further lab books the project starts with, beside the record's own.
  for(const book of extraNotebooks)await f.addLabBook(f.project,book.title??'Further lab book');
  const workspace=f.book.storage,ready=await workspace.read(),saved=ready.book.entries[0],materials=new ResearchMaterials(workspace),figure=saved.figures[0],workspaceId=ready.book.id;
  const analysis=await workspace.withLock(()=>materials.commit({kind:'analysis',recordId:saved.id,title:'Retained plot calculation',content:{inputs:[],outputs:[],tool:'Synthetic calculator',version:'1',parameters:'Two observations',figure:structuredClone(figure)}}));
  // The plot names its retained analysis through an ordinary record save.
  const stored=structuredClone(saved);figure.source=analysis;await new ResearchRecords(workspace,new MediaStore(workspace)).save({workspaceId,changes:[{id:saved.id,expectedRevision:recordRevision(stored),record:saved}]});
  if(large){const writing=new RecordWriting(workspace),target={workspaceId,recordId:saved.id,sectionId:null},base=await writing.read(target);saved.body.content.push({type:'paragraph',content:[{type:'text',text:'Extended observations '.repeat(2500)}]});await writing.save({...target,expectedRevision:base.revision,value:{body:saved.body}});}
  const values=new RecordValues(workspace),target=id=>({workspaceId,recordId:saved.id,field:'figure:'+id});
  return {...f,home:f.workspace,workspace,vault:f.book.key,labBook:f.book,directory,book:ready.book,record:saved,addressOf:id=>'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+id,labBookPage:'#/owners/'+f.project.id+'/books/'+f.book.id+'/notebooks/'+f.book.id,address:'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+saved.id,materials,analysis,values,target,save:(base,value)=>values.save({...target(base.field.slice(7)),expectedRevision:base.revision,value:{value}}),async close(){try{await f.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}}};
 }catch(error){await f.close().catch(()=>{});await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});throw error;}
}
