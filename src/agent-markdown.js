// Agents write record text in a small, bounded Markdown: headings (#, ##, ###),
// paragraphs with line breaks, bulleted and numbered lists, quotes, fenced code,
// **bold**, *italic*, `code` and links. It becomes the app's rich text
// document, the same grammar formatted-text.js renders. Raw HTML stays text.
// A link is any address the app's rich text accepts (web, mail and phone
// addresses, and links to records, sections and figures), the same rule
// reading applies, so a text read back with its record links can be sent back
// changed without losing them. Any other address stays as typed.
// Tables are pipe tables under a "Table: <title>" line; a picture or figure of the
// record is placed with ![alternative text](figure:<id>) on its own line.
// Scientific notation: ^2^ is a superscript and ~0~ a subscript (inside them a
// backslash keeps a space, ^ or ~ as text), and a displayed formula is a TeX block
// between a "$$ <label>" line and a "$$" line, the app's equation part. Greek
// letters, units and signs (×, µ, Ω, °, ±) are written as the characters themselves.
import {randomUUID} from 'node:crypto';
import {validRichText,richTextPlain,safeRichLink} from './web/rich-text-model.js';
import {BOOK_BLOCKS} from './web/book-blocks.js';
import {pdfEquationHTML} from './pdf-content-blocks.js';
import {AppError} from './errors.js';

const INLINE=/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|(?<!\^)\^(?:\\.|[^\s^\\])+\^(?!\^)|(?<!~)~(?:\\.|[^\s~\\])+~(?!~)|\[[^\]\n]+\]\([^\s)]+\))/g;
// Marks are kept in the order the rich text schema ranks them, so text read back
// and written again is the same document.
const MARK_ORDER=['subscript','superscript','strong','em','code','link'];
function text(value,marks){return value?[{type:'text',text:value,...(marks?.length?{marks:[...marks].sort((a,b)=>MARK_ORDER.indexOf(a.type)-MARK_ORDER.indexOf(b.type))}:{})}]:[];}
const unescaped=value=>value.replace(/\\(.)/g,'$1');
function inline(source,marks=[]){
 const nodes=[];let last=0;
 const add=(type,inner,attrs)=>{const mark=attrs?{type,attrs}:{type};return marks.some(item=>item.type===type)?inline(inner,marks):inline(inner,[...marks,mark]);};
 for(const match of source.matchAll(INLINE)){
  nodes.push(...text(source.slice(last,match.index),marks));const token=match[0];
  // Code keeps the bold, italic or link around it, as in **`R1`:**.
  if(token.startsWith('`'))nodes.push(...text(token.slice(1,-1),[...marks.filter(item=>item.type!=='subscript'&&item.type!=='superscript'),{type:'code'}]));
  else if(token.startsWith('**'))nodes.push(...add('strong',token.slice(2,-2)));
  else if(token.startsWith('*'))nodes.push(...add('em',token.slice(1,-1)));
  else if(token.startsWith('^')||token.startsWith('~')){
   const type=token.startsWith('^')?'superscript':'subscript',other=type==='superscript'?'subscript':'superscript';
   // A superscript and a subscript exclude each other: the inner one holds.
   const kept=marks.filter(item=>item.type!==other&&item.type!==type);
   nodes.push(...text(unescaped(token.slice(1,-1)),[...kept,{type}]));
  }
  else{
   const [,label,href]=/^\[([^\]]+)\]\((.+)\)$/.exec(token);
   nodes.push(...(safeRichLink(href)&&!marks.some(item=>item.type==='link')?add('link',label,{href,title:'',target:'_blank',nofollow:false}):text(token,marks)));
  }
  last=match.index+token.length;
 }
 nodes.push(...text(source.slice(last),marks));return nodes;
}
const paragraph=lines=>({type:'paragraph',content:lines.flatMap((line,index)=>[...(index?[{type:'hard_break'}]:[]),...inline(line)])});
const refuse=reason=>{throw new AppError('INVALID',[{field:'text',reason}]);};

