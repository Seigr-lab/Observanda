import {readFileSync,statSync,watchFile,unwatchFile} from 'node:fs';
import {translator,validLanguage} from './web/i18n/runtime.js';
import {activityNames} from './web/activity-names.js';
import messages from './web/locales/en/desktopShell.json' with {type:'json'};
import errors from './web/locales/en/errors.json' with {type:'json'};

const english=translator('en',messages),progressKeys={install:'databaseInstall',extract:'databaseExtract',initialize:'databaseInitialize',start:'databaseStart',upgrade:'databaseUpgrade',startup:'starting'};
const html=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// This reads only the existing, bounded display preference. It never repairs or
// writes preferences; the service retains responsibility for their full schema.
export function desktopLanguage(preferencesFile){
 if(!preferencesFile)return 'en';
 try{
  if(statSync(preferencesFile).size>1048576)return null;
  const value=JSON.parse(readFileSync(preferencesFile,'utf8'));
  return value?.formatVersion===1&&(value.language===undefined||validLanguage(value.language))?value.language??'en':null;
 }catch(error){return error.code==='ENOENT'?'en':null;}
}

export function desktopProgressMessage(message,text=english){
 if(message?.stage==='download'&&Number.isFinite(message.percent)&&message.percent>=0&&message.percent<=100)return text('databaseDownload',{percent:message.percent});
 if(Object.hasOwn(progressKeys,message?.stage))return text(progressKeys[message.stage]);
 return typeof message?.message==='string'?message.message.slice(0,500):text('starting');
}

export function desktopLocalization({preferencesFile,onChange=()=>{},watch=true}={}){
 const cached=new Map();let language=desktopLanguage(preferencesFile)??'en',current;
 function load(locale){
  if(!cached.has(locale)){
   const read=name=>JSON.parse(readFileSync(new URL('./web/locales/'+locale+'/'+name+'.json',import.meta.url),'utf8'));
   const localized=locale==='en'?{messages,errors}:{messages:read('desktopShell'),errors:read('errors')};
   cached.set(locale,{text:translator(locale,localized.messages,messages),errors:localized.errors,error:translator(locale,localized.errors,errors),work:workNames(locale)});
  }
  return cached.get(locale);
 }
 // Running work is named exactly as the Activity page names it, from the same catalogues.
 function workNames(locale){
  const read=(lang,name)=>{try{return JSON.parse(readFileSync(new URL('./web/locales/'+lang+'/'+name+'.json',import.meta.url),'utf8'));}catch{return null;}};
  const translators=new Map();
  for(const name of ['activity','storageProgress','recordSaveProgress','websiteFiles']){
   const base=read('en',name);if(!base)continue;
   try{translators.set(name,translator(locale,read(locale,name)??base,base));}catch{translators.set(name,translator('en',base));}
  }
  return activityNames((namespace,key,parameters)=>{try{return translators.get(namespace)?.(key,parameters)??'';}catch{return '';}});
 }
 current=load(language);
 // Each running operation as the person reads it: what it is and, when known, the step it is on.
 function work(entries){
  const names=[];
  for(const entry of Array.isArray(entries)?entries:[]){
   if(typeof entry?.kind!=='string')continue;
   const name=current.work.title(entry.kind),step=typeof entry.stage==='string'&&entry.stage!=='preparing'?current.work.stageName(entry.kind,entry.stage):'';
   const label=step&&step!==name?name+' ('+step+')':name;
   if(!names.includes(label))names.push(label);
  }
  return names;
 }
 const text=(key,parameters)=>current.text(key,parameters);
 function refresh(){const next=desktopLanguage(preferencesFile);if(next===null||next===language)return false;const loaded=load(next);language=next;current=loaded;onChange(next);return true;}
 if(watch&&preferencesFile)watchFile(preferencesFile,{persistent:false,interval:1000},refresh);
 return {
  get language(){return language;},text,refresh,work,
  progress:message=>desktopProgressMessage(message,text),
  error:message=>typeof message?.code==='string'&&Object.hasOwn(errors,message.code)?current.error(message.code):typeof message?.message==='string'?message.message.slice(0,1000):String(message??''),
  dispose:()=>{if(watch&&preferencesFile)unwatchFile(preferencesFile,refresh);}
 };
}

export function desktopStartupPage(language,text,failure){
 const status=failure?'<p role="alert">'+html(failure)+'</p>':'<p id="status" role="status">'+html(text('startingWorkspace'))+'</p><p>'+html(text('startingPatience'))+'</p>';
 return 'data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><html lang="'+html(language)+'"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>Observanda</title><style>body{font:18px system-ui;color:#263349;background:#f5f6fa;margin:12vh 10vw}h1{font-size:28px}p{line-height:1.6}</style><h1>Observanda</h1>'+status+'</html>');
}

export function desktopMenuTemplate({text,platform=process.platform,quit,cancelClose,about,scheduled=false}){
 const role=(name,key)=>({role:name,label:text(key)}),separator={type:'separator'},aboutItem={label:text('about'),click:about};
 return [
  ...(platform==='darwin'?[{role:'appMenu',label:'Observanda',submenu:[aboutItem,separator,role('services','services'),separator,role('hide','hide'),role('hideOthers','hideOthers'),role('unhide','showAll'),separator,{label:text('quit'),accelerator:'CmdOrCtrl+Q',click:quit}]}]:[]),
  {label:text('fileMenu'),submenu:[{label:text('quit'),accelerator:'CmdOrCtrl+Q',click:quit},{id:'cancel-scheduled-close',label:text('cancel'),enabled:scheduled,click:cancelClose}]},
  {role:'editMenu',label:text('editMenu'),submenu:[role('undo','undo'),role('redo','redo'),separator,role('cut','cut'),role('copy','copy'),role('paste','paste'),role('pasteAndMatchStyle','pasteMatchStyle'),role('delete','delete'),separator,role('selectAll','selectAll')]},
  {label:text('viewMenu'),submenu:[role('resetZoom','resetZoom'),role('zoomIn','zoomIn'),role('zoomOut','zoomOut'),role('togglefullscreen','fullScreen')]},
  {label:text('helpMenu'),submenu:[aboutItem]}
 ];
}
