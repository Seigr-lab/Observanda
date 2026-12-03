import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {recordReferences} from '../src/publication-references.js';

const esc=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const record=(title,relations,extra={})=>({id:randomUUID(),title,status:'completed',relations,...extra});

test('a record copy lists each referring record once, under its runs, comparisons or references',()=>{
 const experiment=record('Experiment',[]),id=experiment.id;
 // The run's text also mentions its experiment; it still appears only among the runs.
 const run=record('Experiment, run 1',[{id,role:'run-of'},{id,role:null}],{outcome:'Criterion met'});
 const comparison=record('Comparison',[{id,role:'compares'},{id,role:null}]);
 const note=record('Note',[{id,role:null}]);
 const unrelated=record('Unrelated',[{id:randomUUID(),role:null}]);
 const html=recordReferences({entries:[experiment,run,comparison,note,unrelated]},experiment,esc);
 const sections=[...html.matchAll(/<section class="record-related"><h2>([^<]*)<\/h2>(.*?)<\/section>/g)].map(([,heading,body])=>[heading,[...body.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(match=>match[1])]);
 assert.equal(sections.length,3);
 assert.deepEqual(sections.map(([,titles])=>titles),[['Note'],['Experiment, run 1'],['Comparison']]);
 assert.ok(html.includes('Experiment, run 1</a> &middot; completed &middot; Criterion met'));
 assert.ok(!html.includes('Unrelated'));
 assert.equal(recordReferences({entries:[experiment,unrelated]},experiment,esc),'');
});
