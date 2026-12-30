// Suppliers, purchases and the stock receipts that name a purchase line are
// stored only in a catalogue that admits the inventoryPurchases feature, so an
// earlier app refuses the workspace as newer instead of reading it as damaged.
import {catalogueFormat,catalogueRequiresExtension,requireCatalogueExtension} from './catalogue-format.js';
export const INVENTORY_PURCHASES='inventoryPurchases';
export const usesInventoryPurchases=entity=>['supplier','purchase'].includes(entity?.type)||entity?.type==='movement'&&Boolean(entity.data)&&Object.hasOwn(entity.data,'receipt');
export const inventoryPurchasesPresent=async db=>catalogueRequiresExtension(await catalogueFormat(db),INVENTORY_PURCHASES);
export const requireInventoryPurchases=db=>requireCatalogueExtension(db,INVENTORY_PURCHASES);
