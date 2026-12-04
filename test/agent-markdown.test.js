import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markdownRichText,richTextMarkdown,agentRichText} from '../src/agent-markdown.js';

test('record text reads back in the Markdown it was written in',()=>{
 const source='Both stages run from 250 V.\nThe heaters use 12 V.\n\n### Stage 1\n\n- **Input coupling:** 22 nF\n- *Grid* `leak`: [notes](https://example.org)\n\n1. first\n2. second\n\n> A quoted remark\n\n```js\nx=1\n```';
 const doc=markdownRichText(source);
 assert.equal(richTextMarkdown(doc),source);
 assert.deepEqual(markdownRichText(richTextMarkdown(doc)),doc);
});

test('text sent back unchanged keeps what Markdown cannot express; changed text is read as Markdown',()=>{
 const stored={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before the figure.'}]},{type:'book_figure',attrs:{version:1,id:'f1',figureId:'figure-1',alternative:'Gain curve'}}]};
 const read=richTextMarkdown(stored);
 assert.match(read,/^Before the figure\.\n\n\[book figure: /);
 assert.equal(agentRichText(read,stored),stored);
 assert.deepEqual(agentRichText('New text.',stored),markdownRichText('New text.'));
 assert.deepEqual(agentRichText('New text.',undefined),markdownRichText('New text.'));
});

test('links to other records read back and stay links when the text is changed',()=>{
 const record='observanda://e7ee19c9-3526-43d2-96b8-f35b7e9f98be/record/a83f7a40-4922-44b8-b5b1-f39f9e9d4447#v1-section-878d8b40-f9d1-4478-a530-b4a9ffa1ea38';
 const link=href=>({type:'link',attrs:{href,title:'',target:'_blank',nofollow:false}});
 const stored={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'The '},{type:'text',text:'first return',marks:[link(record)]},{type:'text',text:' and '},{type:'text',text:'notes',marks:[link('mailto:lab@example.org')]},{type:'text',text:'.'}]}]};
 const read=richTextMarkdown(stored);
 assert.equal(read,'The [first return]('+record+') and [notes](mailto:lab@example.org).');
 // A changed text is read as Markdown again; its links keep their addresses.
 const changed=agentRichText(read+'\n\nA second paragraph.',stored);
 assert.deepEqual(changed.content[0],stored.content[0]);
 assert.equal(changed.content[1].content[0].text,'A second paragraph.');
 // An address the app does not accept stays as typed.
 assert.deepEqual(markdownRichText('[run](javascript:alert(1))').content[0].content,[{type:'text',text:'[run](javascript:alert(1)'},{type:'text',text:')'}]);
});
