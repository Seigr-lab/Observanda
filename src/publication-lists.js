import {enhancePublicLists} from './web/public-lists.js';

// The published text of the script that lets visitors search record lists (src/web/public-lists.js).
export const PUBLIC_LISTS_SCRIPT='('+enhancePublicLists.toString()+')(document,window,window.fetch.bind(window));\n';
