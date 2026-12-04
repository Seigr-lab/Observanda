import {createHash} from 'node:crypto';
import {enhancePublicGalleries} from './web/public-gallery.js';

export const PUBLIC_GALLERY_SCRIPT='('+enhancePublicGalleries.toString()+')(document);\n';
// Sites keep the viewer script they were last saved with. Recognize reviewed earlier
// versions by fingerprint, never arbitrary code; saving a page that uses the viewer
// brings the current version (website-file-store.js). The version before the slideshow
// shipped up to 83a8a3b4; the version before carousels, spotlights and viewer choices up to 677fc6c9;
// the first version with them, which left its closed viewer's empty picture in the page, at 9bbbb360;
// the version with text buttons and downloads offered unless turned off, up to 7cf36b77.
// Only platform line endings are normalized for this check.
const previous=new Set(['8585fc2a6f84873793097fad0260039ea137543bd7b94feb7daec44f3b4a5b9c','b15eab8a2265891ef6eb6831737d367e73396598fa8505faa8170d85cbfa5ea3','d3deacef03c054d3ea80dac5921ff9fd510edfc25a009f40168c79c6adf6ea7a','480a50c91b6e31e8dc1ac5c049da7704f0f788033a20432b946717a3f8981194']);
export function knownPublicGalleryScript(content){
 if(typeof content!=='string')return false;
 const source=content.replaceAll('\r\n','\n');
 return source===PUBLIC_GALLERY_SCRIPT||previous.has(createHash('sha256').update(source).digest('hex'));
}
