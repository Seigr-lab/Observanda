// Lists of records held in a record type's field (a release's tracks): what a list shows of
// each listed record, the record type a list adds, and a new record of that type made from the
// list. Each answer is bounded; nothing here reads a whole catalogue.
import {randomUUID} from 'node:crypto';
import {ConfigurationDocuments} from './configuration-documents.js';
import {withRecordDocument} from './record-document.js';
import {recordTemplateHeader,recordTemplateFieldWindow} from './record-template-document.js';
import {ResearchRecords} from './research.js';
import {MediaStore} from './media.js';
import {emptyConfiguration} from './web/notebook-schema.js';
import {validRecordList,fieldValueErrors} from './web/custom-fields.js';
import {researchId} from './web/research-reference.js';
import {AppError} from './errors.js';
import {publicationPartAllowed} from './web/record-publication-privacy.js';
import {sourceRecordAllowed} from './web/source-publication-permissions.js';

export const RECORD_LIST_PAGE=50;
// A listed record's summary reads at most this many of its type's fields.
const SUMMARY_FIELDS=64;
// A new record's form offers a choice field's choices up to this many.
export const FORM_CHOICES=200;
const invalid=()=>{throw new AppError('INVALID');};
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===[...keys].sort().join();
const absent=error=>{if(error.code==='NOT_FOUND')return null;throw error;};
const recordTypeKey=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,79}$/.test(value);
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value).toISOString().slice(0,10)===value;

