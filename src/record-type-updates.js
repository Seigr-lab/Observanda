// Moving a saved record onto the current version of its type. A record keeps its own copy
// of the type it was made from, so later changes to the type never reach it by themselves.
// The update takes the type as its lab book defines it now and never loses a value: a field
// the type no longer has, or a value the changed field would refuse, stays as it was.
import {createHash} from 'node:crypto';
import {AppError} from './errors.js';
import {researchId} from './web/research-reference.js';
import {revisionId} from './web/revision-model.js';
import {fieldValueErrors,fieldChoiceValid} from './web/custom-fields.js';
import {recordTemplateHeader} from './record-template-document.js';
import {currentRecordType} from './record-template-configuration.js';
import {withRecordDocument,RecordDocument} from './record-document.js';
import {RecordContainerBuilder} from './record-tree-values.js';
import {copyRecordValue} from './record-document-copy.js';
import {commitRecordDocument} from './record-document-commit.js';

const invalid=()=>{throw new AppError('INVALID');};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===[...keys].sort().join();
const empty=value=>value===undefined||value===null||value==='';
// A field that asks for a value lists its choices for the update form, within this bound.
const CHOICE_LIMIT=500;

async function* children(document,reference,{signal}={}){
 const node=await document.tree.node(reference);
 if(node.type==='inline'){
  const value=node.value;if(!value||typeof value!=='object')throw new AppError('CATALOGUE_DAMAGED');
  for(const name of Object.keys(value)){signal?.throwIfAborted();yield {name:Array.isArray(value)?undefined:name,value:await document.tree.retain(value[name])};}
  return;
 }
 if(!['array','object'].includes(node.type))throw new AppError('CATALOGUE_DAMAGED');
 for await(const child of document.tree.children(node)){signal?.throwIfAborted();yield {name:child.name,value:child.value};}
}
async function read(document,reference,{signal}={}){
 let text='';for await(const chunk of document.tree.json(reference,{signal})){if(text.length+chunk.length>65536)throw new AppError('CATALOGUE_DAMAGED');text+=chunk;}
 return JSON.parse(text);
}
async function contentHash(document,reference,{signal}={}){
 const hash=createHash('sha256');for await(const text of document.tree.json(reference,{canonical:true,signal}))hash.update(text);return hash.digest('hex');
}
// One field definition: its small properties, and its choices left as a reference.
async function definition(document,reference,{signal}={}){
 const header={};let choices=null;
 for await(const child of children(document,reference,{signal})){if(child.name==='choices')choices=child.value;else header[child.name]=await read(document,child.value,{signal});}
 if(typeof header.key!=='string'||!choices)throw new AppError('CATALOGUE_DAMAGED');
 return {key:header.key,header,choices,reference,hash:await contentHash(document,reference,{signal})};
}
async function* definitions(document,reference,{signal}={}){for await(const child of children(document,reference,{signal}))yield definition(document,child.value,{signal});}
async function hasChoice(document,reference,value,{signal}={}){
 for await(const child of children(document,reference,{signal}))if(await read(document,child.value,{signal})===value)return true;
 return false;
}
async function choiceList(document,reference,{signal}={}){
 const values=[];for await(const child of children(document,reference,{signal})){if(values.length===CHOICE_LIMIT)break;values.push(await read(document,child.value,{signal}));}return values;
}
// Whether a value is one the field's definition accepts; a select value must be one of its choices.
async function accepts(document,field,value,{signal}={}){
 if(empty(value))return !field.header.required;
 if(field.header.type==='select')return await hasChoice(document,field.choices,value,{signal});
 return !fieldValueErrors([{...field.header,choices:[]}],{[field.key]:value}).length;
}
const brief=field=>({key:field.key,label:field.header.label});

