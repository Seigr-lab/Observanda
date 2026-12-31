// A module item that is deleted leaves its history in the module event log and
// a removal marker in its tool's store. Both are written only in a catalogue
// that admits the moduleItemRemovals feature, so an earlier app refuses the
// workspace as newer instead of reading the missing item as damage.
import {catalogueFormat,catalogueRequiresExtension,requireCatalogueExtension} from './catalogue-format.js';
export const MODULE_ITEM_REMOVALS='moduleItemRemovals';
export const usesModuleItemRemovals=event=>Array.isArray(event?.removed)&&event.removed.length>0;
export const moduleItemRemovalsPresent=async db=>catalogueRequiresExtension(await catalogueFormat(db),MODULE_ITEM_REMOVALS);
export const requireModuleItemRemovals=db=>requireCatalogueExtension(db,MODULE_ITEM_REMOVALS);
