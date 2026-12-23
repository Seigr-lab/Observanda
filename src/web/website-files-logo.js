// The website's logo: which pictures, how tall, and where pages show them. Opened from the editor's
// sidebar and from a Logos block, on any page, in its own Site tools section; saved with the home page
// (src/website-logos.js).
import {logoPlaces,logoHeights} from './website-logo-place.js';
import {showSideSheet} from './website-side-sheet.js';
const MAX=4;
// `choose` resolves with a picture already in the website ({name}) or a new file ({file});
// `addFile` keeps a new file with the editor and answers its name; `previewURL` shows a picture.
// `save` receives {logos, place, height} and resolves true once saved.
export function editWebsiteLogo({t,logos=[],options={},choose,addFile,previewURL,save,trigger=null}){
 const draft=logos.map(logo=>({...logo}));
 const make=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const modal=make('dialog',undefined,'website-author-dialog website-logo-dialog');
 const heading=make('h2',t('websiteLogo'));heading.id='website-dialog-'+crypto.randomUUID();modal.setAttribute('aria-labelledby',heading.id);
 const form=make('form'),status=make('p');status.setAttribute('role','status');
 const list=make('ol',undefined,'website-logo-list'),chooseButton=make('button',t('websiteLogoChoose'),'button');chooseButton.type='button';
 const placeField=make('label',t('websiteLogoPlace')),place=make('select');
 for(const value of logoPlaces)place.add(new Option(t('websiteLogoPlace_'+value),value));
 place.value=logoPlaces.includes(options.place)?options.place:'name';placeField.append(place);
 const heightField=make('label',t('websiteLogoHeight')),height=make('input');
 Object.assign(height,{type:'number',min:String(logoHeights.min),max:String(logoHeights.max),step:'1',inputMode:'numeric',placeholder:t('websiteLogoHeightAuto')});
 if(Number.isInteger(options.height))height.value=String(options.height);
 const heightHint=make('span',t('websiteLogoHeightHelp',{min:logoHeights.min,max:logoHeights.max}),'hint');heightField.append(height,heightHint);
 const actions=make('div',undefined,'inline-actions'),submit=make('button',t('websiteLogoSave'),'button primary'),cancel=make('button',t('cancel'),'button');
 submit.type='submit';cancel.type='button';cancel.onclick=()=>modal.close();actions.append(submit,cancel);
 form.append(make('p',t('websiteLogoHelp'),'hint'),list,chooseButton,placeField,heightField,status,actions);
 modal.append(heading,form);
 function draw(){
  list.replaceChildren(...draft.map((logo,index)=>{
   const row=make('li'),picture=make('img',undefined,'website-logo-thumb');picture.alt='';picture.src=previewURL(logo.name)??'';
   const alt=make('input');alt.maxLength=160;alt.value=logo.alt;alt.oninput=()=>{logo.alt=alt.value;};
   const altField=make('label',t('altText'));altField.append(alt);
   const buttons=make('div',undefined,'inline-actions'),up=make('button',t('up'),'button'),remove=make('button',t('remove'),'button');
   up.type=remove.type='button';up.disabled=!index;
   up.onclick=()=>{[draft[index-1],draft[index]]=[draft[index],draft[index-1]];draw();};
   remove.onclick=()=>{draft.splice(index,1);draw();chooseButton.focus();};
   buttons.append(up,remove);row.append(picture,altField,buttons);return row;
  }));
  list.hidden=!draft.length;
  chooseButton.textContent=t(draft.length?'websiteLogoAdd':'websiteLogoChoose');chooseButton.disabled=draft.length>=MAX;
  if(!draft.length)status.textContent=t('websiteLogoNone');else if(draft.length>=MAX)status.textContent=t('websiteLogoFull',{count:MAX});else status.textContent='';
 }
 chooseButton.onclick=async()=>{
  const chosen=await choose();if(!chosen)return;
  const name=chosen.file?await addFile(chosen.file):chosen.name;
  if(name&&draft.length<MAX&&!draft.some(logo=>logo.name===name)){draft.push({name,alt:''});draw();list.lastElementChild?.querySelector('input')?.focus();}
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  const value=height.value.trim()===''?null:Number(height.value);
  if(value!==null&&!(Number.isInteger(value)&&value>=logoHeights.min&&value<=logoHeights.max)){status.textContent=t('websiteLogoHeightHelp',{min:logoHeights.min,max:logoHeights.max});height.focus();return;}
  submit.disabled=true;saving=true;status.textContent=t('saving');
  try{if(await save({logos:draft.map(({name,alt})=>({name,alt:alt.trim()})),place:place.value,height:value})){modal.close();return;}status.textContent=t('failed');}
  catch(error){status.textContent=error?.message??t('failed');}
  finally{submit.disabled=false;saving=false;}
 };
 let saving=false;
 // A logo being saved finishes before the setting closes.
 modal.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 draw();modal.addEventListener('close',()=>{modal.remove();if(trigger?.isConnected)trigger.focus();},{once:true});showSideSheet(modal,{section:'logo'});
 return modal;
}
