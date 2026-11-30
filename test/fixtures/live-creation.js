import {randomUUID} from 'node:crypto';
import {collaborationFixture} from './collaboration.js';
import {LabBookSettings} from '../../src/lab-book-settings.js';
// The shared lab book's record template, saved through the lab book's own settings as the app saves them.
// `configure(edit)` changes it the same way.
export async function liveCreationFixture(t){
 const f=await collaborationFixture(t),templateId=randomUUID(),book=f.author.book;
 const configuration={profiles:[],sections:[{id:templateId,profileId:null,key:'acquisition',label:'Acquisition',description:'Retain the exact counter and assessment.',enabled:true,fields:[
  {key:'counter',label:'Exact counter',type:'number',unit:'ticks',required:true,choices:[]},
  {key:'accepted',label:'Accepted',type:'boolean',unit:'',required:true,choices:[]},
  {key:'conditions',label:'Conditions',type:'text',unit:'',required:false,choices:[]},
  {key:'reviewDate',label:'Review date',type:'date',unit:'',required:false,choices:[]},
  {key:'control',label:'Control setting',type:'select',unit:'',required:false,choices:['Open','Closed']}
 ]}]};
 const save=async()=>new LabBookSettings(f.author.project.storage).save(book.storage,{id:randomUUID(),etag:(await book.storage.outline()).etag,book:{id:book.id,projectId:book.projectId,title:book.title,configuration:structuredClone(configuration)}});
 await save();
 return {...f,templateId,configuration,configure:async edit=>{edit(configuration);await save();}};
}
export const creationCommand=(options,overrides={})=>{
 const choice=options.choices[0];return {id:randomUUID(),notebookId:options.notebookId,source:{kind:choice.kind,id:choice.id,revision:choice.revision,...(choice.kind==='template'?{configurationPin:choice.configurationPin}:{})},title:'Next acquisition',occurredOn:'2026-10-09',values:{counter:'9007199254740993.123456789',accepted:false,conditions:'Dark chamber'},...overrides};
};
