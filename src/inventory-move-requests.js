// Routes for moving inventory items between places and between inventories.
// Each runs on the inventory the request is sent to; the source and the
// destination are reached through the same owner access as other inventories' stock.
import {AppError} from './errors.js';
import {MODULE_BYTES} from './modules/capacity.js';
import {moduleDomainRoute} from './module-domain-context.js';
import {moveInventoryItems,inventoryMovePlan,inventoryMovePlaces,inventoryMoveSources,inventoryMoveItems} from './inventory-moves.js';
const routes={'/api/modules/inventory/move':[moveInventoryItems,true],'/api/modules/inventory/move/plan':[inventoryMovePlan,false],'/api/modules/inventory/move/places':[inventoryMovePlaces,false],'/api/modules/inventory/move/sources':[inventoryMoveSources,false],'/api/modules/inventory/move/items':[inventoryMoveItems,false]};
export function inventoryMoveRequest(route){
 if(!Object.hasOwn(routes,route))return null;const [run,write]=routes[route];
 return {write,limit:MODULE_BYTES,run:async(storage,data,options={})=>{
  const namespaceId=await moduleDomainRoute(storage);
  if(data?.workspaceId!==namespaceId)throw new AppError('WORKSPACE_CHANGED');
  return run(storage,namespaceId,data,{sourceAccess:options.inventorySourceAccess,check:options.check,signal:options.signal});
 }};
}
