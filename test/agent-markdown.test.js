import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markdownRichText,richTextMarkdown,agentRichText} from '../src/agent-markdown.js';

const ids={equation:'0c6f3d2a-6b1e-4f7a-9c2d-3e4f5a6b7c8d',picture:'9b0e1a52-36a1-4c7e-9a43-58f2d1c0a7e1',other:'5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a'};
const refused=(source,reason,options)=>assert.throws(()=>markdownRichText(source,options),error=>error.code==='INVALID'&&error.details?.[0]?.reason===reason);

test('record text reads back in the Markdown it was written in',()=>{
 const source='Both stages run from 250 V.\nThe heaters use 12 V.\n\n### Stage 1\n\n- **Input coupling:** 22 nF\n- *Grid* `leak`: [notes](https://example.org)\n\n1. first\n2. second\n\n> A quoted remark\n\n```js\nx=1\n```';
 const doc=markdownRichText(source);
 assert.equal(richTextMarkdown(doc),source);
 assert.deepEqual(markdownRichText(richTextMarkdown(doc)),doc);
});

test('text sent back unchanged keeps what Markdown cannot express; changed text is read as Markdown',()=>{
 const stored={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before the citation.'}]},{type:'book_citation',attrs:{version:1,id:ids.equation,title:'On capacitors',authors:'A. Writer',issued:'1990',locator:'',url:''}}]};
 const read=richTextMarkdown(stored);
 assert.match(read,/^Before the citation\.\n\n\[book citation: /);
 assert.equal(agentRichText(read,stored),stored);
 // A part named in place and left as read is kept when the rest of the text changes.
 assert.deepEqual(agentRichText('Changed before.\n\n'+read.split('\n\n')[1],stored).content,[markdownRichText('Changed before.').content[0],stored.content[1]]);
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

test('tables and placed pictures are written and read back in Markdown, and keep their ids when the text changes',()=>{
 const source='Readings at the hive.\n\nTable: Readings\n| Case | Value \\| unit |\n| --- | --- |\n| A | 1<br>2 |\n| B |  |\n\n![Hive 3 with an open \\] lid](figure:'+ids.picture+')';
 const doc=markdownRichText(source,{figures:new Set([ids.picture])}),[,table,figure]=doc.content;
 assert.equal(table.type,'book_table');assert.deepEqual({...table.attrs,id:undefined},{version:1,id:undefined,title:'Readings',headers:['Case','Value | unit'],rows:[['A','1\n2'],['B','']]});
 assert.deepEqual({...figure.attrs,id:undefined},{version:1,id:undefined,figureId:ids.picture,alternative:'Hive 3 with an open ] lid'});
 assert.equal(richTextMarkdown(doc),source);
 // A short row is filled; a table without its separator row stays text.
 assert.deepEqual(markdownRichText('Table: Short\n| a | b |\n|---|---|\n| 1 |').content[0].attrs.rows,[['1','']]);
 assert.equal(markdownRichText('| a | b |\n| 1 | 2 |').content[0].type,'paragraph');
 // Another table placed before it gets a new id; the table keeps its own by its title, the picture by what it shows.
 const changed=agentRichText('Table: Earlier\n| x |\n|---|\n| 1 |\n\n'+source.replace('| A |','| C |'),doc,new Set([ids.picture]));
 assert.notEqual(changed.content[0].attrs.id,table.attrs.id);assert.equal(changed.content[2].attrs.id,table.attrs.id);assert.equal(changed.content[2].attrs.rows[0][0],'C');
 assert.equal(changed.content[3].attrs.id,figure.attrs.id);
 // A renamed table keeps its id by its place.
 assert.equal(agentRichText(source.replace('Table: Readings','Table: Hive readings'),doc).content[1].attrs.id,table.attrs.id);
});

test('a table or placement that the lab book cannot hold is refused with its reason',()=>{
 refused('| a | b |\n|---|---|\n| 1 | 2 |','tableTitle');
 refused('Table: T\n| a |  |\n|---|---|\n| 1 | 2 |','tableHeader');
 refused('Table: T\n| a | b |\n|---|---|','tableRows');
 refused('Table: T\n| a | b |\n|---|---|\n| 1 | 2 | 3 |','tableRow');
 refused('![](figure:'+ids.picture+')','figureAlternative');
 refused('![A picture](figure:'+ids.other+')','figure',{figures:new Set([ids.picture])});
});

test('scientific notation is written and read back: superscripts, subscripts, units and displayed formulas',()=>{
 const source='Charge Q = C × V; with C = 1 nF the leak is 5×10^-3^ of V~0~ per hour at 298.15 K.\n\n**R~insulation~** = 100 GΩ, ε~r~ ≈ 6, µ~0~, x^n\\ +\\ 1^ and *^n^*.\n\n$$ Voltage across the capacitor left alone\nV(t) = V_0 \\exp\\left(-\\frac{t}{R_\\text{insulation} C}\\right)\n$$\n\nAfter the formula.';
 const doc=markdownRichText(source),[first,second,equation,after]=doc.content;
 const marked=(node,type)=>node.content.filter(part=>part.marks?.some(mark=>mark.type===type)).map(part=>part.text);
 assert.deepEqual(marked(first,'superscript'),['-3']);assert.deepEqual(marked(first,'subscript'),['0']);
 assert.match(first.content[0].text,/^Charge Q = C × V; with C = 1 nF the leak is 5×10$/);
 assert.deepEqual(second.content[0],{type:'text',text:'R',marks:[{type:'strong'}]});
 assert.deepEqual(second.content[1],{type:'text',text:'insulation',marks:[{type:'subscript'},{type:'strong'}]});
 assert.deepEqual(marked(second,'superscript'),['n + 1','n']);
 assert.deepEqual(second.content.at(-2).marks,[{type:'superscript'},{type:'em'}]);
 assert.equal(equation.type,'book_equation');
 assert.deepEqual({...equation.attrs,id:undefined},{version:1,id:undefined,source:'V(t) = V_0 \\exp\\left(-\\frac{t}{R_\\text{insulation} C}\\right)',label:'Voltage across the capacitor left alone'});
 assert.equal(after.content[0].text,'After the formula.');
 // Read back, the same Markdown writes the same document again.
 const read=richTextMarkdown(doc);
 const again=markdownRichText(read);
 assert.deepEqual(again,{...doc,content:doc.content.map(block=>block.type==='book_equation'?{...block,attrs:{...block.attrs,id:again.content[2].attrs.id}}:block)});
 // Written back against the stored text, the equation keeps its id.
 assert.deepEqual(markdownRichText(read,{stored:doc}),doc);
 assert.equal(agentRichText(read,doc),doc);
 // Signs that are not notation stay text.
 assert.deepEqual(markdownRichText('About ~5 V, x^2 and ~~kept~~.').content[0].content,[{type:'text',text:'About ~5 V, x^2 and ~~kept~~.'}]);
});

test('notation written in the app is not lost when an agent changes the text',()=>{
 const stored={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'H'},{type:'text',text:'2',marks:[{type:'subscript'}]},{type:'text',text:'O at 10'},{type:'text',text:'−3 ~ x',marks:[{type:'superscript'}]},{type:'text',text:' mol.'}]},{type:'book_equation',attrs:{version:1,id:ids.equation,source:'E=mc^2',label:'Mass and\nenergy'}}]};
 const read=richTextMarkdown(stored);
 assert.equal(read,'H~2~O at 10^−3\\ \\~\\ x^ mol.\n\n$$ Mass and energy\nE=mc^2\n$$');
 const changed=agentRichText(read+'\n\nA new line.',stored);
 assert.deepEqual(changed.content.slice(0,2),stored.content);
 // A changed formula keeps the equation's id by its label, so links to it still lead to it.
 const edited=agentRichText(read.replace('E=mc^2','E=m c^2'),stored);
 assert.equal(edited.content[1].attrs.id,ids.equation);assert.equal(edited.content[1].attrs.source,'E=m c^2');
});

