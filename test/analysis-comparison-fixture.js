import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {labBookWorkspace} from './lab-book-fixture.js';
import {ResearchMaterials} from '../src/research-materials.js';
import {defaultColumn} from '../src/web/dataset-schema.js';
import {blankAnalysisMethod,blankAnalysisSource,addressedComparisonInputs} from '../src/web/analysis-model.js';
import {defaultDatasetResourcePolicy} from '../src/web/dataset-resource-policy.js';

// Source access for comparisons whose inputs all live in the result workspace.
export const localSourceAccess=async storage=>({use:(ref,consume)=>consume(storage,ref),verify:async()=>{},verifyGrants:async()=>{},captureRoutes:async()=>null,assertRoutes:async()=>{},close:async()=>{}});
export async function comparisonFixture(t,{groups=25,rowsPerGroup=3,repeatValues=false}={}){
 // The comparison's record is kept in a lab book: `workspace` is the lab book's store, `vault` its key and
 // `book` its stored content; `root` is the application root and `address` the record's page.
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-comparison-capacity-')),lab=await labBookWorkspace(directory);
 t.after(async()=>{try{await lab.close();}finally{await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 const f={...lab,workspace:lab.book.storage,vault:lab.book.key,labBook:lab.book},book=(await f.workspace.read()).book,m=new ResearchMaterials(f.workspace),recordId=lab.records[0].id;
 const csv='Reading,State,Condition\n'+Array.from({length:groups*rowsPerGroup},(_,i)=>String(9007199254740993n+BigInt(repeatValues?i%3:i))+','+(i%3===1?'mismatched':'correct')+',Group '+Math.floor(i/rowsPerGroup)).join('\n'),bytes=Buffer.from(csv),upload=await m.startImport({recordId,name:'readings.csv',size:bytes.length});await m.appendImport(upload.id,0,[bytes]);const artifact=await m.finishImport(upload.id);
 const columns=['Reading','State','Condition'].map(label=>defaultColumn({label}));columns[0].representation='integer';
 const dataset=await m.dataset({recordId,title:'Exact source readings',artifact,columns}),source=blankAnalysisSource(dataset);Object.assign(source.columns,{value:0,status:1,condition:2});
 const draft={recordId,title:'Retained state comparison',tool:'Synthetic exact qualification',version:'1',method:{...blankAnalysisMethod(),unavailable:'Synthetic fixtures have no external tool identity.',uncertainty:'Unknown instrument uncertainty.',limitations:'Tests only; no scientific inference.'},comparison:{version:3,resourcePolicy:defaultDatasetResourcePolicy(),sources:[source],ordering:'source',expected:null}};
 const command={...draft,...addressedComparisonInputs(draft,(await f.workspace.outline()).metadata.id)};
 return {...f,directory,book,m,recordId,address:'#/owners/'+lab.project.id+'/books/'+lab.book.id+'/records/'+recordId,dataset,artifact,command};
}