// Table cells and picture texts are plain text: a pipe is written \| and a line break <br>.
const TABLE_TITLE=/^Table: *(.*)$/,TABLE_RULE=/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/,FIGURE=/^!\[((?:\\.|[^\]\\\n])*)\]\(figure:([^\s)]+)\)$/;
const plainCell=value=>value.trim().replace(/<br\s*\/?>/gi,'\n').replace(/\\\|/g,'|');
function cells(line){
 let value=line.trim();if(value.startsWith('|'))value=value.slice(1);if(value.endsWith('|')&&!value.endsWith('\\|'))value=value.slice(0,-1);
 return value.split(/(?<!\\)\|/).map(plainCell);
}
const tableStarts=(all,at)=>at+1<all.length&&all[at].includes('|')&&TABLE_RULE.test(all[at+1])&&cells(all[at]).length===cells(all[at+1]).length;
const cellMarkdown=value=>value.replace(/\|/g,'\\|').replace(/\n/g,'<br>');
const tableMarkdown=({title,headers,rows})=>['Table: '+title.replace(/\s+/g,' ').trim(),'| '+headers.map(cellMarkdown).join(' | ')+' |','|'+headers.map(()=>' --- |').join(''),...rows.map(row=>'| '+row.map(cellMarkdown).join(' | ')+' |')].join('\n');
const equationLabel=label=>label.replace(/\s+/g,' ').trim();
const equationMarkdown=({source,label})=>'$$ '+equationLabel(label)+'\n'+source+'\n$$';
const EQUATION_START=/^\$\$(?!.*\$\$\s*$)(.*)$/,EQUATION_LIMITS={source:4000,label:1000};
const figureMarkdown=({figureId,alternative})=>'!['+alternative.replace(/[\\\]]/g,match=>'\\'+match).replace(/\n/g,'<br>')+'](figure:'+figureId+')';

// A table or placement written again keeps the id it was stored with, so links to it still
// lead to it: a table by its title, then by order; a placement by the figure it shows. A part
// the Markdown names in place (a citation, a sketch...) and that is left as read
// keeps what was stored.
function storedParts(stored){
 const parts=(stored?.content??[]).filter(block=>BOOK_BLOCKS.includes(block?.type)),used=new Set();
 const take=test=>{const part=parts.find(item=>!used.has(item)&&test(item));if(part)used.add(part);return part;};
 return {
  kept:line=>take(part=>!['book_table','book_figure','book_equation'].includes(part.type)&&blockMarkdown(part)===line)??null,
  ids(blocks){
   const tables=blocks.filter(block=>block.type==='book_table'),figures=blocks.filter(block=>block.type==='book_figure'),equations=blocks.filter(block=>block.type==='book_equation');
   // An equation keeps its id by its formula, then by its label, then by its place; a label
   // read back on one line keeps the line breaks it was stored with.
   for(const equation of equations){
    const part=take(part=>part.type==='book_equation'&&part.attrs?.source===equation.attrs.source);
    equation.attrs.id=part?.attrs.id??null;
    if(part&&equationLabel(part.attrs.label)===equation.attrs.label)equation.attrs.label=part.attrs.label;
   }
   for(const equation of equations)equation.attrs.id??=take(part=>part.type==='book_equation'&&equationLabel(part.attrs?.label??'')===equation.attrs.label)?.attrs.id??null;
   for(const equation of equations)equation.attrs.id??=take(part=>part.type==='book_equation')?.attrs.id??randomUUID();
   for(const table of tables)table.attrs.id=take(part=>part.type==='book_table'&&part.attrs?.title===table.attrs.title)?.attrs.id??null;
   for(const table of tables)table.attrs.id??=take(part=>part.type==='book_table')?.attrs.id??randomUUID();
   for(const figure of figures)figure.attrs.id=take(part=>part.type==='book_figure'&&part.attrs?.figureId===figure.attrs.figureId)?.attrs.id??randomUUID();
  }
 };
}

