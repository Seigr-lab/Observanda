import {readFileSync,statSync} from 'node:fs';
import ca from './locales/ca/startup.json' with {type:'json'};
import en from './locales/en/startup.json' with {type:'json'};
import es from './locales/es/startup.json' with {type:'json'};
import nb from './locales/nb/startup.json' with {type:'json'};
import nn from './locales/nn/startup.json' with {type:'json'};

// The desktop shell's usual texts live in the service files. When the main program cannot load
// (for example while an installer is replacing those files), only what is packed with the shell
// itself can be shown, so these texts travel inside the shell.
const catalogues=Object.freeze({ca,en,es,nb,nn});

/** The display language the app itself would use: the saved preference, otherwise English. */
export function startupLanguage(preferencesFile){
 try{
  if(statSync(preferencesFile).size>1048576)return 'en';
  const value=JSON.parse(readFileSync(preferencesFile,'utf8'));
  return value?.formatVersion===1&&Object.hasOwn(catalogues,value.language)?value.language:'en';
 }catch{return 'en';}
}

export const startupFailureText=language=>catalogues[language]??catalogues.en;

/** Tells the person the app could not start and exits completely, so no window-less process is left. */
export async function reportStartupFailure({app,dialog,preferencesFile,error,quiet=false,log=console.error}){
 log(error);
 try{
  if(!quiet){
   const text=startupFailureText(startupLanguage(preferencesFile));
   await app.whenReady();
   await dialog.showMessageBox({type:'error',title:text.title,message:text.message,detail:text.detail,buttons:[text.ok],defaultId:0,noLink:true});
  }
 }finally{app.exit(1);}
}
