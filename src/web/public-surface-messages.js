// The words of the 3D view in every language a published page can have.
import {translator,resolveLanguage} from './i18n/runtime.js';
import en from './locales/en/surfaceViewer.json' with {type:'json'};
import ca from './locales/ca/surfaceViewer.json' with {type:'json'};
import es from './locales/es/surfaceViewer.json' with {type:'json'};
import nb from './locales/nb/surfaceViewer.json' with {type:'json'};
import nn from './locales/nn/surfaceViewer.json' with {type:'json'};
const catalogues={en,ca,es,nb,nn};
export function publicSurfaceWords(declared){
 const language=resolveLanguage(declared);return {language,translate:translator(language,catalogues[language]??en,en)};
}
