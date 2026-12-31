import {Plugin} from 'prosemirror-state';
// People type the same notation agents write: ^2^ becomes a superscript and ~0~ a
// subscript as the closing sign is typed, so 5×10^-3^ and V~0~ need no menu. The
// text between the signs holds no space; code and code blocks keep the signs as typed.
const LOOKBACK=200;
export function notationInput(schema){
 return new Plugin({props:{handleTextInput(view,from,to,text){
  if(from!==to||(text!=='^'&&text!=='~'))return false;
  const $from=view.state.doc.resolve(from),parent=$from.parent;
  if(!parent.inlineContent||parent.type.spec.code)return false;
  const before=parent.textBetween(Math.max(0,$from.parentOffset-LOOKBACK),$from.parentOffset,null,'\ufffc');
  const sign=text==='^'?'\\^':'~',match=new RegExp('(?<!'+sign+')'+sign+'([^\\s\\ufffc'+sign+']+)$').exec(before);
  if(!match)return false;
  const start=from-match[0].length,type=text==='^'?schema.marks.superscript:schema.marks.subscript;
  if(view.state.doc.rangeHasMark(start,from,schema.marks.code))return false;
  const tr=view.state.tr.delete(start,start+1);
  tr.addMark(start,from-1,type.create()).removeStoredMark(type);
  view.dispatch(tr.scrollIntoView());return true;
 }}});
}
