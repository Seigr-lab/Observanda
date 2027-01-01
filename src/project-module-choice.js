// A workspace switches modules on; each project chooses which of those it
// uses. Only the stores of a project's chosen modules are opened for its
// project and lab books. The workspace itself uses every module switched on.
import {FEATURE_MODULES} from './web/feature-modules.js';
import {moduleDomainOf} from './modules/domains.js';
const typeModule=new Map(FEATURE_MODULES.filter(module=>module.entityTypes?.length).flatMap(module=>module.entityTypes.map(type=>[type,module.id])));
const itemTypes=Object.freeze([...typeModule.keys()].filter(moduleDomainOf).sort());
// The item types a read may use in an owner: all those asked for (or every
// item type), limited to the modules the owner's project uses.
export function projectModuleTypes(types,projectTools){
 const asked=types??itemTypes;
 return projectTools===undefined?types:asked.filter(type=>projectTools.includes(typeModule.get(type)));
}
