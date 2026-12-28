import path from 'node:path';
import {Workspace,atomicWrite,serialize} from '../storage.js';
import {requireAccess,readAccess,verifyAccess} from '../access.js';
import {authenticateKeyring,grantDevice,revokeDevice,recoveryKey} from './keyring.js';
import {clearVault} from '../encryption.js';
import {AppError} from '../errors.js';
import {defaultDeviceStore} from './device-store.js';
import {accessDevice} from './access-context.js';
import {keyringFingerprint} from './access-trust.js';

export async function workspaceAccess(root,vault,{deviceStore=accessDevice()??defaultDeviceStore}={}){
 const access=await requireAccess(root,{deviceStore});if(access.value.formatVersion!==3)throw new AppError('ACCESS_UPGRADE');
 authenticateKeyring(access.value,vault);
 return {etag:access.etag,vaultId:access.value.vaultId,fingerprint:keyringFingerprint(access.value),recoveryAvailable:!!access.value.recovery,
 devices:access.value.devices.map(d=>({id:d.identity.id})),passwordAvailable:!!access.value.password,scope:'workspace'};
}
// Adding or removing a device and creating a recovery key are credential
// changes: a password-protected workspace re-checks its current password for
// each, and the device in use is never removed here, because that would lock
// it out of the open workspace.
export async function updateWorkspaceAccess(root,vault,{action,etag,identity,verifiedFingerprint,confirmed,deviceId,currentPassword},{deviceStore=accessDevice()??defaultDeviceStore,authenticate=(access,username,password)=>verifyAccess(access,username,password,{deviceStore})}={}){
 return new Workspace(root,vault).withLock(async()=>{
  const current=await readAccess(root,{deviceStore});if(current.etag!==etag)throw new AppError('CONFLICT');
  if(current.value.formatVersion!==3)throw new AppError('ACCESS_UPGRADE');
  authenticateKeyring(current.value,vault);let value,result={};
  if(!['grant','revoke','recovery'].includes(action))throw new AppError('INVALID');
  const confirmPassword=async()=>{if(current.value.password){if(typeof currentPassword!=='string'||!currentPassword)throw new AppError('ACCESS_DENIED');await clearVault(await authenticate(current,current.value.username,currentPassword));}};
  if(action==='grant'){
   if(confirmed!==true||!identity||verifiedFingerprint!==identity.id)throw new AppError('ACCESS_CONFIRM');
   await confirmPassword();value=grantDevice(current.value,vault,identity);
  }else if(action==='revoke'){
   if(confirmed!==true||typeof deviceId!=='string'||!/^[a-f0-9]{64}$/.test(deviceId))throw new AppError('ACCESS_CONFIRM');
   const own=await deviceStore.read().catch(()=>null);if(own?.public.id===deviceId)throw new AppError('DEVICE_IN_USE');
   if(!current.value.devices.some(d=>d.identity.id===deviceId))throw new AppError('NOT_FOUND');
   await confirmPassword();value=revokeDevice(current.value,vault,deviceId);
  }else if(action==='recovery'){
   if(confirmed!==true)throw new AppError('ACCESS_CONFIRM');
   await confirmPassword();const generated=recoveryKey(current.value,vault);value=generated.value;result.recovery=generated.recovery;
  }
  await deviceStore.accessTrust.replace(current.value,value,vault,()=>atomicWrite(path.join(root,'.observanda','access.json'),serialize(value)));
  return {...await workspaceAccess(root,vault,{deviceStore}),...result};
 });
}
