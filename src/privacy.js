import {hasPrivateText} from './privacy-text.js';
export {hasPrivateText} from './privacy-text.js';
import {isDownloadPath} from './web/website-file.js';
import {knownPublicGalleryScript} from './publication-gallery.js';
import {FileContent} from './file-content.js';
import {relativePagePath} from './web/publication-links-model.js';
import {knownPublicBookScript} from './publication-scripts.js';
import {feedFilePath} from './publication-feeds.js';
import { isBundledFont } from './fonts.js';
import { AppError } from './errors.js';
import {inspectFont} from './font-inspector.js';
import {knownPublicScript} from './public-script-versions.js';
import {createHash} from 'node:crypto';
import {authorScriptName} from './web/website-scripts-model.js';
const uuid = '[0-9a-f-]{36}';
const textName = new RegExp(`^(?:index\\.html|styles\\.css|publication\\.json|\\.nojekyll|figures/${uuid}(?:-${uuid})?(?:\\.[a-z]{2,3})?\\.svg|figures/${uuid}(?:-${uuid})?\\.(?:csv|json)|media/${uuid}\\.[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?\\.vtt|(?:projects|notebooks|entries|pages)/${uuid}\\.html)$`);
const mediaName = new RegExp(`^media/${uuid}\\.(png|wav|mp4)$`);
const publicTextFile=name=>name==='browse.html'||feedFilePath(name)||textName.test(name)||relativePagePath(name);
const checkedFonts=new Map();
// Buffered and retained outputs share the exact byte decoding and public policy.
export function assertPublicFileBytes(name,bytes,{type,blockedValues=[],authorScripts=false}){
  if(!Buffer.isBuffer(bytes)||!['text','binary'].includes(type))throw new AppError('UNSAFE');
  const content=type==='text'?bytes.toString('utf8'):bytes;
  if(type==='text'&&!Buffer.from(content).equals(bytes))throw new AppError('UNSAFE');
  assertPublicFiles(new Map([[name,content]]),blockedValues,{authorScripts});
}
function assertCustomFont(name,bytes,blockedValues){
  const match=/^fonts\/custom-([a-f0-9]{64})\.(ttf|otf|woff|woff2)$/.exec(name);
  if(!match||!Buffer.isBuffer(bytes)||createHash('sha256').update(bytes).digest('hex')!==match[1])throw new AppError('UNSAFE');
  let info=checkedFonts.get(match[1]);if(!info){try{info=inspectFont(bytes);}catch{throw new AppError('FONT_INVALID');}if(checkedFonts.size>=64)checkedFonts.delete(checkedFonts.keys().next().value);checkedFonts.set(match[1],info);}
  if(info.extension!==match[2]||info.restricted)throw new AppError('FONT_EMBED');
  // Font names may contain build-machine paths. Optional private/XML/SVG metadata
  // has no role in the website edition; reject it rather than silently publishing it.
  if(info.extraMetadata||hasPrivateText(info.metadata,blockedValues))throw new AppError('PRIVACY',[{field:'font metadata'}]);
}

export function assertPublicFields(fields, blockedValues = []) {
  // Inspect authored values, not JSON escapes introduced by serialization (for
  // example a TeX command is not a UNC path). Keys can also contain private text.
  const privateValue=value=>typeof value==='string'?hasPrivateText(value,blockedValues):Array.isArray(value)?value.some(privateValue):value&&typeof value==='object'?Object.entries(value).some(([key,item])=>privateValue(key)||privateValue(item)):false;
  const issues = fields.filter(field => privateValue(field.value)).map(({ field, recordId }) => ({ field, ...(recordId ? { recordId } : {}) }));
  if (issues.length) throw new AppError('PRIVACY', issues.slice(0, 30));
}

// authorScripts: the website's own script files are accepted (its Scripts switch is on, with the
// Website scripts module): UTF-8 text with no private text, like every other public text. The
// reserved names of Observanda's own scripts keep their fingerprint checks either way.
export function assertPublicFiles(files, blockedValues = [], {authorScripts=false}={}) {
  for (const [name, value] of files) {
    const content=value instanceof FileContent?value.header:value;
    if(value instanceof FileContent&&!mediaName.test(name)&&!isDownloadPath(name))throw new AppError('UNSAFE');
    if(isDownloadPath(name)){
      if(!(Buffer.isBuffer(value)||value instanceof FileContent))throw new AppError('UNSAFE');
    } else if (name.startsWith('fonts/')) {
      if (!isBundledFont(name, content)) assertCustomFont(name,content,blockedValues);
    } else if(name==='public-book.js'){
      if(!knownPublicBookScript(content))throw new AppError('UNSAFE');
    } else if(['public-popups.js','public-embed.js','public-regions.js','public-feeds.js','public-lists.js','public-consent.js','public-surface.js'].includes(name)){
      // The app's own scripts, in their current or a reviewed earlier version (public-script-versions.js).
      if(!knownPublicScript(name,content))throw new AppError('UNSAFE');
    } else if(name==='public-gallery.js'){
      if(!knownPublicGalleryScript(content))throw new AppError('UNSAFE');
    } else if(authorScripts&&authorScriptName(name)&&!(value instanceof FileContent)){
      const text=Buffer.isBuffer(content)?content.toString('utf8'):content;
      if(typeof text!=='string'||Buffer.isBuffer(content)&&!Buffer.from(text).equals(content))throw new AppError('UNSAFE');
      if(hasPrivateText(text,blockedValues))throw new AppError('PRIVACY',[{field:'website script'}]);
    } else if (publicTextFile(name)) {
      if (typeof content !== 'string') throw new AppError('UNSAFE');
      if (hasPrivateText(content, blockedValues)) throw new AppError('PRIVACY', [{ field: 'generated output' }]);
    } else {
      const match = mediaName.exec(name);
      if (!match || !Buffer.isBuffer(content)) throw new AppError('UNSAFE');
      const valid = match[1] === 'png' ? content.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : match[1] === 'wav' ? ['RIFF','RF64'].includes(content.toString('ascii', 0, 4)) && content.toString('ascii', 8, 12) === 'WAVE' : content.toString('ascii', 4, 8) === 'ftyp';
      if (!valid) throw new AppError('MEDIA_INVALID');
    }
  }
}