// stored: the text as it is now, whose tables and placements keep their ids. figures: the ids of
// the record's figures and pictures a placement may show; when it is given, any other is refused.
export function markdownRichText(source,{stored,figures}={}){
 if(typeof source!=='string')throw new AppError('INVALID');
 const parts=storedParts(stored);
 const blocks=[];let lines=[],list=null,code=null;
 const flush=()=>{if(lines.length){blocks.push((lines.length===1&&parts.kept(lines[0]))||paragraph(lines));lines=[];}if(list){blocks.push(list);list=null;}};
 const all=source.replace(/\r\n?/g,'\n').split('\n');
 for(let at=0;at<all.length;at++){
  const line=all[at];
  if(line.startsWith('```')){
   if(code){blocks.push({type:'code_block',attrs:code.language?{language:code.language}:{},content:text(code.lines.join('\n'))});code=null;}
   else{flush();code={language:line.slice(3).trim().slice(0,120),lines:[]};}
   continue;
  }
  if(code){code.lines.push(line);continue;}
  if(!line.trim()){flush();continue;}
  const title=TABLE_TITLE.exec(line),start=title?at+1:at;
  if(tableStarts(all,start)){
   flush();
   const headers=cells(all[start]),rows=[];let next=start+2;
   for(;next<all.length&&all[next].trim()&&all[next].includes('|');next++){
    const row=cells(all[next]);if(row.length>headers.length)refuse('tableRow');
    rows.push([...row,...Array(headers.length-row.length).fill('')]);
   }
   if(!title?.[1].trim())refuse('tableTitle');if(headers.some(header=>!header.trim()))refuse('tableHeader');if(!rows.length)refuse('tableRows');
   blocks.push({type:'book_table',attrs:{version:1,id:null,title:title[1].trim(),headers,rows}});at=next-1;continue;
  }
  const equation=EQUATION_START.exec(line)??(/^\$\$.*\$\$\s*$/.test(line)?refuse('equationLabel'):null);
  if(equation){
   flush();const label=equation[1].trim(),formula=[];let next=at+1;
   for(;next<all.length&&all[next].trim()!=='$$';next++)formula.push(all[next]);
   if(next>=all.length)refuse('equationEnd');
   const source=formula.join('\n').trim();
   if(!label||label.length>EQUATION_LIMITS.label)refuse('equationLabel');
   if(!source||source.length>EQUATION_LIMITS.source)refuse('equation');
   // The formula must typeset in the reading view, on websites and in PDFs.
   try{pdfEquationHTML(source);}catch{refuse('equation');}
   blocks.push({type:'book_equation',attrs:{version:1,id:null,source,label}});at=next;continue;
  }
  const figure=FIGURE.exec(line.trim());
  if(figure){
   flush();const alternative=figure[1].replace(/\\(.)/g,(match,character)=>character).replace(/<br\s*\/?>/gi,'\n').trim();
   if(!alternative)refuse('figureAlternative');if(figures&&!figures.has(figure[2]))refuse('figure');
   blocks.push({type:'book_figure',attrs:{version:1,id:null,figureId:figure[2],alternative}});continue;
  }
  const heading=/^(#{1,3}) (.+)$/.exec(line),item=/^([-*]|\d+\.) (.+)$/.exec(line),quote=/^> ?(.*)$/.exec(line);
  if(heading){flush();blocks.push({type:'heading',attrs:{level:Math.min(4,heading[1].length+1)},content:inline(heading[2])});}
  else if(item){
   const kind=/\d/.test(item[1])?'ordered_list':'bullet_list';
   if(lines.length){blocks.push(paragraph(lines));lines=[];}
   if(list?.type!==kind){if(list)blocks.push(list);list={type:kind,...(kind==='ordered_list'?{attrs:{order:1}}:{}),content:[]};}
   list.content.push({type:'list_item',content:[paragraph([item[2]])]});
  }
  else if(quote){flush();blocks.push({type:'blockquote',content:[paragraph([quote[1]])]});}
  else{if(list){blocks.push(list);list=null;}lines.push(line);}
 }
 if(code)blocks.push({type:'code_block',attrs:code.language?{language:code.language}:{},content:text(code.lines.join('\n'))});
 flush();parts.ids(blocks);
 const doc={type:'doc',content:blocks.length?blocks:[{type:'paragraph',content:[]}]};
 if(!validRichText(doc))throw new AppError('INVALID',[{field:'text'}]);
 return doc;
}
// Agents read record text back in the same Markdown they write, so what they wrote, and
// the formatting written in the app, can be checked and sent back unchanged.
// A link, and bold that holds no italic, stay open across the pieces they cover, so bold
// around a superscript reads back as **3 m/s^2^:** rather than one bold run per piece.
// Bold cannot hold * in this Markdown, so bold italic text keeps its marks piece by piece.
const spanning=node=>{
 const marks=node.type==='text'?node.marks??[]:[],em=marks.some(mark=>mark.type==='em');
 return [marks.find(mark=>mark.type==='link'&&safeRichLink(mark.attrs?.href)),em?null:marks.find(mark=>mark.type==='strong')].filter(Boolean);
};
const sameMark=(a,b)=>a.type===b.type&&(a.type!=='link'||a.attrs.href===b.attrs.href);
function markedText(node,open){
 let value=node.text??'';
 // Code is written innermost, so `x` inside bold or italic reads back as written.
 const order=['subscript','superscript','code','strong','em','link'];
 for(const mark of [...(node.marks??[])].sort((a,b)=>order.indexOf(a.type)-order.indexOf(b.type))){
  if(open.some(item=>sameMark(item,mark)))continue;
  if(mark.type==='subscript'||mark.type==='superscript'){const sign=mark.type==='superscript'?'^':'~';value=sign+value.replace(/[\\^~\s]/g,character=>'\\'+character)+sign;}
  else if(mark.type==='code')value='`'+value+'`';
  else if(mark.type==='strong')value='**'+value+'**';
  else if(mark.type==='em')value='*'+value+'*';
  else if(mark.type==='link'&&safeRichLink(mark.attrs?.href))value='['+value+']('+mark.attrs.href+')';
 }
 return value;
}
function inlineMarkdown(nodes,breaks='\n'){
 let out='',open=[];
 const close=mark=>mark.type==='strong'?'**':']('+mark.attrs.href+')';
 for(const node of nodes??[]){
  // Marks already open stay outside, in the order they were opened.
  const covered=spanning(node),wanted=[...open.filter(mark=>covered.some(item=>sameMark(item,mark))),...covered.filter(mark=>!open.some(item=>sameMark(item,mark)))];let kept=0;
  while(kept<open.length&&kept<wanted.length&&sameMark(open[kept],wanted[kept]))kept++;
  while(open.length>kept)out+=close(open.pop());
  for(const mark of wanted.slice(kept)){out+=mark.type==='strong'?'**':'[';open.push(mark);}
  out+=node.type==='text'?markedText(node,open):node.type==='hard_break'?breaks:richTextPlain(node);
 }
 while(open.length)out+=close(open.pop());
 return out;
}
// Parts the Markdown cannot express (citations, sketches...) are named in place on a
// line of their own; left as read, that line keeps the part when the rest of the text changes.
function blockMarkdown(block){
 if(block.type==='book_table'&&block.attrs)return tableMarkdown(block.attrs);
 if(block.type==='book_equation'&&block.attrs)return equationMarkdown(block.attrs);
 if(block.type==='book_figure'&&block.attrs)return figureMarkdown(block.attrs);
 if(block.type==='paragraph')return inlineMarkdown(block.content);
 if(block.type==='heading')return '#'.repeat(Math.min(3,Math.max(1,(block.attrs?.level??2)-1)))+' '+inlineMarkdown(block.content,' ');
 if(block.type==='bullet_list'||block.type==='ordered_list')return (block.content??[]).map((item,index)=>(block.type==='ordered_list'?(index+1)+'. ':'- ')+(item.content??[]).map(part=>part.type==='paragraph'?inlineMarkdown(part.content,' '):richTextPlain(part)).join(' ')).join('\n');
 if(block.type==='blockquote')return (block.content??[]).map(part=>'> '+(part.type==='paragraph'?inlineMarkdown(part.content,' '):richTextPlain(part))).join('\n');
 if(block.type==='code_block')return '```'+(block.attrs?.language??'')+'\n'+(block.content??[]).map(node=>node.text??'').join('')+'\n```';
 return '['+block.type.replace(/_/g,' ')+': '+richTextPlain(block).replace(/\s+/g,' ').trim().slice(0,200)+']';
}
export function richTextMarkdown(doc){
 if(typeof doc==='string')return doc;
 return (doc?.content??[]).map(blockMarkdown).join('\n\n');
}
export const richTextForAgents=richTextMarkdown;
// A text sent back as it was read keeps the stored document exactly; a changed text is
// read as Markdown.
export const agentRichText=(source,stored,figures)=>stored!==undefined&&source===richTextMarkdown(stored)?stored:markdownRichText(source,{stored,figures});