// The first value of a duration field in a listed record, as written. A published copy reads only
// fields the record does not keep private.
async function listedDuration(document,{signal,publicOnly=false}){
 for(let offset=0;offset<SUMMARY_FIELDS;){
  const page=await recordTemplateFieldWindow(document,{offset,signal});
  for(const definition of page.values)if(definition.type==='text'&&definition.format==='duration'&&!(publicOnly&&definition.private===true)){
   const reference=await document.reference(['template','values',definition.key],{signal});if(!reference)continue;
   const value=(await document.field(['template','values',definition.key],{signal})).value;if(typeof value==='string'&&value)return value;
  }
  offset=page.offset+page.values.length;if(!page.values.length||offset>=page.total)return null;
 }
 return null;
}
// What a list shows of one listed record: its title, its type's label and its length. With
// publicOnly the type and length come only when the record publishes its type's fields.
export async function listedRecordSummary(document,{signal,publicOnly=false}={}){
 const title=(await document.field(['title'],{signal})).value,notebookId=(await document.field(['notebookId'],{signal})).value,template=await recordTemplateHeader(document,{signal});
 const shown=template&&(!publicOnly||publicationPartAllowed({publication:(await document.field(['publication'],{signal})).value},'template',publicOnly));
 return {title,notebookId,typeLabel:shown?template.label??null:null,typeId:template?.id??null,duration:shown?await listedDuration(document,{signal,publicOnly:Boolean(publicOnly)}):null};
}
// Whether a record's lists hold the given record, read field by field.
export async function recordListsHold(document,id,{signal}={}){
 if(!await recordTemplateHeader(document,{signal}))return false;
 for(let offset=0;offset<SUMMARY_FIELDS;){
  const page=await recordTemplateFieldWindow(document,{offset,signal});
  for(const definition of page.values)if(definition.type==='records'){
   const value=(await document.field(['template','values',definition.key],{signal})).value;if(Array.isArray(value)&&value.some(item=>item?.kind==='record'&&item.id===id))return true;
  }
  offset=page.offset+page.values.length;if(!page.values.length||offset>=page.total)return false;
 }
 return false;
}
// A lab book's own type with this key: the type beside the list's own (same profile) first,
// then the lab book's own types. Only types the lab book offers now are found.
async function recordType(store,metadata,{notebookId,profileId,recordType:key},{signal}={}){
 const book=metadata.notebooks?.find(value=>value.id===notebookId);if(!book)throw new AppError('NOT_FOUND');
 const owner={workspaceId:metadata.id,projectId:book.projectId,notebookId:book.id,slot:'configuration'},reader=await new ConfigurationDocuments(store).open(owner,book.configuration??emptyConfiguration(),{signal});
 for(const candidate of [...new Set([profileId,null])]){
  const section=await reader.sectionReference({profileId:candidate,key},{signal}).catch(absent);
  if(!section?.value.enabled)continue;
  if(section.value.profileId!==null&&!(await reader.item({collection:'profiles',key:section.value.profileId},{signal}).catch(absent))?.value.enabled)continue;
  return {reader,section};
 }
 return null;
}
export class RecordLists{
 constructor(workspace){this.workspace=workspace;}
 // Each listed record's title, its type's label, its duration and whether websites and PDFs show
 // it, in the list's order. A record that was removed, or that sits in another workspace, says so instead.
 async entries(command,{signal}={}){
  if(!exact(command,['workspaceId','items'])||!researchId(command.workspaceId)||!validRecordList(command.items)||command.items.length>RECORD_LIST_PAGE)invalid();
  return this.workspace.catalogue(async store=>{
   const snapshot=await store.snapshot();if(snapshot.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   const entries=[];
   for(const item of command.items){
    signal?.throwIfAborted();
    if(item.workspaceId!==command.workspaceId){entries.push({id:item.id,state:'elsewhere'});continue;}
    const row=await store.member(snapshot,item.id);if(!row){entries.push({id:item.id,state:'missing'});continue;}
    // Whether websites and PDFs can show it: only a record shared to that output appears there.
    entries.push({id:item.id,state:'present',...await withRecordDocument(store,row.id,row.revision,async document=>{
     const summary=await listedRecordSummary(document,{signal}),shared={id:row.id,notebookId:summary.notebookId,status:(await document.field(['status'],{signal})).value,share:(await document.field(['share'],{signal})).value,sharePdf:(await document.field(['sharePdf'],{signal})).value};
     return {...summary,website:sourceRecordAllowed(shared,snapshot.metadata,'website'),pdf:sourceRecordAllowed(shared,snapshot.metadata,'pdf')};
    })});
   }
   return {workspaceId:command.workspaceId,entries};
  });
 }
 // The record type a list adds, as its lab book defines it now, with the fields a new record of
 // it is made with.
 async type(command,{signal}={}){
  if(!exact(command,['workspaceId','notebookId','profileId','recordType'])||!researchId(command.workspaceId)||!researchId(command.notebookId)||command.profileId!==null&&!recordTypeKey(command.profileId)||!recordTypeKey(command.recordType))invalid();
  return this.workspace.catalogue(async store=>{
   const snapshot=await store.snapshot();if(snapshot.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   const found=await recordType(store,snapshot.metadata,command,{signal});if(!found)return {workspaceId:command.workspaceId,type:null};
   const {reader,section}=found,fields=[];
   for(let offset=0;offset!==null&&fields.length<SUMMARY_FIELDS;){
    const page=await reader.window({collection:'fields',sectionId:section.key,offset,limit:32,signal});
    fields.push(...page.rows.map(row=>row.value).slice(0,SUMMARY_FIELDS-fields.length));offset=page.next;
   }
   // A choice field brings its choices when they fit a short form; a longer one is chosen on the record page.
   for(const definition of fields)if(definition.type==='select'){
    const choices=[];let total=0;
    for(let offset=0;offset!==null&&choices.length<=FORM_CHOICES;){const page=await reader.window({collection:'choices',sectionId:section.key,fieldKey:definition.key,offset,limit:32,signal});total=page.total;choices.push(...page.rows.map(row=>row.value));offset=total>FORM_CHOICES?null:page.next;}
    definition.choices=total>FORM_CHOICES?null:choices;
   }
   return {workspaceId:command.workspaceId,type:{id:section.value.id,profileId:section.value.profileId,key:section.value.key,label:section.value.label,description:section.value.description,fields}};
  });
 }
 // A new record of the list's type, in the list owner's lab book, with a title and the values of
 // the type's fields the author gave. It is saved as any new record is, so the lab book's rules
 // for its type apply, and returned so the list can hold it.
 async create(command,{signal}={}){
  if(!exact(command,['workspaceId','notebookId','profileId','recordType','title','occurredOn','values'])||!researchId(command.workspaceId)||!researchId(command.notebookId)||command.profileId!==null&&!recordTypeKey(command.profileId)||!recordTypeKey(command.recordType)||typeof command.title!=='string'||!command.title.trim()||command.title.length>180||!date(command.occurredOn)||!command.values||typeof command.values!=='object'||Array.isArray(command.values))invalid();
  const template=await this.workspace.catalogue(async store=>{
   const snapshot=await store.snapshot();if(snapshot.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   const found=await recordType(store,snapshot.metadata,command,{signal});if(!found)throw new AppError('NOT_FOUND');
   const {reader,section}=found;
   return {id:section.value.id,profileId:section.value.profileId,label:section.value.label,description:section.value.description,fields:await reader.document.tree.read(section.fields),values:command.values};
  });
  if(fieldValueErrors(template.fields,template.values,{draft:true}).length)throw new AppError('INVALID',[{field:'record fields'}]);
  const now=new Date().toISOString(),record={id:randomUUID(),notebookId:command.notebookId,type:'note',title:command.title.trim(),body:'',contributors:[],relations:[],tags:[],occurredOn:command.occurredOn,createdAt:now,updatedAt:now,share:false,figures:[],status:'draft',sections:[],attachments:[],template};
  // A receipt, not the whole workspace: a large workspace cannot be read back in one reply.
  await new ResearchRecords(this.workspace,new MediaStore(this.workspace)).save({workspaceId:command.workspaceId,changes:[{id:record.id,expectedRevision:null,record}]},{receipt:true});
  return {workspaceId:command.workspaceId,record:{workspaceId:command.workspaceId,kind:'record',id:record.id},title:record.title};
 }
}