// The plan compares the record's own copy of its type with the type as it is now.
async function updatePlan(store,snapshot,row,document,{signal}={}){
 const header=await recordTemplateHeader(document,{signal});if(!header)return {state:'none'};
 const current=await currentRecordType(store,snapshot.metadata,{notebookId:row.notebookId,templateId:header.id},{signal});
 if(!current)return {state:'unavailable',header};
 const {reader,section}=current,source=reader.document,mine=new Map(),order=[],values=new Map();
 for await(const field of definitions(document,await document.reference(['template','fields'],{signal}),{signal})){mine.set(field.key,field);order.push(field.key);}
 for await(const child of document.properties(['template','values'],{signal}))values.set(child.name,{reference:child.value,value:await read(document,child.value,{signal})});
 const fields=[],added=[],changed=[],kept=[],removed=[],needsValue=[],seen=new Set();
 for await(const theirs of definitions(source,section.fields,{signal})){
  seen.add(theirs.key);const own=mine.get(theirs.key),value=values.get(theirs.key)?.value;
  if(!own){fields.push({from:'type',field:theirs});added.push(brief(theirs));if(theirs.header.required)needsValue.push(theirs);continue;}
  if(own.hash===theirs.hash){fields.push({from:'record',field:own});continue;}
  if(empty(value)&&theirs.header.required){fields.push({from:'type',field:theirs});changed.push(brief(theirs));needsValue.push(theirs);continue;}
  if(await accepts(source,theirs,value,{signal})){fields.push({from:'type',field:theirs});changed.push(brief(theirs));continue;}
  fields.push({from:'record',field:own});kept.push({...brief(own),reason:'value'});
 }
 for(const key of order){
  if(seen.has(key))continue;const own=mine.get(key);
  if(empty(values.get(key)?.value)){removed.push(brief(own));continue;}
  fields.push({from:'record',field:own});kept.push({...brief(own),reason:'removed'});
 }
 const type=Object.fromEntries(['id','profileId','label','description'].map(name=>[name,section.value[name]]));
 const renamed=['profileId','label','description'].some(name=>type[name]!==header[name]);
 const reordered=fields.map(item=>item.field.key).join('\n')!==order.filter(key=>fields.some(item=>item.field.key===key)).join('\n');
 const state=renamed||reordered||added.length||changed.length||removed.length?'available':'current';
 return {state,header,type,source,fields,values,added,changed,kept,removed,needsValue};
}
async function review(plan,{signal}={}){
 if(plan.state==='none'||plan.state==='unavailable')return {state:plan.state,type:plan.header?{label:plan.header.label}:null};
 const needsValue=[];
 for(const field of plan.needsValue)needsValue.push({...field.header,choices:field.header.type==='select'?await choiceList(plan.source,field.choices,{signal}):[]});
 return {state:plan.state,type:{label:plan.type.label,previousLabel:plan.header.label},added:plan.added,changed:plan.changed,kept:plan.kept,removed:plan.removed,needsValue};
}
async function updatedDocument(document,plan,supplied,{signal}={}){
 const blocks=document.blocks,template=new RecordContainerBuilder(blocks,'object'),fields=new RecordContainerBuilder(blocks,'array'),values=new RecordContainerBuilder(blocks,'object');
 for(const name of ['id','profileId','label','description'])await template.add({name,value:await document.tree.retain(plan.type[name])});
 for(const item of plan.fields){
  signal?.throwIfAborted();const key=item.field.key;
  await fields.add({value:item.from==='record'?item.field.reference:await copyRecordValue(plan.source,document,item.field.reference,{signal})});
  if(Object.hasOwn(supplied,key))await values.add({name:key,value:await document.tree.retain(supplied[key])});
  else if(plan.values.has(key))await values.add({name:key,value:plan.values.get(key).reference});
 }
 await template.add({name:'fields',value:await fields.finish()});await template.add({name:'values',value:await values.finish()});
 return new RecordDocument(blocks,await document.replaceReference(document.root,['template'],await template.finish(),{signal}),{mutable:true});
}

