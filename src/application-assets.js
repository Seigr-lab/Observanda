import {readFile} from 'node:fs/promises';
import {createBrowserAssets} from './browser-assets.js';
import {pdfPreviewAssets} from './pdf-preview-assets.js';
import {bundledFonts,bundledFontCSS} from './fonts.js';

export async function createApplicationAssets(options){
 const assets=await createBrowserAssets(options);
 for(const [name,url] of await pdfPreviewAssets({deferred:true}))assets.file(name,url);
 // One living logo: its ink and eye-white layers take the app theme's colours, or the system's
 // light or dark setting where no theme sets them (the browser-tab icon).
 assets.set('observanda.svg',await readFile(new URL('../desktop/icon.svg',import.meta.url)));
 for(const [name,bytes] of bundledFonts)assets.set(name,bytes);assets.set('bundled-fonts.css',bundledFontCSS);
 return assets;
}
