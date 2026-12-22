// A picture already in the website, chosen by seeing it: the site's pictures as thumbnails with the
// pages that use them, a page of them at a time. A picture that is not there yet is added from this
// computer in the same place. Resolves with the chosen picture ({name, sizes?}), a new file ({file}), or null.
// With `multiple`, several are chosen at once: resolves with {items:[{name, sizes?}]}, {files:[…]} or null.
import {isPictureFile,pictureTypes} from './website-picture-names.js';
// `organize`, when given, opens the website's media organizer in place of choosing.
export function chooseSitePicture({request,pin,previewURL,t,multiple=false,organize=null}){
 return new Promise(resolve=>{
  const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const modal=make('dialog');modal.className='website-author-dialog website-picture-chooser';
  const heading=make('h2',t('pictureChooserTitle'));heading.id='website-dialog-'+crypto.randomUUID();modal.setAttribute('aria-labelledby',heading.id);
  const status=make('p');status.setAttribute('role','status');
  const grid=make('div');grid.className='website-picture-choices website-picture-library';grid.setAttribute('role',multiple?'group':'radiogroup');grid.setAttribute('aria-labelledby',heading.id);
  const actions=make('div');actions.className='inline-actions';
  const button=(key,click,primary=false)=>{const node=make('button',t(key));node.type='button';node.className='button'+(primary?' primary':'');node.addEventListener('click',click);actions.append(node);return node;};
  const picked=new Map();let offset=0,next=null;
  const back=button('pictureChooserBack',()=>void load(Math.max(0,offset-60))),forward=button('pictureChooserForward',()=>{if(next!==null)void load(next);});
  const use=button(multiple?'pictureChooserUseMany':'pictureChooserUse',()=>{const items=[...picked.values()];done=multiple?{items}:items[0];modal.close();},true);use.disabled=true;
  const add=make('label',t('pictureChooserAdd'));add.className='button website-element-choose';
  const input=make('input');input.type='file';input.accept=pictureTypes;input.multiple=multiple;input.dataset.pictureChooserFile='';add.append(input);actions.prepend(add);
  input.addEventListener('change',()=>{const files=[...input.files].filter(isPictureFile);if(!files.length)return;done=multiple?{files}:{file:files[0]};modal.close();});
  let done=null,organizing=false;
  if(organize)button('pictureChooserOrganize',()=>{organizing=true;modal.close();});
  button('cancel',()=>modal.close());
  async function load(at){
   status.textContent=t('pictureChooserLoading');grid.replaceChildren();
   try{
    const result=await request('pictures/list',{...pin(),offset:at});offset=at;next=result.next;
    status.textContent=result.total?t('pictureChooserRange',{start:at+1,end:at+result.items.length,total:result.total}):t('pictureChooserNone');
    for(const [i,item] of result.items.entries()){
     const label=make('label');label.className='website-picture-choice';
     const radio=make('input');radio.type=multiple?'checkbox':'radio';radio.name='site-picture';radio.value=item.name;radio.checked=picked.has(item.name);
     const where=item.pages.map(page=>page.title||page.path).slice(0,3).join(', ');
     // A picture named in the media organizer is called by its name.
     radio.setAttribute('aria-label',item.label?t('pictureChooserNamedItem',{name:item.label,pages:where||t('pictureChooserUnused')}):t('pictureChooserItem',{number:at+i+1,pages:where||t('pictureChooserUnused')}));
     radio.addEventListener('change',()=>{if(!multiple)picked.clear();if(radio.checked)picked.set(item.name,item);else picked.delete(item.name);use.disabled=!picked.size;});
     const image=make('img');image.loading='lazy';image.alt='';image.src=previewURL(item.name);
     const caption=make('small',where||t('pictureChooserUnused'));
     if(item.label){const named=make('strong',item.label);named.className='website-picture-choice-name';label.append(radio,image,named,caption);}else label.append(radio,image,caption);grid.append(label);
    }
    back.disabled=offset===0;forward.disabled=next===null;
    // Paging shows only when the pictures do not fit on one page.
    back.hidden=forward.hidden=offset===0&&next===null;
   }catch(error){status.textContent=error.message;}
  }
  modal.append(heading,status,grid,actions);document.body.append(modal);
  modal.addEventListener('close',()=>{modal.remove();resolve(done);if(organizing)organize();},{once:true});
  modal.showModal();void load(0);
 });
}
