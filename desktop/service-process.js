import {spawn} from 'node:child_process';
import path from 'node:path';

// Use the separately shipped Node executable with an IPC pipe. Electron's
// RunAsNode capability is not needed, even when its fuse is disabled.
// A setting left in the user's environment never turns off certificate checks
// for publishing, and the service runs in its own folder, not wherever the app
// was started from, so no program there is found before the real one.
export function launchService(executable,service,environment){
 const env={...environment};delete env.NODE_OPTIONS;delete env.ELECTRON_RUN_AS_NODE;delete env.NODE_TLS_REJECT_UNAUTHORIZED;
 return spawn(executable,[service],{windowsHide:true,env,cwd:path.dirname(service),stdio:['pipe','pipe','pipe','ipc'],serialization:'json'});
}
