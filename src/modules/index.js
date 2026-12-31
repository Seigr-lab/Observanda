import {bomDefinitions} from './bom.js';
import {toolDefinitions} from './tools.js';
import {ModuleStore} from './store.js';
import {resourceDefinitions} from './resources.js';
import {purchaseDefinitions} from './purchases.js';
import {planningDefinitions} from './planning.js';
import {laboratoryDefinitions} from './laboratory.js';
import {calendarDefinitions} from './calendars.js';
import {moduleItemDeletion,moduleItemsMoveOut} from './item-deletion.js';
const modules=[toolDefinitions,resourceDefinitions,purchaseDefinitions,bomDefinitions,planningDefinitions,calendarDefinitions,laboratoryDefinitions];
const definitions={types:{},commands:{},validate:[],sourceValidators:[],deletion:{}};
for(const module of modules){
 for(const kind of ['types','commands','deletion'])for(const [key,value] of Object.entries(module[kind]??{})){
  if(Object.hasOwn(definitions[kind],key))throw new Error('Duplicate module registration: '+key);
  definitions[kind][key]=value;
 }
 definitions.validate.push(...module.validate);
 if(module.validateSource)definitions.sourceValidators.push({accepts:module.constraintTypes,validate:module.validateSource});
}
// One delete command for every tool's items, following each module's deletion rules.
definitions.commands['item.delete']=moduleItemDeletion(definitions.deletion);
// Moving inventory items out to another inventory removes them here with the same rules.
definitions.commands['inventory.move-out']=moduleItemsMoveOut(definitions.deletion);
export const workspaceModules=workspace=>new ModuleStore(workspace,definitions);
