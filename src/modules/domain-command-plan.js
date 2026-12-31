// Explicit command participants. Owning a UUID or following a link cannot
// silently add a writer. The command kernel still validates every input/link.
import {moduleDomain,moduleDomainOf,moduleItemDomains} from './domains.js';
import {AppError} from '../errors.js';
const plans=new Map();
const add=(action,primary,read=[],write=[primary])=>plans.set(action,{primary,read,write});
for(const type of ['calculation','reaction','sheet','chemical','timeline-view','category','task','calendar','event','subscription','calendar-connection','lab-space','lab-entry'])add(type+'.save',moduleDomain(type));
for(const action of ['resource.create','stock.move','stock.reserve','stock.transfer','resource.assign','resource.relocate','inventory.move-in'])add(action,'inventory');
// Moving items out of the inventory removes them as a deletion does: it reads every other tool that holds items.
add('inventory.move-out','inventory',moduleItemDomains.filter(domain=>domain!=='inventory').sort());
add('resource.save','inventory',['equipment']);
for(const action of ['supplier.save','purchase.save','purchase.receive'])add(action,'inventory');
add('stock.resolve','inventory',['bom']);
add('booking.save','equipment',['inventory']);
add('bom.save','bom',['inventory']);
for(const action of ['bom.reserve','bom.finish','bom.cancel'])add(action,'bom',[],['bom','inventory']);
// Deleting an item writes only its own tool's store and reads every other tool
// that holds items, since any of their items may still name it.
function deletionPlan(command){
 const type=command.payload?.type;if(typeof type!=='string')throw new AppError('MODULE_FORMAT');
 const primary=moduleDomain(type);
 return {primary,read:moduleItemDomains.filter(domain=>domain!==primary).sort(),write:[primary]};
}
export function moduleCommandPlan(command){
 if(command?.action==='item.delete')return deletionPlan(command);
 const plan=plans.get(command?.action);if(!plan)throw new AppError('MODULE_FORMAT');
 const write=new Set(plan.write),read=new Set(plan.read),payload=command.payload;
 // Previously retained unresolved links remain the kernel's responsibility;
 // planning does not broaden access to another project or guess its owner.
 for(const links of [payload?.links,payload?.data?.links])if(Array.isArray(links))for(const link of links){
  if(link?.workspaceId!==command.workspaceId)continue;
  const domain=moduleDomainOf(link.type);if(domain&&!write.has(domain))read.add(domain);
 }
 return {primary:plan.primary,read:[...read].filter(domain=>!write.has(domain)).sort(),write:[...write].sort()};
}
