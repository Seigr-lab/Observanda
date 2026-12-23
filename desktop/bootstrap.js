import {app,dialog} from 'electron';
import os from 'node:os';
import path from 'node:path';
import {bootstrapDesktop} from './runtime-inventory.js';
import {reportStartupFailure} from './startup-failure.js';

// A test launch keeps its own home; every other launch uses the person's own preferences.
const testHome=!app.isPackaged&&process.env.OBSERVANDA_DESKTOP_TEST_HOME?path.resolve(process.env.OBSERVANDA_DESKTOP_TEST_HOME):null;
const preferencesFile=path.join(testHome??path.join(os.homedir(),'.observanda'),'preferences.json');

// Version inspection exits before profile selection, instance locking, keyring
// access, window creation or service launch. It reports no user configuration.
// A main program that cannot load (its files missing or being replaced) is reported plainly and
// the app exits, instead of a raw error and a process left running without a window. The report
// is not awaited here: Electron becomes ready only after this entry file has finished loading.
await bootstrapDesktop({argv:process.argv,versions:process.versions,platform:process.platform,arch:process.arch,
 write:text=>new Promise((resolve,reject)=>process.stdout.write(text,error=>error?reject(error):resolve())),
 exit:code=>app.exit(code),start:()=>import('./main.js').catch(error=>{void reportStartupFailure({app,dialog,preferencesFile,error,quiet:!!testHome});})});
