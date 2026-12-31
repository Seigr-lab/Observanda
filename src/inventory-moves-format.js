// An inventory item moved from another inventory keeps the date of each entry
// of its stock history: movements, reservations, stock transfers and placement
// changes carry the time they first happened (`occurredAt`). These entries are
// stored only in a catalogue that admits the inventoryMoves feature, so an
// earlier app refuses the workspace as newer instead of reading it as damaged.
import {catalogueFormat,catalogueRequiresExtension,requireCatalogueExtension} from './catalogue-format.js';
export const INVENTORY_MOVES='inventoryMoves';
export const INVENTORY_HISTORY_TYPES=Object.freeze(['movement','reservation','stock-transfer','asset-transfer']);
export const usesInventoryMoves=entity=>INVENTORY_HISTORY_TYPES.includes(entity?.type)&&Boolean(entity.data)&&Object.hasOwn(entity.data,'occurredAt');
export const inventoryMovesPresent=async db=>catalogueRequiresExtension(await catalogueFormat(db),INVENTORY_MOVES);
export const requireInventoryMoves=db=>requireCatalogueExtension(db,INVENTORY_MOVES);
