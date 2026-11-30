import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {labBookWorkspace,sampleRecords} from './lab-book-fixture.js';
import {preparation,event,assessment} from './fixtures/attempts.js';
// `share:false` keeps the record out of website discovery, which converts shared records for publication.
export async function attemptWindowFixture({preparationCount=9,eventCount=15,assessmentCount=15,share=true}={}){
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-attempt-window-'));
 const preparations=[];for(let i=0;i<preparationCount;i++){const p=preparation();p.applicability='Preparation window '+i;if(i){p.supersedes=preparations.at(-1).id;p.reason='Revised configuration '+i;}preparations.push(p);}
 const events=Array.from({length:eventCount-1},(_,i)=>event(preparations.at(-1),{label:'Acquisition '+i,circumstances:'Captured window '+i}));events.push({...events[0],id:randomUUID(),supersedes:events[0].id,reason:'Later receipt review',label:'Corrected acquisition zero'});
 const assessments=Array.from({length:assessmentCount-1},(_,i)=>assessment(preparations.at(-3),i%2,{observed:'Assessment window '+i}));assessments.push({...assessments[0],id:randomUUID(),supersedes:assessments[0].id,reason:'Later assessment',observed:'Corrected assessment zero'});
 // The record is kept in a lab book: `workspace` is the lab book's store and `book` its stored content; `root` is
 // the application root, `project` and `labBook` give the record's address.
 const f=await labBookWorkspace(directory,{records:id=>{const list=sampleRecords(id);Object.assign(list[0],{status:'draft',share,attempt:{version:1,preparations,events,assessments}});return list;}}),workspace=f.book.storage,saved=await workspace.read();
 return {...f,workspace,labBook:f.book,directory,book:saved.book,record:saved.book.entries.find(r=>r.id===f.records[0].id),address:'#/owners/'+f.project.id+'/books/'+f.book.id+'/records/'+f.records[0].id,async close(){await f.close();await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}};
}