export class RecordTypeUpdates{
 constructor(workspace){this.workspace=workspace;}
 async select(store,command){
  const etag=await store.head(),snapshot=await store.snapshot(etag);if(snapshot.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
  const row=await store.member(snapshot,command.recordId);if(!row)throw new AppError('MISSING');
  return {etag,snapshot,row};
 }
 // What moving this record onto its type's current version would change.
 async review(command,{signal}={}){
  if(!exact(command,['workspaceId','recordId'])||!researchId(command.workspaceId)||!researchId(command.recordId))invalid();
  return this.workspace.catalogue(async store=>{
   const {snapshot,row}=await this.select(store,command);
   return withRecordDocument(store,row.id,row.revision,async document=>({workspaceId:command.workspaceId,recordId:row.id,storageRevision:row.revision,...await review(await updatePlan(store,snapshot,row,document,{signal}),{signal})}));
  });
 }
 // Records of one type in one lab book that an update would change, a page at a time.
 async pending(command,{signal}={}){
  if(!exact(command,['workspaceId','notebookId','sectionId','offset'])||![command.workspaceId,command.notebookId,command.sectionId].every(researchId)||!Number.isSafeInteger(command.offset)||command.offset<0)invalid();
  return this.workspace.catalogue(async store=>{
   const etag=await store.head(),snapshot=await store.snapshot(etag);if(snapshot.metadata.id!==command.workspaceId)throw new AppError('WORKSPACE_CHANGED');
   // offset and next count the type's records looked at, so a page that skips current ones still advances.
   const records=[];let scanned=0,next=null;
   for await(const row of store.members(snapshot,{notebookIds:new Set([command.notebookId]),signal})){
    if(row.notebookId!==command.notebookId||row.template?.id!==command.sectionId)continue;
    if(scanned<command.offset){scanned++;continue;}
    if(records.length===25){next=scanned;break;}
    scanned++;
    const item=await withRecordDocument(store,row.id,row.revision,async document=>{
     const plan=await updatePlan(store,snapshot,row,document,{signal});
     return plan.state==='available'?{recordId:row.id,storageRevision:row.revision,title:(await document.field(['title'],{signal})).value,needsValue:plan.needsValue.length>0}:null;
    });
    if(item)records.push(item);
   }
   return {workspaceId:command.workspaceId,notebookId:command.notebookId,sectionId:command.sectionId,offset:command.offset,next,records};
  });
 }
 async apply(command){return this.workspace.withLock(()=>this.applyLocked(command));}
 async applyLocked(command){
  if(!exact(command,['workspaceId','recordId','storageRevision','values'])||!researchId(command.workspaceId)||!researchId(command.recordId)||!revisionId(command.storageRevision)||!command.values||typeof command.values!=='object'||Array.isArray(command.values))invalid();
  return this.workspace.catalogue(async store=>{
   const {etag,snapshot,row}=await this.select(store,command);
   if(row.revision!==command.storageRevision)throw new AppError('RECORD_CHANGED');
   return withRecordDocument(store,row.id,row.revision,async document=>{
    const plan=await updatePlan(store,snapshot,row,document);
    if(plan.state!=='available')return {workspaceId:command.workspaceId,recordId:row.id,storageRevision:row.revision,etag,state:plan.state,updated:false};
    // The values given are exactly those of the fields that ask for one, each one the field accepts.
    const asked=plan.needsValue.map(field=>field.key);
    if(Object.keys(command.values).sort().join('\n')!==[...asked].sort().join('\n'))throw new AppError('INVALID',[{field:'Give a value to every field the update asks for.',recordId:row.id}]);
    for(const field of plan.needsValue){
     const value=command.values[field.key];
     if(empty(value)||field.header.type==='select'&&!fieldChoiceValid(value)||!await accepts(plan.source,field,value))throw new AppError('INVALID',[{field:field.header.label,recordId:row.id}]);
    }
    const updated=await updatedDocument(document,plan,command.values);
    const saved=await commitRecordDocument(store,{etag,snapshot,row,document:updated,member:{...row,template:{id:plan.type.id,label:plan.type.label}}});
    return {workspaceId:command.workspaceId,recordId:row.id,storageRevision:saved.member.revision,etag:saved.etag,state:'current',updated:true};
   },{mutable:true});
  });
 }
}