test('a formula that cannot be typeset or has no label is refused with its reason',()=>{
 refused('$$\nE=mc^2\n$$','equationLabel');
 refused('$$E=mc^2$$','equationLabel');
 refused('$$ Energy\nE=mc^2','equationEnd');
 refused('$$ Energy\n\n$$','equation');
 refused('$$ Energy\n\\frac{E\n$$','equation');
 for(const source of [String.raw`\unknowncommand{1}`,String.raw`\href{https://example.org}{E}`,'C = 5 µF'])refused('$$ Energy\n'+source+'\n$$','equation');
});

test('bold and links read back once around the superscripts, subscripts, code and links they hold',()=>{
 const strip=doc=>JSON.stringify(doc,(key,value)=>key==='id'?undefined:value);
 for(const source of ['**3 m/s^2^:** acceleration','**Bold [link ~0~](https://example.org) end**','[**a** b](https://example.org)','***both*** and **bold *x***']){
  const doc=markdownRichText(source),back=richTextMarkdown(doc);
  assert.equal(back,source);assert.equal(strip(markdownRichText(back)),strip(doc));
 }
 // Code keeps the bold, italic or link around it, and reads back inside it.
 const marked=source=>markdownRichText(source).content[0].content.map(node=>[node.text,(node.marks??[]).map(mark=>mark.type)]);
 assert.deepEqual(marked('**`name`:** value'),[['name',['strong','code']],[':',['strong']],[' value',[]]]);
 assert.deepEqual(marked('*`x`* and [`y` z](https://example.org)'),[['x',['em','code']],[' and ',[]],['y',['code','link']],[' z',['link']]]);
 for(const source of ['**`name`:** value','*`x`* and [`y` z](https://example.org)'])assert.equal(richTextMarkdown(markdownRichText(source)),source);
});
