// Catalogue features beyond the packed configuration generation, in the
// order they were admitted. A new feature appends its name here; a name is
// never renamed, reused or removed, because stored catalogues refer to it.
// Any later change to a format stored in a workspace, in a file or in the
// database, admits a feature here first (see stored-format.js).
export const CATALOGUE_EXTENSION_FEATURES=[
 // Shared lab books: a workspace's working routes and a lab book's shared base, working state and applied markers.
 'sharedLabBooks',
 // Inventory suppliers and purchases: supplier and purchase entities, and stock receipts that name their purchase line.
 'inventoryPurchases',
 // Deleted module items: module events that name removed items, and the removal markers of their tools' stores.
 'moduleItemRemovals',
 // Inventory items moved between inventories: stock history entries that keep the time they first happened.
 'inventoryMoves',
 // 3D surface figures: record figures whose stored document keeps whole grids of values instead of plots.
 'surfaceFigures',
];
