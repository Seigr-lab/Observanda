import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordDraftTracker,recordSaveRequest,retainPendingEdits} from '../src/web/research-client.js';
import {workspaceSaveRequest} from '../src/web/workspace-edits.js';

function fixture(count=4){
 const before={id:'workspace',formatVersion:21,title:'Studio',projects:[],entries:Array.from({length:count},(_,i)=>({id:'record-'+i,title:'Take '+i,body:'Original '+i,createdAt:'before',updatedAt:'before'}))};
 const draft=structuredClone(before),revisions=Object.fromEntries(before.entries.map(r=>[r.id,'revision-'+r.id])),tracker=recordDraftTracker();
 tracker.reset(before,revisions);return {before,draft,revisions,tracker};
}

// The editor's draft shares unchanged records with the saved workspace and replaces only the record being edited.
const edit=(book,id)=>{const index=book.entries.findIndex(r=>r.id===id),record=structuredClone(book.entries[index]);book.entries=[...book.entries];book.entries[index]=record;return record;};
const shared=book=>({...book,entries:[...book.entries]});

for(const count of [32,320])test('record edits and reverts leave unrelated bodies untouched at '+count+' records',()=>{
 const {before,revisions,tracker}=fixture(count);
 for(const record of before.entries.slice(1))Object.defineProperty(record,'body',{enumerable:true,get(){throw Error('Unrelated body inspected: '+record.id);}});
 const draft=shared(before),record=edit(draft,'record-0');record.title='Edited take';
 assert.equal(tracker.inspect(draft),true);
 const command=recordSaveRequest(before,draft,revisions);
 assert.equal(command.changes.length,1);assert.equal(command.changes[0].record,record);assert.equal(command.changes[0].expectedRevision,revisions['record-0']);
 record.title=before.entries[0].title;assert.equal(tracker.inspect(draft),false);assert.equal(recordSaveRequest(before,draft,revisions),null);
});

test('multiple changes and reverts retain only changed identities and read current expected revisions',()=>{
 const {before,draft,revisions,tracker}=fixture();
 draft.entries[0].title='Changed';draft.entries[2].body='New evidence';
 assert.deepEqual(recordSaveRequest(before,draft,revisions).changes.map(c=>c.id),['record-0','record-2']);
 draft.entries[0].title=before.entries[0].title;revisions['record-2']='retained-conflict-base';
 const command=recordSaveRequest(before,draft,revisions);
 assert.equal(command.changes.length,1);assert.equal(command.changes[0].expectedRevision,'retained-conflict-base');
 // Without a saved revision for a changed record there is no record command; the workspace still reports the edit.
 tracker.reset(before,{});assert.equal(recordSaveRequest(before,draft,{}),null);assert.equal(tracker.inspect(draft),true);
});

test('generic changes preserve metadata, addition, removal and ordering boundaries',()=>{
 const {before,draft,revisions,tracker}=fixture();
 draft.entries.push({id:'new',title:'New take'});assert.equal(tracker.inspect(draft),true);
 assert.equal(recordSaveRequest(before,draft,revisions).changes[0].expectedRevision,null);
 draft.entries.at(-1).title='New take revised';assert.equal(recordSaveRequest(before,draft,revisions).changes[0].record.title,'New take revised');
 draft.title='Pending workspace title';assert.equal(tracker.inspect(draft),true);assert.equal(recordSaveRequest(before,draft,revisions),null);
 draft.entries[0].title='Changed too';assert.equal(recordSaveRequest(before,draft,revisions),null);
 draft.title=before.title;assert.equal(recordSaveRequest(before,draft,revisions).changes.length,2);
 draft.entries.shift();assert.equal(tracker.inspect(draft),true);assert.equal(recordSaveRequest(before,draft,revisions),null);
 const reordered=structuredClone(before);reordered.entries.reverse();reordered.entries[0].title='Reordered';
 assert.equal(recordSaveRequest(before,reordered,revisions),null);
 assert.equal(tracker.inspect(structuredClone(before)),false);assert.equal(recordSaveRequest(before,structuredClone(before),revisions),null);
});

test('submitted bases survive later edits to changed and previously unchanged records',()=>{
 const {before,tracker}=fixture(),draft=shared(before);
 edit(draft,'record-0').title='Sent title';
 const submitted=shared(draft),server=structuredClone(submitted);
 server.entries[0].updatedAt='committed';server.entries[2].title='Other window';
 edit(draft,'record-0').body='Typed after send';edit(draft,'record-1').body='Started while saving';
 assert.equal(submitted.entries[0].body,before.entries[0].body);
 assert.equal(submitted.entries[1].body,before.entries[1].body);
 const merged=retainPendingEdits(submitted,draft,server);
 assert.equal(merged.entries[0].title,'Sent title');assert.equal(merged.entries[0].body,'Typed after send');
 assert.equal(merged.entries[0].updatedAt,'committed');assert.equal(merged.entries[1].body,'Started while saving');
 assert.equal(merged.entries[2].title,'Other window');assert.deepEqual(before.entries[1],submitted.entries[1]);
 const revisions=Object.fromEntries(server.entries.map(r=>[r.id,'new-'+r.id]));tracker.reset(server,revisions);assert.equal(tracker.inspect(merged),true);
 assert.deepEqual(recordSaveRequest(server,merged,revisions).changes.map(c=>c.id),['record-0','record-1']);
});

test('workspace details skip serializing entries and projects as metadata and refuse record changes',()=>{
 const {before,draft}=fixture();draft.title='New studio title';
 for(const book of [before,draft])for(const key of ['entries','projects'])Object.defineProperty(book[key],'toJSON',{value(){throw Error('Whole collection serialized as metadata');}});
 assert.deepEqual(workspaceSaveRequest(before,draft),{workspaceId:'workspace',metadata:{title:'New studio title'}});
 draft.entries[1].title='New take';assert.equal(workspaceSaveRequest(before,draft),null);
});
