import {ProjectRegistry} from '../project-registry.js';
import {ProjectStorage} from '../project-storage.js';
import {LabBookRegistry} from '../lab-book-registry.js';
import {LabBookStorage} from '../lab-book-storage.js';
import {readAccess,verifyAccess} from '../access.js';
import {clearVault} from '../encryption.js';
import {researchId} from '../web/research-reference.js';
import {AppError} from '../errors.js';

// Opens the lab book `labBookId` of project `projectId` in an open workspace, the way the app reaches it: the
// project through the workspace's project registry and the lab book through the project's lab book registry.
// Each opens with its own keyring: with `password` when it is password protected, otherwise with this device.
// Returns the lab book's store and `close()`, which clears the keys opened here.
export async function openLabBookTarget(workspace,{projectId,labBookId,password='',deviceStore}){
 if(!researchId(projectId)||!researchId(labBookId))throw new AppError('INTAKE_INVALID');
 const keys=[],close=()=>Promise.all(keys.map(clearVault));
 const unlock=async root=>{const access=await readAccess(root),vault=await verifyAccess(access,access.value?.username??'',access.value?.password?password:'',{deviceStore});keys.push(vault);return vault;};
 try{
  const registry=new ProjectRegistry(workspace,(await workspace.outline()).metadata.id),project=await registry.locate(projectId);
  const projectStorage=new ProjectStorage(project.root,projectId,await unlock(project.root)),book=await new LabBookRegistry(projectStorage).locate(labBookId);
  return {storage:new LabBookStorage(book.root,labBookId,await unlock(book.root)),close};
 }catch(error){await close();throw error;}
}
