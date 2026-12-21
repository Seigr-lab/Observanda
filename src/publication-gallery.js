import {createHash} from 'node:crypto';
import {enhancePublicGalleries} from './web/public-gallery.js';
import {LANGUAGES} from './web/i18n/runtime.js';
import {recordMessages} from './website-record-language.js';

// What the viewer says about a single picture of a page, in every language a published page can declare.
const pictureMessages=Object.fromEntries(LANGUAGES.map(({id})=>{
 const text=key=>recordMessages(id)('publication',key);
 return [id,{open:text('pictureOpen'),openUnnamed:text('pictureOpenUnnamed'),viewer:text('pictureViewer'),close:text('pictureClose'),zoom:text('galleryZoom'),download:text('galleryDownload')}];
}));
export const PUBLIC_GALLERY_SCRIPT='('+enhancePublicGalleries.toString()+')(document,'+JSON.stringify(pictureMessages)+');\n';
// Sites keep the viewer script they were last saved with. Recognize reviewed earlier
// versions by fingerprint, never arbitrary code; saving a page that uses the viewer
// brings the current version (website-file-store.js), and publishing always sends it
// (website-picture-viewer.js). The version before the slideshow
// shipped up to 83a8a3b4; the version before carousels, spotlights and viewer choices up to 677fc6c9;
// the first version with them, which left its closed viewer's empty picture in the page, at 9bbbb360;
// the version with text buttons and downloads offered unless turned off, up to 7cf36b77; the version
// before single pictures of a page opened in the viewer, up to fce7ae18; the version that opened every
// picture and showed its description as a caption, up to ec6f5743.
// Only platform line endings are normalized for this check.
const previous=new Set(['8585fc2a6f84873793097fad0260039ea137543bd7b94feb7daec44f3b4a5b9c','b15eab8a2265891ef6eb6831737d367e73396598fa8505faa8170d85cbfa5ea3','d3deacef03c054d3ea80dac5921ff9fd510edfc25a009f40168c79c6adf6ea7a','480a50c91b6e31e8dc1ac5c049da7704f0f788033a20432b946717a3f8981194','d197ad1925a650b7fec5c4bb94ea1ff8ffd7cf481b76ab085b978da89058e630','5fbf1d6d4005231bcf4e7b75ecc04c3f9c70a89cee5ced6453bfa1b76f88433d']);
export function knownPublicGalleryScript(content){
 if(typeof content!=='string')return false;
 const source=content.replaceAll('\r\n','\n');
 return source===PUBLIC_GALLERY_SCRIPT||previous.has(createHash('sha256').update(source).digest('hex'));
}
