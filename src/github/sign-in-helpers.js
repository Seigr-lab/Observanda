import {AppError} from '../errors.js';

// The ways this computer can sign in to GitHub, behind the one interface GithubConnections uses:
// Observanda's own GitHub App (app-credentials.js) first, and Git Credential Manager
// (credential-helper.js) where it is installed. An account is read back the way it signed in.
export class GithubSignInHelpers{
 constructor({app=null,manager=null}={}){this.app=app;this.manager=manager;}
 async managerAvailable(){try{return !!this.manager&&await this.manager.available();}catch{return false;}}
 async methods(){return {app:!!this.app,manager:await this.managerAvailable()};}
 async available(){return !!this.app||await this.managerAvailable();}
 async source(login){return this.app&&await this.app.has(login)?'app':this.manager?'manager':null;}
 // One list of accounts; Git Credential Manager failing to answer never hides the app's accounts.
 async accounts(){
  const app=this.app?await this.app.accounts():[];let manager=[];
  if(await this.managerAvailable())try{manager=await this.manager.accounts();}catch(error){if(!app.length)throw error;}
  const seen=new Set(),list=[];for(const login of [...app,...manager])if(!seen.has(login.toLowerCase())){seen.add(login.toLowerCase());list.push(login);}
  return list.sort((a,b)=>a.localeCompare(b,'en'));
 }
 async credential(login,options={}){
  if(options.interactive){
   const helper=options.method==='manager'?this.manager:this.app??this.manager;
   if(!helper||helper===this.manager&&!await this.managerAvailable())throw new AppError('GITHUB_HELPER_MISSING');
   const credentials=await helper.credential(undefined,options);return {...credentials,source:helper===this.app?'app':'manager'};
  }
  if(this.app&&await this.app.has(login))return this.app.credential(login,options);
  if(!await this.managerAvailable())throw new AppError('GITHUB_RECONNECT');
  return {...await this.manager.credential(login,options),source:'manager'};
 }
 async store(credentials){if(credentials?.source==='app')return this.app.store(credentials);if(!this.manager)throw new AppError('GITHUB_HELPER_MISSING');const {source,...rest}=credentials;return this.manager.store(rest);}
 async forget(login){if(this.app)await this.app.forget(login);if(await this.managerAvailable())await this.manager.forget(login);}
}
