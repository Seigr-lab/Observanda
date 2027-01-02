// A plain grid for the single values of one surface. Only a window of the grid is on
// the page, so 400 by 400 values stay quick. Arrow keys go to the next place and carry
// the window along; the values can also be reached by naming a row and a column.
import {typedNumber} from './surface-edit-model.js';
import {t} from './i18n/index.js';
const text=(key,args)=>t('surfaceEditor',key,args),ROWS=12,COLUMNS=8,NARROW=3;
export function surfaceGridEditor(host,{surface,esc,onCell}){
 let current=surface,part='heights',row=0,column=0,columns=COLUMNS,disposed=false;
 const size=()=>({rows:current.y.values.length,columns:current.x.values.length}),limit=(value,max)=>Math.max(0,Math.min(value,Math.max(0,max)));
 const fit=()=>{const width=host.clientWidth;return width?Math.max(NARROW,Math.min(COLUMNS,Math.floor((width-96)/88))):COLUMNS;};
 const shown=value=>value===null||value===undefined?'':String(value);
 const label=(y,x)=>text('cellLabel',{y:shown(current.y.values[y]),x:shown(current.x.values[x])});
 const button=(action,key,disabled)=>'<button type="button" class="button" data-grid="'+action+'"'+(disabled?' disabled':'')+'>'+esc(text(key))+'</button>';
 function paint(focus=null){
  if(disposed)return;if(part==='colors'&&current.colors===null)part='heights';
  const {rows,columns:wide}=size();columns=fit();row=limit(row,rows-ROWS);column=limit(column,wide-columns);
  const ys=Array.from({length:Math.min(ROWS,rows)},(_,i)=>row+i),xs=Array.from({length:Math.min(columns,wide)},(_,i)=>column+i),grid=current[part];
  host.innerHTML=(current.colors===null?'':'<label class="se-field"><span>'+esc(text('gridPart'))+'</span><select data-grid-part><option value="heights"'+(part==='heights'?' selected':'')+'>'+esc(text('heights'))+'</option><option value="colors"'+(part==='colors'?' selected':'')+'>'+esc(text('colours'))+'</option></select></label>')+
   '<p class="se-help" id="se-grid-help">'+esc(text('gridHelp'))+'</p><p role="status" class="se-help">'+esc(text('gridRange',{firstRow:row+1,lastRow:row+ys.length,rows,firstColumn:column+1,lastColumn:column+xs.length,columns:wide}))+'</p>'+
   '<div class="se-grid-scroll"><table class="se-grid" aria-describedby="se-grid-help"><caption class="sr-only">'+esc(text(part==='heights'?'heights':'colours'))+'</caption><thead><tr><th scope="col">'+esc(text('gridCorner'))+'</th>'+xs.map(x=>'<th scope="col">'+esc(shown(current.x.values[x]))+'</th>').join('')+'</tr></thead><tbody>'+
   ys.map(y=>'<tr><th scope="row">'+esc(shown(current.y.values[y]))+'</th>'+xs.map(x=>'<td><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-cell="'+y+','+x+'" aria-label="'+esc(label(y,x))+'" value="'+esc(shown(grid[y][x]))+'"></td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
   '<div class="inline-actions">'+button('up','rowsBefore',row===0)+button('down','rowsAfter',row+ys.length>=rows)+button('left','columnsBefore',column===0)+button('right','columnsAfter',column+xs.length>=wide)+'</div>'+
   '<div class="inline-actions"><label class="se-field"><span>'+esc(text('goRow'))+'</span><input type="number" min="1" max="'+rows+'" step="1" data-grid-row value="'+(row+1)+'"></label><label class="se-field"><span>'+esc(text('goColumn'))+'</span><input type="number" min="1" max="'+wide+'" step="1" data-grid-column value="'+(column+1)+'"></label>'+button('go','go',false)+'</div>';
  if(focus)host.querySelector(focus)?.focus();
 }
 const broken=()=>[...host.querySelectorAll('[data-cell]')].find(input=>!input.checkValidity())??null;
 // A place that holds something unusable stays on the page until it is put right.
 const ready=()=>{const input=broken();input?.reportValidity();return !input;};
 function to(y,x){
  const {rows,columns:wide}=size();if(y<0||x<0||y>=rows||x>=wide)return;const target='[data-cell="'+y+','+x+'"]';
  if(!host.querySelector(target)){if(!ready())return;if(y<row)row=y;else if(y>=row+ROWS)row=y-ROWS+1;if(x<column)column=x;else if(x>=column+columns)column=x-columns+1;paint();}
  const input=host.querySelector(target);input?.focus();input?.select();
 }
 const input=event=>{
  const cell=event.target.closest?.('[data-cell]');if(!cell)return;const [y,x]=cell.dataset.cell.split(',').map(Number),given=cell.value.trim(),number=given?typedNumber(given):null;
  if(given&&number===null){cell.setCustomValidity(text('numberInvalid'));cell.setAttribute('aria-invalid','true');return;}
  cell.setCustomValidity('');cell.removeAttribute('aria-invalid');onCell(part,y,x,number);
 };
 const keydown=event=>{
  const cell=event.target.closest?.('[data-cell]');if(!cell||event.altKey||event.metaKey)return;const [y,x]=cell.dataset.cell.split(',').map(Number),start=cell.selectionStart===0&&(cell.selectionEnd===0||cell.selectionEnd===cell.value.length),end=cell.selectionEnd===cell.value.length&&(cell.selectionStart===cell.value.length||cell.selectionStart===0);
  const move={ArrowUp:[-1,0],ArrowDown:[1,0],Enter:[event.shiftKey?-1:1,0],PageUp:[-ROWS,0],PageDown:[ROWS,0],...(start||event.ctrlKey?{ArrowLeft:[0,-1]}:{}),...(end||event.ctrlKey?{ArrowRight:[0,1]}:{})}[event.key];if(!move||event.shiftKey&&event.key!=='Enter')return;
  event.preventDefault();const {rows}=size();to(event.key.startsWith('Page')?Math.max(0,Math.min(rows-1,y+move[0])):y+move[0],x+move[1]);
 };
 const click=event=>{
  const control=event.target.closest?.('[data-grid]');if(!control||!ready())return;const action=control.dataset.grid;
  if(action==='up')row-=ROWS;else if(action==='down')row+=ROWS;else if(action==='left')column-=columns;else if(action==='right')column+=columns;
  else{const y=host.querySelector('[data-grid-row]'),x=host.querySelector('[data-grid-column]');if(!y.reportValidity()||!x.reportValidity())return;const at=[Number(y.value||1)-1,Number(x.value||1)-1];to(...at);return;}
  paint('[data-grid="'+action+'"]:not(:disabled)');if(!host.contains(document.activeElement))host.querySelector('[data-cell]')?.focus();
 };
 const change=event=>{if(event.target.matches?.('[data-grid-part]')){part=event.target.value;paint('[data-grid-part]');}};
 host.addEventListener('input',input);host.addEventListener('keydown',keydown);host.addEventListener('click',click);host.addEventListener('change',change);
 const sizes=new ResizeObserver(()=>{if(!disposed&&fit()!==columns&&!host.contains(document.activeElement)&&!broken())paint();});sizes.observe(host);paint();
 return {update(next){const places=next.x.values!==current.x.values||next.y.values!==current.y.values,focused=host.contains(document.activeElement)?document.activeElement.dataset.cell:null;current=next;if(places||!broken()&&!host.contains(document.activeElement))paint(focused?'[data-cell="'+focused+'"]':null);},dispose(){disposed=true;sizes.disconnect();for(const [name,listener] of [['input',input],['keydown',keydown],['click',click],['change',change]])host.removeEventListener(name,listener);host.replaceChildren();}};
}
