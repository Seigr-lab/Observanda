import {enhancePublicPopups} from './web/public-popups.js';
import {LANGUAGES} from './web/i18n/runtime.js';
import {recordMessages} from './website-record-language.js';
export {popupMarkup,copyTextMarkup} from './web/website-popup-markup.js';
// What a copy button says after copying, in every language a published page can declare.
const copyMessages=Object.fromEntries(LANGUAGES.map(({id})=>{const text=recordMessages(id);return [id,{copied:text('publication','copySuccess'),fallback:text('publication','copyFallback')}];}));
export const PUBLIC_POPUPS_SCRIPT='('+enhancePublicPopups.toString()+')(document,'+JSON.stringify(copyMessages)+');\n';
