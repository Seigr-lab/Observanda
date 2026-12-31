import test from 'node:test';
import assert from 'node:assert/strict';
import {EditorState,TextSelection} from 'prosemirror-state';
import {toggleMark} from 'prosemirror-commands';
import {schema} from '../src/editor/schema.js';
import {validRichText,renderRichText} from '../src/web/rich-text-model.js';

// Setting names are code that a list label also makes bold: **`R1`:**.
const marked=doc=>{const runs=[];doc.descendants(node=>{if(node.isText)runs.push([node.text,node.marks.map(mark=>mark.type.name).sort()]);});return runs;};
const stored={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'R1',marks:[{type:'strong'},{type:'code'}]},{type:'text',text:':',marks:[{type:'strong'}]},{type:'text',text:' the leak resistor'}]}]};

test('bold, italic and links can hold code, and bold comes off it again',()=>{
 let state=EditorState.create({doc:schema.node('doc',null,[schema.node('paragraph',null,[schema.text('R1',[schema.marks.code.create()]),schema.text(' value')])])});
 const select=(from,to)=>{state=state.apply(state.tr.setSelection(TextSelection.create(state.doc,from,to)));};
 const run=command=>{assert.equal(command(state,tr=>{state=state.apply(tr);}),true);};
 select(1,3);run(toggleMark(schema.marks.strong));
 assert.deepEqual(marked(state.doc),[['R1',['code','strong']],[' value',[]]]);
 run(toggleMark(schema.marks.em));run(toggleMark(schema.marks.link,{href:'https://example.org'}));
 assert.deepEqual(marked(state.doc),[['R1',['code','em','link','strong']],[' value',[]]]);
 run(toggleMark(schema.marks.em));run(toggleMark(schema.marks.link,{href:'https://example.org'}));run(toggleMark(schema.marks.strong));
 assert.deepEqual(marked(state.doc),[['R1',['code']],[' value',[]]]);
 // Code still wraps bold text, not the other way only.
 select(4,9);run(toggleMark(schema.marks.strong));run(toggleMark(schema.marks.code));
 assert.deepEqual(marked(state.doc),[['R1',['code']],[' ',[]],['value',['code','strong']]]);
});

test('stored text that holds bold code opens in the editor and reads back nested',()=>{
 assert.equal(validRichText(stored),true);
 const doc=schema.nodeFromJSON(stored);doc.check();
 assert.deepEqual(marked(doc),[['R1',['code','strong']],[':',['strong']],[' the leak resistor',[]]]);
 assert.match(renderRichText(stored),/<code><strong>R1<\/strong><\/code>|<strong><code>R1<\/code><\/strong>/);
});
