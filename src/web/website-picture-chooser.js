// A picture already in the website, chosen by seeing it: the site's pictures as thumbnails with the
// pages that use them, a page of them at a time. Resolves with the chosen picture ({name, sizes?}), or null.
export function chooseSitePicture({request,pin,previewURL,t}){
 return new Promise(resolve=>{
  const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const modal=make('dialog');modal.className='website-author-dialog website-picture-chooser';
  const heading=make('h2',t('pictureChooserTitle'));heading.id='website-dialog-'+crypto.randomUUID();modal.setAttribute('aria-labelledby',heading.id);
  const status=make('p');status.setAttribute('role','status');
  const grid=make('div');grid.className='website-picture-choices website-picture-library';grid.setAttribute('role','radiogroup');grid.setAttribute('aria-labelledby',heading.id);
  const actions=make('div');actions.className='inline-actions';
  const button=(key,click,primary=false)=>{const node=make('button',t(key));node.type='button';node.className='button'+(primary?' primary':'');node.addEventListener('click',click);actions.append(node);return node;};
  let chosen=null,picked=null,offset=0,next=null;
  const back=button('pictureChooserBack',()=>void load(Math.max(0,offset-60))),forward=button('pictureChooserForward',()=>{if(next!==null)void load(next);});
  const use=button('pictureChooserUse',()=>{done=picked;modal.close();},true);use.disabled=true;
  button('cancel',()=>modal.close());
  let done=null;
  async function load(at){
   status.textContent=t('pictureChooserLoading');grid.replaceChildren();
   try{
    const result=await request('pictures/list',{...pin(),offset:at});offset=at;next=result.next;
    status.textContent=result.total?t('pictureChooserRange',{start:at+1,end:at+result.items.length,total:result.total}):t('pictureChooserNone');
    for(const [i,item] of result.items.entries()){
     const label=make('label');label.className='website-picture-choice';
     const radio=make('input');radio.type='radio';radio.name='site-picture';radio.value=item.name;radio.checked=chosen===item.name;
     const where=item.pages.map(page=>page.title||page.path).slice(0,3).join(', ');
     radio.setAttribute('aria-label',t('pictureChooserItem',{number:at+i+1,pages:where||t('pictureChooserUnused')}));
     radio.addEventListener('change',()=>{chosen=item.name;picked=item;use.disabled=false;});
     const image=make('img');image.loading='lazy';image.alt='';image.src=previewURL(item.name);
     const caption=make('small',where||t('pictureChooserUnused'));
     label.append(radio,image,caption);grid.append(label);
    }
    back.disabled=offset===0;forward.disabled=next===null;
    // Paging shows only when the pictures do not fit on one page.
    back.hidden=forward.hidden=offset===0&&next===null;
   }catch(error){status.textContent=error.message;}
  }
  modal.append(heading,status,grid,actions);document.body.append(modal);
  modal.addEventListener('close',()=>{modal.remove();resolve(done);},{once:true});
  modal.showModal();void load(0);
 });
}
